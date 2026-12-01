/**
 * Regras puras de Territórios (`src/core/territories/territoryRules.ts`) — sem I/O, sem UI,
 * independentes do motor de designações `M-0…M-12`.
 */

import type { S13Row, TerritoryStatus } from './types';

/** Prazo padrão de devolução do S-13 (dias). */
export const DEFAULT_TERRITORY_DUE_DAYS = 120;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function computeDueDate(checkedOutAt: string, dueDays: number = DEFAULT_TERRITORY_DUE_DAYS): string {
  return addDaysIso(checkedOutAt, Math.max(1, Math.floor(dueDays)));
}

/** Status derivado: sem designação aberta = available; vencido = overdue (`OVERDUE` derivado). */
export function deriveTerritoryStatus(
  open: { dueAt: string } | null,
  todayIso: string
): TerritoryStatus {
  if (!open) return 'available';
  return open.dueAt < todayIso ? 'overdue' : 'checked_out';
}

/** Ano de serviço (set → ago) identificado pelo ano em que ele termina. */
export function resolveServiceYear(todayIso: string): number {
  const [y, m] = todayIso.split('-').map(Number);
  return m >= 9 ? y + 1 : y;
}

export function serviceYearRange(serviceYear: number): { startDate: string; endDate: string } {
  return { startDate: `${serviceYear - 1}-09-01`, endDate: `${serviceYear}-08-31` };
}

export function formatServiceYearLabel(serviceYear: number): string {
  return `${serviceYear - 1}/${serviceYear}`;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Renderização determinística do Registro S-13 em CSV (uma linha por designação). */
export function renderS13Csv(rows: readonly S13Row[]): string {
  const header = ['Território', 'Bairro', 'Publicador', 'Retirada', 'Prazo', 'Devolução', 'Concluído', 'Campanha'];
  const lines: string[] = [header.join(';')];
  for (const row of rows) {
    if (row.assignments.length === 0) {
      lines.push(
        [row.number, row.neighborhoodName, '', '', '', '', '', ''].map(csvCell).join(';')
      );
      continue;
    }
    for (const a of row.assignments) {
      lines.push(
        [
          row.number,
          row.neighborhoodName,
          a.publisherName,
          a.checkedOutAt,
          a.dueAt,
          a.returnedAt,
          a.completed ? 'Sim' : 'Não',
          a.isCampaign ? 'Sim' : 'Não',
        ]
          .map(csvCell)
          .join(';')
      );
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}
