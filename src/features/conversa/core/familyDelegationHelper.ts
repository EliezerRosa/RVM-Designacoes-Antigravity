import type { FamilyDelegatorItem } from '../../../core/secretariat';

function norm(value?: string | null): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const KINSHIP_REGEX =
  /\b(?:minha\s+esposa|meu\s+marido|meu\s+conjuge|minha\s+conjuge|meu\s+filho|minha\s+filha|minha\s+mae|meu\s+pai|meus\s+filhos|familiar)\b/;

/**
 * Resolve menção a familiar delegado na UI 2 (Conversa RVM) exclusivamente contra
 * a lista ativa de delegantes autorizados (`family_delegations`).
 * Nunca expõe nem resolve terceiros sem delegação ativa.
 */
export function resolveDelegatedFamilyTarget(
  rawText: string,
  personNameSlot: string | undefined,
  delegators: readonly FamilyDelegatorItem[] | undefined
): FamilyDelegatorItem | null {
  const active = (delegators || []).filter((d) => d.isActive);
  if (active.length === 0) return null;

  const queryName = norm(personNameSlot);
  const textNorm = norm(rawText);

  if (queryName) {
    const bySlot = active.find((d) => {
      const dn = norm(d.delegatorName);
      return dn === queryName || dn.includes(queryName) || queryName.includes(dn.split(' ')[0] || '');
    });
    if (bySlot) return bySlot;
  }

  for (const d of active) {
    const dn = norm(d.delegatorName);
    const first = dn.split(' ')[0];
    if (dn && textNorm.includes(dn)) return d;
    if (first && first.length >= 3 && new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(textNorm)) {
      return d;
    }
  }

  if (KINSHIP_REGEX.test(textNorm) && active.length === 1) {
    return active[0];
  }

  return null;
}

export function buildFamilyActingBadge(delegatorName: string): string {
  return `👤 Em nome de ${delegatorName}`;
}
