import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

import { extractWeekHeader, normalizeToWeekStart, parseWorkbookHtml } from './jwOrgService';
import {
    extractJwOrgArticleHtml,
    extractWolWorkbookPath,
    findJwOrgWeekUrl,
    getJwOrgBimesterSlugs,
    hasMeetingWorkbookSections,
    isoWeekToDateRange,
} from '../../api/fetch-workbook';

test('normalizeToWeekStart normalizes any weekday to the Monday of that ISO week', () => {
    const normalized = normalizeToWeekStart(new Date('2026-08-13T09:30:00'));

    assert.equal(normalized.toISOString().slice(0, 10), '2026-08-10');
});

test('extractWeekHeader prefers the real week heading and ignores noisy song-like text', () => {
    const dom = new JSDOM(`
        <!doctype html>
        <html>
        <body>
            <h1>11-17 DE AGOSTO</h1>
            <h3>11-12 Cântico</h3>
            <h3>Cântico 101 e oração</h3>
        </body>
        </html>
    `);

    const result = extractWeekHeader(dom.window.document, new Date('2026-08-11T12:00:00'));

    assert.equal(result.weekDisplay, '11-17 de Agosto');
    assert.equal(result.weekId, '2026-08-10');
});

test('extractWeekHeader falls back to the normalized week range when no valid heading exists', () => {
    const dom = new JSDOM(`
        <!doctype html>
        <html>
        <body>
            <h3>Cântico 21 e oração</h3>
            <p>Comentários iniciais</p>
        </body>
        </html>
    `);

    const result = extractWeekHeader(dom.window.document, new Date('2026-09-03T12:00:00'));

    assert.equal(result.weekDisplay, '31 de Agosto-6 de Setembro');
    assert.equal(result.weekId, '2026-08-31');
});

test('extractWolWorkbookPath aceita docId de Apostila RVM (20xxxxxxx) e rejeita Sentinela (7 dígitos)', () => {
    const wolWithWorkbook = `
        <a href="/pt/wol/d/r5/lp-t/202026409">Apostila</a>
        <a href="/pt/wol/d/r5/lp-t/2026605">Sentinela</a>
    `;
    assert.equal(extractWolWorkbookPath(wolWithWorkbook), '/pt/wol/d/r5/lp-t/202026409');

    const wolWatchtowerOnly = `
        <a href="/pt/wol/d/r5/lp-t/2026642">Sentinela de Estudo</a>
    `;
    assert.equal(extractWolWorkbookPath(wolWatchtowerOnly), null);
});

test('fallback jw.org resolve semana ISO 2027/1 e semanas de virada de mês/ano corretamente', () => {
    const { start, end } = isoWeekToDateRange(2027, 1);
    assert.equal(start.toISOString().slice(0, 10), '2027-01-04');
    assert.equal(end.toISOString().slice(0, 10), '2027-01-10');
    assert.deepEqual(getJwOrgBimesterSlugs(start, end), ['janeiro-fevereiro-2027-mwb']);

    const indexHtml = `
        <a href="/pt/biblioteca/jw-apostila-do-mes/janeiro-fevereiro-2027-mwb/Programa%C3%A7%C3%A3o-da-Reuni%C3%A3o-Vida-e-Minist%C3%A9rio-para-4-10-de-janeiro-de-2027/">4-10</a>
        <a href="/pt/biblioteca/jw-apostila-do-mes/janeiro-fevereiro-2027-mwb/Programa%C3%A7%C3%A3o-da-Reuni%C3%A3o-Vida-e-Minist%C3%A9rio-para-11-17-de-janeiro-de-2027/">11-17</a>
    `;
    assert.equal(
        findJwOrgWeekUrl(indexHtml, 'janeiro-fevereiro-2027-mwb', start, end),
        'https://www.jw.org/pt/biblioteca/jw-apostila-do-mes/janeiro-fevereiro-2027-mwb/Programa%C3%A7%C3%A3o-da-Reuni%C3%A3o-Vida-e-Minist%C3%A9rio-para-4-10-de-janeiro-de-2027/'
    );

    const crossYear = isoWeekToDateRange(2026, 53);
    assert.equal(crossYear.start.toISOString().slice(0, 10), '2026-12-28');
    assert.equal(crossYear.end.toISOString().slice(0, 10), '2027-01-03');
    assert.deepEqual(getJwOrgBimesterSlugs(crossYear.start, crossYear.end), [
        'novembro-dezembro-2026-mwb',
        'janeiro-fevereiro-2027-mwb',
    ]);

    const crossHtml = `<a href="/pt/biblioteca/jw-apostila-do-mes/novembro-dezembro-2026-mwb/Programa%C3%A7%C3%A3o-para-28-de-dezembro-de-2026-3-de-janeiro-de-2027/">Virada</a>`;
    assert.ok(findJwOrgWeekUrl(crossHtml, 'novembro-dezembro-2026-mwb', crossYear.start, crossYear.end));
});

