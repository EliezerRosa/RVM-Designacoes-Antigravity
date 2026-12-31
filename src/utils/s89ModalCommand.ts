/** Explicit UI command, not a send action. Ambiguous natural language stays outside this path. */
export function parseS89ModalCommand(input: string, currentWeek?: string): { weekId?: string; error?: string } | null {
    const text = input.trim().toLowerCase();
    const match = /^(?:(?:enviar|abrir)\s+)?s-?89(?:\s+(?:da|na)\s+semana(?:\s+de)?\s+(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2}))?$/.exec(text);
    if (!match) return null;
    const raw = match[1] || currentWeek;
    if (!raw) return { error: 'Selecione a semana antes de abrir o S-89.' };
    const iso = raw.includes('/') ? raw.split('/').reverse().join('-') : raw;
    const date = new Date(iso + 'T12:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== iso) return { error: 'Data inválida.' };
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay()+6)%7));
    return { weekId: date.toISOString().slice(0,10) };
}
