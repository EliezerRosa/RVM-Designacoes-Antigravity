/**
 * L2 Classifier — Classificador Semântico com Validação Rígida de Schema
 *
 * Tenta classificar via endpoint serverless (/api/conversa-nlu) se disponível.
 * Se offline, timeout ou erro 5xx/429, recorre transparentemente ao L0 determinístico.
 * Proibido inventar intentId fora do catálogo fechado.
 */

import { CONVERSA_INTENTS, type ConversaIntentId, getIntentContract } from '../intentCatalog';
import type { L0ParseResult, ParsedSlots } from './l0Grammar';
import { parseL0Grammar } from './l0Grammar';
import { getCachedIntent, setCachedIntent } from './l1Cache';
import { matchSemanticL15 } from './l15SemanticMatcher';
import { getAiProxyHeaders } from '../../../../lib/ai/clientProxy';

export interface NLUResolution {
  intentId: ConversaIntentId | null;
  slots: ParsedSlots;
  confidence: number;
  layer: 'l0-grammar' | 'l1-cache' | 'l1.5-semantic' | 'l2-classifier' | 'fallback';
  rawText: string;
}

export async function resolveIntent(
  text: string,
  contextClass: string = 'default',
  getHeaders: () => Promise<Record<string,string>> = getAiProxyHeaders
): Promise<NLUResolution> {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      intentId: null,
      slots: {},
      confidence: 0,
      layer: 'fallback',
      rawText: text,
    };
  }

  // Pré-filtro FinOps ($0): pontuação pura, emojis ou saudações curtas não gastam chamada L2
  const alphaOnly = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const isPureGreetingOrThanks = /^(oi|ola|bom\s+dia|boa\s+tarde|boa\s+noite|tudo\s+bem|obrigad[oa]|muito\s+obrigad[oa]|valeu|ate\s+logo|tchau)$/.test(
    alphaOnly
  );
  if (alphaOnly.replace(/\s+/g, '').length < 2 || isPureGreetingOrThanks) {
    const l0Short = parseL0Grammar(trimmed);
    if (l0Short.intentId && l0Short.confidence >= 0.85) {
      return {
        intentId: l0Short.intentId,
        slots: l0Short.slots,
        confidence: l0Short.confidence,
        layer: 'l0-grammar',
        rawText: trimmed,
      };
    }
    return {
      intentId: null,
      slots: {},
      confidence: 0,
      layer: 'fallback',
      rawText: trimmed,
    };
  }

  // L0 deterministico prevalece sobre interpretacoes antigas, inclusive L1.
  // Nao usa IA externa; nao ha beneficio em cachear uma regra conclusiva.
  const l0 = parseL0Grammar(trimmed);
  if (l0.intentId && l0.confidence >= 0.85) {
    return {
      intentId: l0.intentId,
      slots: l0.slots,
      confidence: l0.confidence,
      layer: 'l0-grammar',
      rawText: trimmed,
    };
  }

  // L1 continua evitando reprocessamento semantico e chamadas externas
  // quando a regra deterministica atual nao resolve a frase.
  const cached = getCachedIntent(trimmed, contextClass);
  if (cached && cached.intentId) {
    return {
      intentId: cached.intentId,
      slots: cached.slots,
      confidence: cached.confidence,
      layer: 'l1-cache',
      rawText: trimmed,
    };
  }

  // 2.5. Camada L1.5 — Classificador Semântico Local Ubíquo (Live-Safe Free · $0 · 100% do catálogo)
  const l15 = matchSemanticL15(trimmed, l0.slots);
  if (l15.intentId) {
    const l15CacheEntry: L0ParseResult = {
      intentId: l15.intentId,
      slots: l15.slots,
      confidence: l15.confidence,
      resolvedBy: 'l0-grammar',
      rawText: trimmed,
    };
    setCachedIntent(trimmed, l15CacheEntry, contextClass);
    return {
      intentId: l15.intentId,
      slots: l15.slots,
      confidence: l15.confidence,
      layer: 'l1.5-semantic',
      rawText: trimmed,
    };
  }

  // 3. Camada L2 — Chamada ao endpoint semântico (se L0 e L1.5 forem inconclusivos)
  try {
    const headers = await getHeaders();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000); // 4s max

    const apiEndpoint =
      typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')
        ? 'https://rvm-designacoes-antigravity.vercel.app/api/conversa-nlu'
        : '/api/conversa-nlu';

    const response = await fetch(apiEndpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        utterance: trimmed,
        text: trimmed,
        contextClass,
        allowedIntents: CONVERSA_INTENTS.map((i) => i.intentId),
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));

    if (response.ok) {
      const data = await response.json();
      const contract =
        data?.intentId && data.intentId !== 'fallback.unknown'
          ? getIntentContract(data.intentId)
          : undefined;
      if (contract) {
        const minThreshold = contract.risk === 'high' || contract.category === 'action' ? 0.9 : 0.75;
        if (typeof data.confidence === 'number' && data.confidence >= minThreshold) {
          const edgeSlots = (data.slots && typeof data.slots === 'object' ? data.slots : {}) as Record<string, unknown>;
          const cleanSlot = (val: unknown): string | undefined => {
            if (typeof val !== 'string') return undefined;
            const s = val.trim();
            return s && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined' ? s : undefined;
          };
          const personNameSlot = cleanSlot(edgeSlots.personName) || cleanSlot(edgeSlots.publisherName);
          const targetDateSlot = cleanSlot(edgeSlots.targetDate);
          const weekIdSlot = cleanSlot(edgeSlots.weekId) || targetDateSlot;
          const monthSlot = cleanSlot(edgeSlots.month);
          const startDateSlot = cleanSlot(edgeSlots.startDate);
          const endDateSlot = cleanSlot(edgeSlots.endDate);
          const partTypeSlot = cleanSlot(edgeSlots.partTitle) || cleanSlot(edgeSlots.partType);
          const ruleIdSlot = cleanSlot(edgeSlots.ruleId);
          const filterSlot = cleanSlot(edgeSlots.filter);
          const newAssigneeSlot = cleanSlot(edgeSlots.newAssignee);
          const currentAssigneeSlot = cleanSlot(edgeSlots.currentAssignee);
          const reasonSlot = cleanSlot(edgeSlots.reason);
          const fieldGroupNameSlot = cleanSlot(edgeSlots.fieldGroupName);
          const uiShellSlot = cleanSlot(edgeSlots.uiShell);
          const territoryNumberSlot = cleanSlot(edgeSlots.territoryNumber);
          const grantSlot = typeof edgeSlots.grant === 'boolean' ? edgeSlots.grant : undefined;
          const validVoiceCommands = new Set<NonNullable<ParsedSlots['voiceCommand']>>([
            'pause-all',
            'resume-all',
            'pause-speaking',
            'pause-listening',
            'resume-speaking',
            'resume-listening',
          ]);
          const rawVoice = cleanSlot(edgeSlots.voiceCommand) as ParsedSlots['voiceCommand'] | undefined;
          const voiceCommandSlot = rawVoice && validVoiceCommands.has(rawVoice) ? rawVoice : undefined;

          const mappedSlots: ParsedSlots = {
            ...l0.slots,
            ...(personNameSlot ? { personName: personNameSlot } : {}),
            ...(targetDateSlot ? { targetDate: targetDateSlot } : {}),
            ...(weekIdSlot ? { weekId: weekIdSlot } : {}),
            ...(monthSlot ? { month: monthSlot } : {}),
            ...(startDateSlot ? { startDate: startDateSlot } : {}),
            ...(endDateSlot ? { endDate: endDateSlot } : {}),
            ...(partTypeSlot ? { partType: partTypeSlot } : {}),
            ...(ruleIdSlot ? { ruleId: ruleIdSlot } : {}),
            ...(filterSlot ? { filter: filterSlot } : {}),
            ...(newAssigneeSlot ? { newAssignee: newAssigneeSlot } : {}),
            ...(currentAssigneeSlot ? { currentAssignee: currentAssigneeSlot } : {}),
            ...(reasonSlot ? { reason: reasonSlot } : {}),
            ...(fieldGroupNameSlot ? { fieldGroupName: fieldGroupNameSlot } : {}),
            ...(uiShellSlot ? { uiShell: uiShellSlot } : {}),
            ...(territoryNumberSlot ? { territoryNumber: territoryNumberSlot } : {}),
            ...(grantSlot !== undefined ? { grant: grantSlot } : {}),
            ...(voiceCommandSlot ? { voiceCommand: voiceCommandSlot } : {}),
          };

          const l2Result: L0ParseResult = {
            intentId: contract.intentId as ConversaIntentId,
            slots: mappedSlots,
            confidence: data.confidence,
            resolvedBy: 'l0-grammar',
            rawText: trimmed,
          };
          setCachedIntent(trimmed, l2Result, contextClass);
          return {
            intentId: contract.intentId as ConversaIntentId,
            slots: l2Result.slots,
            confidence: data.confidence,
            layer: 'l2-classifier',
            rawText: trimmed,
          };
        }
      }
    }
  } catch {
    // Falha de rede, offline ou endpoint ausente: degradação suave para L0
  }

  // Se L0 encontrou algo com confiança moderada
  if (l0.intentId) {
    return {
      intentId: l0.intentId,
      slots: l0.slots,
      confidence: l0.confidence,
      layer: 'l0-grammar',
      rawText: trimmed,
    };
  }

  // Fallback final: não compreendido categoricamente (nunca vaza slots especulativos de L0)
  return {
    intentId: null,
    slots: {},
    confidence: 0,
    layer: 'fallback',
    rawText: trimmed,
  };
}

