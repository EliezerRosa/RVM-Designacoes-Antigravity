import type { CalendarFeedItem, CalendarEventCategory } from './types';
export interface CalendarSubscriptionLink { active: boolean; httpsUrl?: string; webcalUrl?: string; }
// No deployment fallback: a preview must never issue production subscription links.
const productionOrigin = 'https://rvm-designacoes-antigravity.vercel.app';
const productionBackend = 'https://pevstuyzlewvjidjkmea.supabase.co';
export type CalendarSubscriptionEnvironment = {origin:string; backend:string; mode:'test'|'production'};
function exactOrigin(value:unknown, mode:'test'|'production'):string {
  if(typeof value!=='string'||!value) throw new Error('Calendar environment not configured.');
  const url=new URL(value);
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||
      (url.protocol!=='https:'&&!(mode==='test'&&loopback&&url.protocol==='http:'))) throw new Error('Invalid calendar environment origin.');
  return url.origin;
}
export function resolveCalendarEnvironment(mode:unknown,origin:unknown,backend:unknown,clientBackend:unknown):CalendarSubscriptionEnvironment {
  if(mode!=='test'&&mode!=='production') throw new Error('Calendar environment not configured.');
  const o=exactOrigin(origin,mode), b=exactOrigin(backend,mode), c=exactOrigin(clientBackend,mode);
  if(b!==c) throw new Error('Calendar backend mismatch.');
  if(mode==='production'?(o!==productionOrigin||b!==productionBackend):(o===productionOrigin||b===productionBackend)) throw new Error('Calendar environment mismatch.');
  return {mode,origin:o,backend:b};
}
// The public feed has one canonical origin; production clients can be separate official apps.
const productionClientOrigins = new Set([productionOrigin, 'https://rvm-desktop-ui.vercel.app']);
export function assertCalendarClientOrigin(
  environment: CalendarSubscriptionEnvironment, clientOrigin: unknown, deploymentEnvironment?: unknown,
): void {
  const config=resolveCalendarEnvironment(environment.mode,environment.origin,environment.backend,environment.backend);
  const client=exactOrigin(clientOrigin,config.mode);
  if (config.mode==='production') {
    if (deploymentEnvironment==='preview'||!productionClientOrigins.has(client)) {
      throw new Error('Unapproved production calendar client.');
    }
  } else if (productionClientOrigins.has(client)) {
    throw new Error('Production client cannot use test calendar.');
  }
}
export function buildCalendarSubscriptionLink(token: unknown, environment:CalendarSubscriptionEnvironment): CalendarSubscriptionLink {
  if (typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token)) throw new Error('Invalid calendar link.');
  const validated=resolveCalendarEnvironment(environment?.mode,environment?.origin,environment?.backend,environment?.backend);
  const httpsUrl = validated.origin+'/api/calendar-feed?t='+token;
  return {active:true,httpsUrl,webcalUrl:httpsUrl.replace(/^https?:/,'webcal:')};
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
