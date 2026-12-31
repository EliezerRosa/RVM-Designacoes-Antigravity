import type { BrowserContext, Page, Route } from '@playwright/test';
const FIXTURE_ORIGIN = 'http://127.0.0.1:4197';
const FIXTURE_BACKEND = 'http://localhost:4198';
const FIXTURE_USER_ID = '00000000-0000-4000-8000-0000000000a1';
const email = 'publicador@example.invalid';
const publisherId = 'publisher-fixture';
const baseProfile = {
  id: FIXTURE_USER_ID, email, full_name: 'Publicador Fictício',
  role: 'publicador', phone: null, publisher_id: publisherId,
};
const fakeUser = {
  id: FIXTURE_USER_ID, email, aud: 'authenticated', role: 'authenticated',
  created_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'google' },
  user_metadata: { full_name: 'Publicador Fictício' },
};
function token(): string {
  const encode = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
    encode({ sub: FIXTURE_USER_ID, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now()/1000)+3600 }) +
    '.synthetic-test-signature';
}
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'access-control-allow-headers': '*' };
function respond(route: Route, data: unknown, status = 200) {
  return route.fulfill({ status, json: data, headers });
}
function restRows(route: Route, rows: unknown[]) {
  const accept = route.request().headers()['accept'] ?? '';
  if (accept.includes('application/vnd.pgrst.object')) return respond(route, rows[0] ?? null);
  return respond(route, rows);
}
export interface FixtureOptions {
  verified?: boolean;
  portalAuth?: 'valid' | 'verification_required' | 'identity_mismatch' | 'admin';
  rateLimitAfter?: number;
  authMode?: 'google_oauth' | 'google_whatsapp_2fa' | 'flexible';
}
export async function installAuthFixture(context: BrowserContext, options: FixtureOptions = {}) {
  let verified = options.verified ?? true;
  const mode = options.authMode ?? 'google_oauth';
  const stats = { portalChecks: 0, oauth: 0, requests2fa: 0, verifies2fa: 0, assignments: 0, ownProfile: 0, blockedOutside: 0, rawDenied: 0, otpInTelemetry: 0, clientOtpEvents: 0 };
  let issued = false;
  // A local-only fixture. No real OTP, Google identity, or data is accessed.
  await context.routeWebSocket('**/*', ws => ws.close());
  await context.route('**/*', async route => {
    const request = route.request(), u = new URL(request.url());
    if (u.origin === FIXTURE_ORIGIN) {
      if (request.method() === 'GET' && !u.pathname.startsWith('/api/')) return route.continue();
      stats.blockedOutside++; return route.abort();
    }
    if (u.origin !== FIXTURE_BACKEND) {
      stats.blockedOutside++; return route.abort();
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (u.pathname === '/auth/v1/authorize') {
      stats.oauth++;
      const redirected = new URL(u.searchParams.get('redirect_to') || FIXTURE_ORIGIN);
      const returnUrl = redirected.origin === FIXTURE_ORIGIN ? redirected.origin + redirected.pathname + redirected.search : FIXTURE_ORIGIN+'/';
      const location = returnUrl+'#access_token='+encodeURIComponent(token())+
        '&refresh_token=synthetic-refresh&token_type=bearer&expires_in=3600';
      return route.fulfill({status:302,headers:{...headers,location}});
    }
    if (u.pathname === '/auth/v1/user') return respond(route,fakeUser);
    if (u.pathname === '/auth/v1/logout') return route.fulfill({status:204,headers});
    if (u.pathname === '/auth/v1/token') return respond(route,{error:'invalid_grant',error_description:'fixture expired'},400);
    if (u.pathname === '/rest/v1/profiles') {
      stats.ownProfile++;
      return restRows(route,[{...baseProfile,role:options.portalAuth==='admin'?'admin':baseProfile.role,whatsapp_verified:verified}]);
    }
    if (u.pathname === '/rest/v1/app_settings') {
      return restRows(route,u.searchParams.get('key') === 'eq.auth_system_mode' ? [{value:mode}] : []);
    }
    if (u.pathname === '/rest/v1/permission_policies') {
      return restRows(route,[{id:'policy-fixture',target_condition:'Publicador',target_funcao:null,
        allowed_tabs:[],allowed_agent_actions:[],blocked_agent_actions:[],data_access_level:'self',
        can_see_sensitive_data:false,publisher_filter_conditions:null,publisher_filter_statuses:null,publisher_filter_exclude_names:null,priority:1,is_active:true}]);
    }
    if (u.pathname === '/rest/v1/user_permission_overrides') return restRows(route,[]);
    if (u.pathname === '/rest/v1/publishers' || u.pathname === '/rest/v1/workbook_parts') {
      stats.rawDenied++;
      // The test fixture enforces the intended security contract; this is not a live RLS test.
      if (request.method()==='GET') return respond(route,[]);
      return respond(route,{message:'Fixture access denied',code:'42501'},403);
    }
    if (u.pathname === '/rest/v1/rpc/get_my_permissions') return respond(route,{condition:'Publicador',funcao:null});
    if (u.pathname === '/rest/v1/rpc/authorize_my_assignments_portal') {
      stats.portalChecks++;
      const body=request.postDataJSON();
      if (body.p_token!=='fixture-token') return respond(route,{authorized:false,reason:'invalid_token'});
      if (options.portalAuth==='admin') return respond(route,{authorized:true,is_admin:true,publisher_name:'Cadastro fictício em prévia',first_access:false,bound_email:null});
      if (options.portalAuth==='valid' && body.p_publisher_id===publisherId && verified)
        return respond(route,{authorized:true,publisher_id:publisherId,publisher_name:'Publicador Fictício',bound_email:email,first_access:true,is_admin:false});
      return respond(route,{authorized:false,reason:options.portalAuth==='verification_required'?'verification_required':'identity_mismatch'});
    }
    if (u.pathname === '/rest/v1/rpc/get_my_workbook_parts') {
      stats.assignments++;
      return respond(route,verified ? [{id:'own-assignment',week_id:'2099-01-05',date:'2099-01-05',week_display:'Semana fictícia',
        section:'Tesouros da Palavra de Deus',tipo_parte:'Discurso de teste',part_title:'Designação fictícia própria',
        seq:1,funcao:'Titular',status:'DESIGNADA',resolved_publisher_id:publisherId,resolved_publisher_name:'Publicador Fictício',year:2099}] : []);
    }
    if (u.pathname === '/functions/v1/send-whatsapp') {
      const body=request.postDataJSON();
      if (body?.action !== 'request_2fa') return respond(route,{success:false},403);
      stats.requests2fa++; issued=true;
      return respond(route,{success:true,message:'Fixture: nenhum WhatsApp enviado'});
    }
    if (u.pathname === '/rest/v1/rpc/verify_whatsapp_auth_code') {
      const body=request.postDataJSON(); stats.verifies2fa++;
      if (options.rateLimitAfter !== undefined && stats.verifies2fa > options.rateLimitAfter) return respond(route,{success:false,error:'rate_limited'});
      if (!issued || body?.p_code !== '123456') return respond(route,{success:false,error:'invalid_or_expired'});
      issued=false;verified=true;
      return respond(route,{success:true,phone:'00000000000'});
    }
    if (u.pathname === '/rest/v1/auth_logs' && request.method()==='POST') {
      const body = request.postDataJSON();
      if (body?.metadata?.code) stats.otpInTelemetry++;
      if (['2fa_failed','2fa_verified','2fa_request'].includes(body?.event_type)) stats.clientOtpEvents++;
      return route.fulfill({status:201,headers});
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) return respond(route,null);
    if (u.pathname.startsWith('/rest/v1/')) return request.method()==='GET' ? restRows(route,[]) : respond(route,{message:'Fixture write denied'},403);
    return respond(route,{message:'Unknown fixture endpoint'},404);
  });
  return stats;
}
export async function simulateGoogleLogin(page: Page) {
  await page.goto('/');
  await page.getByRole('button',{name:/Entrar com Conta Google/}).click();
}
