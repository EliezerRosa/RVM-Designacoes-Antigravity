/**
 * Vercel Edge Function — Proxy para buscar apostila do wol.jw.org com fallback automático para jw.org.
 * Evita CORS e retorna o HTML da reunião para parsing no client.
 *
 * Blindagem (2026-12-04):
 * - No WOL, exige docId de Apostila RVM (9 dígitos iniciando com "20", ex.: 202026409),
 *   rejeitando artigos da Sentinela de Estudo (7 dígitos, ex.: 2026642).
 * - Quando o WOL ainda não publicou a semana (ex.: virada de ano 2026→2027), faz fallback
 *   automático para a página oficial da Apostila no jw.org e extrai apenas o <article>.
 */

import { reportApiException } from './_sentryEdge';

export const config = {
    runtime: 'edge',
};

const WOL_BASE = 'https://wol.jw.org/pt/wol';
const JW_ORG_MWB_BASE = 'https://www.jw.org/pt/biblioteca/jw-apostila-do-mes';
const FETCH_HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; RVM-Designacoes/1.0)' };

const BIMESTER_SLUGS: Record<number, string> = {
    1: 'janeiro-fevereiro',
    2: 'janeiro-fevereiro',
    3: 'marco-abril',
    4: 'marco-abril',
    5: 'maio-junho',
    6: 'maio-junho',
    7: 'julho-agosto',
    8: 'julho-agosto',
    9: 'setembro-outubro',
    10: 'setembro-outubro',
    11: 'novembro-dezembro',
    12: 'novembro-dezembro',
};

const MONTH_SLUGS: Record<number, string> = {
    1: 'janeiro',
    2: 'fevereiro',
    3: 'marco',
    4: 'abril',
    5: 'maio',
    6: 'junho',
    7: 'julho',
    8: 'agosto',
    9: 'setembro',
    10: 'outubro',
    11: 'novembro',
    12: 'dezembro',
};

function stripAccents(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

/** Calcula segunda-feira e domingo (UTC) de uma semana ISO (year, week). */
export function isoWeekToDateRange(year: number, week: number): { start: Date; end: Date } {
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const dayOfWeek = jan4.getUTCDay() || 7; // 1=Seg..7=Dom
    const week1Monday = new Date(jan4.getTime() - (dayOfWeek - 1) * 86400000);
    const start = new Date(week1Monday.getTime() + (week - 1) * 7 * 86400000);
    const end = new Date(start.getTime() + 6 * 86400000);
    return { start, end };
}

/**
 * Extrai estritamente o link da Apostila RVM no HTML semanal do WOL.
 * DocIDs de Apostila RVM têm 9 dígitos começando em "20" (ex.: 202026409),
 * enquanto artigos da Sentinela têm 7 dígitos (ex.: 2026642) e devem ser ignorados.
 */
export function extractWolWorkbookPath(meetingsHtml: string): string | null {
    const match = meetingsHtml.match(/href="(\/pt\/wol\/d\/r5\/lp-t\/20\d{7})"/);
    return match ? match[1] : null;
}

/** Verifica se o HTML baixado contém seções reais da reunião Vida e Ministério. */
export function hasMeetingWorkbookSections(html: string): boolean {
    const upper = stripAccents(html).toUpperCase();
    return upper.includes('TESOUROS DA PALAVRA DE DEUS')
        || upper.includes('FACA SEU MELHOR NO MINISTERIO')
        || upper.includes('NOSSA VIDA CRISTA');
}

/** Retorna os slugs bimestrais candidatos no jw.org para uma semana (ex.: janeiro-fevereiro-2027-mwb). */
export function getJwOrgBimesterSlugs(start: Date, end: Date): string[] {
    const slugs: string[] = [];
    const startSlug = `${BIMESTER_SLUGS[start.getUTCMonth() + 1]}-${start.getUTCFullYear()}-mwb`;
    slugs.push(startSlug);
    const endSlug = `${BIMESTER_SLUGS[end.getUTCMonth() + 1]}-${end.getUTCFullYear()}-mwb`;
    if (endSlug !== startSlug) {
        slugs.push(endSlug);
    }
    return slugs;
}

/** Encontra no índice bimestral do jw.org a URL da programação exata da semana [start..end]. */
export function findJwOrgWeekUrl(indexHtml: string, bimesterSlug: string, start: Date, end: Date): string | null {
    const prefix = `/pt/biblioteca/jw-apostila-do-mes/${bimesterSlug}/`;
    const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`href="(${escapedPrefix}[^"]+)"`, 'gi');
    const candidates = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = regex.exec(indexHtml)) !== null) {
        candidates.add(m[1]);
    }

    const startDay = start.getUTCDate();
    const endDay = end.getUTCDate();
    const startMonth = MONTH_SLUGS[start.getUTCMonth() + 1];
    const endMonth = MONTH_SLUGS[end.getUTCMonth() + 1];

    const sameMonthPattern = new RegExp(`(?:^|[^0-9])${startDay}-${endDay}-de-${startMonth}(?:[^a-z]|$)`);
    const crossMonthPattern = new RegExp(
        `(?:^|[^0-9])${startDay}-de-${startMonth}(?:-de-\\d{4})?-${endDay}-de-${endMonth}(?:[^a-z]|$)`
    );

    for (const rawPath of candidates) {
        let decoded = rawPath;
        try {
            decoded = decodeURIComponent(rawPath);
        } catch {
            // mantém rawPath
        }
        const norm = stripAccents(decoded);
        const matches = startMonth === endMonth
            ? sameMonthPattern.test(norm)
            : crossMonthPattern.test(norm);
        if (matches) {
            return `https://www.jw.org${rawPath}`;
        }
    }

    return null;
}

