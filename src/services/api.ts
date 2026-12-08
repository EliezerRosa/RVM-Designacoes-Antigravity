import { supabase } from '../lib/supabase';
import type { Publisher } from '../types';
import { getAvailabilityAuthor, availabilityChanged } from './availabilityAuthor';
import { getProfileAuthor, profileChanged } from './profileAuthor';

// ============================================================================
// Helper: sync cônjuge bidirecional (sem recursão)
// Chamado após upsert do publicador principal, direto no supabase (sem this.updatePublisher).
// ============================================================================
async function syncSpouseBackLink(
    publisherId: string,
    oldSpouseId: string | undefined,
    newSpouseId: string | undefined,
): Promise<void> {
    // 1) Limpar back-link do cônjuge anterior (se existia e mudou)
    if (oldSpouseId && oldSpouseId !== newSpouseId) {
        const { data: row } = await supabase.from('publishers').select('data').eq('id', oldSpouseId).maybeSingle();
        if (row?.data) {
            const old = row.data as Publisher;
            if (old.spouseId === publisherId) {
                const updated = { ...old, spouseId: undefined };
                await supabase.from('publishers').upsert({ id: oldSpouseId, data: updated }, { onConflict: 'id' });
                console.log(`[API] Spouse back-link cleared on publisher ${oldSpouseId}`);
            }
        }
    }
    // 2) Estabelecer back-link no novo cônjuge
    if (newSpouseId) {
        const { data: row } = await supabase.from('publishers').select('data').eq('id', newSpouseId).maybeSingle();
        if (row?.data) {
            const spouse = row.data as Publisher;
            if (spouse.spouseId !== publisherId) {
                const updated = { ...spouse, spouseId: publisherId };
                await supabase.from('publishers').upsert({ id: newSpouseId, data: updated }, { onConflict: 'id' });
                console.log(`[API] Spouse back-link set on publisher ${newSpouseId} → ${publisherId}`);
            }
        }
    }
}

// ============================================================================
// API Service - Full Supabase Persistence
// ============================================================================

