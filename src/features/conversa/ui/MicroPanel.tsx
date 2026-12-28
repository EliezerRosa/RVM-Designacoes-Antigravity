import React, { useEffect, useState } from 'react';
import type { UpcomingAssignmentView } from '../ports/queryPort';
import type {
  ConversaCardData,
  DownloadLinkSpec,
  InfoListItem,
  InfoValueItem,
} from '../core/conversationState';
import { formatDateBr } from '../core/dateFormat';
import { resolveDownloadHref } from '../core/downloadHelper';
import type { WorkbookPart } from '../../../types';
import {
  humanizePartTypeForLayperson,
  humanizeRoleForLayperson,
  humanizeStatusForLayperson,
} from '../knowledge/rvmVocabularyDictionary';

const DownloadActionBar: React.FC<{ spec?: DownloadLinkSpec }> = ({ spec }) => {
  const [resolvedHref, setResolvedHref] = useState<string | null>(null);

  useEffect(() => {
    const resolved = resolveDownloadHref(spec);
    setResolvedHref(resolved.href);
    return () => {
      resolved.revoke?.();
    };
  }, [spec]);

  if (!spec) return null;
  const href = spec.dataUrl || resolvedHref;
  if (!href) return null;

  return (
    <div className="cv-download-bar" data-testid="conversa-download-bar">
      <a
        href={href}
        download={spec.fileName}
        className="cv-download-btn"
        data-testid="conversa-download-link"
      >
        ⬇️ {spec.label || `Baixar ${spec.fileName}`}
      </a>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="cv-choice-btn"
        style={{ padding: '7px 12px', borderRadius: '8px', fontSize: '13px', textDecoration: 'none' }}
        data-testid="conversa-open-link"
      >
        ↗ Abrir agora
      </a>
    </div>
  );
};

interface MicroPanelProps {
  cardData?: ConversaCardData;
  isActionResolved?: boolean;
  onActionConfirm?: () => void;
  onActionCancel?: () => void;
}

