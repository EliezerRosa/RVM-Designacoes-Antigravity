import { useState } from 'react';
import { runSelfSetFamilyDelegation, type ActionActorContext } from '../../../core/actions';
import type { FamilyContextData, FamilyDelegateItem, FamilyRelationshipKind } from '../../../core/secretariat';

export interface MyFamilyDelegationCardProps {
  readonly actor: ActionActorContext;
  readonly context: FamilyContextData | null;
  readonly onUpdated: () => Promise<void>;
}

const REL_LABELS: Record<FamilyRelationshipKind, string> = {
  spouse: 'Cônjuge',
  parent: 'Pai / Mãe',
  child: 'Filho(a)',
};

/**
 * Cartão compacto "Minha Família" na UI 3 (Mobile) permitindo ao próprio publicador
 * autorizar ou revogar familiares cadastrados com confirmação explícita.
 */
export function MyFamilyDelegationCard({ actor, context, onUpdated }: MyFamilyDelegationCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!actor.actorPublisherId || !context) return null;
  const delegates = context.delegates || [];
  const existingIds = new Set(delegates.map((d) => d.delegatePublisherId));
  const suggestions = (context.suggestions || []).filter((s) => !existingIds.has(s.publisherId));

  if (delegates.length === 0 && suggestions.length === 0) return null;

  const activeCount = delegates.filter((d) => d.isActive).length;

  const save = async (params: {
    delegatePublisherId: string;
    delegateName: string;
    canConfirmAssignments: boolean;
    canSubmitReport: boolean;
    canRegisterAbsence: boolean;
    isActive: boolean;
  }) => {
    const verb = params.isActive ? 'autorizar' : 'revogar acesso de';
    if (!window.confirm(`Confirmar ${verb} ${params.delegateName} para agir em seu nome?`)) return;
    setBusyId(params.delegatePublisherId);
    setFeedback(null);
    try {
      const res = await runSelfSetFamilyDelegation(
        {
          delegatePublisherId: params.delegatePublisherId,
          canConfirmAssignments: params.canConfirmAssignments,
          canSubmitReport: params.canSubmitReport,
          canRegisterAbsence: params.canRegisterAbsence,
          isActive: params.isActive,
        },
        actor,
        { shell: 'mobile', confirmed: true }
      );
      setFeedback({
        ok: res.ok,
        text: res.ok
          ? params.isActive
            ? `✅ ${params.delegateName} autorizado(a).`
            : `Delegação de ${params.delegateName} revogada.`
          : res.error || 'Falha ao atualizar delegação.',
      });
      if (res.ok) await onUpdated();
    } finally {
      setBusyId(null);
    }
  };

  const togglePerm = (item: FamilyDelegateItem, key: 'canConfirmAssignments' | 'canSubmitReport' | 'canRegisterAbsence') => {
    const next = {
      canConfirmAssignments: item.canConfirmAssignments,
      canSubmitReport: item.canSubmitReport,
      canRegisterAbsence: item.canRegisterAbsence,
      [key]: !item[key],
    };
    void save({
      delegatePublisherId: item.delegatePublisherId,
      delegateName: item.delegateName,
      ...next,
      isActive: next.canConfirmAssignments || next.canSubmitReport || next.canRegisterAbsence,
    });
  };

  return (
    <div
      style={{
        marginTop: 6,
        padding: 10,
        borderRadius: 12,
        border: '1px solid rgba(148,163,184,0.28)',
        background: 'rgba(148,163,184,0.06)',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'transparent',
          border: 'none',
          color: 'inherit',
          fontSize: 13,
          fontWeight: 700,
          cursor: 'pointer',
          padding: 0,
        }}
      >
        <span>👨‍👩‍👧 Minha Família ({activeCount} ativo{activeCount === 1 ? '' : 's'})</span>
        <span style={{ fontSize: 11, opacity: 0.7 }}>{expanded ? 'Ocultar ▲' : 'Gerenciar ▼'}</span>
      </button>

      {expanded ? (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ fontSize: 11.5, opacity: 0.8, margin: 0 }}>
            Escolha quem na sua família pode confirmar partes, enviar S-4 ou registrar ausências em seu nome.
          </p>

          {feedback ? (
            <div style={{ fontSize: 12, color: feedback.ok ? '#10b981' : '#ef4444' }}>{feedback.text}</div>
          ) : null}

          {delegates.map((item) => (
            <div
              key={item.id || item.delegatePublisherId}
              style={{
                padding: 8,
                borderRadius: 8,
                border: '1px solid rgba(148,163,184,0.25)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 12.5 }}>{item.delegateName}</strong>
                <button
                  type="button"
                  disabled={busyId === item.delegatePublisherId}
                  onClick={() =>
                    void save({
                      delegatePublisherId: item.delegatePublisherId,
                      delegateName: item.delegateName,
                      canConfirmAssignments: item.isActive ? item.canConfirmAssignments : true,
                      canSubmitReport: item.isActive ? item.canSubmitReport : true,
                      canRegisterAbsence: item.isActive ? item.canRegisterAbsence : true,
                      isActive: !item.isActive,
                    })
                  }
                  style={{ fontSize: 11.5, padding: '3px 8px', borderRadius: 6, cursor: 'pointer' }}
                >
                  {item.isActive ? 'Revogar' : 'Reativar'}
                </button>
              </div>
              {item.isActive ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 12 }}>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={item.canConfirmAssignments}
                      disabled={busyId === item.delegatePublisherId}
                      onChange={() => togglePerm(item, 'canConfirmAssignments')}
                    />
                    Confirmar
                  </label>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={item.canSubmitReport}
                      disabled={busyId === item.delegatePublisherId}
                      onChange={() => togglePerm(item, 'canSubmitReport')}
                    />
                    S-4
                  </label>
                  <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="checkbox"
                      checked={item.canRegisterAbsence}
                      disabled={busyId === item.delegatePublisherId}
                      onChange={() => togglePerm(item, 'canRegisterAbsence')}
                    />
                    Ausências
                  </label>
                </div>
              ) : null}
            </div>
          ))}

          {suggestions.map((s) => (
            <button
              key={s.publisherId}
              type="button"
              disabled={busyId === s.publisherId}
              onClick={() =>
                void save({
                  delegatePublisherId: s.publisherId,
                  delegateName: s.publisherName,
                  canConfirmAssignments: true,
                  canSubmitReport: true,
                  canRegisterAbsence: true,
                  isActive: true,
                })
              }
              style={{
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px dashed rgba(99,102,241,0.6)',
                background: 'rgba(99,102,241,0.08)',
                color: 'inherit',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              + Autorizar {s.publisherName} ({REL_LABELS[s.relationship]})
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
