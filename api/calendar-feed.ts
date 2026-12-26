import { generateIcsCalendar } from '../src/core/schedules/icsGenerator';
import { parseSubscriptionFeedItems } from '../src/core/schedules/calendarSubscription';
export const config = {runtime:'edge'};
const baseHeaders = {'Cache-Control':'no-store, private, max-age=0','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
export default async function handler(req: Request): Promise<Response> {
  if (req.method!=='GET') return new Response(null,{status:405,headers:baseHeaders});
  const token = new URL(req.url).searchParams.get('t');
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return new Response(null,{status:404,headers:baseHeaders});
  try {
    const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://pevstuyzlewvjidjkmea.supabase.co';
    const res = await fetch(base.replace(/\/$/,'')+'/functions/v1/calendar-ics-feed',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store',redirect:'error'
    });
    if (!res.ok) return new Response(null,{status:res.status===404?404:503,headers:baseHeaders});
    const items = parseSubscriptionFeedItems(await res.json());
    return new Response(generateIcsCalendar(items,{subscription:true}),{headers:{...baseHeaders,'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="rvm-agenda.ics"'}});
  } catch {return new Response(null,{status:503,headers:baseHeaders});}
}
