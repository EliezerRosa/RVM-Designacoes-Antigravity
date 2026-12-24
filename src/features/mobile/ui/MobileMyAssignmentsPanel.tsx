/**
 * Painel Unificado S-89 & Inversão Bilateral FSM na UI 3 (`src/features/mobile/ui/MobileMyAssignmentsPanel.tsx`).
 *
 * Espelha exatamente o fluxo do WhatsApp (Z-API) para o publicador logado:
 * - Titular: vê os 3 botões no próprio cartão S-89 (`✅ Confirmar`, `❌ Não poderei`, `🔄 Trocar p/ Ajudante`),
 *   com aviso de dependência de aceite do parceiro e regra 1-shot.
 * - Parceiro afetado: vê exclusivamente `✅ Aceitar inversão` / `❌ Manter como está` nos pedidos recebidos
 *   (mesma RPC atômica do WhatsApp; quem responder primeiro vence sem corrida).
 * - 100% via DAV (`src/core/actions/`); zero escrita direta e zero import de motor legado.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  runMidweekListFsmRoleInversions,
  runSelfConfirmOrRefuseAssignment,
  runSelfGetFamilyContext,
  runSelfQueryMyAssignments,
  runSelfRequestFsmRoleInversion,
  runSelfRespondFsmRoleInversion,
  type ActionActorContext,
} from '../../../core/actions';
import type { AssignmentBoardRow, FsmRoleInversionRequestRecord } from '../../../core/lifecycle';
import type { FamilyContextData } from '../../../core/secretariat';
import { humanizeFsmInversionStatusPt } from '../../../core/humanizePt';
import type { LauncherAgendaEvent } from '../launcher';
import { FamilyContextBar } from './FamilyContextBar';
import { MyFamilyDelegationCard } from './MyFamilyDelegationCard';

function formatDateBr(raw?: string | null): string {
  if (!raw) return '—';
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(raw);
}

function isFsmDemoRow(row: AssignmentBoardRow): boolean {
  const norm = (s?: string | null) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const titleNorm = norm(row.part_title || row.tipo_parte);
  const descNorm = norm(row.descricao);
  const modNorm = norm(row.modalidade);
  if (titleNorm.includes('o que voce diria') || titleNorm.includes('leitura')) return false;
  if (titleNorm.includes('explicando')) {
    const descStartsDemo = /^demonstrac/.test(descNorm);
    const isSpeech =
      modNorm.includes('discurso') ||
      (!descStartsDemo && (titleNorm.includes('discurso') || /^discurso\b/.test(descNorm)));
    return !isSpeech;
  }
  if (modNorm.includes('demonstrac')) return true;
  return (
    titleNorm.includes('iniciando') ||
    titleNorm.includes('cultivando') ||
    titleNorm.includes('fazendo disc')
  );
}

type PendingUiAction =
  | { kind: 'confirm'; part: AssignmentBoardRow }
  | { kind: 'refuse'; part: AssignmentBoardRow }
  | { kind: 'invert-request'; part: AssignmentBoardRow }
  | { kind: 'invert-respond'; inv: FsmRoleInversionRequestRecord; decision: 'accept' | 'decline' };

export interface MobileMyAssignmentsPanelProps {
  readonly mode: 'assignments' | 'confirm-s89' | 'inversions';
  readonly actor: ActionActorContext;
  readonly upcomingEvents: readonly LauncherAgendaEvent[];
  readonly onDataMutated?: () => void;
}

export function MobileMyAssignmentsPanel({
  mode,
  actor,
  upcomingEvents,
  onDataMutated,
}: MobileMyAssignmentsPanelProps) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [myParts, setMyParts] = useState<AssignmentBoardRow[]>([]);
  const [inversions, setInversions] = useState<FsmRoleInversionRequestRecord[]>([]);
  const [pendingAction, setPendingAction] = useState<PendingUiAction | null>(null);
  const [refusalReason, setRefusalReason] = useState('');

  // Fallback opcional de token manual no modo confirm-s89
  const [manualToken, setManualToken] = useState('');
  const [manualDecision, setManualDecision] = useState<'confirmed' | 'refused'>('confirmed');

  const selfPubId = actor.actorPublisherId ? String(actor.actorPublisherId) : '';
  const [familyContext, setFamilyContext] = useState<FamilyContextData | null>(null);
  const [activeTargetId, setActiveTargetId] = useState<string>(selfPubId);

  useEffect(() => {
    if (selfPubId && !activeTargetId) {
      setActiveTargetId(selfPubId);
    }
  }, [activeTargetId, selfPubId]);

  const confirmableDelegators = (familyContext?.delegators || []).filter(
    (d) => d.isActive && d.canConfirmAssignments
  );
  const effectiveTargetId = activeTargetId || selfPubId;
  const isActingAsDelegate = Boolean(selfPubId && effectiveTargetId && effectiveTargetId !== selfPubId);
  const activeDelegator = isActingAsDelegate
    ? confirmableDelegators.find((d) => d.delegatorPublisherId === effectiveTargetId) || null
    : null;

  const loadFamilyContext = useCallback(async () => {
    if (!selfPubId) return;
    const res = await runSelfGetFamilyContext({}, actor, { shell: 'mobile' });
    if (res.ok && res.data) {
      setFamilyContext(res.data);
    }
  }, [actor, selfPubId]);

  useEffect(() => {
    void loadFamilyContext();
  }, [loadFamilyContext]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [partsRes, invRes] = await Promise.all([
        mode === 'inversions'
          ? Promise.resolve({ ok: true, data: [] as AssignmentBoardRow[] })
          : runSelfQueryMyAssignments(
              effectiveTargetId ? { publisherId: effectiveTargetId } : {},
              actor,
              { shell: 'mobile' }
            ),
        isActingAsDelegate
          ? Promise.resolve({ ok: true, data: [] as FsmRoleInversionRequestRecord[] })
          : runMidweekListFsmRoleInversions(
              { status: mode === 'inversions' ? 'all' : 'pending' },
              actor,
              { shell: 'mobile' }
            ),
      ]);

      if (partsRes.ok && Array.isArray(partsRes.data)) {
        setMyParts(partsRes.data);
      }
      if (invRes.ok && Array.isArray(invRes.data)) {
        setInversions(invRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, [actor, effectiveTargetId, isActingAsDelegate, mode]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const pendingToRespond = inversions.filter(
    (inv) => inv.status === 'pending' && Boolean(selfPubId) && String(inv.partnerPublisherId) === selfPubId
  );
  const pendingRequestedByPartId = new Map<string, FsmRoleInversionRequestRecord>();
  const pendingForPartnerByPartId = new Map<string, FsmRoleInversionRequestRecord>();
  for (const inv of inversions) {
    if (inv.status !== 'pending') continue;
    if (selfPubId && String(inv.requesterPublisherId) === selfPubId) {
      pendingRequestedByPartId.set(inv.titularPartId, inv);
    }
    if (selfPubId && String(inv.partnerPublisherId) === selfPubId) {
      pendingForPartnerByPartId.set(inv.assistantPartId, inv);
    }
  }

  const executePending = async () => {
    if (!pendingAction || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (pendingAction.kind === 'confirm') {
        const res = await runSelfConfirmOrRefuseAssignment(
          {
            partId: pendingAction.part.id,
            publisherId: effectiveTargetId || actor.actorPublisherId,
            response: 'confirmed',
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? isActingAsDelegate && activeDelegator
              ? `✅ Designação confirmada em nome de ${activeDelegator.delegatorName}!`
              : '✅ Designação confirmada com sucesso!'
            : res.error || 'Falha ao confirmar designação.',
        });
        if (res.ok) {
          onDataMutated?.();
          await reload();
        }
      } else if (pendingAction.kind === 'refuse') {
        const res = await runSelfConfirmOrRefuseAssignment(
          {
            partId: pendingAction.part.id,
            publisherId: effectiveTargetId || actor.actorPublisherId,
            response: 'refused',
            reason: refusalReason.trim() || 'Não poderei realizar a designação (informado via Mobile).',
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        const retained = Boolean(res.data && (res.data as Record<string, unknown>).retained_for_leadership === true);
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? retained && activeDelegator
              ? `⚠️ Recusa de parte já confirmada registrada em nome de ${activeDelegator.delegatorName} e retida para revisão da liderança.`
              : isActingAsDelegate && activeDelegator
                ? `❌ Indisponibilidade registrada em nome de ${activeDelegator.delegatorName}. Os responsáveis serão avisados.`
                : '❌ Indisponibilidade registrada. Os responsáveis serão avisados.'
            : res.error || 'Falha ao registrar indisponibilidade.',
        });
        if (res.ok) {
          setRefusalReason('');
          onDataMutated?.();
          await reload();
        }
      } else if (pendingAction.kind === 'invert-request') {
        const res = await runSelfRequestFsmRoleInversion(
          { partId: pendingAction.part.id },
          actor,
          {
            shell: 'mobile',
            confirmed: true,
            target: { targetPublisherId: actor.actorPublisherId },
          }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok && res.data ? res.data.message : res.error || 'Falha ao solicitar inversão.',
        });
        if (res.ok) {
          onDataMutated?.();
          await reload();
        }
      } else if (pendingAction.kind === 'invert-respond') {
        const res = await runSelfRespondFsmRoleInversion(
          { requestId: pendingAction.inv.id, decision: pendingAction.decision },
          actor,
          {
            shell: 'mobile',
            confirmed: true,
            target: { targetPublisherId: actor.actorPublisherId },
          }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok && res.data ? res.data.message : res.error || 'Falha ao registrar resposta da inversão.',
        });
        if (res.ok) {
          onDataMutated?.();
          await reload();
        }
      }
      setPendingAction(null);
    } finally {
      setBusy(false);
    }
  };

  const executeManualToken = async () => {
    if (!manualToken.trim() || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await runSelfConfirmOrRefuseAssignment(
        {
          token: manualToken.trim(),
          response: manualDecision,
          reason: manualDecision === 'refused' ? refusalReason.trim() || null : null,
          publisherId: actor.actorPublisherId,
        },
        actor,
        { shell: 'mobile', confirmed: true }
      );
      setFeedback({
        ok: res.ok,
        text: res.ok
          ? manualDecision === 'confirmed'
            ? '✅ Designação confirmada com sucesso.'
            : '❌ Impossibilidade registrada com sucesso.'
          : res.error || 'Falha ao registrar confirmação.',
      });
      if (res.ok) {
        setManualToken('');
        onDataMutated?.();
        await reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const nonMidweekAgenda = upcomingEvents.filter((ev) => ev.color !== 'purple');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {mode !== 'inversions' ? (
        <FamilyContextBar
          selfPublisherId={selfPubId}
          delegators={confirmableDelegators}
          selectedPublisherId={effectiveTargetId}
          onSelect={(nextId) => {
            setPendingAction(null);
            setFeedback(null);
            setActiveTargetId(nextId);
          }}
        />
      ) : null}

      {loading ? <p style={{ fontSize: 12.5, color: 'var(--mob-muted)', margin: 0 }}>Carregando designações…</p> : null}

      {feedback ? (
        <div className={feedback.ok ? 'rvm-alert-ok' : 'rvm-alert-err'}>{feedback.text}</div>
      ) : null}

      {/* Caixa de confirmação humana explícita para qualquer ação de 1 toque */}
      {pendingAction ? (
        <div
          className="rvm-card-box"
          data-testid="mob-s89-confirm-box"
          style={{
            border: '1px solid #3b82f6',
            background: 'rgba(37, 99, 235, 0.14)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
            {pendingAction.kind === 'confirm' && (
              <>
                ✅ Confirmar presença{isActingAsDelegate && activeDelegator ? ` em nome de ${activeDelegator.delegatorName}` : ''} em{' '}
                <strong>{pendingAction.part.part_title || pendingAction.part.tipo_parte}</strong> (
                {formatDateBr(pendingAction.part.part_date || pendingAction.part.week_id)})?
              </>
            )}
            {pendingAction.kind === 'refuse' && (
              <>
                ❌ Informar que {isActingAsDelegate && activeDelegator ? `${activeDelegator.delegatorName} não poderá` : 'não poderá'} realizar{' '}
                <strong>{pendingAction.part.part_title || pendingAction.part.tipo_parte}</strong> (
                {formatDateBr(pendingAction.part.part_date || pendingAction.part.week_id)})?
              </>
            )}
            {pendingAction.kind === 'invert-request' && (
              <>
                🔄 Pedir a <strong>{pendingAction.part.partner_name || 'seu parceiro'}</strong> para inverterem os papéis
                em <strong>{pendingAction.part.part_title || pendingAction.part.tipo_parte}</strong> (você passa a{' '}
                <strong>Ajudante</strong>)? A troca depende da aceitação dele(a) (pelo WhatsApp ou app; lembrete diário
                08h). Caso não aceite, nada muda. Na próxima 1 demonstração você atuará como Ajudante.
              </>
            )}
            {pendingAction.kind === 'invert-respond' &&
              (pendingAction.decision === 'accept' ? (
                <>
                  ✅ Aceitar a inversão pedida por <strong>{pendingAction.inv.requesterPublisherName}</strong> em{' '}
                  <strong>{pendingAction.inv.partTitle || 'Demonstração'}</strong> ({formatDateBr(pendingAction.inv.weekId)}
                  )? Você assumirá como <strong>Titular</strong> e ele(a) como <strong>Ajudante</strong> (ambos confirmados
                  e avisados no WhatsApp).
                </>
              ) : (
                <>
                  ❌ Manter os papéis originais em{' '}
                  <strong>{pendingAction.inv.partTitle || 'Demonstração'}</strong> ({formatDateBr(pendingAction.inv.weekId)}
                  )? Nada será alterado e <strong>{pendingAction.inv.requesterPublisherName}</strong> será avisado(a).
                </>
              ))}
          </div>

          {pendingAction.kind === 'refuse' ? (
            <input
              value={refusalReason}
              onChange={(e) => setRefusalReason(e.target.value)}
              placeholder="Motivo (opcional — ex.: viagem, saúde...)"
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(15,23,42,0.55)',
                color: '#fff',
                fontSize: 12.5,
              }}
            />
          ) : null}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className="rvm-btn-secondary"
              disabled={busy}
              onClick={() => {
                setPendingAction(null);
                setRefusalReason('');
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="rvm-btn-primary"
              data-testid="mob-s89-confirm-submit"
              disabled={busy}
              onClick={() => void executePending()}
            >
              {busy ? 'Processando…' : 'Confirmar'}
            </button>
          </div>
        </div>
      ) : null}

      {/* 1. Pedidos de Inversão recebidos pelo Parceiro Afetado (espelho 1:1 do Zap) */}
      {pendingToRespond.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mob-partner-inversions">
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#93c5fd', letterSpacing: 0.3 }}>
            🔄 PEDIDO DE INVERSÃO AGUARDANDO SUA RESPOSTA
          </div>
          {pendingToRespond.map((inv) => (
            <div
              key={inv.id}
              className="rvm-card-box"
              style={{ border: '1px solid rgba(59, 130, 246, 0.5)', background: 'rgba(37, 99, 235, 0.14)' }}
            >
              <div style={{ fontSize: 13, fontWeight: 700 }}>{inv.partTitle || 'Demonstração'}</div>
              <div style={{ fontSize: 11.5, color: 'var(--mob-muted)', marginTop: 3, lineHeight: 1.4 }}>
                <strong>{inv.requesterPublisherName}</strong> pediu para inverter os papéis ({formatDateBr(inv.weekId)}):
                você passaria a <strong>Titular</strong> e ele(a) a <strong>Ajudante</strong>.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 8 }}>
                <button
                  type="button"
                  className="rvm-btn-primary"
                  data-testid="mob-inv-accept-btn"
                  disabled={busy}
                  style={{ background: '#16a34a', fontSize: 12, padding: '7px 8px' }}
                  onClick={() => setPendingAction({ kind: 'invert-respond', inv, decision: 'accept' })}
                >
                  ✅ Aceitar inversão
                </button>
                <button
                  type="button"
                  className="rvm-btn-secondary"
                  data-testid="mob-inv-decline-btn"
                  disabled={busy}
                  style={{ fontSize: 12, padding: '7px 8px' }}
                  onClick={() => setPendingAction({ kind: 'invert-respond', inv, decision: 'decline' })}
                >
                  ❌ Manter como está
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* 2. Minhas Designações S-89 com esquema 3 botões igual ao Zap */}
      {mode !== 'inversions' ? (
        <>
          {myParts.length === 0 && !loading ? (
            <div className="rvm-card-box" style={{ fontSize: 12.5, color: 'var(--mob-muted)' }}>
              Nenhuma designação futura de Meio de Semana encontrada no momento.
            </div>
          ) : (
            myParts.map((part) => {
              const isProposal = String(part.legacy_status || '').toUpperCase() === 'PROPOSTA';
              const isConfirmed = !isProposal && (part.has_confirmed || part.derived_state === 'ACCEPTED');
              const isRefused = !isProposal && (part.had_refusal || part.derived_state === 'DECLINED');
              const isTitular = part.funcao === 'Titular';
              const pendingAsTitular = pendingRequestedByPartId.get(part.id);
              const pendingAsPartner = pendingForPartnerByPartId.get(part.id);
              const canInvert = Boolean(
                !isActingAsDelegate &&
                  !isProposal &&
                  isTitular &&
                  !isRefused &&
                  !pendingAsTitular &&
                  isFsmDemoRow(part) &&
                  part.legacy_status === 'DESIGNADA'
              );

              return (
                <div
                  key={part.id}
                  className="rvm-card-box"
                  data-testid={`mob-s89-card-${part.id}`}
                  style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        {part.part_title || part.tipo_parte || 'Designação RVM'}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--mob-muted)', marginTop: 2 }}>
                        {formatDateBr(part.part_date || part.week_id)} · {part.funcao || 'Titular'}
                        {part.partner_name ? ` · com ${part.partner_name}` : ''}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: 999,
                        fontSize: 10.5,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        background: isRefused
                          ? 'rgba(239, 68, 68, 0.22)'
                          : isConfirmed
                            ? 'rgba(22, 163, 74, 0.22)'
                            : 'rgba(245, 158, 11, 0.22)',
                        color: isRefused ? '#fca5a5' : isConfirmed ? '#86efac' : '#fde68a',
                      }}
                    >
                      {isProposal
                        ? 'Proposta'
                        : isRefused
                          ? 'Recusada'
                          : isConfirmed
                            ? 'Confirmada'
                            : 'Aguardando confirmação'}
                    </span>
                  </div>

                  {/* Aviso somente leitura para o Titular aguardando resposta do parceiro */}
                  {pendingAsTitular ? (
                    <div
                      data-testid="mob-inv-waiting-banner"
                      style={{
                        fontSize: 11.5,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'rgba(59, 130, 246, 0.16)',
                        color: '#bfdbfe',
                      }}
                    >
                      🔄 Inversão solicitada — aguardando confirmação de{' '}
                      <strong>{pendingAsTitular.partnerPublisherName}</strong> (WhatsApp ou app · lembrete diário 08h)
                    </div>
                  ) : null}

                  {/* Botões exclusivos do Parceiro Afetado no cartão da parte */}
                  {pendingAsPartner ? (
                    <div
                      style={{
                        fontSize: 11.5,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'rgba(59, 130, 246, 0.16)',
                        color: '#bfdbfe',
                      }}
                    >
                      🔄 <strong>{pendingAsPartner.requesterPublisherName}</strong> pediu inversão com você (responda no
                      cartão acima ou pelo WhatsApp).
                    </div>
                  ) : null}

                  {/* Botões S-89 idênticos ao WhatsApp — somente se a semana já foi publicada (nunca em PROPOSTA) */}
                  {isProposal ? (
                    <div
                      data-testid={`mob-proposal-note-${part.id}`}
                      style={{
                        fontSize: 11.5,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'rgba(245, 158, 11, 0.14)',
                        color: '#fde68a',
                      }}
                    >
                      📝 Proposta em revisão — os botões de confirmação ficam disponíveis após a publicação da semana.
                    </div>
                  ) : !isRefused ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {!isConfirmed ? (
                        <button
                          type="button"
                          className="rvm-btn-primary"
                          data-testid={`mob-confirm-btn-${part.id}`}
                          disabled={busy}
                          style={{ flex: 1, minWidth: 96, background: '#16a34a', fontSize: 12, padding: '7px 8px' }}
                          onClick={() => setPendingAction({ kind: 'confirm', part })}
                        >
                          ✅ Confirmar
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="rvm-btn-secondary"
                        data-testid={`mob-refuse-btn-${part.id}`}
                        disabled={busy}
                        style={{ flex: 1, minWidth: 96, fontSize: 12, padding: '7px 8px', color: '#fca5a5' }}
                        onClick={() => {
                          setRefusalReason('');
                          setPendingAction({ kind: 'refuse', part });
                        }}
                      >
                        ❌ Não poderei
                      </button>
                      {canInvert ? (
                        <button
                          type="button"
                          className="rvm-btn-secondary"
                          data-testid={`mob-invert-btn-${part.id}`}
                          disabled={busy}
                          style={{
                            flex: 1,
                            minWidth: 132,
                            fontSize: 12,
                            padding: '7px 8px',
                            borderColor: '#3b82f6',
                            color: '#93c5fd',
                          }}
                          onClick={() => setPendingAction({ kind: 'invert-request', part })}
                        >
                          🔄 Trocar p/ Ajudante
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  {canInvert ? (
                    <div style={{ fontSize: 11, color: 'var(--mob-muted)', lineHeight: 1.35 }}>
                      🔄 A troca p/ Ajudante depende da aceitação de {part.partner_name || 'seu parceiro'} (se não
                      aceitar, nada muda).
                    </div>
                  ) : null}
                </div>
              );
            })
          )}

          {/* Outros compromissos da agenda unificada no modo Minhas Partes */}
          {mode === 'assignments' && nonMidweekAgenda.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--mob-muted)', letterSpacing: 0.3 }}>
                OUTROS COMPROMISSOS NA AGENDA
              </div>
              {nonMidweekAgenda.map((ev, idx) => (
                <div
                  key={`${ev.id}-${idx}`}
                  className="rvm-card-box"
                  style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700 }}>{ev.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--mob-muted)', marginTop: 2 }}>
                      {formatDateBr(ev.date)}
                      {ev.start ? ` · ${ev.start}${ev.end ? `–${ev.end}` : ''}` : ''}
                      {ev.subtitle ? ` · ${ev.subtitle}` : ''}
                    </div>
                  </div>
                  <span
                    style={{
                      alignSelf: 'center',
                      padding: '3px 8px',
                      borderRadius: 999,
                      background: 'rgba(59,130,246,0.2)',
                      color: '#93c5fd',
                      fontSize: 10.5,
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {ev.color === 'gold'
                      ? 'Ausência'
                      : ev.color === 'blue'
                        ? 'Apoio'
                        : ev.color === 'indigo'
                          ? 'Fim Semana'
                          : 'Test. Público'}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          {/* Fallback opcional de token manual no modo Confirmar S-89 */}
          {mode === 'confirm-s89' ? (
            <details className="rvm-card-box" style={{ fontSize: 12 }}>
              <summary style={{ cursor: 'pointer', color: 'var(--mob-muted)', fontWeight: 600 }}>
                Usar token manual do link S-89 (opcional)
              </summary>
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="rvm-field">
                  <label>Token do Convite S-89</label>
                  <input
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="Cole o token do link S-89"
                  />
                </div>
                <div className="rvm-field">
                  <label>Resposta</label>
                  <select
                    value={manualDecision}
                    onChange={(e) => setManualDecision(e.target.value as 'confirmed' | 'refused')}
                  >
                    <option value="confirmed">Confirmar presença</option>
                    <option value="refused">Informar impossibilidade</option>
                  </select>
                </div>
                <button
                  type="button"
                  className="rvm-btn-primary"
                  disabled={busy || !manualToken.trim()}
                  onClick={() => void executeManualToken()}
                >
                  {busy ? 'Enviando…' : 'Enviar via Token'}
                </button>
              </div>
            </details>
          ) : null}
        </>
      ) : (
        /* 3. Modo Inversões FSM: histórico completo + botões apenas para o Parceiro Afetado */
        <>
          {inversions.length === 0 && !loading ? (
            <div className="rvm-card-box" style={{ fontSize: 12.5, color: 'var(--mob-muted)' }}>
              Nenhum pedido de inversão registrado no momento.
            </div>
          ) : (
            inversions.map((inv) => {
              const isPending = inv.status === 'pending';
              const isSelfPartner = Boolean(selfPubId) && String(inv.partnerPublisherId) === selfPubId;
              return (
                <div key={inv.id} className="rvm-card-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        {inv.partTitle || 'Demonstração'} · {formatDateBr(inv.weekId)}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--mob-muted)', marginTop: 2 }}>
                        {isPending
                          ? `${inv.requesterPublisherName} → Ajudante · Aguarda ${inv.partnerPublisherName} (WhatsApp ou app · lembrete 08h)`
                          : `${inv.requesterPublisherName} ↔ ${inv.partnerPublisherName}${inv.responseNote ? ` · ${inv.responseNote}` : ''}`}
                      </div>
                    </div>
                    <span
                      style={{
                        alignSelf: 'flex-start',
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: isPending ? 'rgba(59,130,246,0.2)' : 'rgba(148,163,184,0.2)',
                        color: isPending ? '#93c5fd' : '#cbd5e1',
                        fontSize: 10.5,
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {humanizeFsmInversionStatusPt(inv.status)}
                    </span>
                  </div>
                  {isPending && isSelfPartner ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 4 }}>
                      <button
                        type="button"
                        className="rvm-btn-primary"
                        disabled={busy}
                        style={{ background: '#16a34a', fontSize: 12, padding: '6px 8px' }}
                        onClick={() => setPendingAction({ kind: 'invert-respond', inv, decision: 'accept' })}
                      >
                        ✅ Aceitar inversão
                      </button>
                      <button
                        type="button"
                        className="rvm-btn-secondary"
                        disabled={busy}
                        style={{ fontSize: 12, padding: '6px 8px' }}
                        onClick={() => setPendingAction({ kind: 'invert-respond', inv, decision: 'decline' })}
                      >
                        ❌ Manter como está
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </>
      )}

      {mode === 'assignments' ? (
        <MyFamilyDelegationCard
          actor={actor}
          context={familyContext}
          onUpdated={loadFamilyContext}
        />
      ) : null}
    </div>
  );
}