/** Extrai o bloco <article> da página do jw.org para evitar ruído de navegação/rodapé no parser. */
export function extractJwOrgArticleHtml(fullHtml: string): string {
    const match = fullHtml.match(/<article[^>]*>[\s\S]*?<\/article>/i);
    return match ? match[0] : fullHtml;
}

async function fetchFromJwOrgFallback(yearNum: number, weekNum: number): Promise<{ html: string; articleUrl: string } | null> {
    const { start, end } = isoWeekToDateRange(yearNum, weekNum);
    const bimesterSlugs = getJwOrgBimesterSlugs(start, end);

    for (const slug of bimesterSlugs) {
        const indexUrl = `${JW_ORG_MWB_BASE}/${slug}/`;
        const indexRes = await fetch(indexUrl, { headers: FETCH_HEADERS });
        if (!indexRes.ok) continue;

        const indexHtml = await indexRes.text();
        const weekUrl = findJwOrgWeekUrl(indexHtml, slug, start, end);
        if (!weekUrl) continue;

        const articleRes = await fetch(weekUrl, { headers: FETCH_HEADERS });
        if (!articleRes.ok) continue;

        const fullHtml = await articleRes.text();
        const articleHtml = extractJwOrgArticleHtml(fullHtml);
        if (!hasMeetingWorkbookSections(articleHtml)) continue;

        return { html: articleHtml, articleUrl: weekUrl };
    }

    return null;
}

export default async function handler(request: Request) {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
    };

    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
        const url = new URL(request.url);
        const year = url.searchParams.get('year');
        const week = url.searchParams.get('week');

        if (!year || !week) {
            return new Response(
                JSON.stringify({ error: 'Parâmetros year e week são obrigatórios' }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        // Validar inputs para evitar SSRF
        const yearNum = parseInt(year);
        const weekNum = parseInt(week);
        if (isNaN(yearNum) || isNaN(weekNum) || yearNum < 2020 || yearNum > 2040 || weekNum < 1 || weekNum > 53) {
            return new Response(
                JSON.stringify({ error: 'Parâmetros inválidos' }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        // 1. Tenta primeiro o WOL (wol.jw.org), exigindo docId de Apostila RVM (20xxxxxxx)
        const meetingsUrl = `${WOL_BASE}/meetings/r5/lp-t/${yearNum}/${weekNum}`;
        const meetingsRes = await fetch(meetingsUrl, { headers: FETCH_HEADERS });

        if (meetingsRes.ok) {
            const meetingsHtml = await meetingsRes.text();
            const wolPath = extractWolWorkbookPath(meetingsHtml);
            if (wolPath) {
                const articleUrl = `https://wol.jw.org${wolPath}`;
                const articleRes = await fetch(articleUrl, { headers: FETCH_HEADERS });
                if (articleRes.ok) {
                    const articleHtml = await articleRes.text();
                    if (hasMeetingWorkbookSections(articleHtml)) {
                        return new Response(
                            JSON.stringify({ success: true, html: articleHtml, articleUrl, source: 'wol.jw.org' }),
                            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                        );
                    }
                }
            }
        }

        // 2. Fallback automático para jw.org principal (cobre janelas ainda não publicadas no WOL, ex.: virada de ano)
        const fallback = await fetchFromJwOrgFallback(yearNum, weekNum);
        if (fallback) {
            return new Response(
                JSON.stringify({ success: true, html: fallback.html, articleUrl: fallback.articleUrl, source: 'jw.org' }),
                { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        return new Response(
            JSON.stringify({ error: `Apostila da reunião ainda não publicada para ${yearNum}/W${weekNum} (nem no WOL nem no jw.org)` }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );

    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Erro desconhecido';
        await reportApiException('/api/fetch-workbook', err, { stage: 'wol-fetch' });
        return new Response(
            JSON.stringify({ error: message }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
}
