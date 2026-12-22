import React, { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { api } from '../services/api';
import { mapDbToWorkbookPart } from '../services/workbookService';
import { generationService } from '../services/generationService';
import { publishWeek, getPublishedWeeks } from '../services/weekPublishService';
import type { WorkbookPart, Publisher } from '../types';
import { zapiOrchestrator } from '../services/zapiOrchestrator';
import { importWorkbookFromJwOrg } from '../services/jwOrgService';

const addDays = (date: Date, days: number): Date => {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
};

interface LeadershipRecipient {
    name: string;
    phone: string;
    role: string;
}

/**
 * Invariante de Comunicação:
 * Apenas Admin + SRVM + Ajudantes do SRVM recebem avisos e relatórios de D-30 e D-21.
 * Exclusão estrita de CCA, Secretário, SS ou grupos gerais.
 */
function resolveRvmLeadershipRecipients(publishers: Publisher[]): LeadershipRecipient[] {
    const recipients: LeadershipRecipient[] = [];
    const seenPhones = new Set<string>();

    const addRecipient = (name: string, rawPhone: string | undefined | null, role: string) => {
        if (!rawPhone) return;
        const cleaned = rawPhone.replace(/\D/g, '');
        if (cleaned.length >= 10 && !seenPhones.has(cleaned)) {
            seenPhones.add(cleaned);
            recipients.push({ name, phone: cleaned, role });
        }
    };

    const publisherPhone = (publisher: Publisher) => publisher.phone ||
        ('contact_phone' in publisher && typeof publisher.contact_phone === 'string' ? publisher.contact_phone : undefined);

    // 1. SRVM (Superintendente da Reunião Vida e Ministério - Edmardo Queiroz)
    const srvm = publishers.find(p => p.funcao === 'Superintendente da Reunião Vida e Ministério');
    if (srvm) {
        addRecipient(srvm.name, publisherPhone(srvm), 'SRVM');
    }

    // 2. Ajudantes do SRVM (todos os ajudantes cadastrados do SRVM)
    const ajdList = publishers.filter(p => {
        const f = p.funcao || '';
        return f.toLowerCase().includes('ajudante') && f.includes('Superintendente da Reunião Vida e Ministério');
    });
    for (const ajd of ajdList) {
        addRecipient(ajd.name, publisherPhone(ajd), 'Ajudante SRVM');
    }

    // 3. Admin técnico do sistema (resolvido dinamicamente via cadastro ou variável de ambiente — sem telefone literal no código público)
    const adminEnvPhone = (import.meta.env as Record<string, string | undefined>).VITE_ADMIN_ALERT_PHONE;
    if (adminEnvPhone) {
        addRecipient('Admin de Sistema', adminEnvPhone, 'Admin de Sistema');
    }

    return recipients;
}

interface AutomationWorkerProps {
    token: string | null;
}

export const AutomationWorker: React.FC<AutomationWorkerProps> = ({ token }) => {
    const [log, setLog] = useState<string[]>([]);
    const [done, setDone] = useState(false);
    const hasRun = useRef(false);

    const appendLog = (msg: string) => {
        console.log(`[AutomationWorker] ${msg}`);
        setLog(prev => [...prev, `${new Date().toISOString()} - ${msg}`]);
    };

    useEffect(() => {
        if (hasRun.current) return;
        hasRun.current = true;

        const runAutomations = async () => {
            appendLog(`Iniciando worker headless de automação RVM (Token: ${token ? `${token.substring(0, 10)}...` : 'NENHUM'})...`);

            // 1. Validação de Token de Automação via RPC Supabase
            let isAuthorized = false;
            if (token) {
                try {
                    const { data: validRpc, error: rpcErr } = await supabase.rpc('verify_automation_bot_token', {
                        p_token: token,
                    });
                    if (!rpcErr && validRpc === true) {
                        isAuthorized = true;
                    } else if (rpcErr) {
                        appendLog(`⚠️ RPC error ao validar token: ${rpcErr.message}`);
                    }
                } catch (err: any) {
                    appendLog(`⚠️ Exceção ao validar token: ${err.message}`);
                }
            }

            // Fallback para variável de ambiente se configurada
            const expectedEnvToken = import.meta.env.VITE_BOT_TOKEN;
            if (!isAuthorized && expectedEnvToken && token === expectedEnvToken) {
                isAuthorized = true;
            }

            if (!isAuthorized) {
                appendLog(`❌ Token inválido ou não autorizado (${token ? token.substring(0, 10) : 'null'}). Abortando execução do bot.`);
                setDone(true);
                return;
            }

            appendLog('✅ Token autorizado com sucesso.');

            // --- AUTO-IMPORT MENSAL (D-60) ---
            const failedAutoImportDetails: Array<{ weekId: string; error: string }> = [];
            try {
                appendLog('Verificando pendências de importação mensal...');
                const { data: importFlag } = await supabase
                    .from('app_settings')
                    .select('value')
                    .eq('key', 'pending_auto_import')
                    .maybeSingle();

                if (importFlag && Array.isArray(importFlag.value?.weeks) && importFlag.value.weeks.length > 0) {
                    appendLog(`[Auto-Import] Detectadas ${importFlag.value.weeks.length} semanas pendentes. Iniciando extração do jw.org...`);
                    
                    let successCount = 0;
                    const failedWeeks: string[] = [];
                    for (const weekId of importFlag.value.weeks) {
                        try {
                            const [y, m, d] = weekId.split('-').map(Number);
                            const result = await importWorkbookFromJwOrg(new Date(y, m - 1, d));
                            if (result.success) {
                                successCount++;
                            } else {
                                failedWeeks.push(weekId);
                                failedAutoImportDetails.push({ weekId, error: result.error || result.message || 'Falha desconhecida' });
                            }
                            appendLog(`[Auto-Import] Semana ${weekId}: ${result.success ? `Sucesso (${result.totalParts} partes)` : `Falha - ${result.message}`}`);
                        } catch (err: any) {
                            failedWeeks.push(weekId);
                            failedAutoImportDetails.push({ weekId, error: err?.message || String(err) });
                            appendLog(`[Auto-Import] Exceção pontual na semana ${weekId}: ${err.message}`);
                        }
                    }
                    
                    if (failedWeeks.length === 0) {
                        await supabase.from('app_settings').delete().eq('key', 'pending_auto_import');
                        appendLog(`[Auto-Import] Concluído. ${successCount} semanas importadas com sucesso.`);
                    } else {
                        await supabase.from('app_settings').upsert({
                            key: 'pending_auto_import',
                            value: {
                                ...importFlag.value,
                                weeks: failedWeeks,
                                last_retry_at: new Date().toISOString(),
                                last_errors: failedAutoImportDetails.slice(0, 6),
                            },
                        }, { onConflict: 'key' });
                        appendLog(`[Auto-Import] Parcial/Falha: ${successCount} sucesso(s), ${failedWeeks.length} mantida(s) para retry automático (${failedWeeks.join(', ')}).`);
                    }
                }
            } catch (globalErr: any) {
                appendLog(`[Auto-Import] Erro isolado na rotina de importação: ${globalErr.message}. Continuando para as demais automações...`);
            }
            // ---------------------------------

            try {
                const today = new Date();
                const todayStr = today.toISOString().split('T')[0];
                const maxSearchDateStr = addDays(today, 45).toISOString().split('T')[0];

                appendLog('Carregando publicadores ativos...');
                const allPubs = await api.loadPublishers();
                const publishers = (allPubs || []).filter(p => p.isServing !== false && (!('active' in p) || p.active !== false));

                // Resolução dos destinatários restritos (Admin + SRVM + Ajd SRVM)
                const leadershipRecipients = resolveRvmLeadershipRecipients(publishers);
                appendLog(`Destinatários de liderança RVM identificados: ${leadershipRecipients.map(r => `${r.role}: ${r.name}`).join(', ')}`);

                if (failedAutoImportDetails.length > 0) {
                    const failLines = failedAutoImportDetails.map(f => `• ${f.weekId}: ${f.error.slice(0, 140)}`).join('\n');
                    const failMsg = `⚠️ *Robô RVM — Pendência na Auto-Importação da Apostila*\n\n` +
                        `Algumas semanas ainda não puderam ser importadas e foram mantidas na fila para nova tentativa automática amanhã:\n\n${failLines}`;
                    for (const recipient of leadershipRecipients) {
                        try {
                            await zapiOrchestrator.sendTextDirect(recipient.phone, failMsg);
                        } catch (alertErr: unknown) {
                            const errMsg = alertErr instanceof Error ? alertErr.message : String(alertErr);
                            appendLog(`⚠️ Falha ao alertar ${recipient.name} sobre auto-import: ${errMsg}`);
                        }
                    }
                }

                // Carrega mapa de semanas publicadas
                const publishedWeeksMap = await getPublishedWeeks();

                appendLog(`Buscando partes futuras entre ${todayStr} e ${maxSearchDateStr}...`);
                const { data: rawParts, error: partsErr } = await supabase
                    .from('workbook_parts')
                    .select('*')
                    .gte('date', todayStr)
                    .lte('date', maxSearchDateStr)
                    .order('date');

                if (partsErr) throw partsErr;

                const upcomingParts: WorkbookPart[] = (rawParts || []).map(mapDbToWorkbookPart);

                // Agrupa partes por semana
                const weeksMap = new Map<string, WorkbookPart[]>();
                upcomingParts.forEach(p => {
                    const ws = weeksMap.get(p.weekId) || [];
                    ws.push(p);
                    weeksMap.set(p.weekId, ws);
                });

                appendLog(`Total de ${weeksMap.size} semanas futuras encontradas.`);

                for (const [weekId, parts] of weeksMap.entries()) {
                    if (!parts || parts.length === 0) continue;

                    const weekParts = parts.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
                    const baseDateStr = weekParts[0]?.date || weekId;
                    const [y, m, d] = baseDateStr.split('-').map(Number);
                    // Fix Bug B3: UTC-3 Canonical Midnight diff
                    const nowBRT = new Date(Date.now() - 3 * 60 * 60 * 1000);
                    const utcToday = Date.UTC(nowBRT.getUTCFullYear(), nowBRT.getUTCMonth(), nowBRT.getUTCDate());
                    const utcTarget = Date.UTC(y, m - 1, d);
                    const diffDays = Math.round((utcTarget - utcToday) / (1000 * 60 * 60 * 24));
                    const weekDisplay = `${d.toString().padStart(2, '0')}/${m.toString().padStart(2, '0')}/${y}`;

                    appendLog(`Analisando semana ${weekId} (${weekDisplay}) — Distância: ${diffDays} dias.`);

                    // ── D-30: GERAÇÃO ANTECIPADA (Janela: entre 22 e 35 dias à frente) ──────────
                    if (diffDays >= 22 && diffDays <= 35) {
                        const assignableParts = weekParts.filter(p => p.tipoParte !== 'Cântico');
                        const emptyParts = assignableParts.filter(p => !p.resolvedPublisherId);
                        const isEmpty = assignableParts.length > 0 && (emptyParts.length / assignableParts.length) >= 0.5;

                        if (isEmpty) {
                            // Verifica se já rodou geração para esta semana hoje
                            const { data: alreadyRan } = await supabase
                                .from('automation_bot_log')
                                .select('id')
                                .eq('week_id', weekId)
                                .eq('action_type', 'D-30_GENERATION')
                                .eq('status', 'SUCCESS')
                                .gte('created_at', todayStr)
                                .maybeSingle();

                            if (alreadyRan) {
                                appendLog(`Semana ${weekId} já foi gerada hoje (D-30). Ignorando.`);
                            } else {
                                appendLog(`🚀 Executando Geração Antecipada (D-30) para semana ${weekId}...`);
                                try {
                                    const { data: logEntry } = await supabase.from('automation_bot_log').insert({
                                        week_id: weekId,
                                        action_type: 'D-30_GENERATION',
                                        status: 'RUNNING',
                                        details: { reason: 'auto batch D-30' },
                                    }).select('id').maybeSingle();

                                    const genRes = await generationService.generateDesignations(weekParts, publishers, {
                                        isDryRun: false,
                                    });

                                    if (logEntry?.id) {
                                        await supabase.from('automation_bot_log')
                                            .update({ status: 'SUCCESS', details: genRes })
                                            .eq('id', logEntry.id);
                                    }

                                    appendLog(`✅ Geração D-30 concluída para ${weekId}: ${genRes.partsGenerated} atribuídas.`);

                                    // Notifica EXCLUSIVAMENTE Admin + SRVM + Ajd SRVM
                                    const msgD30 = `🤖 *Robô RVM — Geração Antecipada (D-30)*\n` +
                                        `As designações da semana *${weekDisplay}* foram pré-geradas em rascunho com sucesso!\n\n` +
                                        `📅 *Reunião*: ${weekDisplay}\n` +
                                        `👥 *Partes preenchidas*: ${genRes.partsGenerated}\n` +
                                        `⏳ *Status*: *PROPOSTA* (Em revisão pastoral)\n\n` +
                                        `As designações permanecerão em rascunho até *D-21* (~${diffDays - 21} dias para revisão). ` +
                                        `Acesse o sistema para conferir eventuais ajustes antes da emissão dos cartões S-89.`;

                                    for (const rec of leadershipRecipients) {
                                        try {
                                            const sendRes = await zapiOrchestrator.sendTextDirect(rec.phone, msgD30);
                                            await zapiOrchestrator.logDispatch(null, 'AUTOMACAO_D30', rec.phone, sendRes.success ? 'SUCCESS' : 'ERROR: ' + sendRes.error, sendRes.messageId);
                                        } catch (sendErr) {
                                            console.warn(`[AutomationWorker] Falha ao enviar zap para ${rec.role}:`, sendErr);
                                        }
                                    }
                                } catch (genErr: any) {
                                    appendLog(`❌ Erro na geração D-30 (${weekId}): ${genErr.message}`);
                                    await supabase.from('automation_bot_log')
                                        .insert({
                                            week_id: weekId,
                                            action_type: 'D-30_GENERATION',
                                            status: 'ERROR',
                                            details: { error: genErr.message }
                                        });
                                }
                            }
                        }
                    }

                    // ── D-21: PUBLICAÇÃO AUTOMÁTICA S-89 (Janela: <= 21 dias e >= 0) ───────────
                    // Também recupera semanas designadas pendentes (como a de 21/set em D-15)
                    if (diffDays <= 21 && diffDays >= 0) {
                        const isAlreadyPublished = Boolean(publishedWeeksMap[weekId]);
                        if (isAlreadyPublished) {
                            appendLog(`Semana ${weekId} já está publicada no sistema. Ignorando.`);
                            continue;
                        }

                        // Verifica se possui partes com publicador atribuído para publicar
                        const assignableParts = weekParts.filter(p => p.tipoParte !== 'Cântico');
                        const hasDesignations = assignableParts.some(p => Boolean(p.resolvedPublisherId || p.resolvedPublisherName));

                        if (!hasDesignations) {
                            appendLog(`⚠️ Semana ${weekId} está em D-21 mas não possui publicadores atribuídos. Publicação ignorada.`);
                            continue;
                        }

                        // Verifica se já rodou publicação hoje
                        const { data: alreadyPub } = await supabase
                            .from('automation_bot_log')
                            .select('id')
                            .eq('week_id', weekId)
                            .eq('action_type', 'D-21_PUBLICATION')
                            .eq('status', 'SUCCESS')
                            .gte('created_at', todayStr)
                            .maybeSingle();

                        if (alreadyPub) {
                            appendLog(`Semana ${weekId} já teve publicação executada com sucesso hoje.`);
                            continue;
                        }

                        appendLog(`🚀 Executando Publicação Automática S-89 (D-21) para semana ${weekId}...`);
                        try {
                            const { data: pubLogEntry } = await supabase.from('automation_bot_log').insert({
                                week_id: weekId,
                                action_type: 'D-21_PUBLICATION',
                                status: 'RUNNING',
                                details: { reason: `auto publish D-${diffDays}` },
                            }).select('id').maybeSingle();

                            const pubRes = await publishWeek(weekId, weekParts, publishers, { isAuto: true });

                            const finalStatus = pubRes.success ? 'SUCCESS' : 'PARTIAL';
                            if (pubLogEntry?.id) {
                                await supabase.from('automation_bot_log')
                                    .update({ status: finalStatus, details: pubRes })
                                    .eq('id', pubLogEntry.id);
                            }

                            appendLog(`✅ Publicação da semana ${weekId} concluída: ${pubRes.s89Sent} cartões enviados via Z-API.`);

                            // Notifica EXCLUSIVAMENTE Admin + SRVM + Ajd SRVM
                            const msgD21 = `🤖 *Robô RVM — Publicação Automática (D-21)*\n` +
                                `A semana *${weekDisplay}* atingiu a janela de 21 dias e os cartões S-89 foram despachados com sucesso via WhatsApp!\n\n` +
                                `📅 *Reunião*: ${weekDisplay}\n` +
                                `📤 *Cartões S-89 enviados*: ${pubRes.s89Sent}\n` +
                                `📋 *Status*: Semana Oficialmente Publicada no sistema.`;

                            for (const rec of leadershipRecipients) {
                                try {
                                    const sendRes = await zapiOrchestrator.sendTextDirect(rec.phone, msgD21);
                                    await zapiOrchestrator.logDispatch(null, 'AUTOMACAO_D21', rec.phone, sendRes.success ? 'SUCCESS' : 'ERROR: ' + sendRes.error, sendRes.messageId);
                                } catch (sendErr) {
                                    console.warn(`[AutomationWorker] Falha ao enviar zap para ${rec.role}:`, sendErr);
                                }
                            }

                            // PLUG-IN DESACOPLADO: Acionamento Automático do Fechamento de Lote S-140
                            try {
                                appendLog(`[Plugin S-140] Acionando pipeline automático do Pacote PDF para fechamento D-21...`);
                                const { s140PackageService } = await import('../services/s140PackageService');
                                await s140PackageService.dispatchPackageManual(publishers);
                                appendLog(`✅ [Plugin S-140] PDFs roteados com sucesso (Logs canônicos gerados internamente).`);
                            } catch (s140Err: any) {
                                appendLog(`⚠️ [Plugin S-140] Falha silenciosa no envio automático: ${s140Err.message}`);
                            }

                        } catch (pubErr: any) {
                            appendLog(`❌ Erro na publicação D-21 (${weekId}): ${pubErr.message}`);
                            await supabase.from('automation_bot_log')
                                .update({ status: 'ERROR', details: { error: pubErr.message } })
                                .eq('week_id', weekId)
                                .eq('action_type', 'D-21_PUBLICATION');
                        }
                    }
                }

                appendLog('🏁 Worker de automação finalizado com sucesso.');
            } catch (err: any) {
                appendLog(`💥 Erro fatal no worker de automação: ${err.message}`);
            } finally {
                setDone(true);
            }
        };

        runAutomations();
    }, [token]);

    return (
        <div style={{ padding: 24, fontFamily: 'monospace', background: '#0F172A', color: '#38BDF8', minHeight: '100vh' }}>
            <h1 id="worker-status" style={{ color: done ? '#4ADE80' : '#FBBF24', fontSize: 24 }}>
                {done ? 'FINISHED' : 'RUNNING'}
            </h1>
            <div style={{ background: '#020617', padding: 16, borderRadius: 8, border: '1px solid #1E293B', maxHeight: '80vh', overflow: 'auto' }}>
                {log.map((l, i) => <div key={i} style={{ marginBottom: 4 }}>{l}</div>)}
            </div>
        </div>
    );
};
