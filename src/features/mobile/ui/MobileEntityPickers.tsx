/**
 * Seletores Humanos Reutilizáveis da UI 3 Mobile (Onda U4 — `MobileEntityPickers.tsx`).
 *
 * Elimina completamente inputs de ID numérico / UUID no celular, oferecendo busca
 * acento-insensível por nome humano, seleção 1-toque e seleção múltipla com chips.
 */

import { useMemo, useState } from 'react';

export interface MobilePickerOption {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
}

export function normalizeSearchText(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterPickerOptions<T extends MobilePickerOption>(
  options: readonly T[],
  query: string,
  maxResults = 24
): T[] {
  const q = normalizeSearchText(query);
  if (!q) return options.slice(0, maxResults);
  const terms = q.split(/\s+/).filter(Boolean);
  return options
    .filter((opt) => {
      const haystack = normalizeSearchText(`${opt.label} ${opt.subtitle || ''}`);
      return terms.every((term) => haystack.includes(term));
    })
    .slice(0, maxResults);
}

export function formatIsoDateBr(iso?: string | null): string {
  const raw = String(iso || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return raw;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

interface MobilePublisherPickerProps {
  readonly label: string;
  readonly options: readonly MobilePickerOption[];
  readonly value: string;
  readonly onChange: (id: string) => void;
  readonly placeholder?: string;
  readonly optional?: boolean;
  readonly loading?: boolean;
  readonly emptyHint?: string;
}

export function MobilePublisherPicker({
  label,
  options,
  value,
  onChange,
  placeholder = 'Digite o nome do publicador...',
  optional = false,
  loading = false,
  emptyHint = 'Nenhum publicador disponível para seleção.',
}: MobilePublisherPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selected = useMemo(
    () => options.find((opt) => opt.id === value) || null,
    [options, value]
  );

  const filtered = useMemo(
    () => filterPickerOptions(options, query, 20),
    [options, query]
  );

  return (
    <div className="rvm-field">
      <label>{label}</label>
      {selected ? (
        <div className="rvm-picker-selected">
          <div className="rvm-picker-selected-text">
            <strong>{selected.label}</strong>
            {selected.subtitle ? <span>{selected.subtitle}</span> : null}
          </div>
          <button
            type="button"
            className="rvm-picker-clear-btn"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(true);
            }}
          >
            {optional ? 'Remover' : 'Trocar'}
          </button>
        </div>
      ) : (
        <div className="rvm-picker-box">
          <input
            type="search"
            value={query}
            disabled={loading}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            placeholder={loading ? 'Carregando publicadores...' : placeholder}
          />
          {!loading && options.length === 0 ? (
            <div className="rvm-picker-hint">{emptyHint}</div>
          ) : null}
          {open && !loading && options.length > 0 ? (
            <div className="rvm-picker-list" role="listbox" aria-label={label}>
              {filtered.length === 0 ? (
                <div className="rvm-picker-hint">Nenhum nome encontrado para "{query.trim()}".</div>
              ) : (
                filtered.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={opt.id === value}
                    className="rvm-picker-option"
                    onClick={() => {
                      onChange(opt.id);
                      setQuery('');
                      setOpen(false);
                    }}
                  >
                    <span className="rvm-picker-option-label">{opt.label}</span>
                    {opt.subtitle ? (
                      <span className="rvm-picker-option-sub">{opt.subtitle}</span>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

interface MobilePublisherMultiPickerProps {
  readonly label: string;
  readonly options: readonly MobilePickerOption[];
  readonly values: readonly string[];
  readonly onChange: (ids: string[]) => void;
  readonly placeholder?: string;
  readonly loading?: boolean;
}

export function MobilePublisherMultiPicker({
  label,
  options,
  values,
  onChange,
  placeholder = 'Buscar e adicionar publicador pelo nome...',
  loading = false,
}: MobilePublisherMultiPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selectedSet = useMemo(() => new Set(values), [values]);
  const selectedOptions = useMemo(
    () =>
      values
        .map((id) => options.find((opt) => opt.id === id))
        .filter((opt): opt is MobilePickerOption => Boolean(opt)),
    [options, values]
  );

  const availableOptions = useMemo(
    () => options.filter((opt) => !selectedSet.has(opt.id)),
    [options, selectedSet]
  );

  const filtered = useMemo(
    () => filterPickerOptions(availableOptions, query, 16),
    [availableOptions, query]
  );

  const handleAdd = (id: string) => {
    if (selectedSet.has(id)) return;
    onChange([...values, id]);
    setQuery('');
  };

  const handleRemove = (id: string) => {
    onChange(values.filter((v) => v !== id));
  };

  return (
    <div className="rvm-field">
      <label>{label}</label>
      {selectedOptions.length > 0 ? (
        <div className="rvm-picker-chips">
          {selectedOptions.map((opt) => (
            <span key={opt.id} className="rvm-picker-chip">
              <span>{opt.label}</span>
              <button
                type="button"
                aria-label={`Remover ${opt.label}`}
                onClick={() => handleRemove(opt.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="rvm-picker-box">
        <input
          type="search"
          value={query}
          disabled={loading}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={loading ? 'Carregando publicadores...' : placeholder}
        />
        {open && !loading && availableOptions.length > 0 ? (
          <div className="rvm-picker-list" role="listbox" aria-label={label}>
            {filtered.length === 0 ? (
              <div className="rvm-picker-hint">Nenhum outro nome encontrado para "{query.trim()}".</div>
            ) : (
              filtered.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="rvm-picker-option"
                  onClick={() => handleAdd(opt.id)}
                >
                  <span className="rvm-picker-option-label">+ {opt.label}</span>
                  {opt.subtitle ? (
                    <span className="rvm-picker-option-sub">{opt.subtitle}</span>
                  ) : null}
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface MobileSelectFieldProps {
  readonly label: string;
  readonly options: readonly MobilePickerOption[];
  readonly value: string;
  readonly onChange: (id: string) => void;
  readonly emptyOptionLabel?: string;
  readonly emptyListHint?: string;
  readonly loading?: boolean;
}

export function MobileSelectField({
  label,
  options,
  value,
  onChange,
  emptyOptionLabel,
  emptyListHint = 'Nenhum item disponível no momento.',
  loading = false,
}: MobileSelectFieldProps) {
  return (
    <div className="rvm-field">
      <label>{label}</label>
      {loading ? (
        <div className="rvm-picker-hint">Carregando opções...</div>
      ) : options.length === 0 && !emptyOptionLabel ? (
        <div className="rvm-picker-hint">{emptyListHint}</div>
      ) : (
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {emptyOptionLabel ? <option value="">{emptyOptionLabel}</option> : null}
          {options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.subtitle ? `${opt.label} — ${opt.subtitle}` : opt.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