test('parseWorkbookHtml recusa HTML sem partes (ex.: Sentinela) e nunca cria batch fantasma de 8 linhas vazias', () => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>');
    const origDOMParser = globalThis.DOMParser;
    (globalThis as Record<string, unknown>).DOMParser = dom.window.DOMParser;

    try {
        const watchtowerHtml = `
            <article>
                <h1>Para agradar a Jeová, continue treinando sua consciência</h1>
                <p>Cântico 36</p>
                <h2>SUA CONSCIÊNCIA PODE PROTEGER VOCÊ</h2>
                <p>Cântico 159</p>
            </article>
        `;
        assert.equal(hasMeetingWorkbookSections(watchtowerHtml), false);

        const parsed = parseWorkbookHtml(watchtowerHtml, new Date('2027-01-04T12:00:00'));
        assert.equal(parsed.success, false);
        assert.equal(parsed.totalParts, 0);
        assert.equal(parsed.parts.length, 0);
    } finally {
        (globalThis as Record<string, unknown>).DOMParser = origDOMParser;
    }
});

test('parseWorkbookHtml extrai corretamente <article> do jw.org (Jan/2027) com cânticos, seções e partes', () => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>');
    const origDOMParser = globalThis.DOMParser;
    (globalThis as Record<string, unknown>).DOMParser = dom.window.DOMParser;

    try {
        const fullPage = `
            <html><body>
                <header><h2>Testemunhas de Jeová</h2><p>Cântico 999</p></header>
                <article>
                    <h1>4-10 de janeiro</h1>
                    <h2>EZEQUIEL 11-12</h2>
                    <h3>Cântico 83 e oração | Comentários iniciais (1 min)</h3>
                    <h2>TESOUROS DA PALAVRA DE DEUS</h2>
                    <h3>1. “Talvez eles deem atenção”</h3>
                    <p>(10 min) Jeová disse para Ezequiel profetizar.</p>
                    <h3>2. Joias espirituais</h3>
                    <p>(10 min) Eze. 12:24</p>
                    <h3>3. Leitura da Bíblia</h3>
                    <p>(4 min) Eze. 11:1-13</p>
                    <h2>FAÇA SEU MELHOR NO MINISTÉRIO</h2>
                    <h3>4. Cultivando o interesse</h3>
                    <p>(4 min) DE CASA EM CASA.</p>
                    <h3>5. Cultivando o interesse</h3>
                    <p>(4 min) TESTEMUNHO INFORMAL.</p>
                    <h3>6. O que você diria?</h3>
                    <p>(3 min) Tema de defesa.</p>
                    <h2>NOSSA VIDA CRISTÃ</h2>
                    <h3>Cântico 2</h3>
                    <h3>7. Necessidades locais</h3>
                    <p>(15 min)</p>
                    <h3>8. Estudo bíblico de congregação</h3>
                    <p>(30 min) lfb lição 10</p>
                    <h3>Comentários finais (3 min) | Cântico 164 e oração</h3>
                </article>
                <footer><h1>Selecione seu idioma</h1></footer>
            </body></html>
        `;
        const articleHtml = extractJwOrgArticleHtml(fullPage);
        assert.equal(hasMeetingWorkbookSections(articleHtml), true);
        assert.doesNotMatch(articleHtml, /Cântico 999/);

        const parsed = parseWorkbookHtml(articleHtml, new Date('2027-01-04T12:00:00'));
        assert.equal(parsed.success, true);
        assert.equal(parsed.weekId, '2027-01-04');
        assert.equal(parsed.weekDisplay, '4-10 de Janeiro');
        assert.ok(parsed.parts.every(p => p.weekId === '2027-01-04'), 'nenhuma parte pode ter weekId vazio');
        assert.ok(parsed.parts.some(p => p.tipoParte === 'Cântico Inicial' && p.tituloParte?.includes('83')));
        assert.ok(parsed.parts.some(p => p.tipoParte === 'Cântico do Meio' && p.tituloParte?.includes('2')));
        assert.ok(parsed.parts.some(p => p.tipoParte === 'Cântico Final' && p.tituloParte?.includes('164')));
        assert.ok(parsed.parts.some(p => p.tipoParte === 'O que você diria?' && p.modalidade === 'Discurso de Ensino'));
        assert.ok(parsed.parts.some(p => p.tipoParte === 'Dirigente EBC'));
        assert.ok(parsed.parts.some(p => p.tipoParte === 'Leitor EBC'));
    } finally {
        (globalThis as Record<string, unknown>).DOMParser = origDOMParser;
    }
});