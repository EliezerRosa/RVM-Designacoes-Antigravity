import { test, expect } from '@playwright/test';
import { installAuthFixture } from './auth-fixture';

test('Admin audit uses real schema, distinguishes failure and preserves historical rows', async ({page,context})=>{
    test.setTimeout(120000);
    await installAuthFixture(context,{portalAuth:'admin'});
    let mode:'rows'|'error'|'empty'='error';
    let auditCalls=0;
    let writes=0;
    const rows=[{
        id:'00000000-0000-4000-8000-0000000000b1', raw_publisher_name:'3. Leitura ficticia',
        week_id:'2026-01-01', date:'2026-01-01', seq:3, part_title:'Parte ficticia',
        year:2026,status:'CONCLUIDA',is_chairman_derived:false
    },{
        id:'00000000-0000-4000-8000-0000000000b2',raw_publisher_name:'5. Cantico ficticio',
        week_id:'2026-01-01',date:'2026-01-01',seq:5,part_title:'Parte derivada ficticia',
        year:2026,status:'CONCLUIDA',is_chairman_derived:true
    }];
    await context.route('**/rest/v1/workbook_parts?*',async route=>{
        const req=route.request(), u=new URL(req.url());
        if(req.method()!=='GET'){writes++; return route.abort();}
        const select=u.searchParams.get('select')||'';
        if(!select.includes('raw_publisher_name')||u.searchParams.get('resolved_publisher_id')!=='is.null') return route.fallback();
        auditCalls++;
        expect(select).toContain('part_title');
        expect(select).not.toContain('titulo_parte');
        const headers={'access-control-allow-origin':'*','access-control-expose-headers':'content-range','content-range':mode==='rows'?'0-1/2':'*/0'};
        if(mode==='error') return route.fulfill({status:400,json:{code:'fixture',message:'fixture query failed'},headers});
        return route.fulfill({status:200,json:mode==='rows'?rows:[],headers});
    });
    await page.goto('/',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:/Entrar com Conta Google/}).click();
    await page.getByRole('button',{name:/Admin$/}).click();
    await page.getByRole('tab',{name:/Auditoria de Órfãs/}).click();
    const panel=page.getByRole('tabpanel',{name:/Auditoria de Órfãs/});
    await expect(panel.getByRole('alert')).toContainText('Nenhum resultado foi confirmado');
    await expect(panel.getByText(/Nenhuma referência nominal sem ID foi encontrada/)).toHaveCount(0);
    mode='rows';
    await panel.getByRole('button',{name:/Recarregar/}).click();
    await expect(panel.getByText(/2 grupo\(s\).*2 parte\(s\)/)).toBeVisible();
    await expect(panel.getByText(/1 derivada\(s\).*2 concluída\(s\)/)).toBeVisible();
    const buttons=panel.getByRole('button',{name:/Limpar lote/});
    await expect(buttons).toHaveCount(2);
    for(const button of await buttons.all()) await expect(button).toBeDisabled();
    await panel.getByRole('button',{name:/Inspecionar/}).first().click();
    await expect(panel.getByText('Parte ficticia',{exact:true})).toBeVisible();
    mode='error';
    await panel.getByRole('button',{name:/Recarregar/}).click();
    await expect(panel.getByRole('alert')).toBeVisible();
    await expect(panel.getByRole('button',{name:/Limpar lote/})).toHaveCount(0);
    mode='empty';
    await panel.getByRole('button',{name:/Recarregar/}).click();
    await expect(panel.getByText(/Nenhuma referência nominal sem ID foi encontrada/)).toBeVisible();
    expect(auditCalls).toBeGreaterThanOrEqual(4);
    expect(writes).toBe(0);
});
