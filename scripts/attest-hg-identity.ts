import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

type HgRecord = {
    id: number | string; status?: unknown; revoked?: unknown;
    email?: unknown; loginemail?: unknown; cellphone?: unknown; homephone?: unknown; otherphone?: unknown;
};
type Target = { publisherId: string; profileId: string; hgId: string };
const activeStatuses = new Set(['Baptized Publisher', 'Unbaptized Publisher', 'Continuous Auxiliary Pioneer', 'Regular Pioneer', 'Special Pioneer']);
const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const normalizedEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const emails = (record: HgRecord) => [normalizedEmail(record.email), normalizedEmail(record.loginemail)].filter(Boolean);
function normalizedPhone(value: unknown) {
    if (typeof value !== 'string' || /@g\.us|@lid|-group/i.test(value)) return '';
    let n = value.replace(/\D/g, '');
    if (n.startsWith('55') && [12,13].includes(n.length)) n = n.slice(2);
    return [10,11].includes(n.length) ? n : '';
}
const phones = (record: HgRecord) => [record.cellphone,record.homephone,record.otherphone].map(normalizedPhone).filter(Boolean);
export function prepareHgIdentityAttestation(users: readonly HgRecord[], target: Target, observedAt: Date) {
    if (!target.publisherId || !/^[0-9]+$/.test(target.hgId) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.profileId) ||
        !Number.isFinite(observedAt.getTime())) throw new Error('Alvo de atestado inválido.');
    // Full snapshot from authenticated HG-Sync. Never compare only a selected subset.
    if (!users.length || !users.every(r => r && (typeof r.id === 'number' || typeof r.id === 'string')) ||
        new Set(users.map(r=>String(r.id))).size !== users.length) throw new Error('Lista HG vazia, inválida ou duplicada.');
    const row = users.find(r => String(r.id) === target.hgId);
    if (!row || row.revoked !== false || typeof row.status !== 'string' || !activeStatuses.has(row.status))
        throw new Error('Registro HG ausente, inativo ou revogado.');
    const contact = normalizedEmail(row.email), login = normalizedEmail(row.loginemail);
    const addresses = emails(row), phone = phones(row)[0];
    if (!addresses.length || addresses.some(e => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) || !phone)
        throw new Error('Contato HG incompleto.');
    if (users.some(r=>r!==row && (emails(r).some(e=>addresses.includes(e)) || phones(r).includes(phone))))
        throw new Error('E-mail ou telefone HG compartilhado.');
    return {
        p_publisher_id:target.publisherId, p_profile_id:target.profileId, p_hg_id:target.hgId,
        p_contact_digest:contact ? digest(contact) : null, p_login_digest:login ? digest(login) : null,
        p_phone_digest:digest(phone), p_observed_at:observedAt.toISOString()
    };
}

// Server/operator only. No credentials are read from files or printed. Preview
// reads only the established authenticated loopback HG-Sync endpoint. No writes
// unless --apply, an explicit target and existing modern server credential.
async function main(args: string[]) {
    const get = (flag:string) => args[args.indexOf(flag)+1] ?? '';
    if (!['--publisher','--profile','--hg'].every(f => args.filter(a=>a===f).length===1)) throw new Error('Informe --publisher, --profile e --hg, de um único perfil.');
    const target = {publisherId:get('--publisher'),profileId:get('--profile'),hgId:get('--hg')};
    const endpoint = new URL('http://127.0.0.1:4610/api/hg/probe');
    endpoint.searchParams.set('path','/api/v0.2/fsreport/users');
    const res = await fetch(endpoint,{redirect:'error',signal:AbortSignal.timeout(60000)});
    if (!res.ok) throw new Error('Consulta HG-Sync indisponível.');
    const body = await res.json() as {status?: number;data?:{users?:HgRecord[]}};
    if (body.status !== 200 || !Array.isArray(body.data?.users)) throw new Error('Snapshot HG não confirmado.');
    const evidence = prepareHgIdentityAttestation(body.data.users,target,new Date());
    if (!args.includes('--apply')) {
        console.log(JSON.stringify({success:true,mode:'preview',source:'authenticated-hg-sync',distinctEmailFields:!!evidence.p_contact_digest&&!!evidence.p_login_digest&&evidence.p_contact_digest!==evidence.p_login_digest}));
        return;
    }
    const url = new URL(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '');
    const key = process.env.RVM_SUPABASE_SERVER_KEY?.trim() || '';
    if (url.protocol!=='https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) || url.username || url.password || url.port || !key.startsWith('sb_secret_'))
        throw new Error('Credencial moderna de servidor já provisionada exigida.');
    const response = await fetch(new URL('/rest/v1/rpc/rvm_stage_hg_identity_attestation',url),{
        method:'POST',headers:{apikey:key,'content-type':'application/json'},body:JSON.stringify(evidence),
        redirect:'error',signal:AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error('Servidor recusou o registro de evidência HG.');
    const result = await response.json() as {success?:boolean;expires_at?:string};
    if (result.success!==true) throw new Error('Vínculo HG/RVM inconclusivo; nenhuma liberação realizada.');
    console.log(JSON.stringify({success:true,mode:'attested-only',expiresAt:result.expires_at}));
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    main(process.argv.slice(2)).catch(()=>{console.error('Atestado HG não preparado; revise vínculo, sessão e configuração.');process.exitCode=1;});
}
