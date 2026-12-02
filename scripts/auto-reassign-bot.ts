import './node-shims.cjs';
import puppeteer from 'puppeteer';
import { supabase } from '../src/lib/supabase';
import { replacementOrchestratorService } from '../src/services/replacementOrchestratorService';
import {
  captureBotException,
  flushBotSentry,
  initBotSentry,
} from './lib/sentryNode.mjs';

initBotSentry('auto-reassign-bot');

const partId = process.argv[2];
if (!partId) {
    console.error("ERRO: partId não fornecido.");
    process.exit(1);
}

const printSecret = process.env.VITE_PRINT_SECRET;
const baseUrl = process.env.APP_BASE_URL || 'https://rvm-designacoes-antigravity.vercel.app';

if (!printSecret) {
    console.error("ERRO: VITE_PRINT_SECRET não configurado no ambiente.");
    process.exit(1);
}

async function run() {
    console.log(`[AutoReassignBot] Iniciando orquestração unificada para a parte: ${partId}`);

    // 1. Carregar Publishers e WorkbookParts do Banco
    const { data: pubsData, error: pubErr } = await supabase.from('publishers').select('*');
    if (pubErr || !pubsData) throw new Error("Erro ao carregar publicadores");
    
    // Convert publishers json to interface
    const publishers = pubsData.map(p => ({
        id: p.id,
        ...p.data
    }));

    const { data: partsData, error: partsErr } = await supabase.from('workbook_parts').select('*');
    if (partsErr || !partsData) throw new Error("Erro ao carregar partes");

    // Convert db snake_case to camelCase mapping for the engine
    const { mapDbToWorkbookPart } = await import('../src/services/workbookService');
    const workbookParts = partsData.map(mapDbToWorkbookPart);

    // 2. Prover a função que injeta a foto S-89 via Puppeteer
    const s89PuppeteerProvider = async (part: any) => {
        console.log(`[AutoReassignBot] (s89Provider) Abrindo navegador Headless para capturar o PNG do S-89...`);
        const browser = await puppeteer.launch({
            headless: true,
            args: [
                '--no-sandbox', 
                '--disable-setuid-sandbox', 
                '--disable-dev-shm-usage',
                '--window-size=1000,1000'
            ],
            defaultViewport: {
                width: 900,
                height: 900,
                deviceScaleFactor: 2
            }
        });

        try {
            const page = await browser.newPage();
            const pageErrors: string[] = [];
            page.on('pageerror', err => pageErrors.push(`pageerror: ${err.message}`));
            page.on('console', msg => {
                if (msg.type() === 'error') pageErrors.push(`console.error: ${msg.text()}`);
            });

            const url = `${baseUrl}/?portal=s89-print&partId=${part.id}&token=${printSecret}`;
            console.log(`[AutoReassignBot] (s89Provider) Navegando para: ${baseUrl}/?portal=s89-print&partId=${part.id}&token=***`);
            
            await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
            try {
                await page.waitForSelector('#s89-card-canvas', { timeout: 20000 });
            } catch (waitErr: any) {
                const bodyText = await page.evaluate(() => document.body?.innerText?.trim().slice(0, 300) || '').catch(() => '');
                const diag = [bodyText ? `pageText="${bodyText}"` : '', pageErrors.length > 0 ? `errors=[${pageErrors.slice(0, 3).join('; ')}]` : ''].filter(Boolean).join(' | ');
                throw new Error(`Falha ao renderizar #s89-card-canvas (${waitErr?.message || waitErr})${diag ? ` — ${diag}` : ''}`);
            }
            
            const imgSrc = await page.$eval('#s89-card-canvas', el => el.getAttribute('src'));
            if (!imgSrc || !imgSrc.includes('base64,')) {
                throw new Error("Elemento s89-card-canvas não gerou o base64 esperado.");
            }
            
            console.log(`[AutoReassignBot] (s89Provider) Imagem S-89 capturada com sucesso!`);
            return imgSrc.split(',')[1];
        } finally {
            await browser.close();
        }
    };

    // 2.5 Prover a função que injeta a foto S-140 via Puppeteer (Para os Quadros)
    const s140PuppeteerProvider = async (weekId: string) => {
        console.log(`[AutoReassignBot] (s140Provider) Abrindo navegador Headless para capturar o PNG do S-140...`);
        const browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--window-size=1200,1200'],
            defaultViewport: { width: 1200, height: 1200, deviceScaleFactor: 2 }
        });

        try {
            const page = await browser.newPage();
            // Assumindo que a porta de impressão unificada do S-140 será `portal=s140-print` no front-end
            const url = `${baseUrl}/?portal=s140-print&weekId=${weekId}&token=${printSecret}`;
            console.log(`[AutoReassignBot] (s140Provider) Navegando para: ${baseUrl}/?portal=s140-print&weekId=${weekId}&token=[REDACTED]`);
            
            await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
            await page.waitForSelector('#s140-unified-canvas', { timeout: 20000 });
            
            const imgSrc = await page.$eval('#s140-unified-canvas', el => el.getAttribute('src'));
            if (!imgSrc || !imgSrc.includes('base64,')) {
                throw new Error("Elemento s140-unified-canvas não gerou o base64 esperado.");
            }
            
            console.log(`[AutoReassignBot] (s140Provider) Imagem S-140 capturada com sucesso!`);
            return imgSrc.split(',')[1];
        } catch (err) {
            console.error(`[AutoReassignBot] (s140Provider) Erro ao capturar S-140:`, err);
            captureBotException(err, { stage: 's140Provider', weekId });
            return null;
        } finally {
            await browser.close();
        }
    };

    // 3. Executar Orquestrador Universal
    console.log(`[AutoReassignBot] Delegando execução ao ReplacementOrchestratorService...`);
    const result = await replacementOrchestratorService.executeAutoReassignment(
        partId,
        publishers as any,
        workbookParts,
        s89PuppeteerProvider,
        s140PuppeteerProvider
    );
    
    if (!result.success) {
        console.warn(`[AutoReassignBot] O Orquestrador reportou falha (e já acionou o fallback humano). Motivo: ${result.reason}`);
        await flushBotSentry();
        process.exit(0);
    }

    console.log(`[AutoReassignBot] Processo finalizado com sucesso. Substituição orquestrada perfeitamente.`);
    await flushBotSentry();
    process.exit(0); // Garante encerramento imediato!
}

run().catch(async (err) => {
    console.error("[AutoReassignBot] Falha fatal:", err);
    captureBotException(err, { stage: 'fatal', partId });
    await flushBotSentry();
    process.exit(1);
});
