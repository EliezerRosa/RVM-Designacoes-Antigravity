import { test, expect } from '@playwright/test';
import { installAuthFixture, simulateGoogleLogin } from './auth-fixture';

test.describe('Login & Authentication Resilience (isolated browser fixtures)', () => {
  test('invalid OAuth hash is cleared, login stays reachable', async ({ page, context }) => {
    await installAuthFixture(context);
    await page.goto('/#access_token=invalid_token-with_chars.exp123');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading',{name:'RVM Designações'})).toBeVisible();
    await expect(page.getByRole('button',{name:/Entrar com Conta Google/})).toBeVisible({timeout:12000});
  });

  test('biometric fallback offers Google when the browser cannot support biometrics', async ({ page, context }) => {
    await installAuthFixture(context,{authMode:'flexible'});
    await page.addInitScript(() => {
      localStorage.setItem('rvm_last_device_user','publicador@example.invalid');
      Object.defineProperty(window, 'isSecureContext', {value:false,configurable:true});
      Object.defineProperty(window, 'PublicKeyCredential', {value:undefined,configurable:true});
    });
    await page.goto('/');
    await page.getByRole('button',{name:/Entrar com Biometria/}).click();
    await expect(page.getByText(/Biometria não suportada neste navegador/)).toBeVisible();
    await expect(page.getByRole('button',{name:/Entrar com Conta Google/})).toBeVisible({timeout:12000});
  });

  test('expired session is rejected and login stays reachable', async ({ page, context }) => {
    await installAuthFixture(context);
    await page.addInitScript(() => {
      localStorage.setItem('rvm-designacoes-auth',JSON.stringify({
        access_token:'fake', refresh_token:'fake', expires_at:Math.floor(Date.now()/1000)-3600,
      }));
    });
    await page.goto('/');
    await expect(page.getByRole('button',{name:/Entrar com Conta Google/})).toBeVisible({timeout:12000});
  });

  test('verified publicador sees only own assignments, no admin UI (browser contract)', async ({ page, context }) => {
    const stats=await installAuthFixture(context,{verified:true});
    await simulateGoogleLogin(page);
    await expect(page.getByRole('heading',{name:'Minhas Designações'})).toBeVisible();
    await expect(page.getByText('Designação fictícia própria',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:/Administração|Publicadores|Importar Apostila|Gerar Designações/})).toHaveCount(0);
    expect(stats.oauth).toBe(1);
    expect(stats.assignments).toBeGreaterThan(0);
    expect(stats.ownProfile).toBeGreaterThan(0);
    expect(stats.requests2fa).toBe(0);
  });

  test('unverified publicador stays gated until a correct simulated WhatsApp challenge', async ({ page, context }) => {
    const stats=await installAuthFixture(context,{verified:false,authMode:'google_whatsapp_2fa'});
    await simulateGoogleLogin(page);
    await expect(page.getByText('Verificação em 2 Etapas',{exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:'Minhas Designações'})).toHaveCount(0);
    expect(stats.assignments).toBe(0);
    await page.getByPlaceholder('Ex: 27999999999').fill('123');
    await page.getByRole('button',{name:/Solicitar Código/}).click();
    await expect(page.getByText('Informe um número de WhatsApp válido com DDD.')).toBeVisible();
    expect(stats.requests2fa).toBe(0);
    await page.getByPlaceholder('Ex: 27999999999').fill('00000000000');
    await page.getByRole('button',{name:/Solicitar Código/}).click();
    await expect(page.getByPlaceholder('000000')).toBeVisible();
    expect(stats.requests2fa).toBe(1);
    await page.getByPlaceholder('000000').fill('123');
    await page.getByRole('button',{name:/Verificar e Entrar/}).click();
    await expect(page.getByText('O código deve ter 6 dígitos.')).toBeVisible();
    expect(stats.verifies2fa).toBe(0);
    await page.getByPlaceholder('000000').fill('111111');
    await page.getByRole('button',{name:/Verificar e Entrar/}).click();
    await expect(page.getByText('Código inválido ou expirado.')).toBeVisible();
    expect(stats.verifies2fa).toBe(1);
    await expect(page.getByRole('heading',{name:'Minhas Designações'})).toHaveCount(0);
    expect(stats.assignments).toBe(0);
    await page.getByPlaceholder('000000').fill('123456');
    await page.getByRole('button',{name:/Verificar e Entrar/}).click();
    await expect(page.getByRole('heading',{name:'Minhas Designações'})).toBeVisible();
    await expect(page.getByText('Designação fictícia própria',{exact:true})).toBeVisible();
    expect(stats.verifies2fa).toBe(2);
    expect(stats.otpInTelemetry).toBe(0);
    expect(stats.clientOtpEvents).toBe(0);
    await expect(page.getByText('Verificação em 2 Etapas',{exact:true})).toHaveCount(0);
  });
  test('server rate limit is visible and does not unlock the publicador', async ({page, context}) => {
    const stats=await installAuthFixture(context,{verified:false,authMode:'google_whatsapp_2fa',rateLimitAfter:1});
    await simulateGoogleLogin(page);
    await page.getByPlaceholder('Ex: 27999999999').fill('00000000000');
    await page.getByRole('button',{name:/Solicitar Código/}).click();
    await page.getByPlaceholder('000000').fill('111111');
    await page.getByRole('button',{name:/Verificar e Entrar/}).click();
    await expect(page.getByText('Código inválido ou expirado.')).toBeVisible();
    await page.getByPlaceholder('000000').fill('123456');
    await page.getByRole('button',{name:/Verificar e Entrar/}).click();
    await expect(page.getByText('Muitas tentativas. Aguarde 10 minutos.')).toBeVisible();
    expect(stats.assignments).toBe(0);
    expect(stats.clientOtpEvents).toBe(0);
    expect(stats.otpInTelemetry).toBe(0);
  });
});
