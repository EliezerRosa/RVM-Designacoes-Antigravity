/**
 * Catálogo Fechado de Intenções — Conversa RVM
 *
 * Cada intenção declara obrigatoriamente:
 * - intentId: Identificador único e imutável
 * - category: 'query' | 'document' | 'explain' | 'action'
 * - actionType: O AgentActionType governante que define a permissão herdada
 * - slots: Nomes dos slots que podem ser extraídos
 * - cardType: Tipo de visualização derivada na UI
 * - risk: 'low' | 'medium' | 'high'
 * - examplePhrases: Exemplos em linguagem natural para calibração do L0/L1.5/L2
 */

import type { AgentActionType } from '../../../services/agentActionService';
import {
  CONVERSA_INTENTS_DATA,
  type IntentCategory,
  type CardVisualType,
  type IntentRisk,
} from './intentCatalogData';

export type { IntentCategory, CardVisualType, IntentRisk };

export interface IntentContract {
  intentId: string;
  title: string;
  category: IntentCategory;
  actionType: AgentActionType;
  /** Quando definido, governa permissão via Portão Único DAV (`src/core/actions/`). */
  atomicActionId?: string;
  slots: readonly string[];
  cardType: CardVisualType;
  risk: IntentRisk;
  examplePhrases: readonly string[];
}

export const CONVERSA_INTENTS: readonly IntentContract[] = CONVERSA_INTENTS_DATA;

export type ConversaIntentId = (typeof CONVERSA_INTENTS)[number]['intentId'];

const INTENTS_BY_ID = new Map<string, IntentContract>(
  CONVERSA_INTENTS.map((intent) => [intent.intentId, intent])
);

export function getIntentContract(intentId: string): IntentContract | undefined {
  return INTENTS_BY_ID.get(intentId);
}

export function getAllIntents(): readonly IntentContract[] {
  return CONVERSA_INTENTS;
}
