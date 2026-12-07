/**
 * AV / Mechanical Support Schedule Service
 *
 * Consulta a escala canônica de apoio mecânico (`public.schedule_slots`, domínios
 * `av_sound` e `attendants`, com fallback de compatibilidade para `app_settings`)
 * e classifica cada função pelo nível de absorção/continuidade durante a reunião:
 *   4 = Cabine contínua (Áudio, Vídeo, Transmissão/Zoom) — último a relaxar
 *   3 = Posto fixo externo (Indicador de Segurança / Portaria)
 *   2 = Posto contínuo interno (Indicador de Auditório)
 *   1 = Apoio intermitente / fácil cobertura (Microfone Volante, Palco) — primeiro a relaxar
 *   0 = Livre (sem designação mecânica na reunião)
 */
import { supabase } from '../lib/supabase';
import { normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';

export type MechanicalAbsorptionLevel = 0 | 1 | 2 | 3 | 4;

export interface AvAssignment {
    id: number | string;
    hg_id?: number;
    publisher_id?: string;
    publisher_name?: string;
    date: string; // YYYY-MM-DD (segunda-feira da semana ou data da reunião)
    type: string;
    label: string;
    slot: number;
    absorptionLevel?: MechanicalAbsorptionLevel;
}

interface AvScheduleCache {
    ts: number;
    assignments: AvAssignment[];
}

let _cache: AvScheduleCache | null = null;
const CACHE_TTL = 60000; // 60 segundos

const SUPPORT_TYPE_CODES = ['av_sound', 'attendants'];

/**
 * Classifica o nível de absorção/continuidade de uma função mecânica (0..4).
 */
export function getMechanicalAbsorptionLevel(type?: string | null, label?: string | null): MechanicalAbsorptionLevel {
    const raw = `${type || ''} ${label || ''}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    if (!raw.trim()) return 0;

    // Nível 4: Cabine contínua (Áudio / Vídeo / Transmissão / Zoom)
    if (
        /\b(audio_console|console|video|stream|zoom_attendant|zoom)\b/.test(raw) ||
        raw.includes('operador de audio') ||
        raw.includes('operador de som') ||
        raw.includes('audio / som') ||
        raw.includes('mesa de som') ||
        raw.includes('transmiss') ||
        raw.includes('video')
    ) {
        return 4;
    }

    // Nível 3: Posto fixo contínuo externo (Segurança / Portaria / Estacionamento)
    if (
        raw.includes('security_attendant') ||
        raw.includes('seguranca') ||
        raw.includes('portaria') ||
        raw.includes('estacionamento')
    ) {
        return 3;
    }

    // Nível 1: Intermitente / fácil cobertura (Microfones / Palco) — checar antes de 'attendant' genérico
    if (
        /\b(mics|mic_1|mic_2|mic|stage)\b/.test(raw) ||
        raw.includes('microfone') ||
        raw.includes('palco')
    ) {
        return 1;
    }

    // Nível 2: Posto contínuo interno (Indicador de Auditório)
    if (
        raw.includes('attendant') ||
        raw.includes('indicador') ||
        raw.includes('auditorio')
    ) {
        return 2;
    }

    // Qualquer outro apoio mecânico desconhecido recebe nível baixo (1) para não distorcer a RVM
    return 1;
}

export function getMechanicalAbsorptionDescription(level: MechanicalAbsorptionLevel): string {
    switch (level) {
        case 4:
            return 'Cabine contínua (Áudio/Vídeo)';
        case 3:
            return 'Posto fixo contínuo (Segurança)';
        case 2:
            return 'Posto contínuo interno (Indicador)';
        case 1:
            return 'Apoio intermitente (Microfone/Palco)';
        default:
            return 'Livre';
    }
}

/** Normaliza uma data YYYY-MM-DD de meio de semana (seg..sex) para a segunda-feira daquela semana. */
function toWeekMondayIso(dateStr: string): string | null {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    const dow = d.getUTCDay(); // 0=dom, 1=seg ... 6=sáb
    // Descarta escalas exclusivas de fim de semana (sábado/domingo)
    if (dow === 0 || dow === 6) return null;
    const diffToMonday = dow - 1;
    d.setUTCDate(d.getUTCDate() - diffToMonday);
    return d.toISOString().slice(0, 10);
}

function inferTypeFromTemplateLabel(typeCode: string, label: string): string {
    const norm = `${typeCode} ${label}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    if (norm.includes('zoom')) return 'zoom_attendant';
    if (norm.includes('video') || norm.includes('transmiss')) return 'video';
    if (norm.includes('audio') || norm.includes('som') || norm.includes('console')) return 'audio_console';
    if (norm.includes('seguranca') || norm.includes('portaria')) return 'security_attendant';
    if (norm.includes('microfone') || norm.includes('mic')) return 'mics';
    if (norm.includes('palco')) return 'stage';
    if (norm.includes('indicador') || typeCode === 'attendants') return 'attendant';
    return typeCode || 'support';
}

export function clearAvScheduleCache(): void {
    _cache = null;
}

export async function loadAvSchedule(forceRefresh = false): Promise<AvAssignment[]> {
    if (!forceRefresh && _cache && Date.now() - _cache.ts < CACHE_TTL) {
        return _cache.assignments;
    }

    // 1. Fonte canônica: public.schedule_slots (+ slot_templates)
    try {
        const since = new Date();
        since.setUTCDate(since.getUTCDate() - 45);
        const sinceIso = since.toISOString().slice(0, 10);

        const { data: slotRows, error: slotErr } = await supabase
            .from('schedule_slots')
            .select('id, slot_date, schedule_type_code, status, assignee_publisher_id, slot_templates(label)')
            .in('schedule_type_code', SUPPORT_TYPE_CODES)
            .gte('slot_date', sinceIso)
            .neq('status', 'cancelled');

        if (!slotErr && Array.isArray(slotRows) && slotRows.length > 0) {
            const assignments: AvAssignment[] = [];
            for (const row of slotRows) {
                const pubId = row.assignee_publisher_id ? String(row.assignee_publisher_id) : '';
                if (!pubId) continue;
                const weekMonday = toWeekMondayIso(String(row.slot_date || ''));
                if (!weekMonday) continue;

                const tplJoin = row.slot_templates as { label?: string } | Array<{ label?: string }> | null | undefined;
                const label = (Array.isArray(tplJoin) ? tplJoin[0]?.label : tplJoin?.label) ||
                    (row.schedule_type_code === 'av_sound' ? 'Operador de Áudio' : 'Indicador');
                const inferredType = inferTypeFromTemplateLabel(String(row.schedule_type_code || ''), label);

                assignments.push({
                    id: String(row.id),
                    publisher_id: pubId,
                    date: weekMonday,
                    type: inferredType,
                    label,
                    slot: 0,
                    absorptionLevel: getMechanicalAbsorptionLevel(inferredType, label),
                });
            }

            if (assignments.length > 0) {
                _cache = { ts: Date.now(), assignments };
                return assignments;
            }
        }
    } catch {
        // fallback abaixo
    }

    // 2. Fallback de compatibilidade: app_settings legado (quando RLS/ambiente headless restringe schedule_slots)
    try {
        const { data, error } = await supabase
            .from('app_settings')
            .select('value')
            .eq('key', 'hg_av_schedule')
            .maybeSingle();

        if (error || !data?.value) {
            return [];
        }

        const rawList: AvAssignment[] = Array.isArray(data.value.assignments)
            ? data.value.assignments
            : [];

        const assignments = rawList.map(item => ({
            ...item,
            absorptionLevel: item.absorptionLevel ?? getMechanicalAbsorptionLevel(item.type, item.label),
        }));

        _cache = { ts: Date.now(), assignments };
        return assignments;
    } catch {
        return [];
    }
}

function matchesPublisherForAv(
    item: AvAssignment,
    publisherId: string,
    publisherName?: string,
    knownNames?: ReadonlySet<string>
): boolean {
    if (publisherId && item.publisher_id && String(item.publisher_id) === String(publisherId)) {
        return true;
    }
    if (!item.publisher_name) return false;
    if (publisherName && item.publisher_name === publisherName) return true;
    const itemNorm = normalizePublisherLookupKey(item.publisher_name);
    if (!itemNorm) return false;
    if (knownNames && knownNames.has(itemNorm)) return true;
    if (publisherName && normalizePublisherLookupKey(publisherName) === itemNorm) return true;
    return false;
}

function matchesWeekForAv(item: AvAssignment, weekId?: string, date?: string): boolean {
    if (weekId && item.date === weekId) return true;
    if (date && item.date === date) return true;
    const itemWeek = toWeekMondayIso(item.date);
    if (!itemWeek) return false;
    if (weekId && itemWeek === weekId) return true;
    if (date) {
        const targetWeek = toWeekMondayIso(date);
        if (targetWeek && itemWeek === targetWeek) return true;
    }
    return false;
}

/**
 * Localiza a designação mecânica mais absorvente de um publicador em uma semana.
 * Se o publicador acumular duas funções mecânicas na mesma reunião, devolve a de maior absorção.
 */
export function findAvAssignmentForPublisher(
    assignments: AvAssignment[],
    publisherId: string,
    publisherName?: string,
    weekId?: string,
    date?: string,
    knownNames?: ReadonlySet<string>
): AvAssignment | undefined {
    if (!assignments || assignments.length === 0) return undefined;

    let best: AvAssignment | undefined;
    let bestLevel: MechanicalAbsorptionLevel = 0;

    for (const item of assignments) {
        if (!matchesPublisherForAv(item, publisherId, publisherName, knownNames)) continue;
        if (!matchesWeekForAv(item, weekId, date)) continue;

        const level = item.absorptionLevel ?? getMechanicalAbsorptionLevel(item.type, item.label);
        if (!best || level > bestLevel) {
            best = { ...item, absorptionLevel: level };
            bestLevel = level;
        }
    }

    return best;
}

/**
 * Mapeia (weekId -> designação mecânica mais absorvente) para construir a régua visual ±3 semanas.
 */
export function findMechanicalAssignmentsByWeek(
    assignments: AvAssignment[],
    publisherId: string,
    publisherName: string | undefined,
    weekIds: string[],
    knownNames?: ReadonlySet<string>
): Map<string, AvAssignment> {
    const result = new Map<string, AvAssignment>();
    if (!assignments || assignments.length === 0 || weekIds.length === 0) return result;

    for (const weekId of weekIds) {
        const found = findAvAssignmentForPublisher(assignments, publisherId, publisherName, weekId, weekId, knownNames);
        if (found) result.set(weekId, found);
    }
    return result;
}