export const MicroPanel: React.FC<MicroPanelProps> = ({
  cardData,
  isActionResolved = false,
  onActionConfirm,
  onActionCancel,
}) => {
  if (!cardData) return null;

  // 1. Prévia de Ação (Confirmar / Cancelar)
  if (cardData.requiresConfirmation) {
    return (
      <div className="cv-card" style={{ borderColor: isActionResolved ? 'var(--cv-border)' : 'var(--cv-warning)', opacity: isActionResolved ? 0.78 : 1 }}>
        <div className="cv-card-title">{isActionResolved ? 'ℹ️' : '⚠️'} {cardData.title}</div>
        {cardData.subtitle && (
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0284c7', marginTop: '4px' }}>
            {cardData.subtitle}
          </div>
        )}
        <p style={{ margin: '8px 0 16px 0', fontSize: '16px' }}>{cardData.description}</p>
        {isActionResolved ? (
          <div style={{ fontSize: '13px', color: 'var(--cv-text-muted)', fontStyle: 'italic' }}>
            Solicitação já encerrada no histórico.
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
            type="button"
            className="cv-send-btn"
            style={{ width: 'auto', padding: '10px 20px', borderRadius: '8px' }}
            onClick={onActionConfirm}
          >
            {cardData.actionLabel || 'Confirmar'}
          </button>
          <button
            type="button"
            className="cv-choice-btn"
            style={{ padding: '10px 16px', borderRadius: '8px' }}
            onClick={onActionCancel}
          >
            Cancelar
          </button>
          </div>
        )}
      </div>
    );
  }

  // 2. Lista de Designações de um Publicador
  if (cardData.type === 'assignments-list') {
    const items = (cardData.items || []) as UpcomingAssignmentView[];
    return (
      <div className="cv-card">
        <div className="cv-card-title">📅 {cardData.title}</div>
        {cardData.subtitle && (
          <div style={{ fontSize: '13px', fontWeight: 600, color: '#0284c7', marginBottom: '8px' }}>
            {cardData.subtitle}
          </div>
        )}
        <div className="cv-list">
          {items.map((item) => (
            <div key={item.partId} className="cv-list-item">
              <div>
                <strong>{formatDateBr(item.dateStr)}</strong> — {humanizePartTypeForLayperson(item.tipoParte)}
                {item.tituloParte &&
                  item.tituloParte.trim().toLowerCase() !== item.tipoParte.trim().toLowerCase() && (
                    <div style={{ fontSize: '13px', opacity: 0.8 }}>{item.tituloParte}</div>
                  )}
                {item.partnerName && (
                  <div style={{ fontSize: '13px', opacity: 0.75 }}>
                    Com: {item.partnerName} ({humanizeRoleForLayperson(item.role)})
                  </div>
                )}
              </div>
              <span
                className={`cv-badge ${
                  ['confirmada', 'aprovada', 'designada', 'confirmed', 'concluida'].includes(
                    String(item.status || '').toLowerCase()
                  )
                    ? 'cv-badge-success'
                    : ['recusada', 'cancelada', 'refused'].includes(
                        String(item.status || '').toLowerCase()
                      )
                    ? 'cv-badge-danger'
                    : 'cv-badge-warning'
                }`}
              >
                {humanizeStatusForLayperson(item.status)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 3. Lista de Partes de uma Semana
  if (cardData.type === 'week-parts-list') {
    const items = (cardData.items || []) as WorkbookPart[];
    return (
      <div className="cv-card">
        <div className="cv-card-title">📖 {cardData.title}</div>
        <div className="cv-list">
          {items.map((part) => (
            <div key={part.id} className="cv-list-item">
              <div>
                <div><strong>{part.tipoParte}</strong></div>
                <div style={{ fontSize: '14px', opacity: 0.85 }}>
                  {part.resolvedPublisherName || part.rawPublisherName || 'Não designado'}
                </div>
              </div>
              <span className="cv-badge cv-badge-primary">
                {humanizeStatusForLayperson(part.status || 'pendente')}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 4. Partes Vagas / Pendentes
  if (cardData.type === 'vacant-parts-list') {
    const items = (cardData.items || []) as WorkbookPart[];
    return (
      <div className="cv-card">
        <div className="cv-card-title">⏳ {cardData.title}</div>
        <div className="cv-list">
          {items.map((part) => (
            <div key={part.id} className="cv-list-item">
              <div>
                <div><strong>Semana {formatDateBr(part.weekId)}</strong> — {part.tipoParte}</div>
                {part.tituloParte && (
                  <div style={{ fontSize: '13px', opacity: 0.75 }}>{part.tituloParte}</div>
                )}
              </div>
              <span className="cv-badge cv-badge-warning">Vaga</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 5. Semanas Pendentes
  if (cardData.type === 'pending-weeks-list') {
    const items = (cardData.items || []) as Array<{ weekId: string }>;
    return (
      <div className="cv-card">
        <div className="cv-card-title">🗓️ {cardData.title}</div>
        <div className="cv-list">
          {items.map((item) => (
            <div key={item.weekId} className="cv-list-item">
              <div>
                <strong>Semana de {formatDateBr(item.weekId)}</strong>
              </div>
              <span className="cv-badge cv-badge-warning">Pendente</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 5b. Painel Estruturado (Elegibilidade, Ranking, Perfil, Lista, Analytics)
  if (
    cardData.type === 'info-list' ||
    cardData.type === 'assignment-week-board' ||
    cardData.type === 'messaging-timeline' ||
    cardData.type === 'ai-finops-summary'
  ) {
    const items = (cardData.items || []).filter(
      (item): item is InfoListItem | InfoValueItem =>
        ('label' in item && 'value' in item) || ('id' in item && 'title' in item)
    );
    return (
      <div className="cv-card">
        <div className="cv-card-title">📌 {cardData.title}</div>
        {cardData.subtitle && (
          <div style={{ fontSize: '13px', color: 'var(--cv-text-muted)', marginBottom: '8px' }}>
            {cardData.subtitle}
          </div>
        )}
        {cardData.description && (
          <p style={{ margin: '4px 0 10px 0', fontSize: '14px', color: '#475569', lineHeight: 1.45 }}>
            {cardData.description}
          </p>
        )}
        <div className="cv-list">
          {items.map((item, idx) => {
            const detail = 'label' in item ? item.detail : item.subtitle;
            const color = 'title' in item ? item.badgeColor : undefined;
            return (
              <div key={'label' in item ? `${item.label}-${idx}` : item.id} className="cv-list-item">
                <div style={{ flex: 1 }}>
                  <strong>{'label' in item ? item.label : item.title}</strong>
                  {detail && <div style={{ fontSize: '13px', color: '#64748b', marginTop: 2 }}>{detail}</div>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  {'value' in item && <span style={{ fontSize: '13px', fontWeight: 600, color: '#0f172a' }}>{item.value}</span>}
                  {item.badge && <span className="cv-badge cv-badge-success" style={{ color }}>{item.badge}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <DownloadActionBar spec={cardData.downloadLink} />
      </div>
    );
  }

  // 6. Resultado de Execução de Ação
  if (cardData.status === 'success' || cardData.status === 'error') {
    const isSuccess = cardData.status === 'success';
    return (
      <div
        className="cv-card"
        style={{
          borderColor: isSuccess ? 'var(--cv-success)' : 'var(--cv-danger)',
        }}
      >
        <div className="cv-card-title">
          {isSuccess ? '✅' : '❌'} {cardData.title || (isSuccess ? 'Concluído' : 'Erro')}
        </div>
        <p style={{ margin: '6px 0 0 0', fontSize: '15px' }}>{cardData.description}</p>
        <DownloadActionBar spec={cardData.downloadLink} />
      </div>
    );
  }

  return (
    <div className="cv-card">
      <div className="cv-card-title">{cardData.title || 'Informações'}</div>
      <p style={{ margin: '6px 0 0 0', fontSize: '15px' }}>
        {cardData.description || JSON.stringify(cardData)}
      </p>
      <DownloadActionBar spec={cardData.downloadLink} />
    </div>
  );
};
