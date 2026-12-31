import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { installDom } from '../../test/componentTestUtils';

test('orphan audit: schema, pagination, truthful UI and protected historical records', async () => {
    const originalFetch = globalThis.fetch;
    const oldUrl = process.env.VITE_SUPABASE_URL;
    const oldKey = process.env.VITE_SUPABASE_ANON_KEY;
    process.env.VITE_SUPABASE_URL = 'https://fixture.test.invalid';
    process.env.VITE_SUPABASE_ANON_KEY = 'synthetic-only';
    globalThis.fetch = async () => { throw new Error('No network from fixture'); };
    const { supabase } = await import('../../lib/supabase');
    const { OrphanAuditPanel, fetchOrphanRows, canClearOrphanGroup } = await import('./OrphanAuditPanel');
    const dom = installDom();
    const { render, waitFor, fireEvent } = await import('@testing-library/react');
    const originalFrom = supabase.from;
    type Row = Awaited<ReturnType<typeof fetchOrphanRows>>[number];
    const row: Row = {id:'p1',raw_publisher_name:'3. Leitura',week_id:'2026-01-01',seq:1,part_title:'Parte ficticia',year:2026,date:'2026-01-01',status:'CONCLUIDA',is_chairman_derived:false};
    let rows: Row[] = [];
    let failAt = -1;
    let inconsistentCount = false;
    let repeatId = false;
    let updateCalls = 0;
    let updateAllowed = false;
    const writeFilters: Array<[string, unknown[]]> = [];
    const pages: number[] = [];
    Object.defineProperty(supabase,'from',{configurable:true,value:(table:string)=>{
        assert.equal(table,'workbook_parts');
        let writing=false;
        const remember=(method:string,args:unknown[])=>{if(writing) writeFilters.push([method,args]);return builder;};
        const builder={
            select:(columns:string,opts?:{count?:string})=>{
                if(writing){
                    assert.equal(columns,'id');
                    const ids=rows.map(r=>({id:r.id}));
                    rows=[];
                    return Promise.resolve({data:ids,error:null});
                }
                assert.ok(columns.includes('part_title'));
                assert.ok(!columns.includes('titulo_parte'));
                assert.equal(opts?.count,'exact');
                return builder;
            },
            is:(...args:unknown[])=>remember('is',args),not:()=>builder,neq:()=>builder,order:()=>builder,
            in:(...args:unknown[])=>remember('in',args),eq:(...args:unknown[])=>remember('eq',args),
            gte:(...args:unknown[])=>remember('gte',args),or:(...args:unknown[])=>remember('or',args),
            range:async (start:number,end:number)=>{
                pages.push(start);
                if(start===failAt) return {data:null,error:{message:'fixture read failed'},count:null};
                const data=rows.slice(start,end+1);
                if(repeatId && start>0 && data.length) data[0]=rows[0];
                return {data,error:null,count:inconsistentCount && start>0 ? rows.length+1: rows.length};
            },
            update:(payload:unknown)=>{
                updateCalls++;
                if(!updateAllowed) throw new Error('fixture must never write history');
                assert.deepEqual(payload,{raw_publisher_name:'',resolved_publisher_id:null,resolved_publisher_name:null,status:'PENDENTE'});
                writing=true; return builder;
            },
        };
        return builder;
    }});
    try {
        // Multi-page data and stable bounds.
        rows=Array.from({length:501},(_,i)=>({...row,id:'row-'+i}));
        assert.equal((await fetchOrphanRows()).length,501);
        assert.deepEqual(pages.splice(0),[0,500]);
        failAt=500; await assert.rejects(fetchOrphanRows(),/incompleta/);
        failAt=-1; inconsistentCount=true; await assert.rejects(fetchOrphanRows(),/incompleta/);
        inconsistentCount=false; repeatId=true; await assert.rejects(fetchOrphanRows(),/repetido/);
        repeatId=false;

        // A failed load must never claim zero or retain stale results.
        rows=[row,{...row,id:'p2',raw_publisher_name:'5. Cântico',is_chairman_derived:true}];
        failAt=0;
        const view = render(React.createElement(OrphanAuditPanel));
        await waitFor(()=>assert.match(view.getByRole('alert').textContent||'',/Nenhum resultado foi confirmado/));
        assert.doesNotMatch(view.container.textContent||'',/Nenhuma referência nominal sem ID foi encontrada/);
        failAt=-1;
        fireEvent.click(view.getByRole('button',{name:/Recarregar/}));
        await waitFor(()=>assert.match(view.container.textContent||'',/2 grupo\(s\).*2 parte\(s\).*1 derivada\(s\).*2 concluída\(s\)/));
        for (const b of view.getAllByRole('button',{name:/Limpar lote/})) {
            assert.equal((b as HTMLButtonElement).disabled,true);
            fireEvent.click(b);
        }
        fireEvent.click(view.getAllByRole('button',{name:/Inspecionar/})[0]);
        await waitFor(()=>assert.match(view.container.textContent||'',/Parte ficticia/));
        failAt=0;
        fireEvent.click(view.getByRole('button',{name:/Recarregar/}));
        await waitFor(()=>assert.match(view.getByRole('alert').textContent||'',/Nenhum resultado foi confirmado/));
        assert.doesNotMatch(view.container.textContent||'',/2 grupo\(s\)|Nenhuma referência nominal sem ID foi encontrada/);
        rows=[];failAt=-1;
        fireEvent.click(view.getByRole('button',{name:/Recarregar/}));
        await waitFor(()=>assert.match(view.container.textContent||'',/Nenhuma referência nominal sem ID foi encontrada/));
        assert.equal(updateCalls,0);

        const future={...row,status:'PENDENTE',date:'2099-01-01'};
        const group={rawName:row.raw_publisher_name,parts:[future],looksInvalid:true};
        assert.equal(canClearOrphanGroup(group,'2026-12-31'),true);
        assert.equal(canClearOrphanGroup({...group,looksInvalid:false},'2026-12-31'),false);
        assert.equal(canClearOrphanGroup({...group,parts:[row]},'2026-12-31'),false);
        assert.equal(canClearOrphanGroup({...group,parts:[{...future,date:'2026-01-01'}]},'2026-12-31'),false);
        assert.equal(canClearOrphanGroup({...group,parts:[{...future,is_chairman_derived:true}]},'2026-12-31'),false);
        assert.equal(canClearOrphanGroup({...group,parts:[{...future,status:'DESIGNADA'}]},'2026-12-31'),false);
        assert.equal(canClearOrphanGroup({...group,parts:[future,row]},'2026-12-31'),false);

        // Only the synthetic eligible case may invoke the existing guarded write.
        updateAllowed=true; rows=[future];
        const oldConfirm=window.confirm;
        window.confirm=()=>true;
        try {
            fireEvent.click(view.getByRole('button',{name:/Recarregar/}));
            await waitFor(()=>assert.equal((view.getByRole('button',{name:/Limpar lote/}) as HTMLButtonElement).disabled,false));
            fireEvent.click(view.getByRole('button',{name:/Limpar lote/}));
            await waitFor(()=>assert.match(view.container.textContent||'',/Nenhuma referência nominal sem ID foi encontrada/));
            assert.equal(updateCalls,1);
            assert.deepEqual(writeFilters.map(([method,args])=>[method,args[0]]),[
                ['in','id'],['is','resolved_publisher_id'],['in','raw_publisher_name'],
                ['eq','status'],['gte','date'],['or','is_chairman_derived.is.null,is_chairman_derived.eq.false']
            ]);
        } finally {window.confirm=oldConfirm;}
    } finally {
        Object.defineProperty(supabase,'from',{configurable:true,value:originalFrom});
        globalThis.fetch = originalFetch;
        if(oldUrl===undefined) delete process.env.VITE_SUPABASE_URL; else process.env.VITE_SUPABASE_URL=oldUrl;
        if(oldKey===undefined) delete process.env.VITE_SUPABASE_ANON_KEY; else process.env.VITE_SUPABASE_ANON_KEY=oldKey;
        dom.cleanup();
    }
});
