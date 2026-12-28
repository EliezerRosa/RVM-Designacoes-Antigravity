import type { WeekendProgramRecord } from '../../../core/schedules/types';

/** Presentation only: the DAV supplies names; never infer a conductor. */
export function formatWeekendProgramSubtitle(p: WeekendProgramRecord): string {
  return [
    p.chairmanName ? `Pres.: ${p.chairmanName}` : null,
    !p.isAssemblyOrConvention && p.watchtowerConductorName
      ? `Dirigente de A Sentinela: ${p.watchtowerConductorName}`
      : null,
    p.watchtowerReaderName ? `Leitor de A Sentinela: ${p.watchtowerReaderName}` : null,
    p.speakerName ? `Orador: ${p.speakerName}` : null,
  ].filter(Boolean).join(' · ') || 'Programação em preparação';
}
