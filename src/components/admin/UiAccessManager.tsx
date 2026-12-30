/**
 * Painel de Governança das 4 UIs (`governance.ui.*`) — Invariantes V-6 e V-7.
 *
 * Componente 100% isolado no Admin da UI 1: opera exclusivamente via Portão DAV
 * (`runDirectoryListUnified`, `runGovernanceListUiAccess`, `runGovernanceSetUiAccess`),
 * exigindo confirmação humana explícita antes de cada concessão/revogação.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  runDirectoryListUnified,
  runGovernanceGetSyncConfig,
  runGovernanceListUiAccess,
  runGovernanceSetUiAccess,
  type ActionActorContext,
  type GovernanceUiAccessRecord,
} from '../../core/actions';
import type { SyncGovernanceConfig } from '../../core/messaging';
import type { CanonicalCapabilityKey } from '../../contracts/canonicalPublisherContract';
import type { UiShellKey, UnifiedPublisherRecord } from '../../core/directory';
import { useAuth } from '../../context/AuthContext';

const SHELL_OPTIONS: ReadonlyArray<{ key: UiShellKey; label: string; cap: CanonicalCapabilityKey }> = [
  { key: 'classic_rvm', label: 'UI 1 — Console Clássico RVM', cap: 'governance.ui.classic_rvm' },
  { key: 'conversa', label: 'UI 2 — Conversa RVM (Texto/Voz)', cap: 'governance.ui.conversa' },
  { key: 'mobile', label: 'UI 3 — Celular Android (Launcher JSON)', cap: 'governance.ui.mobile' },
  { key: 'desktop_suite', label: 'UI 4 — Console Desktop Modular', cap: 'governance.ui.desktop_suite' },
];

const CAP_TO_SHELL: Record<string, UiShellKey> = {
  'governance.ui.classic_rvm': 'classic_rvm',
  'governance.ui.conversa': 'conversa',
  'governance.ui.mobile': 'mobile',
  'governance.ui.desktop_suite': 'desktop_suite',
};

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface PendingChange {
  publisherId: string;
  publisherName: string;
  shell: UiShellKey;
  grant: boolean;
}

export const UiAccessManager: React.FC = () => {
  const { profile, isAdmin } = useAuth();
  const [publishers, setPublishers] = useState<UnifiedPublisherRecord[]>([]);
  const [grants, setGrants] = useState<GovernanceUiAccessRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pubSearch, setPubSearch] = useState('');
  const [selectedPubId, setSelectedPubId] = useState('');
  const [selectedShell, setSelectedShell] = useState<UiShellKey>('desktop_suite');
  const [grantMode, setGrantMode] = useState<'grant' | 'revoke'>('grant');
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const actor = useMemo<ActionActorContext>(() => {
    const caps = new Set<CanonicalCapabilityKey>();
    if (isAdmin || profile?.role === 'admin') {
      caps.add('governance.console');
      caps.add('governance.permissions');
      caps.add('governance.integrations');
      caps.add('governance.ui.classic_rvm');
      caps.add('governance.ui.conversa');
      caps.add('governance.ui.mobile');
      caps.add('governance.ui.desktop_suite');
      caps.add('congregation.view_all');
    }
    return {
      isAdmin: Boolean(isAdmin || profile?.role === 'admin'),
      actorPublisherId: profile?.publisher_id ?? null,
      capabilities: caps,
    };
  }, [isAdmin, profile?.publisher_id, profile?.role]);

  const loadData = useCallback(async () => {
    if (!actor.isAdmin) return;
    setLoading(true);
    try {
      const [dirRes, uiRes] = await Promise.all([
        runDirectoryListUnified(actor, { shell: 'classic_rvm' }),
        runGovernanceListUiAccess(actor, { shell: 'classic_rvm' }),
      ]);
      if (dirRes.ok && dirRes.data) {
        setPublishers(dirRes.data);
      }
      if (uiRes.ok && uiRes.data) {
        setGrants(uiRes.data);
      } else if (!uiRes.ok) {
        setFeedback({ kind: 'err', text: uiRes.error || 'Falha ao consultar concessões de UI.' });
      }
    } finally {
      setLoading(false);
    }
  }, [actor]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredPublishers = useMemo(() => {
    const q = normalize(pubSearch);
    if (!q) return publishers;
    return publishers.filter((p) =>
      normalize(`${p.name} ${p.condition} ${p.fieldGroupName || ''}`).includes(q)
    );
  }, [publishers, pubSearch]);

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPubId) {
      setFeedback({ kind: 'err', text: 'Selecione um publicador.' });
      return;
    }
    const pub = publishers.find((p) => p.id === selectedPubId);
    setPending({
      publisherId: selectedPubId,
      publisherName: pub?.name || selectedPubId,
      shell: selectedShell,
      grant: grantMode === 'grant',
    });
  };

  const handleConfirm = async () => {
    if (!pending) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await runGovernanceSetUiAccess(
        {
          publisherId: pending.publisherId,
          shell: pending.shell,
          grant: pending.grant,
        },
        actor,
        { shell: 'classic_rvm', confirmed: true }
      );
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.error || 'Falha ao aplicar concessão V-6.' });
        return;
      }
      const shellLabel = SHELL_OPTIONS.find((s) => s.key === pending.shell)?.label || pending.shell;
      setFeedback({
        kind: 'ok',
        text: `${pending.grant ? 'Concedido' : 'Revogado'} acesso a "${shellLabel}" para ${pending.publisherName}.`,
      });
      setPending(null);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  if (!actor.isAdmin) {
    return (
      <div style={{ padding: '20px', color: '#f59e0b' }}>
        🔒 Acesso restrito ao Administrador Técnico (Trava Dura SQL V-6).
      </div>
    );
  }

  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div
        style={{
          background: '#0f172a',
          border: '1px solid #334155',
          borderRadius: '10px',
          padding: '14px 16px',
          fontSize: '0.85rem',
          color: '#cbd5e1',
          lineHeight: 1.5,
        }}
      >
        <strong>Proteção V-7 (Concessão em 2 Níveis):</strong> liberar a entrada em uma UI (Nível 1:{' '}
        <code>governance.ui.*</code>) <strong>não</strong> amplia as permissões internas do usuário —
        dentro da UI, cada aba/botão continua filtrado pelas suas capabilities de domínio (Nível 2) sob
        trava dura SQL V-6.
      </div>

      {feedback && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: '8px',
            fontSize: '0.85rem',
            background: feedback.kind === 'ok' ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)',
            border: `1px solid ${feedback.kind === 'ok' ? '#10b981' : '#ef4444'}`,
            color: feedback.kind === 'ok' ? '#6ee7b7' : '#fca5a5',
          }}
        >
          {feedback.text}
        </div>
      )}

      {pending && (
        <div
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            background: 'rgba(245,158,11,0.12)',
            border: '1px solid #f59e0b',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ fontSize: '0.88rem', color: '#fef3c7' }}>
            <strong>Confirmar mutação DAV (<code>governance.setUiAccess</code>):</strong>{' '}
            {pending.grant ? 'Conceder' : 'Revogar'}{' '}
            <strong>{SHELL_OPTIONS.find((s) => s.key === pending.shell)?.label}</strong> para{' '}
            <strong>{pending.publisherName}</strong>?
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm()}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: 'none',
                background: pending.grant ? '#10b981' : '#ef4444',
                color: '#fff',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {busy ? 'Aplicando...' : 'Confirmar'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPending(null)}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: '1px solid #475569',
                background: 'transparent',
                color: '#cbd5e1',
                cursor: 'pointer',
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <form
        onSubmit={handleRequestSubmit}
        style={{
          background: '#1e293b',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '10px',
          padding: '16px',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '12px',
          alignItems: 'end',
        }}
      >
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem', color: '#94a3b8' }}>
          Filtrar Publicador
          <input
            type="search"
            value={pubSearch}
            onChange={(e) => setPubSearch(e.target.value)}
            placeholder="Digite nome ou grupo..."
            style={{
              padding: '8px 10px',
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '6px',
              color: '#e2e8f0',
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem', color: '#94a3b8' }}>
          Publicador ({filteredPublishers.length})
          <select
            value={selectedPubId}
            onChange={(e) => setSelectedPubId(e.target.value)}
            required
            style={{
              padding: '8px 10px',
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '6px',
              color: '#e2e8f0',
            }}
          >
            <option value="">Selecione...</option>
            {filteredPublishers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.condition}{p.fieldGroupName ? ` · ${p.fieldGroupName}` : ''})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem', color: '#94a3b8' }}>
          Interface (Shell)
          <select
            value={selectedShell}
            onChange={(e) => setSelectedShell(e.target.value as UiShellKey)}
            style={{
              padding: '8px 10px',
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '6px',
              color: '#e2e8f0',
            }}
          >
            {SHELL_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.8rem', color: '#94a3b8' }}>
          Ação
          <select
            value={grantMode}
            onChange={(e) => setGrantMode(e.target.value as 'grant' | 'revoke')}
            style={{
              padding: '8px 10px',
              background: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '6px',
              color: '#e2e8f0',
            }}
          >
            <option value="grant">Conceder entrada</option>
            <option value="revoke">Revogar entrada</option>
          </select>
        </label>

        <button
          type="submit"
          style={{
            padding: '9px 14px',
            borderRadius: '8px',
            border: 'none',
            background: '#2563eb',
            color: '#fff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Revisar alteração
        </button>
      </form>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#e2e8f0' }}>
          Concessões Ativas ({grants.length})
        </h4>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          style={{
            padding: '6px 12px',
            borderRadius: '6px',
            border: '1px solid #334155',
            background: '#0f172a',
            color: '#cbd5e1',
            cursor: 'pointer',
            fontSize: '0.8rem',
          }}
        >
          {loading ? 'Atualizando...' : '🔄 Atualizar'}
        </button>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #334155', color: '#94a3b8', textAlign: 'left' }}>
              <th style={{ padding: '8px' }}>Publicador</th>
              <th style={{ padding: '8px' }}>Portão (Capability)</th>
              <th style={{ padding: '8px' }}>Origem</th>
              <th style={{ padding: '8px' }}>Concedido em</th>
              <th style={{ padding: '8px' }}>Ação</th>
            </tr>
          </thead>
          <tbody>
            {grants.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ padding: '14px 8px', color: '#94a3b8' }}>
                  Nenhuma concessão manual registrada além dos Administradores Técnicos.
                </td>
              </tr>
            ) : (
              grants.map((g, idx) => {
                const shell = CAP_TO_SHELL[g.uiCapability];
                return (
                  <tr
                    key={`${g.publisherId}-${g.uiCapability}-${idx}`}
                    style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}
                  >
                    <td style={{ padding: '8px', fontWeight: 600, color: '#f1f5f9' }}>{g.publisherName}</td>
                    <td style={{ padding: '8px', fontFamily: 'monospace', color: '#93c5fd' }}>
                      {g.uiCapability}
                    </td>
                    <td style={{ padding: '8px', color: '#cbd5e1' }}>{g.source}</td>
                    <td style={{ padding: '8px', fontFamily: 'monospace', color: '#94a3b8' }}>
                      {g.grantedAt.slice(0, 10)}
                    </td>
                    <td style={{ padding: '8px' }}>
                      {shell && (
                        <button
                          type="button"
                          onClick={() =>
                            setPending({
                              publisherId: g.publisherId,
                              publisherName: g.publisherName,
                              shell,
                              grant: false,
                            })
                          }
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            border: '1px solid #ef4444',
                            background: 'transparent',
                            color: '#fca5a5',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                          }}
                        >
                          Revogar
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export function SyncGovernanceSummary() {
  const { profile, isAdmin } = useAuth();
  const [syncCfg, setSyncCfg] = useState<SyncGovernanceConfig | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active=true;
    if (!isAdmin || profile?.role !== 'admin') { setError('Acesso restrito ao Administrador Técnico.'); return; }
    const actor: ActionActorContext = {isAdmin:true,actorPublisherId:profile.publisher_id ?? null,capabilities:new Set(['governance.integrations','governance.ui.classic_rvm'])};
    void runGovernanceGetSyncConfig({}, actor, {shell:'classic_rvm'}).then(res=>{if(active){if(res.ok && res.data)setSyncCfg(res.data);else setError(res.error || 'Falha ao consultar Sync.');}});
    return ()=>{active=false;};
  },[isAdmin,profile?.role,profile?.publisher_id]);
  if(error) return <p role="alert" style={{padding:16}}>{error}</p>;
  if(!syncCfg) return <p style={{padding:16}}>Consultando estado DAV do Sync...</p>;
  return <div style={{padding:16}}><div
        style={{
          background: '#0f172a',
          border: '1px solid rgba(56,189,248,0.45)',
          borderRadius: '10px',
          padding: '12px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ fontSize: '0.84rem', color: '#e2e8f0', lineHeight: 1.45 }}>
          <strong style={{ color: '#7dd3fc' }}>Console Sync Local (Exclusivo Admin Técnico)</strong>
          <div style={{ color: '#94a3b8', fontSize: '0.78rem', marginTop: '2px' }}>
            Status bidirecional:{' '}
            <strong style={{ color: syncCfg?.enabled ? '#4ade80' : '#fbbf24' }}>
              {syncCfg?.enabled ? 'ATIVO' : 'PAUSADO'}
            </strong>{' '}
            · Modo: <code>{syncCfg?.mode ?? 'dry_run'}</code> · Gestão completa da chave na aba Governança da UI 4.
          </div>
        </div>
        <a
          href={syncCfg?.localConsoleUrl || 'http://localhost:4610'}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            padding: '7px 14px',
            borderRadius: '8px',
            background: '#0284c7',
            color: '#ffffff',
            fontWeight: 600,
            fontSize: '0.82rem',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          {syncCfg?.localConsoleLabel || 'Console Sync Local'} ↗
        </a>
      </div></div>;
}
