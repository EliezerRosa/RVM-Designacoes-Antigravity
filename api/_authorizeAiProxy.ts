import { apiHeaders } from '../supabase/functions/_shared/credentials';

/** Only a verified RVM actor (or current technical admin) can spend provider quota. */
export async function authorizeAiProxy(request: Request, env: Record<string,string|undefined>, fetcher: typeof fetch=fetch): Promise<boolean> {
    const auth=request.headers.get('authorization') || '';
    if(!/^Bearer\s+\S+$/i.test(auth)) return false;
    const jwt=auth.replace(/^Bearer\s+/i,'');
    const url=env.VITE_SUPABASE_URL || env.SUPABASE_URL || '';
    const publicKey=env.RVM_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '';
    if(!url || !publicKey || jwt === publicKey || jwt.startsWith('sb_')) return false;
    if(!publicKey.startsWith('sb_publishable_')) {
        try { const value=publicKey.split('.')[1];const role=JSON.parse(atob(value.replace(/-/g,'+').replace(/_/g,'/'))).role; if(role!=='anon' || env.RVM_REQUIRE_MODERN_KEYS==='true')return false; } catch { return false; }
    }
    try {
        const base=new URL(url);
        if(base.protocol!=='https:' || base.username || base.password) return false;
        const headers={...apiHeaders(publicKey),Authorization:auth};
        // Edge runtime does not support redirect:'error'. Manual redirects are
        // never followed, and every non-2xx response fails closed below.
        const userRes=await fetcher(new URL('/auth/v1/user',base),{headers,redirect:'manual'});
        if(!userRes.ok) return false;
        const user=await userRes.json() as {id?:string};
        if(!user.id) return false;
        const p=new URL('/rest/v1/profiles',base);p.searchParams.set('id','eq.'+user.id);p.searchParams.set('select','role,publisher_id,whatsapp_verified');p.searchParams.set('limit','1');
        const profileRes=await fetcher(p,{headers,redirect:'manual'});
        if(!profileRes.ok) return false;
        const rows=await profileRes.json() as Array<{role?:string,publisher_id?:string,whatsapp_verified?:boolean}>;
        const a=rows[0];return !!a && (a.role==='admin' || (!!a.publisher_id && a.whatsapp_verified===true));
    } catch { return false; }
}
