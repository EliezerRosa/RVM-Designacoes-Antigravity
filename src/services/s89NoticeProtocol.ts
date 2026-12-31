import type { WorkbookPart } from '../types';
export const canonicalS89PartId = (id: string) => id.replace(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(titular|ajudante)$/i, '$1');
const number = (p: WorkbookPart) => (p.tituloParte || p.tipoParte || '').match(/^(\d+)/)?.[1] || '';
const hallB = (p: WorkbookPart) => Boolean(p.modalidade?.toLowerCase().includes('b'));
/** Same meeting, same numbered part and hall, opposite role; ambiguous pairs fail closed. */
export function findCanonicalS89Partner(part: WorkbookPart, parts: WorkbookPart[]): WorkbookPart | undefined {
    const wanted = number(part);
    const role = (p: WorkbookPart) => {
        const t = (p.tipoParte || '').toLowerCase();
        if (t.includes('ebc') && t.includes('leitor')) return 'ebc-reader';
        if (t.includes('ebc') && t.includes('dirigente')) return 'ebc-leader';
        return '';
    };
    const matches = parts.filter(p => {
        if (p.weekId !== part.weekId || canonicalS89PartId(p.id) === canonicalS89PartId(part.id)
            || hallB(p) !== hallB(part) || !(p.resolvedPublisherId || p.resolvedPublisherName || p.rawPublisherName)) return false;
        const other = number(p);
        if (wanted || other) return !!wanted && wanted === other && p.funcao !== part.funcao;
        const a = role(part), b = role(p);
        if (a && b) return a !== b;
        return p.tipoParte === part.tipoParte && p.funcao !== part.funcao;
    });
    return matches.length === 1 ? matches[0] : undefined;
}
