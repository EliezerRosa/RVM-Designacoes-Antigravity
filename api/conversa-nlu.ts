/**
 * Vercel Serverless Edge Function - Classificador NLU L2 para Conversa RVM
 *
 * Recebe uma expressão em linguagem natural do usuário e classifica
 * dentro do catálogo estrito e fechado de intenções (ConversaIntentId).
 * Garante payload JSON estrito ou fallback gracioso para 'fallback.unknown'.
 */

import { reportApiException } from './_sentryEdge';
import { authorizeAiProxy } from './_authorizeAiProxy';
import { CONVERSA_INTENTS_DATA as CONVERSA_INTENTS } from '../src/features/conversa/core/intentCatalogData';

export const config = {
  runtime: 'edge',
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_INTENT_SET = new Set<string>([
  ...CONVERSA_INTENTS.map((i) => i.intentId),
  'fallback.unknown',
]);

const DEFAULT_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
] as const;

function buildCatalogPromptBlock(requestedAllowed?: readonly string[]): string {
  const allowedFilter =
    Array.isArray(requestedAllowed) && requestedAllowed.length > 0
      ? new Set(requestedAllowed)
      : null;

  const lines = CONVERSA_INTENTS.filter(
    (item) => !allowedFilter || allowedFilter.has(item.intentId)
  ).map((item) => {
    const samples = item.examplePhrases.slice(0, 2).map((p) => `"${p}"`).join(', ');
    return `- ${item.intentId}: ${item.title} (ex: ${samples})`;
  });
  lines.push('- fallback.unknown: qualquer outra solicitação fora do escopo');
  return lines.join('\n');
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }

  if (!await authorizeAiProxy(req, process.env)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {status:401, headers: {'Content-Type':'application/json', ...corsHeaders}});
  }
  try {
    const json: unknown = await req.json().catch(() => null);
    const body = json && typeof json === 'object' ? json : {};
    const text = 'text' in body ? body.text : null;
    const rawUtterance =
      'utterance' in body && typeof body.utterance === 'string'
        ? body.utterance
        : typeof text === 'string'
        ? text
        : '';
    const utterance = rawUtterance.trim();

    if (!utterance) {
      return new Response(
        JSON.stringify({
          intentId: 'fallback.unknown',
          slots: {},
          confidence: 0,
          reason: 'Utterance vazia',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
      );
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      // Sem chave configurada na runtime: fallback gracioso sem erro 500
      return new Response(
        JSON.stringify({
          intentId: 'fallback.unknown',
          slots: {},
          confidence: 0,
          reason: 'Sem chave GEMINI_API_KEY no ambiente serverless',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
      );
    }

    const requestedAllowed =
      'allowedIntents' in body && Array.isArray(body.allowedIntents)
        ? body.allowedIntents.filter((item): item is string => typeof item === 'string')
        : undefined;
    const catalogLines = buildCatalogPromptBlock(requestedAllowed);

    const systemPrompt = `Você é o classificador semântico NLU de uma aplicação teocrática (RVM Designações).
Sua função ÚNICA é classificar o texto do usuário no catálogo fechado de intenções e extrair parâmetros.
NUNCA invente intenções fora da lista permitida.

Intenções permitidas:
${catalogLines}

Responda SOMENTE um objeto JSON com formato:
{
  "intentId": "nome_da_intencao",
  "slots": {
    "targetDate": "string ou null",
    "weekId": "YYYY-MM-DD ou null",
    "month": "string ou null",
    "startDate": "string ou null",
    "endDate": "string ou null",
    "publisherName": "string ou null",
    "partTitle": "string ou null",
    "formType": "string ou null",
    "ruleId": "string ou null",
    "filter": "string ou null",
    "newAssignee": "string ou null",
    "currentAssignee": "string ou null",
    "reason": "string ou null",
    "fieldGroupName": "string ou null",
    "uiShell": "classic_rvm | conversa | mobile | desktop_suite | null",
    "grant": "boolean ou null",
    "territoryNumber": "string ou null",
    "tense": "past | present | future | null",
    "voiceCommand": "pause-all | resume-all | pause-speaking | pause-listening | resume-speaking | resume-listening | null"
  },
  "confidence": 0.0 a 1.0
}`;

    const configuredModel = (process.env.GEMINI_NLU_MODEL || '').trim();
    const modelChain = configuredModel
      ? [configuredModel, ...DEFAULT_MODEL_CHAIN.filter((m) => m !== configuredModel)]
      : [...DEFAULT_MODEL_CHAIN];

    let geminiRes: Response | null = null;
    let lastStatus = 0;

    for (const modelId of modelChain) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
      const isGemini3 = modelId.startsWith('gemini-3');
      const generationConfig: Record<string, unknown> = {
        responseMimeType: 'application/json',
        ...(isGemini3 ? {} : { temperature: 0.1 }),
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\nTexto do usuário: "${utterance}"` }],
            },
          ],
          generationConfig,
        }),
      });

      if (res.ok) {
        geminiRes = res;
        break;
      }
      lastStatus = res.status;
      // Somente tenta próximo modelo da cadeia quando o modelo não está disponível / 404 / 429 / 5xx
      if (res.status !== 404 && res.status !== 429 && res.status < 500) {
        break;
      }
    }

    if (!geminiRes || !geminiRes.ok) {
      return new Response(
        JSON.stringify({
          intentId: 'fallback.unknown',
          slots: {},
          confidence: 0,
          reason: `Gemini HTTP ${lastStatus || 503}`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
      );
    }

    const geminiData: unknown = await geminiRes.json();
    const candidate = geminiData && typeof geminiData === 'object' && 'candidates' in geminiData
      && Array.isArray(geminiData.candidates) ? geminiData.candidates[0] : null;
    const result: unknown = candidate?.content?.parts?.[0]?.text;
    const rawText = typeof result === 'string' ? result : null;
    const parsed = rawText ? JSON.parse(rawText) : null;

    if (parsed && typeof parsed.intentId === 'string' && ALLOWED_INTENT_SET.has(parsed.intentId)) {
      return new Response(
        JSON.stringify({
          intentId: parsed.intentId,
          slots: parsed.slots || {},
          confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.85,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
      );
    }

    return new Response(
      JSON.stringify({
        intentId: 'fallback.unknown',
        slots: {},
        confidence: 0,
        reason: 'Classificação inválida ou fora do catálogo',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
    );
  } catch (err: unknown) {
    await reportApiException('/api/conversa-nlu', new Error('NLU classification failed'), { stage: 'nlu-classify' });
    return new Response(
      JSON.stringify({
        intentId: 'fallback.unknown',
        slots: {},
        confidence: 0,
        reason: 'Classification unavailable',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...corsHeaders } },
    );
  }
}
