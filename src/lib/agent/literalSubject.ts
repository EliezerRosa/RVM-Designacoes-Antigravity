/** Closed, deterministic entity recognition based on actual RVM objects.
 * No provider, HTTP, DB, write or inference belongs in this module.
 * UI adapters authorize and execute only existing read/open operations.
 */
import { normalizePublisherLookupKey } from '../../contracts/canonicalPublisherContract';
import type { Publisher, WorkbookPart } from '../../types';

export type StaticSubject =
    'publisher-list' | 'workbook' | 'events' | 'local-needs' | 'territories'
    | 'profile-links' | 'workbook-import' | 's140'
    | 'week-assignments' | 'vacant-parts' | 'my-assignments'
    | 'monthly-reports';

export type SubjectTarget =
    | { kind: 'static'; key: StaticSubject; label: string }
    | { kind: 'publisher'; key: string; label: string }
    | { kind: 'part'; key: string; label: string };

const choices: Record<StaticSubject, string> = {
    'publisher-list': 'Consultar publicadores',
    workbook: 'Abrir apostila da semana',
    events: 'Abrir eventos especiais',
    'local-needs': 'Abrir necessidades locais',
    territories: 'Abrir territórios',
    'profile-links': 'Abrir vínculos pendentes',
    'workbook-import': 'Abrir importação de apostila',
    s140: 'Visualizar S-140 da semana',
    'week-assignments': 'Consultar designações da semana',
    'vacant-parts': 'Consultar partes pendentes da semana',
    'my-assignments': 'Abrir minhas designações / agenda',
    'monthly-reports': 'Orientação: Relatório Mensal',
};

const literalAliases: ReadonlyArray<readonly [readonly string[], readonly StaticSubject[]]> = [
    [['publicador', 'publicadores', 'cadastro de publicadores', 'publisher', 'publishers'], ['publisher-list']],
    [['apostila', 'workbook', 'workbook parts'], ['workbook']],
    [['evento especial', 'eventos especiais', 'special events'], ['events']],
    [['necessidade local', 'necessidades locais', 'local needs'], ['local-needs']],
    [['territorio', 'territorios', 'territories'], ['territories']],
    [['vinculos pendentes', 'vinculo pendente', 'profile links'], ['profile-links']],
    [['perfil', 'perfis'], ['publisher-list', 'profile-links']],
    [['importar apostila', 'importacao de apostila'], ['workbook-import']],
    [['s-140', 's140', 'programacao da reuniao'], ['s140']],
    [['designacoes', 'designacao', 'partes', 'parte'], ['week-assignments', 'vacant-parts', 'my-assignments']],
    [['designacoes da semana'], ['week-assignments']],
    [['partes pendentes', 'partes vagas'], ['vacant-parts']],
    [['minhas designacoes', 'minha agenda', 'agenda'], ['my-assignments']],
    [['relatorio mensal', 'relatorios mensais', 's-4', 's4'], ['monthly-reports']],
];

const norm = (text: string) => normalizePublisherLookupKey(text).replace(/_/g, ' ');

interface Params {
    text: string;
    currentWeekId?: string;
    publishers: readonly (Pick<Publisher, 'id' | 'name'> & Partial<Pick<Publisher, 'aliases' | 'condition' | 'funcao'>>)[];
    visiblePublisherIds: ReadonlySet<string>;
    parts: readonly (Pick<WorkbookPart, 'id' | 'tituloParte' | 'tipoParte' | 'weekId' | 'funcao'> & Partial<Pick<WorkbookPart, 'modalidade' | 'section' | 'seq'>>)[];
    includeAliases?: boolean;
}
export interface SubjectResolution {
    recognized: boolean;
    targets: SubjectTarget[];
    /** A label collision must not invite guessing between indistinguishable records. */
    needsMoreDetail: boolean;
}

function publisherMatches(query: string, records: Params['publishers'], includeAliases: boolean) {
    // Full operational name / admitted alias is the strongest evidence. Never
    // fuzzy-match a substring, generate a name, or use an arbitrary first row.
    const names = records.map(p => ({ p, keys: [norm(p.name), ...(includeAliases ? (p.aliases ?? []).map(norm) : [])] }));
    const exact = names.filter(n => n.keys.includes(query)).map(n => n.p);
    if (exact.length) return exact;
    if (query.length < 3 || query.includes(' ')) return [];
    return names.filter(n => n.keys.some(key => key.split(/\s+/).includes(query))).map(n => n.p);
}

export function resolveLiteralSubject({ text, currentWeekId, publishers, visiblePublisherIds, parts, includeAliases = false }: Params): SubjectResolution {
    const query = norm(text);
    if (!query) return { recognized: false, targets: [], needsMoreDetail: false };
    const staticTargets = literalAliases
        .filter(([aliases]) => aliases.includes(query))
        .flatMap(([, keys]) => keys)
        .map(key => ({ kind: 'static', key, label: choices[key] } as const));
    const matchingPublishers = publisherMatches(query, publishers, includeAliases);
    const publisherTargets = matchingPublishers.filter(p => visiblePublisherIds.has(p.id))
        .map(p => ({
            kind: 'publisher',
            key: p.id,
            label: 'Publicador: ' + p.name + (p.funcao || p.condition ? ' – ' + (p.funcao || p.condition) : ''),
        } as const));
    const matchingParts = parts.filter(part => {
        const title = norm(part.tituloParte || '');
        const titleNoNumber = title.replace(/^\d+\.\s*/, '');
        const type = norm(part.tipoParte || '');
        return title === query || titleNoNumber === query || type === query;
    });
    const partTargets = matchingParts.filter(p => p.weekId === currentWeekId)
        .map(p => ({
            kind: 'part',
            key: p.id,
            label: 'Parte: ' + (p.tituloParte || p.tipoParte) + [p.funcao, p.modalidade, p.section, p.seq != null ? 'nº ' + p.seq : ''].filter(Boolean).map(x => ' – ' + x).join(''),
        } as const));
    const targets = Array.from(new Map([...staticTargets, ...publisherTargets, ...partTargets].map(t => [t.kind + ':' + t.key, t])).values());
    const recognized = staticTargets.length > 0 || matchingPublishers.length > 0 || matchingParts.length > 0;
    // Duplicate indistinguishable descriptions are blocked, not guessed.
    const needsMoreDetail = new Set(targets.map(t => t.label)).size !== targets.length;
    return { recognized, targets, needsMoreDetail };
}
