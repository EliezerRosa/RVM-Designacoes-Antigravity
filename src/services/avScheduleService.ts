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
let _inFlight: Promise<AvAssignment[]> | null = null;
const CACHE_TTL = 60000; // 60 segundos

const SUPPORT_TYPE_CODES = ['av_sound', 'attendants'];

function isTransientAbortError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { name?: string; message?: string };
    return e.name === 'AbortError' || /aborted/i.test(String(e.message || ''));
}

interface AvWeekBucket {
    byPubId: Map<string, AvAssignment>;
    byNormName: Map<string, AvAssignment>;
}

interface AvArrayIndex {
    length: number;
    byWeek: Map<string, AvWeekBucket>;
}

const avIndexCache = new WeakMap<readonly AvAssignment[], AvArrayIndex>();

function putBestAv(map: Map<string, AvAssignment>, key: string, candidate: AvAssignment): void {
    const prev = map.get(key);
    const candLevel = candidate.absorptionLevel ?? 0;
    const prevLevel = prev?.absorptionLevel ?? 0;
    if (!prev || candLevel > prevLevel) {
        map.set(key, candidate);
    }
}

function getAvIndex(assignments: readonly AvAssignment[]): Map<string, AvWeekBucket> {
    const cached = avIndexCache.get(assignments);
    if (cached && cached.length === assignments.length) {
        return cached.byWeek;
    }
    const byWeek = new Map<string, AvWeekBucket>();
    for (const item of assignments) {
        const weekKey = toWeekMondayIso(item.date) || (item.date ? String(item.date).slice(0, 10) : null);
        if (!weekKey) continue;
        const level = item.absorptionLevel ?? getMechanicalAbsorptionLevel(item.type, item.label);
        const normalizedItem: AvAssignment = item.absorptionLevel === level ? item : { ...item, absorptionLevel: level };

        const keysToIndex = new Set<string>([weekKey]);
        if (item.date && item.date !== weekKey) {
            keysToIndex.add(item.date);
        }

        for (const k of keysToIndex) {
            let bucket = byWeek.get(k);
            if (!bucket) {
                bucket = { byPubId: new Map(), byNormName: new Map() };
                byWeek.set(k, bucket);
            }
            if (item.publisher_id) {
                putBestAv(bucket.byPubId, String(item.publisher_id), normalizedItem);
            }
            if (item.publisher_name) {
                const normName = normalizePublisherLookupKey(item.publisher_name);
                if (normName) {
                    putBestAv(bucket.byNormName, normName, normalizedItem);
                }
            }
        }
    }
    avIndexCache.set(assignments, { length: assignments.length, byWeek });
    return byWeek;
}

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
    _inFlight = null;
}

async function fetchAvScheduleFromBackend(): Promise<AvAssignment[]> {
    // 1. Fonte canônica: public.schedule_slots (+ slot_templates), com retry em AbortError transitório
    try {
        const since = new Date();
        since.setUTCDate(since.getUTCDate() - 45);
        const sinceIso = since.toISOString().slice(0, 10);

        let slotRows: Array<Record<string, unknown>> | null = null;
        let slotErr: { name?: string; message?: string } | null = null;

        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await supabase
                .from('schedule_slots')
                .select('id, slot_date, schedule_type_code, status, assignee_publisher_id, slot_templates(label)')
                .in('schedule_type_code', SUPPORT_TYPE_CODES)
                .gte('slot_date', sinceIso)
                .neq('status', 'cancelled');
            slotRows = (res.data as Array<Record<string, unknown>> | null) ?? null;
            slotErr = res.error;
            if (!slotErr || !isTransientAbortError(slotErr)) break;
            await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        }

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
        let data: { value?: { assignments?: AvAssignment[] } } | null = null;
        let error: { name?: string; message?: string } | null = null;

        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await supabase
                .from('app_settings')
                .select('value')
                .eq('key', 'hg_av_schedule')
                .maybeSingle();
            data = res.data as { value?: { assignments?: AvAssignment[] } } | null;
            error = res.error;
            if (!error || !isTransientAbortError(error)) break;
            await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        }

        if (error || !data?.value) {
            return _cache?.assignments || [];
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
        return _cache?.assignments || [];
    }
}

export async function loadAvSchedule(forceRefresh = false): Promise<AvAssignment[]> {
    if (!forceRefresh && _cache && Date.now() - _cache.ts < CACHE_TTL) {
        return _cache.assignments;
    }
    if (!forceRefresh && _inFlight) {
        return _inFlight;
    }

    const req = fetchAvScheduleFromBackend().finally(() => {
        if (_inFlight === req) {
            _inFlight = null;
        }
    });
    _inFlight = req;
    return req;
}

function pickBestAvFromBucket(
    bucket: AvWeekBucket | undefined,
    publisherId: string,
    publisherName?: string,
    knownNames?: ReadonlySet<string>,
): AvAssignment | undefined {
    if (!bucket) return undefined;
    let best: AvAssignment | undefined;
    let bestLevel: MechanicalAbsorptionLevel = 0;

    const consider = (cand: AvAssignment | undefined) => {
        if (!cand) return;
        const lvl = cand.absorptionLevel ?? 0;
        if (!best || lvl > bestLevel) {
            best = cand;
            bestLevel = lvl;
        }
    };

    if (publisherId) {
        consider(bucket.byPubId.get(String(publisherId)));
    }
    if (knownNames && knownNames.size > 0) {
        for (const k of knownNames) {
            consider(bucket.byNormName.get(k));
        }
    } else if (publisherName) {
        const normName = normalizePublisherLookupKey(publisherName);
        if (normName) {
            consider(bucket.byNormName.get(normName));
        }
    }
    return best;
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
    const byWeek = getAvIndex(assignments);

    const lookupKeys = new Set<string>();
    if (weekId) {
        lookupKeys.add(weekId);
        const w = toWeekMondayIso(weekId);
        if (w) lookupKeys.add(w);
    }
    if (date) {
        lookupKeys.add(date);
        const d = toWeekMondayIso(date);
        if (d) lookupKeys.add(d);
    }

    let best: AvAssignment | undefined;
    let bestLevel: MechanicalAbsorptionLevel = 0;
    for (const k of lookupKeys) {
        const cand = pickBestAvFromBucket(byWeek.get(k), publisherId, publisherName, knownNames);
        if (cand) {
            const lvl = cand.absorptionLevel ?? 0;
            if (!best || lvl > bestLevel) {
                best = cand;
                bestLevel = lvl;
            }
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
    const byWeek = getAvIndex(assignments);

    for (const weekId of weekIds) {
        const found = pickBestAvFromBucket(byWeek.get(weekId), publisherId, publisherName, knownNames);
        if (found) result.set(weekId, found);
    }
    return result;
}
