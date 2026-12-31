import { createClient as sdkCreateClient } from '@supabase/supabase-js';
import { wrapClient, internalHeaders, serverKey } from '../supabase/functions/_shared/credentials';
const createClient = wrapClient(sdkCreateClient);
import puppeteer from 'puppeteer';
import { openLocalPrint } from './lib/localPrintBrowser';
import { mapDbToWorkbookPart } from '../src/services/workbookService';
import {
  CONGREGATION_MEETING_SCHEDULE_KEY,
  S89_MEETING_DAY_SETTING_KEY,
  resolveMidweekMeetingInfo,
  type CongregationMeetingScheduleConfig,
} from '../src/services/meetingScheduleService';
import { isStatusPdfAuthorizedRecipient } from '../src/core/dispatch/assignmentDispatchClassifier';
import {
  captureBotException,
  flushBotSentry,
  initBotSentry,
  maskPhone,
} from './lib/sentryNode.mjs';

initBotSentry('status-pdf-bot');

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = serverKey(name => process.env[name]);
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("Variáveis VITE_SUPABASE_URL e VITE_SUPABASE_SERVICE_ROLE_KEY são obrigatórias.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const DEBOUNCE_MINUTES = 2; // Tempo de debounce (esperar 2 min após a última alteração antes de gerar o PDF)

async function getRecipientsPhones(): Promise<string[]> {
  const { data, error } = await supabase.from('publishers').select('data');
  if (error || !data) {
    console.error("Erro ao buscar publicadores:", error);
    return [];
  }

  // Destinatários estritos do Pacote Status PDF:
  // SRVM, Ajudante SRVM, Ajudante SRVM Lembretes e Admin.
  // Exclui explicitamente Responsável pelo Quadro de Anúncios (recebe apenas S-140) e grupos.
  const phones = new Set<string>();
  data.forEach((p: any) => {
    if (p.data && p.data.isServing !== false && p.data.active !== false) {
      const perms = p.data.role === 'admin' ? ['admin'] : null;
      if (isStatusPdfAuthorizedRecipient(p.data.funcao, perms)) {
        const phone = p.data.phone || p.data.contact_phone;
        if (phone && !phone.includes('@g.us') && !phone.includes('-group')) {
          const digits = String(phone).replace(/\D/g, '');
          if (digits.length >= 10) {
            phones.add(digits);
          }
        }
      }
    }
  });

  return Array.from(phones);
}

async function sendPdf(phone: string, pdfBuffer: Buffer, caption: string, versionTag: string) {
  const base64Pdf = pdfBuffer.toString('base64');
  
  try {
    const { data, error } = await supabase.functions.invoke('send-whatsapp', {
      headers: internalHeaders(SUPABASE_KEY || '', name => process.env[name]),
      body: {
        action: 'send-document',
        phone,
        document: base64Pdf,
        extension: 'pdf',
        fileName: `${versionTag}_Status_Designacoes.pdf`,
        caption
      }
    });

    if (error) {
      console.error(`Erro ao enviar para ${maskPhone(phone)}:`, error);
      const { error: logErr } = await supabase.from('zapi_dispatch_log').insert({
          dispatch_type: 'STATUS_BOARD',
          recipient_phone: phone,
          status: 'ERROR: ' + error.message
      });
      if (logErr) console.error(`Falha gravíssima ao logar erro no BD:`, logErr);
    } else {
      console.log(`Enviado com sucesso para ${maskPhone(phone)} (messageId=${data?.messageId || 'n/a'}).`);
      const { error: logErr } = await supabase.from('zapi_dispatch_log').insert({
          dispatch_type: 'STATUS_BOARD',
          recipient_phone: phone,
          status: 'SUCCESS',
          message_id: data?.messageId
      });
      if (logErr) console.error(`Falha gravíssima ao logar SUCESSO no BD:`, logErr);
    }
  } catch (err: any) {
    console.error(`Exceção ao enviar para ${maskPhone(phone)}:`, err);
    captureBotException(err, { stage: 'sendPdf', versionTag });
    const { error: logErr } = await supabase.from('zapi_dispatch_log').insert({
        dispatch_type: 'STATUS_BOARD',
        recipient_phone: phone,
        status: 'ERROR: ' + String(err)
    });
    if (logErr) console.error(`Falha gravíssima ao logar EXCEÇÃO no BD:`, logErr);
  }
}

async function main() {
  console.log("Iniciando Status PDF Bot...");
  const now = new Date();
  
  // 1. Carregar configuração canônica de reunião (exceção → rodízio anual → vigente → fallback) e Semanas Publicadas
  const { data: schedRows } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', [S89_MEETING_DAY_SETTING_KEY, CONGREGATION_MEETING_SCHEDULE_KEY]);
  const meetingDays = ((schedRows || []).find(r => r.key === S89_MEETING_DAY_SETTING_KEY)?.value as Record<string, number>) || {};
  const meetingSchedule = ((schedRows || []).find(r => r.key === CONGREGATION_MEETING_SCHEDULE_KEY)?.value as CongregationMeetingScheduleConfig) || null;

  function calculateMeetingDate(wId: string): Date | null {
      const resolved = resolveMidweekMeetingInfo(wId, meetingDays, meetingSchedule);
      if (!resolved) return null;
      const [y, m, d] = resolved.isoDate.split('-').map(Number);
      const meetingDate = new Date(y, m - 1, d, 23, 59, 59, 999);
      return meetingDate;
  }

  const { data: wpData } = await supabase.from('app_settings').select('value').eq('key', 'week_published').maybeSingle();
  const publishedMap = (wpData?.value as Record<string, string>) || {};
  
  // As semanas que são OFICIAIS e ATIVAS (Data >= hoje)
  const publishedWeekIds = Object.keys(publishedMap).filter(wId => {
    const md = calculateMeetingDate(wId);
    return md && md >= now;
  });
  publishedWeekIds.sort();

  // 2. Buscar fila
  const { data: queue, error } = await supabase
    .from('status_pdf_queue')
    .select('*')
    .eq('processed', false)
    .order('status_changed_at', { ascending: false });

  if (error) {
    console.error("Erro ao ler status_pdf_queue:", error);
    process.exit(1);
  }

  if (!queue || queue.length === 0) {
    console.log("Nenhum item na fila.");
    process.exit(0);
  }

  // Agrupar por week_id e pegar a última alteração
  const weekMap = new Map<string, { id: string; status_changed_at: string; ids: string[] }>();
  
  queue.forEach(item => {
    const existing = weekMap.get(item.week_id);
    if (!existing) {
      weekMap.set(item.week_id, { id: item.id, status_changed_at: item.status_changed_at, ids: [item.id] });
    } else {
      existing.ids.push(item.id);
      // Fica com a data mais recente
      if (new Date(item.status_changed_at) > new Date(existing.status_changed_at)) {
        existing.status_changed_at = item.status_changed_at;
      }
    }
  });

  const weeksToProcess: string[] = [];
  const processedIds: string[] = [];

  for (const [weekId, info] of weekMap.entries()) {
    const lastChange = new Date(info.status_changed_at);
    const diffMin = (now.getTime() - lastChange.getTime()) / 60000;
    
    // Sempre processamos para limpar a fila
    processedIds.push(...info.ids);

    if (diffMin < DEBOUNCE_MINUTES) {
      console.log(`Semana ${weekId} ignorada por debounce (alterada há ${diffMin.toFixed(1)} min).`);
      // Devolve para a fila removendo dos processados
      for (const id of info.ids) {
          const idx = processedIds.indexOf(id);
          if (idx > -1) processedIds.splice(idx, 1);
      }
      continue;
    }

    // === FILTRO RESTRITO ===
    // Só prosseguimos se a semana ESTIVER PUBLICADA e ATIVA (mesma regra do S-140)
    if (!publishedWeekIds.includes(weekId)) {
        console.log(`Semana ${weekId} ignorada pois NÃO está publicada (ou já passou).`);
        continue;
    }

    weeksToProcess.push(weekId);
  }

  if (weeksToProcess.length === 0) {
    console.log("Nenhuma semana válida/pública pronta para processar após debounce e filtros.");
    // Limpar fila silenciosamente das semanas que foram ignoradas (ex: rascunhos ou passadas)
    if (processedIds.length > 0) {
      await supabase.from('status_pdf_queue').update({ processed: true }).in('id', processedIds);
      console.log(`Fila limpa (${processedIds.length} eventos de rascunho/passado removidos).`);
    }
    process.exit(0);
  }

  const recipients = await getRecipientsPhones();
  if (recipients.length === 0) {
    console.error("Nenhum destinatário encontrado com as funções necessárias.");
    process.exit(1);
  }

  console.log(`Destinatários encontrados: ${recipients.length} (${recipients.map(maskPhone).join(', ')})`);

  // Iniciar puppeteer
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'],
  });

  try {
  // === MODIFICAÇÃO: AGRUPAMENTO DE SEMANAS E TEXTO RICO ===

  // 1. Busca quais partes foram alteradas nas últimas 24h (para colocar no texto)
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: recentParts } = await supabase
    .from('workbook_parts')
    .select('week_id, titulo_parte, descricao_parte, tipo_parte, funcao, status, status_changed_at, resolved_publisher_id, is_substitution, substituted_publisher_name')
    .in('week_id', weeksToProcess)
    .gte('status_changed_at', twentyFourHoursAgo)
    .order('status_changed_at', { ascending: false });

  const { data: publishersData } = await supabase
    .from('publishers')
    .select('id, name');
  const pubMap = new Map(publishersData?.map(p => [p.id, p.name]) || []);

  const formatDatePTBR = (wId: string) => wId.split('-').reverse().join('/');

  let newWeeksText = '';
  let updatesText = '';

  if (recentParts && recentParts.length > 0) {
    const partsByWeek = recentParts.reduce((acc: any, p: any) => {
      if (!acc[p.week_id]) acc[p.week_id] = [];
      acc[p.week_id].push(p);
      return acc;
    }, {});

    const weeksWithAdjustments = Object.keys(partsByWeek);
    const weeksWithoutAdjustments = weeksToProcess.filter(w => !weeksWithAdjustments.includes(w));

    if (weeksWithoutAdjustments.length > 0) {
       newWeeksText = `\n\n✅ *Semanas confirmadas (sem alterações):* ` + weeksWithoutAdjustments.map(w => `• Semana de ${formatDatePTBR(w)}`).join('; ');
    }

    updatesText = '\n\n🔄 *Ajustes de Designação Realizados:*';
    for (const [wId, pts] of Object.entries(partsByWeek)) {
      updatesText += `\n      • Semana de ${formatDatePTBR(wId)}:`;
      const uniquePts = Array.from(new Set(pts.map((p: any) => {
          const pubName = pubMap.get(p.resolved_publisher_id) || 'A Designar';
          const partName = p.tipo_parte || p.titulo_parte;
          const roleLabel = p.funcao === 'Ajudante' ? '(Ajudante)' : '';
          const roleDisplay = roleLabel ? ` ${roleLabel}` : '';
          
          if (p.is_substitution && p.substituted_publisher_name) {
              return `            ${partName}${roleDisplay}: ${p.substituted_publisher_name} ➡️ ${pubName}`;
          } else {
              return `            ${partName}${roleDisplay}: ➡️ ${pubName}`;
          }
      })));
      updatesText += '\n' + uniquePts.join('\n');
    }
  } else {
      newWeeksText = `\n\n✅ *Semanas confirmadas (sem alterações):* ` + weeksToProcess.map(w => `• Semana de ${formatDatePTBR(w)}`).join('; ');
  }

  // A lista publishedWeekIds já foi calculada no início do script.
  // Ela contém estritamente as semanas publicadas e não vencidas.

  const combinedWeeks = publishedWeekIds.join(',');
  const versionHash = Math.random().toString(36).substring(2, 6).toUpperCase();
  const dataHoraStr = now.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  
  // Tag com hash para o nome do arquivo (evita cache do WhatsApp)
  const versionTag = `[VERSÃO DE ATUALIZAÇÃO ${dataHoraStr} #${versionHash}]`;
  
  const periodStart = publishedWeekIds.length > 0 ? formatDatePTBR(publishedWeekIds[0]) : '';
  const periodEnd = publishedWeekIds.length > 0 ? formatDatePTBR(publishedWeekIds[publishedWeekIds.length - 1]) : '';
  
  const richCaption = `📦 *PACOTE DE STATUS RVM* — 🏛️ Congregação Parque Jacaraípe\n\n` +
    `🚨 *VERSÃO GERENCIAL DO PACOTE*\n` +
    `⏱️ *Emitido em:* ${dataHoraStr}\n` +
    `📅 *Semanas Inclusas:* ${periodStart} até ${periodEnd}` +
    `${newWeeksText}${updatesText}\n\n` +
    `Segue anexo o Quadro de Status unificado em *PDF*.\n` +
    `📌 *Ação Recomendada:* Abra o PDF e clique no número de telefone para chamar o publicador pendente no WhatsApp.`;

  console.log(`Gerando PDF ÚNICO para as semanas: ${combinedWeeks}...`);
  const page = await browser.newPage();
  const {data: printRows,error: printErr} = await supabase.from('workbook_parts').select('*').in('week_id',publishedWeekIds)
    .in('status',['DESIGNADA','PROPOSTA','REJEITADA','VAGA','CONCLUIDA']).order('week_id',{ascending:true}).order('seq',{ascending:true});
  if (printErr || !printRows) throw new Error('Status print data lookup failed');
  const printParts=printRows.map(mapDbToWorkbookPart);
  const ids=[...new Set(printParts.map(p=>p.resolvedPublisherId).filter(Boolean))];
  const {data: printPubs,error: printPubErr}=ids.length ? await supabase.from('publishers').select('id,data').in('id',ids) : {data:[],error:null};
  if (printPubErr) throw new Error('Status print publisher lookup failed');
  const closePrint=await openLocalPrint(page,{kind:'status-pdf-print',target:combinedWeeks,parts:printParts,publishers:(printPubs || []).map(p=>({id:p.id,name:p.data?.name || '',phone:p.data?.phone || p.data?.contact_phone || ''}))});
  try {
    await page.waitForSelector('#status-pdf-root',{timeout:10000});

  // Ajustar viewport e estilos para melhor impressão
  await page.addStyleTag({
    content: `
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      #s89-loading { display: none !important; }
    `
  });

  const pdfBuffer = await page.pdf({
    format: 'A4',
    printBackground: true,
    margin: { top: '20px', bottom: '20px', left: '20px', right: '20px' }
  });

  console.log(`PDF gerado (${pdfBuffer.length} bytes). Enviando via Z-API...`);

  for (const phone of recipients) {
    await sendPdf(phone, Buffer.from(pdfBuffer), richCaption, versionTag);
  }

  } finally { await page.close(); await closePrint(); }

    // Marcar como processado
    if (processedIds.length > 0) {
      const { error: updErr } = await supabase
        .from('status_pdf_queue')
        .update({ processed: true })
        .in('id', processedIds);

      if (updErr) {
        console.error("Erro ao marcar fila como processada:", updErr);
      } else {
        console.log(`${processedIds.length} itens marcados como processados.`);
      }
    }

  } finally {
    await browser.close();
  }
}

main()
  .then(async () => {
    await flushBotSentry();
  })
  .catch(async (err) => {
    console.error("Erro fatal no bot:", err);
    captureBotException(err, { stage: 'fatal' });
    await flushBotSentry();
    process.exit(1);
  });
