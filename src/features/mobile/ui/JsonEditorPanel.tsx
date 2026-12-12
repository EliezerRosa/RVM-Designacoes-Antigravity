/**
 * Painel de Entrada/Exportação JSON do Launcher Android (`src/features/mobile/ui/JsonEditorPanel.tsx`).
 *
 * Restrito ao Administrador Técnico / modo avançado — permite colar JSON, arrastar arquivo
 * `.json`, validar, aplicar com reconciliação fail-closed de capabilities, copiar ou restaurar.
 */

import { useState } from 'react';
import { prettyConfig, type LauncherConfig } from '../launcher';

interface JsonEditorPanelProps {
  readonly config: LauncherConfig;
  readonly jsonText: string;
  readonly jsonError: string | null;
  readonly isModal?: boolean;
  readonly onChangeText: (text: string) => void;
  readonly onApply: (text: string) => boolean;
  readonly onReset: () => void;
  readonly onClose?: () => void;
}

export function JsonEditorPanel({
  config,
  jsonText,
  jsonError,
  isModal,
  onChangeText,
  onApply,
  onReset,
  onClose,
}: JsonEditorPanelProps) {
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const handleApply = (text: string) => {
    const ok = onApply(text);
    if (ok) {
      setApplied(true);
      window.setTimeout(() => setApplied(false), 1400);
    }
  };

  return (
    <aside
      className={`rvm-json-aside${isModal ? ' is-modal' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (!file) return;
        void file.text().then((txt) => {
          onChangeText(txt);
          handleApply(txt);
        });
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          padding: '12px 14px',
          borderBottom: '1px solid var(--mob-border)',
        }}
      >
        <div>
          <strong style={{ fontSize: 13.5 }}>Entrada JSON · UI 3 Launcher</strong>
          <p style={{ margin: '4px 0 0', fontSize: 11.5, color: 'var(--mob-muted)' }}>
            Cole o manifesto JSON ou solte um arquivo <code>.json</code>. Micro-funções sem
            permissão são filtradas automaticamente pelo controle de acesso.
          </p>
        </div>
        {onClose ? (
          <button type="button" className="rvm-btn-secondary" onClick={onClose}>
            Fechar
          </button>
        ) : null}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '10px 14px' }}>
        <button
          type="button"
          className="rvm-btn-primary"
          style={{ width: 'auto', padding: '7px 14px', fontSize: 12 }}
          onClick={() => handleApply(jsonText)}
        >
          {applied ? '✓ Aplicado' : 'Aplicar JSON'}
        </button>
        <button
          type="button"
          className="rvm-btn-secondary"
          onClick={() => onChangeText(prettyConfig(config))}
        >
          Formatar
        </button>
        <button
          type="button"
          className="rvm-btn-secondary"
          onClick={() => {
            void navigator.clipboard?.writeText(jsonText);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1200);
          }}
        >
          {copied ? '✓ Copiado' : 'Copiar'}
        </button>
        <button type="button" className="rvm-btn-secondary" onClick={onReset}>
          Padrão RVM
        </button>
      </div>

      {jsonError ? (
        <p style={{ margin: '0 14px 8px', fontSize: 11.5, color: '#fca5a5' }}>{jsonError}</p>
      ) : (
        <p style={{ margin: '0 14px 8px', fontSize: 11, color: 'var(--mob-muted)' }}>
          {dragOver
            ? 'Solte o arquivo .json para aplicar agora.'
            : 'Dica: segure um ícone para reorganizar ou solte um app sobre outro para criar pasta.'}
        </p>
      )}

      <textarea
        className="rvm-json-textarea"
        aria-label="Manifesto JSON da tela inicial"
        spellCheck={false}
        value={jsonText}
        onChange={(e) => onChangeText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            handleApply(jsonText);
          }
        }}
      />
    </aside>
  );
}
