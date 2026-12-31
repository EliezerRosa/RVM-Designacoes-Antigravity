/** Recipient-facing operational summaries are about action, not traffic counts. */
export interface OperationalSection { title: string; items: readonly string[] }
export function normalizeOperationalPhone(raw: unknown): string {
    if (typeof raw !== 'string' || !raw.trim() || /@g\.us|@lid|-group/i.test(raw)) return '';
    let digits = raw.replace(/\D/g, '');
    if ([12, 13].includes(digits.length) && digits.startsWith('55')) digits = digits.slice(2);
    return [10, 11].includes(digits.length) ? digits : '';
}
export function formatOperationalReport(dayLabel: string, sections: readonly OperationalSection[]): string {
    const useful = sections.filter(s => s.items.some(item => item.trim()));
    const header = '📋 *Nosso App - RVM | Acompanhamento Operacional*\n' + dayLabel;
    if (!useful.length) return header + '\n\nNenhuma pendência identificada nas verificações desta manhã.';
    return header + '\n\n' + useful.map(s => '*' + s.title + '*\n' +
      [...new Set(s.items.filter(item=>item.trim()))].map(item=>'• '+item.trim()).join('\n')).join('\n\n');
}
export interface ConfirmationPartEvidence {
    id: string;
    publisherId: string;
    phone: string;
    currentSince: string | null | undefined;
}
export interface AcceptedReminder {
    part_id?: string | null;
    publisher_id?: string | null;
    recipient_phone?: string | null;
    message_id?: string | null;
    dispatched_at?: string | null;
}
/** Success with a message ID means provider acceptance, never proven delivery. */
export function countCurrentAcceptedReminders(
    part: ConfirmationPartEvidence, logs: readonly AcceptedReminder[], phoneUnique: boolean
): number {
    const phone=normalizeOperationalPhone(part.phone);
    const since=Date.parse(part.currentSince || '');
    if (!phone || !part.publisherId || !Number.isFinite(since) || !phoneUnique) return 0;
    const ids=new Set<string>();
    for(const l of logs){
        const raw=String(l.part_id||'').replace(/-(titular|ajudante)$/i,'');
        if(raw!==part.id || !l.message_id || normalizeOperationalPhone(l.recipient_phone)!==phone)continue;
        if(l.publisher_id && String(l.publisher_id)!==part.publisherId)continue;
        const stamp=Date.parse(l.dispatched_at||'');
        if(!Number.isFinite(stamp)||stamp<since)continue;
        ids.add(l.message_id);
    }
    return ids.size;
}
export function formatConfirmationPending(name:string, partLabel:string, meetingLabel:string):string {
    return '*' + name + '* — ' + partLabel + ', reunião de ' + meetingLabel +
        '. Confirmação ainda não registrada. Providência: contatar o publicador antes da reunião; se não puder participar, providenciar substituição pelo RVM.';
}
/** Do not select a successor's list using a queued predecessor's identifier. */
export function currentSummaryPublisher(queued: unknown, current: unknown): string | null {
    const expected=typeof queued==='string'||typeof queued==='number' ? String(queued).trim() : '';
    const actual=typeof current==='string'||typeof current==='number' ? String(current).trim() : '';
    if(!actual || (expected && expected!==actual))return null;
    return actual;
}
export function summaryPhoneMatches(queued: unknown, stored: unknown): boolean {
    const a=normalizeOperationalPhone(queued), b=normalizeOperationalPhone(stored);
    return !!a && a===b;
}
