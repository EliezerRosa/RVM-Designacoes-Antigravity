import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient as sdkCreateClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { serverKey, publicKey, apiHeaders, internalHeaders, isInternal, wrapClient } from '../_shared/credentials.ts';
const createClient = wrapClient(sdkCreateClient);
const readEnv = (name: string) => Deno.env.get(name);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/**
 * Edge Function: trigger-github-workflow
 * 
 * Finalidade Primária: Acionamento sob demanda e consulta de status de testes E2E
 * Playwright executados via ActionDiagnosticPanel (Aba E2E) no painel de administração.
 * Suporta workflow_id customizado caso outros workflows necessitem de acionamento autenticado.
 */

const REPO_OWNER = Deno.env.get('GITHUB_REPO_OWNER') ?? 'EliezerRosa';
const REPO_NAME = Deno.env.get('GITHUB_REPO_NAME') ?? 'RVM-Designacoes-Antigravity';
const DEFAULT_WORKFLOW_ID = 'playwright.yml';
const ALLOWED_WORKFLOWS = new Set(['playwright.yml', 'status-pdf-bot.yml']);

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      publicKey(readEnv) ?? '',
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } }
    );

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 });
    }

    // Hardening Onda F4: somente Administrador Técnico (`is_admin()`) pode acionar workflows GitHub
    const { data: isAdmin, error: adminErr } = await supabase.rpc('is_admin');
    if (adminErr || isAdmin !== true) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: apenas o Administrador Técnico pode acionar workflows.' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
      );
    }

    const bodyJson = await req.json();
    const { action, workflow_id, inputs } = bodyJson;
    const targetWorkflow = workflow_id || DEFAULT_WORKFLOW_ID;
    if (!ALLOWED_WORKFLOWS.has(targetWorkflow)) {
      return new Response(
        JSON.stringify({ error: `Workflow não permitido: ${targetWorkflow}` }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }
    const GITHUB_PAT = Deno.env.get('GITHUB_PAT');

    if (!GITHUB_PAT) {
      return new Response(JSON.stringify({ error: 'GITHUB_PAT secret not configured in Supabase' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 });
    }

    if (action === 'trigger') {
      const response = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${targetWorkflow}/dispatches`, {
        method: 'POST',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${GITHUB_PAT}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ ref: 'main', inputs: inputs || {} }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`GitHub API Error: ${errorText}`);
      }

      return new Response(JSON.stringify({ success: true, message: `Workflow ${targetWorkflow} triggered` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    } 
    
    if (action === 'status') {
      // Get the latest run for this workflow
      const response = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${targetWorkflow}/runs?per_page=1`, {
        method: 'GET',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': `Bearer ${GITHUB_PAT}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });

      if (!response.ok) throw new Error('Failed to fetch runs');
      const data = await response.json();
      const run = data.workflow_runs[0];

      return new Response(JSON.stringify({ 
        success: true, 
        run: run ? {
          id: run.id,
          status: run.status,
          conclusion: run.conclusion,
          html_url: run.html_url,
          created_at: run.created_at,
          updated_at: run.updated_at
        } : null 
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 });

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    });
  }
});
