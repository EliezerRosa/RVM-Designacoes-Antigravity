import {test,expect} from '@playwright/test';
import {installAuthFixture} from './auth-fixture';
const url = (id:string) => '/?portal=my-assignments&publisher_id='+id+'&token=fixture-token';
test('portal route retains link on simulated Google OAuth and loads only verified assignment', async ({page,context})=>{
    const stats=await installAuthFixture(context,{portalAuth:'valid'});
    await page.goto(url('publisher-fixture'));
    await page.getByRole('button',{name:/Entrar com Google/}).click();
    await expect(page).toHaveURL(/portal=my-assignments/);
    await expect(page.getByText('Designação fictícia própria',{exact:true})).toBeVisible();
    expect(stats.portalChecks).toBeGreaterThan(0);
    expect(stats.assignments).toBeGreaterThan(0);
});
test('portal route denies unverified profile before requesting designations', async ({page,context})=>{
    const stats=await installAuthFixture(context,{portalAuth:'verification_required',verified:false});
    await page.goto(url('publisher-fixture'));
    await page.getByRole('button',{name:/Entrar com Google/}).click();
    await expect(page.getByText(/cadastro ainda precisa ser vinculado ou verificado/)).toBeVisible();
    expect(stats.assignments).toBe(0);
});
test('portal route denies stolen link before requesting designations', async ({page,context})=>{
    const stats=await installAuthFixture(context,{portalAuth:'identity_mismatch'});
    await page.goto(url('other-fixture'));
    await page.getByRole('button',{name:/Entrar com Google/}).click();
    await expect(page.getByText(/link pertence a outra identidade/)).toBeVisible();
    expect(stats.assignments).toBe(0);
});
test('admin preview retains target label without rendering another identity assignment', async ({page,context})=>{
    await installAuthFixture(context,{portalAuth:'admin'});
    await page.goto(url('other-fixture'));
    await page.getByRole('button',{name:/Entrar com Google/}).click();
    await expect(page.getByText(/Cadastro fictício em prévia/)).toBeVisible();
    await expect(page.getByText('[Admin]',{exact:true})).toBeVisible();
    await expect(page.getByText('Nenhuma designação futura encontrada.')).toBeVisible();
    await expect(page.getByText('Designação fictícia própria',{exact:true})).toHaveCount(0);
});