export const api = {
    isReadOnly(): boolean {
        return false;
    },

    // ===== PUBLISHERS =====
    async loadPublishers(): Promise<Publisher[]> {
        const { data, error } = await supabase
            .from('publishers')
            .select('id, data')
            .order('id');

        if (error) {
            console.error('Error loading publishers:', error);
            throw error;
        }

        return (data || []).map(row => row.data as Publisher);
    },

    async savePublishers(publishers: Publisher[]): Promise<void> {
        // Get IDs that should remain
        const keepIds = new Set(publishers.map(p => p.id));

        // Get all existing IDs from the database
        const { data: existingRows, error: fetchError } = await supabase
            .from('publishers')
            .select('id');

        if (fetchError) {
            console.error('Error fetching existing publishers:', fetchError);
            throw fetchError;
        }

        // Find IDs to delete (exist in DB but not in the new array)
        const idsToDelete = (existingRows || [])
            .map(row => row.id)
            .filter(id => !keepIds.has(id));

        // Delete removed publishers
        if (idsToDelete.length > 0) {
            console.log(`[SYNC] Deleting ${idsToDelete.length} publishers from DB`);
            const { error: deleteError } = await supabase
                .from('publishers')
                .delete()
                .in('id', idsToDelete);

            if (deleteError) {
                console.error('Error deleting removed publishers:', deleteError);
                throw deleteError;
            }
        }

        // Upsert remaining publishers
        if (publishers.length > 0) {
            const rows = publishers.map(p => ({ id: p.id, data: p }));
            const { error: upsertError } = await supabase
                .from('publishers')
                .upsert(rows, { onConflict: 'id' });

            if (upsertError) {
                console.error('Error saving publishers:', upsertError);
                throw upsertError;
            }
        }

        console.log(`[SYNC] Saved ${publishers.length} publishers, deleted ${idsToDelete.length}`);
    },

    async deletePublisher(id: string): Promise<void> {
        console.log(`[API] Deleting publisher ${id}`);
        const { error } = await supabase.from('publishers').delete().eq('id', id);
        if (error) {
            console.error('Error deleting publisher:', error);
            throw error;
        }
        console.log(`[API] Publisher ${id} deleted successfully`);
    },

    async createPublisher(publisher: Publisher): Promise<Publisher> {
        console.log(`[API] Creating publisher: ${publisher.name}`);
        const row = { id: publisher.id, data: publisher };
        const { error } = await supabase
            .from('publishers')
            .insert(row);

        if (error) {
            console.error('Error creating publisher:', error);
            throw error;
        }
        console.log(`[API] Publisher ${publisher.name} created with id ${publisher.id}`);

        // Sync cônjuge: se novo publicador já tem spouseId, apontar o cônjuge de volta
        if (publisher.spouseId) {
            await syncSpouseBackLink(publisher.id, undefined, publisher.spouseId);
        }

        return publisher;
    },

    async updatePublisher(publisher: Publisher): Promise<Publisher> {
        console.log(`[API] Updating publisher: ${publisher.name}`);

        // 1) Snapshot prévio para detectar mudança de availability, perfil e renomeação.
        const { data: prevRow } = await supabase
            .from('publishers')
            .select('data')
            .eq('id', publisher.id)
            .maybeSingle();
        const prev = (prevRow?.data as Publisher | undefined) ?? null;
        const availChanged = availabilityChanged(prev?.availability, publisher.availability);
        const profChanged = profileChanged(prev, publisher);

        const prevName = String(prev?.name || '').trim();
        const nextName = String(publisher.name || '').trim();
        const nameChanged = Boolean(prevName && nextName && prevName !== nextName);

        // 1.5) Preserva nome anterior em `aliases` ao renomear pelo RVM (espelhando o comportamento aditivo)
        let publisherToPersist = publisher;
        if (nameChanged) {
            const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
            const existingAliases = Array.isArray(publisher.aliases) ? publisher.aliases.map(String).filter(Boolean) : [];
            const alreadyInAliases = existingAliases.some(a => norm(a) === norm(prevName));
            const suffix = String(publisher.canonicalProfile?.nameSuffix || '').trim();
            const truncatedNoSuffix = [publisher.canonicalProfile?.firstName, publisher.canonicalProfile?.lastName].filter(Boolean).join(' ').trim();
            const isTruncatedSuffixCollision = Boolean(suffix && truncatedNoSuffix && norm(prevName) === norm(truncatedNoSuffix));
            if (!alreadyInAliases && !isTruncatedSuffixCollision && norm(prevName) !== norm(nextName)) {
                publisherToPersist = {
                    ...publisher,
                    aliases: [...existingAliases, prevName],
                };
            }
        }

        // 2) Upsert padrão dos demais campos.
        const row = { id: publisherToPersist.id, data: publisherToPersist };
        const { error } = await supabase
            .from('publishers')
            .upsert(row, { onConflict: 'id' });
        if (error) {
            console.error('Error updating publisher:', error);
            throw error;
        }

        // 2.5) Medida 2: propagação controlada do novo nome exclusivamente em partes futuras não concluídas
        //      (is_chairman_derived = false; derivadas do Presidente são sincronizadas pelo trigger SQL).
        if (nameChanged) {
            try {
                await this.propagatePublisherNameToFutureParts(publisherToPersist.id, nextName);
            } catch (e) {
                console.warn('[API] propagatePublisherNameToFutureParts falhou (não bloqueante):', e);
            }
        }

        // 3) Sync cônjuge bidirecional: se spouseId mudou, atualizar o(s) cônjuge(s) no BD.
        const prevSpouseId = prev?.spouseId;
        if (prevSpouseId !== publisherToPersist.spouseId) {
            await syncSpouseBackLink(publisherToPersist.id, prevSpouseId, publisherToPersist.spouseId);
        }

        // 4) Se availability mudou, registra via RPC (history + meta + notif + flags).
        if (availChanged) {
            try {
                await this.recordAvailabilityChange(publisherToPersist.id, publisherToPersist.availability);
            } catch (e) {
                // Não bloqueia o save: log apenas. Usuário será alertado pelo realtime
                // se a RPC tiver êxito posterior; aqui é último recurso.
                console.warn('[API] recordAvailabilityChange falhou:', e);
            }
        }

        // 4) Se perfil estrutural mudou (privilégios, gênero, restrições, etc.),
        //    registra via RPC dedicada (history + notification para banner admin)
        //    e audita partes futuras elegíveis com simetria total (C.1/C.2).
        if (profChanged) {
            try {
                await this.recordPublisherProfileChange(publisherToPersist.id, prev, publisherToPersist);
            } catch (e) {
                console.warn('[API] recordPublisherProfileChange falhou:', e);
            }
            void import('./publisherEligibilityAuditService')
                .then(({ hasEligibilityAffectingPublisherDiff, auditAndFlagIneligiblePartsForPublisher }) => {
                    if (!hasEligibilityAffectingPublisherDiff(prev, publisherToPersist)) return;
                    const authorLabel = getProfileAuthor().authorLabel || 'Operador RVM';
                    return auditAndFlagIneligiblePartsForPublisher(publisherToPersist, {
                        authorLabel,
                        changedAtIso: new Date().toISOString(),
                    });
                })
                .catch(e => {
                    console.warn('[API] auditAndFlagIneligiblePartsForPublisher falhou (não bloqueante):', e);
                });
        }

        console.log(`[API] Publisher ${publisherToPersist.name} updated (avail=${availChanged}, profile=${profChanged}, nameChanged=${nameChanged})`);
        return publisherToPersist;
    },

    /**
     * Medida 2: Propaga o nome atualizado de um publicador exclusivamente para partes
     * futuras (ou da semana em curso) não concluídas e não derivadas do Presidente.
     * Nunca altera histórico passado/concluído nem linhas já com o nome atual.
     */
    async propagatePublisherNameToFutureParts(
        publisherId: string,
        newName: string,
        referenceDate: Date = new Date()
    ): Promise<{ updated: number; partIds: string[] }> {
        const trimmedName = String(newName || '').trim();
        if (!publisherId || !trimmedName) return { updated: 0, partIds: [] };

        const d = new Date(referenceDate);
        const dow = d.getDay();
        const diffToMonday = dow === 0 ? -6 : 1 - dow;
        d.setDate(d.getDate() + diffToMonday);
        const weekMondayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        const { data: rows, error } = await supabase
            .from('workbook_parts')
            .select('id, status, is_chairman_derived, resolved_publisher_name')
            .eq('resolved_publisher_id', publisherId)
            .gte('week_id', weekMondayIso);

        if (error || !rows || rows.length === 0) return { updated: 0, partIds: [] };

        const targetIds = rows
            .filter(r => {
                const row = r as {
                    id: string;
                    status?: string | null;
                    is_chairman_derived?: boolean | null;
                    resolved_publisher_name?: string | null;
                };
                if (row.is_chairman_derived) return false;
                const st = String(row.status || '').toUpperCase().trim();
                if (st === 'CONCLUIDA' || st === 'CANCELADA' || st === 'COMPLETED' || st === 'CANCELLED') return false;
                return String(row.resolved_publisher_name || '') !== trimmedName;
            })
            .map(r => String(r.id));

        if (targetIds.length === 0) return { updated: 0, partIds: [] };

        const { error: updErr } = await supabase
            .from('workbook_parts')
            .update({ resolved_publisher_name: trimmedName })
            .in('id', targetIds);

        if (updErr) {
            console.warn('[API] Erro ao propagar nome em partes futuras:', updErr);
            return { updated: 0, partIds: [] };
        }

        return { updated: targetIds.length, partIds: targetIds };
    },

    /**
     * Registra mudança de perfil de publicador via RPC SECURITY DEFINER.
     * Usa o author atual do `profileAuthor` singleton (admin / portal token).
     */
    async recordPublisherProfileChange(
        publisherId: string,
        prev: Publisher | null,
        next: Publisher,
    ): Promise<{ success: boolean; severity?: string; changedFields?: string[]; error?: string }> {
        const author = getProfileAuthor();
        const ua = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 300) : null;
        const { data, error } = await supabase.rpc('record_publisher_profile_change', {
            p_publisher_id: publisherId,
            p_prev_data: (prev as unknown) ?? {},
            p_new_data: (next as unknown) ?? {},
            p_source: author.source,
            p_author_label: author.authorLabel,
            p_author_id: author.authorId ?? null,
            p_token: author.token ?? null,
            p_ip: null,
            p_ua: ua,
        });
        if (error) {
            console.error('[API] recordPublisherProfileChange RPC error:', error);
            return { success: false, error: error.message };
        }
        const result = (data ?? {}) as { success?: boolean; severity?: string; changedFields?: string[]; error?: string };
        return {
            success: !!result.success,
            severity: result.severity,
            changedFields: result.changedFields,
            error: result.error,
        };
    },

    /**
     * Registra mudança de availability via RPC SECURITY DEFINER.
     * Usa o author atual do `availabilityAuthor` singleton (admin/agente).
     * Detecta conflitos com workbook_parts atuais/futuros e cria notificação.
     */
    async recordAvailabilityChange(
        publisherId: string,
        newAvailability: Publisher['availability'] | undefined | null,
    ): Promise<{ success: boolean; affectedPartCount?: number; severity?: string; error?: string }> {
        const author = getAvailabilityAuthor();
        const { data, error } = await supabase.rpc('record_availability_change', {
            p_publisher_id: publisherId,
            p_new_availability: newAvailability ?? {},
            p_source: author.source,
            p_author_label: author.authorLabel,
            p_author_id: author.authorId ?? null,
        });
        if (error) {
            console.error('[API] recordAvailabilityChange RPC error:', error);
            return { success: false, error: error.message };
        }
        const result = (data ?? {}) as { success?: boolean; affectedPartCount?: number; severity?: string; error?: string };
        return {
            success: !!result.success,
            affectedPartCount: result.affectedPartCount,
            severity: result.severity,
            error: result.error,
        };
    },

    /**
     * Submit availability changes from the public portal using a token-based RPC.
     * Bypasses RLS via SECURITY DEFINER function in Supabase, which validates the
     * token against app_settings.availability_tokens before writing to publishers.
     */
    async submitPublisherAvailability(
        token: string,
        availability: Publisher['availability']
    ): Promise<{ success: boolean; error?: string; publisherId?: string; affectedPartCount?: number }> {
        const ua = typeof navigator !== 'undefined' ? navigator.userAgent : null;
        const { data, error } = await supabase.rpc('submit_publisher_availability', {
            p_token: token,
            p_availability: availability ?? {},
            p_user_agent: ua,
            p_ip_hint: null,
        });

        if (error) {
            console.error('[API] submitPublisherAvailability RPC error:', error);
            return { success: false, error: error.message };
        }

        const result = (data ?? {}) as { success?: boolean; error?: string; publisherId?: string; affectedPartCount?: number };
        if (!result.success) {
            console.warn('[API] submitPublisherAvailability rejected:', result.error);
        }
        return {
            success: !!result.success,
            error: result.error,
            publisherId: result.publisherId,
            affectedPartCount: result.affectedPartCount,
        };
    },

    /**
     * Loads a single publisher fresh from DB by id (no cache). Used by the
     * availability portal to confirm persistence after save and to always show
     * the most recent server state on link open.
     */
    async loadPublisherById(publisherId: string): Promise<Publisher | null> {
        const { data, error } = await supabase
            .from('publishers')
            .select('id, data')
            .eq('id', publisherId)
            .maybeSingle();

        if (error) {
            console.error('[API] loadPublisherById error:', error);
            return null;
        }
        return (data?.data as Publisher) ?? null;
    },

    // ===== REALTIME SUBSCRIPTIONS =====
    subscribeToPublishers(onUpdate: (publishers: Publisher[]) => void): () => void {
        console.log('[REALTIME] Subscribing to publishers changes...');

        // Debounce de 300ms para agrupar mudanças simultâneas sem descartar eventos
        let debounceTimer: ReturnType<typeof setTimeout> | null = null;

        const channel = supabase
            .channel('publishers-changes')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'publishers' },
                async () => {
                    if (debounceTimer) clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(async () => {
                        try {
                            console.log('[REALTIME] Publishers changed, reloading...');
                            const publishers = await this.loadPublishers();
                            onUpdate(publishers);
                        } catch (err) {
                            console.warn('[REALTIME] Failed to reload publishers:', err);
                        }
                    }, 300);
                }
            )
            .subscribe();

        return () => {
            console.log('[REALTIME] Unsubscribing from publishers...');
            if (debounceTimer) clearTimeout(debounceTimer);
            supabase.removeChannel(channel);
        };
    },

    // ===== APP SETTINGS (Key-Value Store) =====
    async getSetting<T>(key: string, defaultValue: T): Promise<T> {
        const { data, error } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', key)
            .maybeSingle();

        if (error || !data) {
            return defaultValue;
        }

        return data.value as T;
    },

    async setSetting<T>(key: string, value: T): Promise<void> {
        const { error } = await supabase
            .from('app_settings')
            .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });

        if (error) throw error;
    },

    /**
     * Loads workbook parts assigned to a specific publisher from today onwards.
     * Used by the availability portal to detect impediments before saving.
     */
    async loadFutureWorkbookParts(publisherName: string, todayDate: string): Promise<import('../types').WorkbookPart[]> {
        const { data, error } = await supabase
            .from('workbook_parts')
            .select('id, week_id, date, tipo_parte, part_title, modalidade, section, funcao, resolved_publisher_name, raw_publisher_name, status, seq, is_manual_override')
            .gte('date', todayDate)
            .ilike('resolved_publisher_name', publisherName)
            .not('status', 'in', '(CONCLUIDA,CANCELADA)');

        if (error) {
            console.error('[API] loadFutureWorkbookParts error:', error);
            return [];
        }

        return (data || []).map(row => ({
            id: row.id,
            weekId: row.week_id,
            date: row.date,
            tipoParte: row.tipo_parte,
            partTitle: row.part_title,
            modalidade: row.modalidade,
            section: row.section,
            funcao: row.funcao,
            resolvedPublisherName: row.resolved_publisher_name,
            rawPublisherName: row.raw_publisher_name,
            status: row.status,
            seq: row.seq,
            isManualOverride: row.is_manual_override,
        })) as unknown as import('../types').WorkbookPart[];
    },
};

