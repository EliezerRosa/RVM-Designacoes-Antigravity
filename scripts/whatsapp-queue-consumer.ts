import { createClient as sdkCreateClient } from '@supabase/supabase-js';
import { wrapClient, internalHeaders, serverKey } from '../supabase/functions/_shared/credentials';
const createClient = wrapClient(sdkCreateClient);
import { zapiOrchestrator } from '../src/services/zapiOrchestrator';
import { shouldTriggerUpcomingSummaryAfterReminder } from '../src/services/publisherUpcomingAssignmentsService';
import { currentSummaryPublisher } from '../supabase/functions/_shared/operationalMessaging';
import {
  captureBotException,
  flushBotSentry,
  initBotSentry,
  maskPhone,
} from './lib/sentryNode.mjs';

initBotSentry('whatsapp-queue-consumer');

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseKey = serverKey(name => process.env[name]) || '';

if (!supabaseUrl || !supabaseKey) {
  console.error("ERRO: VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: false }
});

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendWhatsApp(phone: string, message: string, options?: any) {
  const payload = { phone, message, ...options };
  const res = await fetch(`${supabaseUrl}/functions/v1/send-whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...internalHeaders(supabaseKey, name => process.env[name])
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const errorText = await res.text();
    console.error(`Erro na API de envio Z-API para ${maskPhone(phone)}: ${errorText}`);
    return { success: false, errorText };
  }
  const data = await res.json();
  return { success: data.success, messageId: data.messageId };
}

async function logToCanonical(partId: string, dispatchType: string, phone: string, status: string, messageId?: string, publisherId?: string) {
  const payload: any = {
    part_id: partId,
    dispatch_type: dispatchType,
    recipient_phone: phone,
    status: status
  };
  if (messageId) payload.message_id = messageId;
  if (publisherId) payload.publisher_id = publisherId;
  
  const { error } = await supabase.from('zapi_dispatch_log').insert(payload);
  if (error) {
    console.error(`Falha ao registrar no log canônico (part_id: ${partId}):`, error);
  }
}

async function main() {
  console.log("Iniciando Consumidor Headless da Fila do WhatsApp...");
  let processedCount = 0;
  let failedCount = 0;
  let summaryFailedCount = 0;
  
  while (true) {
    // 1. Busca o próximo item pendente (FIFO)
    const { data: queueItems, error: fetchErr } = await supabase
      .from('whatsapp_queue')
      .select('*')
      .eq('status', 'PENDING')
      .order('created_at', { ascending: true })
      .limit(1);

    if (fetchErr) {
      console.error("Erro ao buscar fila:", fetchErr);
      failedCount++;
      break;
    }

    if (!queueItems || queueItems.length === 0) {
      console.log("Fila vazia. Todos os itens processados.");
      break;
    }

    const item = queueItems[0];
    console.log(`Processando item [${item.id}] - Tipo: ${item.type}`);

    try {
      const { phone, message, options, partId } = item.payload;

      if (!phone || !message) {
        throw new Error("Payload inválido. 'phone' e 'message' são obrigatórios.");
      }

      // 2. Dispara a mensagem
      const result = await sendWhatsApp(phone, message, options);

      // 3. Log Canônico (se aplicável)
      const shouldLogToCanonical = ['COBRANCA_72H', 'LEMBRETE_D9', 'LEMBRETE_D7', 'LEMBRETE_D2', 'LEMBRETE_D1', 'REPARO_ZAPI', 'ALERTA_GHOSTING'].includes(item.type);
      
      if (shouldLogToCanonical && partId) {
         await logToCanonical(partId, item.type, phone, result.success ? 'SUCCESS' : 'ERROR', result.messageId, item.payload?.publisherId ? String(item.payload.publisherId) : undefined);
      }

      // 3.1. Resumo Desacoplado de Próximas Designações pós-lembrete (D-9, D-7, D-2, D-1, 72h / cobrança)
      const shouldSendUpcomingSummary = shouldTriggerUpcomingSummaryAfterReminder(
        item.type,
        Boolean(item.payload?.isLackOfConfirmation)
      );

      if (result.success && shouldSendUpcomingSummary) {
        try {
          await sleep(2000);
          const cleanPartId = String(partId || '').replace(/-(titular|ajudante)$/i, '');
          if (!cleanPartId) throw new Error('Resumo sem designação vinculada.');
          const { data: partRow, error: partError } = await supabase
            .from('workbook_parts').select('resolved_publisher_id').eq('id', cleanPartId).maybeSingle();
          const targetPublisherId = partError ? null : currentSummaryPublisher(item.payload?.publisherId, partRow?.resolved_publisher_id);
          if (!targetPublisherId) throw new Error('Designado atual não corresponde à mensagem da fila; resumo bloqueado.');
          const summaryResult = await zapiOrchestrator.dispatchUpcomingAssignmentsSummary(targetPublisherId, phone, {expectedPartId: cleanPartId});
          if (!summaryResult.success) {
            summaryFailedCount++;
            console.warn('Resumo separado não confirmado; lembrete principal continua processado.');
          }
        } catch (sumErr) {
          summaryFailedCount++;
          console.warn('Resumo separado bloqueado ou inconclusivo; lembrete principal continua processado.');
          captureBotException(sumErr, { stage: 'upcoming-summary', itemId: item.id });
        }
      }

      // 4. Atualiza o status na fila
      const newStatus = result.success ? 'PROCESSED' : 'ERROR';
      const errorMessage = result.success ? null : (result.errorText || "Falha desconhecida no envio");

      await supabase
        .from('whatsapp_queue')
        .update({ 
          status: newStatus, 
          processed_at: new Date().toISOString(),
          error_message: errorMessage
        })
        .eq('id', item.id);

      if (result.success) {
        processedCount++;
        console.log(`✅ Sucesso. Esperando 3 segundos (anti-spam)...`);
      } else {
        failedCount++;
        console.error(`❌ Falha no envio para o item [${item.id}]. Esperando 3 segundos...`);
      }

      // 5. Delay orgânico (Anti-Spam)
      await sleep(3000);

    } catch (err: any) {
      failedCount++;
      console.error(`Exceção ao processar o item [${item.id}]:`, err);
      captureBotException(err, { itemId: item.id, itemType: item.type });
      await supabase
        .from('whatsapp_queue')
        .update({ 
          status: 'ERROR', 
          processed_at: new Date().toISOString(),
          error_message: String(err)
        })
        .eq('id', item.id);
    }
  }

  if (failedCount || summaryFailedCount) {
    console.error(`[whatsapp-queue-consumer] primary failures=${failedCount}; secondary summary failures=${summaryFailedCount}; never replay successful reminders.`);
    process.exitCode = 1;
  }
  console.log(`Consumo finalizado. Total de itens processados com sucesso: ${processedCount}`);
}

main()
  .catch(async (err) => {
    console.error('Erro fatal no consumidor da fila WhatsApp:', err);
    captureBotException(err, { stage: 'fatal' });
    await flushBotSentry();
    process.exit(1);
  })
  .finally(async () => {
    await flushBotSentry();
  });
