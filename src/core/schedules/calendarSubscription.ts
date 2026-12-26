import type { CalendarFeedItem, CalendarEventCategory } from './types';
export interface CalendarSubscriptionLink { active: boolean; httpsUrl?: string; webcalUrl?: string; }
const origin = 'https://rvm-designacoes-antigravity.vercel.app';
export function buildCalendarSubscriptionLink(token: unknown): CalendarSubscriptionLink {
  if (typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token)) throw new Error('Link de agenda inválido.');
  const httpsUrl = origin+'/api/calendar-feed?t='+token;
  return {active:true,httpsUrl,webcalUrl:httpsUrl.replace(/^https:/,'webcal:')};
}
const categories = new Set(['midweek','support','weekend','public_witnessing','absence']);
export function parseSubscriptionFeedItems(data: unknown): CalendarFeedItem[] {
  if (!data || typeof data!=='object'||!('items' in data)||!Array.isArray(data.items)) throw new Error('Feed inválido.');
  const rows: CalendarFeedItem[] = [];
  const uids=new Set<string>();
  for (const item of data.items) {
    if (!item || typeof item!=='object') throw new Error('Evento inválido.');
    const row=item as Record<string,unknown>;
    const uid=String(row.uid??''); const category=String(row.category??'');
    const eventDate=String(row.event_date??''); const endDate=String(row.end_date??eventDate);
    if (!/^[a-z0-9-]+$/i.test(uid)||!categories.has(category)||!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)||!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) throw new Error('Evento inválido.');
    if(uids.has(uid)) continue; uids.add(uid);
    rows.push({uid,category:category as CalendarEventCategory,eventDate,endDate,title:String(row.title??'Compromisso RVM'),subtitle:null,startTime:typeof row.start_time==='string'?row.start_time:null,endTime:typeof row.end_time==='string'?row.end_time:null,location:row.location==='Salão do Reino'?'Salão do Reino':null});
  }
  return rows;
}
