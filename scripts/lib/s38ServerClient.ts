import { createClient as sdkCreateClient } from '@supabase/supabase-js';
import { serverMessagingFetch, serverKey } from '../../supabase/functions/_shared/credentials';
const createClient = sdkCreateClient;

type Env = Record<string,string|undefined>;
export function s38ServerConfig(env:Env):{url:string;key:string}{
  const url=env.SUPABASE_URL||env.VITE_SUPABASE_URL;
  const key=serverKey(name => env[name]);
  if(!url||!key)throw new Error('S38 server configuration missing.');
  const parsed=new URL(url);
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash)throw new Error('Invalid S38 server URL.');
  if(!key.startsWith('sb_secret_')){
    let role:unknown;
    try {role=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString('utf8')).role;}catch{/* fail closed */}
    if(key.split('.').length!==3||role!=='service_role')throw new Error('S38 requires a server-only service credential.');
  }
  return {url,key};
}
export function createS38ServerClient(env:Env, factory:typeof createClient=createClient){
  const config=s38ServerConfig(env);
  return factory(config.url,config.key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:serverMessagingFetch(config.url,config.key,name=>env[name])}});
}
export async function insertS38Drafts(client:Pick<ReturnType<typeof createClient>,'from'>, profiles:Array<{id:string;nome:string;categoria?:string;descricao:string}>, now=new Date()){
  let inserted=0;
  const suffix=now.getTime().toString().slice(-6);
  for(const profile of profiles){
    const result=await client.from('curator_profiles').insert({id:profile.id+'_'+suffix,nome:profile.nome,categoria:profile.categoria||'Outro',descricao:profile.descricao,source:'S-38',status:'Rascunho IA',updated_at:now.toISOString()});
    if(!result.error)inserted++;
  }
  return inserted;
}
