import type { Publisher, SpecialEvent, WorkbookPart } from '../types';

export type LocalPrintPayload = {
  kind: 's89-print' | 's140-print' | 'status-pdf-print';
  target: string;
  parts: WorkbookPart[];
  publishers: Array<Pick<Publisher, 'id' | 'name'> & { phone?: string }>;
  events?: SpecialEvent[];
  meetingDay?: number;
};

declare global {
  interface Window { __RVM_LOCAL_PRINT__?: LocalPrintPayload }
}

export function readLocalPrintPayload(kind: LocalPrintPayload['kind'], target: string | null): LocalPrintPayload {
  if (typeof window === 'undefined' || window.location.hostname !== '127.0.0.1') {
    throw new Error('Print rendering is available only to the local authorized worker.');
  }
  const payload = window.__RVM_LOCAL_PRINT__;
  if (!payload || payload.kind !== kind || payload.target !== target || !Array.isArray(payload.parts) || !Array.isArray(payload.publishers)) {
    throw new Error('Print data is missing or does not match the requested document.');
  }
  return payload;
}
