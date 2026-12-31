import { createClient as sdkCreateClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);
const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers });
  try {
    const token = (await req.json())?.token;
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return new Response(null, {status:404,headers});
    const db = createClient(Deno.env.get('SUPABASE_URL')!, serverKey(readEnv)!, {auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error} = await db.rpc('calendar_get_feed_by_token',{p_token:token});
    if (error) return new Response(null,{status:503,headers});
    if (!data) return new Response(null,{status:404,headers});
    return new Response(JSON.stringify(data),{status:200,headers});
  } catch { return new Response(null,{status:503,headers}); }
});
