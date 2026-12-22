import type { FamilyDelegatorItem } from '../../../core/secretariat';

export interface FamilyContextBarProps {
  readonly selfPublisherId: string;
  readonly selfLabel?: string;
  readonly delegators: readonly FamilyDelegatorItem[];
  readonly selectedPublisherId: string;
  readonly onSelect: (publisherId: string) => void;
}

/**
 * Barra discreta de contexto familiar (`[ Eu ] [ <Familiar 1> ] ...`) na UI 3 (Mobile).
 * Oculta completamente quando o usuário não possui delegantes ativos (zero ruído visual).
 */
export function FamilyContextBar({
  selfPublisherId,
  selfLabel = 'Eu',
  delegators,
  selectedPublisherId,
  onSelect,
}: FamilyContextBarProps) {
  if (!selfPublisherId || delegators.length === 0) return null;

  const activeFamily =
    selectedPublisherId !== selfPublisherId
      ? delegators.find((d) => d.delegatorPublisherId === selectedPublisherId) || null
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        role="tablist"
        aria-label="Contexto familiar"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedPublisherId === selfPublisherId}
          onClick={() => onSelect(selfPublisherId)}
          style={{
            padding: '6px 12px',
            borderRadius: 999,
            border: selectedPublisherId === selfPublisherId ? '1.5px solid #6366f1' : '1px solid rgba(148,163,184,0.35)',
            background: selectedPublisherId === selfPublisherId ? 'rgba(99,102,241,0.16)' : 'transparent',
            color: 'inherit',
            fontSize: 12.5,
            fontWeight: selectedPublisherId === selfPublisherId ? 700 : 500,
            cursor: 'pointer',
          }}
        >
          {selfLabel}
        </button>

        {delegators.map((d) => {
          const active = selectedPublisherId === d.delegatorPublisherId;
          const firstName = d.delegatorName.split(/\s+/)[0] || d.delegatorName;
          return (
            <button
              key={d.delegatorPublisherId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(d.delegatorPublisherId)}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: active ? '1.5px solid #0ea5e9' : '1px solid rgba(148,163,184,0.35)',
                background: active ? 'rgba(14,165,233,0.16)' : 'transparent',
                color: 'inherit',
                fontSize: 12.5,
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              👤 {firstName}
            </button>
          );
        })}
      </div>

      {activeFamily ? (
        <div
          style={{
            padding: '7px 10px',
            borderRadius: 10,
            background: 'rgba(14, 165, 233, 0.12)',
            border: '1px solid rgba(14, 165, 233, 0.35)',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          👤 Atuando em nome de <strong>{activeFamily.delegatorName}</strong>
        </div>
      ) : null}
    </div>
  );
}
