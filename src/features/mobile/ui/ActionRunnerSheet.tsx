/**
 * Janela Executora de Micro-Funções Atômicas DAV (`src/features/mobile/ui/ActionRunnerSheet.tsx`).
 *
 * Cada ícone do Launcher Android abre esta folha nativa dentro do telefone, exigindo
 * pré-visualização e confirmação humana explícita (`confirmed: true`) para mutações
 * antes de invocar `src/core/actions/` (Nível 1 + Nível 2 + RPCs transacionais).
 */

import { useEffect, useState } from 'react';
import {
  getAtomicActionSpec,
  runAbsenceDelete,
  runAbsenceUpsert,
  runActivityListCongregationLog,
  runAdminCanonical5WLog,
  runAiGetFinOpsSummary,
  runAiSetBudgetPolicy,
  runAnnouncementList,
  runAnnouncementUpsert,
  runAssignmentGetWeekBoard,
  runAttendanceGetS88Summary,
  runAttendanceRecordMeeting,
  runCalendarExportIcs,
  runCongregationGetSettings,
  runDirectoryListFieldGroups,
  runDirectoryListUnified,
  runDirectorySetFieldGroup,
  runDirectoryUpsertEmergencyContact,
  runEventsListCongregationEvents,
  runGovernanceListUiAccess,
  runGovernanceSetUiAccess,
  runMessagingGetTimeline,
  runMidweekGetProgramSheet,
  runMidweekGetRotationAuditMatrix,
  runMidweekListFsmRoleInversions,
  runMidweekQueryWeek,
  runPwAssignShift,
  runPwListLocations,
  runPwListShifts,
  runPwSetAvailability,
  runReportCloseMonth,
  runReportGetS10Analysis,
  runReportGetS21Card,
  runReportListMissing,
  runReportListMonthReports,
  runReportQueueMissingReminders,
  runReportSubmitS4,
  runSelfConfirmOrRefuseAssignment,
  runSelfGetFamilyContext,
  runSelfQueryMyAssignments,
  runSelfRequestFsmRoleInversion,
  runSupportAssignSlot,
  runSupportConfirmSlot,
  runSupportListSlots,
  runTerritoryApproveRequest,
  runTerritoryCheckout,
  runTerritoryListAvailable,
  runTerritoryListMyRecords,
  runTerritoryListRequests,
  runTerritoryMarkDoNotCall,
  runTerritoryRenderS13,
  runTerritoryRequest,
  runTerritoryReturn,
  runWeekendListPrograms,
  runWeekendListSpeakers,
  runWeekendUpsertProgram,
  type ActionActorContext,
} from '../../../core/actions';
import type { AnnouncementAudience, AnnouncementCategory } from '../../../core/messaging';
import type { PwPeriod, SupportScheduleTypeCode } from '../../../core/schedules';
import {
  filterWeekBoardRows,
  getStateDisplayMeta,
  type AssignmentDerivedState,
  type WeekAssignmentBoard,
} from '../../../core/lifecycle';
import {
  resolveDefaultPendingReportPeriod,
  type FamilyDelegatorItem,
  type MeetingAttendanceType,
  type MonthClosureStatus,
} from '../../../core/secretariat';
import type { UiShellKey } from '../../../core/directory/capabilityResolver';
import {
  formatIsoDatePt,
  humanizeAnnouncementCategoryPt,
  humanizeCalendarCategoryPt,
} from '../../../core/humanizePt';
import type { LauncherAgendaEvent, LauncherAppDef } from '../launcher';
import { MobileMyAssignmentsPanel } from './MobileMyAssignmentsPanel';
import { FamilyContextBar } from './FamilyContextBar';
import { CalendarSubscriptionPanel } from '../../../components/CalendarSubscriptionPanel';
import {
  MobilePublisherMultiPicker,
  MobilePublisherPicker,
  MobileSelectField,
  formatIsoDateBr,
  type MobilePickerOption,
} from './MobileEntityPickers';

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

interface SupportTemplateOption {
  readonly code: string;
  readonly label: string;
}

const SUPPORT_TEMPLATE_OPTIONS: Record<'av_sound' | 'attendants' | 'cleaning', readonly SupportTemplateOption[]> = {
  av_sound: [
    { code: 'audio_console', label: 'Operador de Áudio' },
    { code: 'video_operator', label: 'Operador de Vídeo' },
    { code: 'stream_zoom', label: 'Transmissão / Zoom' },
    { code: 'stage', label: 'Palco' },
  ],
  attendants: [
    { code: 'attendant_auditorium', label: 'Indicador Auditório' },
    { code: 'attendant_entrance', label: 'Indicador Entrada' },
    { code: 'security_attendant', label: 'Indicador Segurança' },
    { code: 'mic_1', label: 'Microfone Volante 1' },
    { code: 'mic_2', label: 'Microfone Volante 2' },
    { code: 'zoom_attendant', label: 'Indicador de Zoom' },
  ],
  cleaning: [
    { code: 'cleaning_post_meeting', label: 'Limpeza Pós-Reunião' },
    { code: 'cleaning_deep', label: 'Limpeza Geral Semanal' },
  ],
};

function supportTypeForAction(actionId?: string): 'av_sound' | 'attendants' | 'cleaning' | null {
  if (actionId === 'support.assignAvSlot') return 'av_sound';
  if (actionId === 'support.assignAttendantSlot') return 'attendants';
  if (actionId === 'support.assignCleaningSlot') return 'cleaning';
  return null;
}

function triggerFileDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function triggerIcsDownload(filename: string, content: string): void {
  triggerFileDownload(filename, content, 'text/calendar;charset=utf-8');
}

interface ActionRunnerSheetProps {
  readonly app: LauncherAppDef;
  readonly actor: ActionActorContext;
  readonly actorName: string;
  readonly upcomingEvents: readonly LauncherAgendaEvent[];
  readonly onClose: () => void;
  readonly onDataMutated?: () => void;
}

export function ActionRunnerSheet({
  app,
  actor,
  actorName,
  upcomingEvents,
  onClose,
  onDataMutated,
}: ActionRunnerSheetProps) {
  const spec = app.actionId ? getAtomicActionSpec(app.actionId) : undefined;
  const defaultPeriod = resolveDefaultPendingReportPeriod();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [busy, setBusy] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [queryRows, setQueryRows] = useState<Array<{ title: string; subtitle: string; badge?: string }>>([]);

  // Estados de micro-formulários DAV
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [reason, setReason] = useState('');
  const [pwOnly, setPwOnly] = useState(false);

  const [meetingDate, setMeetingDate] = useState(todayIso);
  const [meetingType, setMeetingType] = useState<MeetingAttendanceType>('midweek');
  const [inPerson, setInPerson] = useState('85');
  const [online, setOnline] = useState('12');

  const [refYear, setRefYear] = useState(String(defaultPeriod.referenceYear));
  const [refMonth, setRefMonth] = useState(String(defaultPeriod.referenceMonth));
  const [hasPreached, setHasPreached] = useState(true);
  const [hours, setHours] = useState('');
  const [bibleStudies, setBibleStudies] = useState('0');
  const [isAuxPioneer, setIsAuxPioneer] = useState(false);
  const [closureStatus, setClosureStatus] = useState<MonthClosureStatus>('closed');

  const [targetPubId, setTargetPubId] = useState(actor.actorPublisherId || '');
  const [familyDelegators, setFamilyDelegators] = useState<FamilyDelegatorItem[]>([]);
  const [selectedFamilyTargetId, setSelectedFamilyTargetId] = useState(actor.actorPublisherId || '');
  const [fieldGroupName, setFieldGroupName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const [targetShell, setTargetShell] = useState<UiShellKey>('mobile');
  const [grantUi, setGrantUi] = useState(true);

  // Estados Onda 2 (M6 — Apoio, Fim de Semana, Testemunho Público e .ics)
  const initialSupportType = supportTypeForAction(spec?.actionId);
  const [slotDate, setSlotDate] = useState(todayIso);
  const [templateCode, setTemplateCode] = useState(
    initialSupportType ? SUPPORT_TEMPLATE_OPTIONS[initialSupportType][0].code : 'audio_console'
  );
  const [cleaningGroupId, setCleaningGroupId] = useState('');
  const [slotNotes, setSlotNotes] = useState('');

  const [chairmanPubId, setChairmanPubId] = useState('');
  const [conductorPubId, setConductorPubId] = useState('');
  const [readerPubId, setReaderPubId] = useState('');
  const [outlineNumber, setOutlineNumber] = useState('');
  const [talkTitleOverride, setTalkTitleOverride] = useState('');
  const [isCoVisit, setIsCoVisit] = useState(false);

  const [shiftDate, setShiftDate] = useState(todayIso);
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('11:00');
  const [locationCode, setLocationCode] = useState('ponto_central');
  const [pwPublisherIds, setPwPublisherIds] = useState<string[]>(
    actor.actorPublisherId ? [actor.actorPublisherId] : []
  );

  // Estados Onda U4 — Seletores humanos (0 inputs de ID técnico)
  const [publisherOptions, setPublisherOptions] = useState<MobilePickerOption[]>([]);
  const [fieldGroupOptions, setFieldGroupOptions] = useState<
    Array<MobilePickerOption & { name: string }>
  >([]);
  const [pwLocationOptions, setPwLocationOptions] = useState<MobilePickerOption[]>([]);
  const [absenceOptions, setAbsenceOptions] = useState<MobilePickerOption[]>([]);
  const [confirmPartOptions, setConfirmPartOptions] = useState<MobilePickerOption[]>([]);
  const [selectedConfirmPartId, setSelectedConfirmPartId] = useState('');
  const [supportSlotOptions, setSupportSlotOptions] = useState<MobilePickerOption[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  const [icsExport, setIcsExport] = useState<{ filename: string; icsContent: string; count: number } | null>(null);

  // Estados Onda 3 (M7 — Territórios S-13)
  const [territoryOptions, setTerritoryOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedTerritoryId, setSelectedTerritoryId] = useState('');
  const [requestOptions, setRequestOptions] = useState<Array<{ id: string; label: string; territoryId: string | null }>>([]);
  const [selectedRequestId, setSelectedRequestId] = useState('');
  const [approveRequest, setApproveRequest] = useState(true);
  const [dueDays, setDueDays] = useState('120');
  const [dncStreet, setDncStreet] = useState('');
  const [dncNumber, setDncNumber] = useState('');
  const [dncReason, setDncReason] = useState('');
  const [dncFlag, setDncFlag] = useState(true);
  const [s13Export, setS13Export] = useState<{ filename: string; csvContent: string } | null>(null);

  // Estados Onda F2 (Pacote Móvel Completo UI 3)
  const [absenceIdToDelete, setAbsenceIdToDelete] = useState('');
  const [confirmToken, setConfirmToken] = useState('');
  const [confirmDecision, setConfirmDecision] = useState<'confirmed' | 'refused'>('confirmed');
  const [myDemoOptions, setMyDemoOptions] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedInversionPartId, setSelectedInversionPartId] = useState('');
  const [slotIdToConfirm, setSlotIdToConfirm] = useState('');
  const [slotAccept, setSlotAccept] = useState(true);
  const [pwWeekday, setPwWeekday] = useState('6');
  const [pwPeriod, setPwPeriod] = useState<PwPeriod>('morning');
  const [pwAvailable, setPwAvailable] = useState(true);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementCategory>('general');
  const [annAudience, setAnnAudience] = useState<AnnouncementAudience>('all');
  const [annPinned, setAnnPinned] = useState(false);

  // Estados Onda 4 (M3 — Quadro 7 estados + M5 — Política de Orçamento / Kill-Switch FinOps IA)
  const [weekBoardRaw, setWeekBoardRaw] = useState<WeekAssignmentBoard | null>(null);
  const [showChairmanDerived, setShowChairmanDerived] = useState(false);
  const [monthlyBudgetUsd, setMonthlyBudgetUsd] = useState('3.00');
  const [warnThresholdPct, setWarnThresholdPct] = useState('80');
  const [hardStopPct, setHardStopPct] = useState('100');
  const [l2ShadowMode, setL2ShadowMode] = useState(true);
  const [l3Enabled, setL3Enabled] = useState(true);

  // Reconcilia filtro de partes herdadas do Presidente (ocultas por padrão, exibidas por opção)
  useEffect(() => {
    if (spec?.actionId !== 'assignment.getWeekBoard' || !weekBoardRaw) return;
    const { visibleRows, hiddenChairmanCount, summary } = filterWeekBoardRows(weekBoardRaw.rows, {
      includeChairmanDerived: showChairmanDerived,
    });
    const summaryText = Object.entries(summary.counts || {})
      .map(([st, cnt]) => {
        const meta = getStateDisplayMeta(st as AssignmentDerivedState);
        return `${meta.icon} ${meta.shortLabelPt}: ${cnt}`;
      })
      .join(' · ');
    setFeedback({
      ok: (summary.counts.DECLINED ?? 0) === 0 && (summary.counts.CONFLICTING_ABSENCE ?? 0) === 0,
      text: `${weekBoardRaw.weekId || 'Semana'} (${summary.total} parte(s)${hiddenChairmanCount > 0 ? ` · ${hiddenChairmanCount} herdadas ocultas` : ''})${summaryText ? ` — ${summaryText}` : ''}`,
    });
    setQueryRows(
      visibleRows.slice(0, 30).map((r) => {
        const meta = getStateDisplayMeta(r.derived_state);
        return {
          title: `${meta.icon} ${r.tipo_parte || r.part_title || 'Parte'} — ${r.publisher_name || 'Vaga'}`,
          subtitle: r.state_explanation_pt,
          badge: meta.shortLabelPt,
        };
      })
    );
  }, [spec?.actionId, weekBoardRaw, showChairmanDerived]);

  useEffect(() => {
    const id = spec?.actionId;
    if (!id) return;
    let cancelled = false;
    const loadOptions = async () => {
      if (id === 'territory.request' || id === 'territory.checkout') {
        const res = await runTerritoryListAvailable({ includeCheckedOut: false }, actor, { shell: 'mobile' });
        if (!cancelled && res.ok) {
          const opts = (res.data || []).map((t) => ({
            id: t.id,
            label: `Território ${t.number}${t.neighborhoodName ? ` · ${t.neighborhoodName}` : ''}`,
          }));
          setTerritoryOptions(opts);
          setSelectedTerritoryId((prev) => prev || (id === 'territory.checkout' ? opts[0]?.id || '' : ''));
        }
      } else if (id === 'territory.return' || id === 'territory.markDoNotCall') {
        const res = await runTerritoryListMyRecords({ includeReturned: false }, actor, { shell: 'mobile' });
        if (!cancelled && res.ok) {
          const opts = (res.data || []).map((r) => ({
            id: r.territoryId,
            label: `Território ${r.number}${r.neighborhoodName ? ` · ${r.neighborhoodName}` : ''}`,
          }));
          setTerritoryOptions(opts);
          setSelectedTerritoryId((prev) => prev || opts[0]?.id || '');
        }
      } else if (id === 'territory.approveRequest') {
        const res = await runTerritoryListRequests({ status: 'pending' }, actor, { shell: 'mobile' });
        if (!cancelled && res.ok) {
          const opts = (res.data || []).map((r) => ({
            id: r.id,
            territoryId: r.territoryId,
            label: `${r.publisherName || r.publisherId} → ${r.territoryNumber ? `Território ${r.territoryNumber}` : 'qualquer território'}`,
          }));
          setRequestOptions(opts);
          setSelectedRequestId((prev) => prev || opts[0]?.id || '');
          const avail = await runTerritoryListAvailable({ includeCheckedOut: false }, actor, { shell: 'mobile' });
          if (!cancelled && avail.ok) {
            setTerritoryOptions(
              (avail.data || []).map((t) => ({
                id: t.id,
                label: `Território ${t.number}${t.neighborhoodName ? ` · ${t.neighborhoodName}` : ''}`,
              }))
            );
          }
        }
      } else if (id === 'self.requestFsmRoleInversion') {
        const res = await runSelfQueryMyAssignments({}, actor, { shell: 'mobile' });
        if (!cancelled && res.ok && res.data) {
          const demos = res.data.filter((row) => {
            if (row.funcao !== 'Titular') return false;
            if (row.derived_state === 'COMPLETED' || row.derived_state === 'DECLINED') return false;
            const norm = String(row.part_title || row.tipo_parte || '')
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            if (norm.includes('o que voce diria') || norm.includes('discurso') || norm.includes('leitura')) return false;
            return (
              norm.includes('iniciando') ||
              norm.includes('cultivando') ||
              norm.includes('fazendo disc') ||
              norm.includes('explicando')
            );
          });
          const opts = demos.map((d) => ({
            id: d.id,
            label: `${d.week_id || 'Semana'} — ${d.part_title || d.tipo_parte || 'Demonstração'}`,
          }));
          setMyDemoOptions(opts);
          setSelectedInversionPartId((prev) => prev || opts[0]?.id || '');
        }
      }

      // Carregamento sob demanda de seletores humanos (Onda U4 — 0 inputs de ID técnico)
      const needsPublishers = [
        'directory.setFieldGroup',
        'directory.upsertEmergencyContact',
        'governance.setUiAccess',
        'support.assignAvSlot',
        'support.assignAttendantSlot',
        'support.assignCleaningSlot',
        'weekend.upsertProgram',
        'pw.assignShift',
        'territory.checkout',
      ].includes(id);

      const needsFieldGroups = id === 'directory.setFieldGroup' || id === 'support.assignCleaningSlot';
      const needsPwLocations = id === 'pw.assignShift';
      const needsAbsences = id === 'absence.delete';
      const needsConfirmParts = id === 'self.confirmOrRefuseAssignment';
      const needsSupportSlots = id === 'support.confirmSlot';

      if (
        needsPublishers ||
        needsFieldGroups ||
        needsPwLocations ||
        needsAbsences ||
        needsConfirmParts ||
        needsSupportSlots
      ) {
        setPickerLoading(true);
        try {
          if (needsPublishers) {
            const res = await runDirectoryListUnified(actor, { shell: 'mobile' });
            if (!cancelled && res.ok && res.data) {
              const opts: MobilePickerOption[] = res.data
                .filter((p) => p.isServing !== false)
                .map((p) => ({
                  id: p.id,
                  label: p.name,
                  subtitle: [p.condition, p.fieldGroupName ? `Grupo ${p.fieldGroupName}` : '']
                    .filter(Boolean)
                    .join(' · '),
                }))
                .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
              setPublisherOptions(opts);
            }
          }

          if (needsFieldGroups) {
            const res = await runDirectoryListFieldGroups({}, actor, { shell: 'mobile' });
            if (!cancelled && res.ok && res.data) {
              const opts = res.data.map((g) => ({
                id: g.id,
                name: g.name,
                label: g.name,
                subtitle: g.overseerName ? `Dirigente: ${g.overseerName}` : undefined,
              }));
              setFieldGroupOptions(opts);
            }
          }

          if (needsPwLocations) {
            const res = await runPwListLocations(actor, { shell: 'mobile' });
            if (!cancelled && res.ok && res.data) {
              const activeLocs = res.data.filter((l) => l.isActive !== false);
              const opts: MobilePickerOption[] = activeLocs.map((loc) => ({
                id: loc.code,
                label: loc.name,
                subtitle: loc.address || undefined,
              }));
              setPwLocationOptions(opts);
              if (opts.length > 0) {
                setLocationCode((prev) =>
                  opts.some((o) => o.id === prev) ? prev : opts[0].id
                );
              }
            }
          }

          if (needsAbsences) {
            const collected = new Map<string, MobilePickerOption>();
            const nowIso = new Date().toISOString().slice(0, 10);
            if (actor.actorPublisherId) {
              const res = await runCalendarExportIcs(
                {
                  publisherId: actor.actorPublisherId,
                  startDate: addDaysIso(nowIso, -30),
                  endDate: addDaysIso(nowIso, 365),
                },
                actor,
                { shell: 'mobile' }
              );
              if (!cancelled && res.ok && res.data) {
                for (const item of res.data.feed.items) {
                  if (item.category !== 'absence') continue;
                  const cleanId = item.uid.replace(/^absence-/, '').trim();
                  if (!cleanId) continue;
                  const range =
                    item.endDate && item.endDate !== item.eventDate
                      ? `${formatIsoDateBr(item.eventDate)} a ${formatIsoDateBr(item.endDate)}`
                      : formatIsoDateBr(item.eventDate);
                  collected.set(cleanId, {
                    id: cleanId,
                    label: `${range} — ${item.title || 'Ausência'}`,
                  });
                }
              }
            }
            for (const ev of upcomingEvents) {
              if (ev.category !== 'absence') continue;
              const cleanId = ev.id.replace(/^absence-/, '').trim();
              if (!cleanId || collected.has(cleanId)) continue;
              collected.set(cleanId, {
                id: cleanId,
                label: `${formatIsoDateBr(ev.date)} — ${ev.title}`,
                subtitle: ev.subtitle,
              });
            }
            if (!cancelled) {
              const opts = Array.from(collected.values());
              setAbsenceOptions(opts);
              setAbsenceIdToDelete((prev) =>
                prev && opts.some((o) => o.id === prev) ? prev : opts[0]?.id || ''
              );
            }
          }

          if (needsConfirmParts) {
            const res = await runSelfQueryMyAssignments({}, actor, { shell: 'mobile' });
            if (!cancelled && res.ok && res.data) {
              const eligible = res.data.filter((row) => row.derived_state !== 'COMPLETED');
              const sorted = [...eligible].sort((a, b) => {
                const aPend = a.derived_state === 'ACCEPTED' ? 1 : 0;
                const bPend = b.derived_state === 'ACCEPTED' ? 1 : 0;
                if (aPend !== bPend) return aPend - bPend;
                return String(a.week_id || '').localeCompare(String(b.week_id || ''));
              });
              const opts: MobilePickerOption[] = sorted.map((row) => ({
                id: row.id,
                label: `${row.week_id || 'Semana'} — ${row.part_title || row.tipo_parte || 'Designação'}`,
                subtitle:
                  row.derived_state === 'ACCEPTED'
                    ? 'Já confirmada'
                    : row.derived_state === 'DECLINED'
                    ? 'Recusada'
                    : 'Aguardando resposta',
              }));
              setConfirmPartOptions(opts);
              setSelectedConfirmPartId((prev) =>
                prev && opts.some((o) => o.id === prev) ? prev : opts[0]?.id || ''
              );
            }
          }

          if (needsSupportSlots) {
            const nowIso = new Date().toISOString().slice(0, 10);
            const res = await runSupportListSlots(
              { startDate: nowIso, endDate: addDaysIso(nowIso, 90) },
              actor,
              { shell: 'mobile' }
            );
            if (!cancelled && res.ok && res.data) {
              const relevant = res.data.filter((s) =>
                actor.isAdmin ? true : s.assigneePublisherId === actor.actorPublisherId
              );
              const opts: MobilePickerOption[] = relevant.map((s) => ({
                id: s.id,
                label: `${formatIsoDateBr(s.slotDate)} — ${s.templateLabel}`,
                subtitle:
                  s.assigneeName ||
                  s.assignedFieldGroupName ||
                  s.scheduleTypeLabel ||
                  undefined,
              }));
              setSupportSlotOptions(opts);
              setSlotIdToConfirm((prev) =>
                prev && opts.some((o) => o.id === prev) ? prev : opts[0]?.id || ''
              );
            }
          }
        } finally {
          if (!cancelled) setPickerLoading(false);
        }
      }
    };
    void loadOptions();
    return () => {
      cancelled = true;
    };
  }, [actor, spec?.actionId, upcomingEvents]);

  useEffect(() => {
    const st = supportTypeForAction(spec?.actionId);
    if (st) {
      setTemplateCode(SUPPORT_TEMPLATE_OPTIONS[st][0].code);
    }
  }, [spec?.actionId]);

  useEffect(() => {
    if (!spec || (spec.kind !== 'query' && spec.actionId !== 'calendar.exportIcs' && spec.actionId !== 'territory.renderS13')) return;
    let cancelled = false;

    const loadQuery = async () => {
      setBusy(true);
      setFeedback(null);
      setIcsExport(null);
      setS13Export(null);
      try {
        if (spec.actionId === 'territory.listAvailable') {
          const res = await runTerritoryListAvailable({ includeCheckedOut: false }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão para territórios.' });
            else {
              setQueryRows(
                (res.data || []).slice(0, 48).map((t) => ({
                  title: `Território ${t.number}${t.neighborhoodName ? ` · ${t.neighborhoodName}` : ''}`,
                  subtitle: t.lastCompletedAt ? `Último trabalho: ${t.lastCompletedAt}` : 'Nunca trabalhado',
                  badge: t.doNotCallCount > 0 ? `${t.doNotCallCount} não visitar` : 'Livre',
                }))
              );
            }
          }
        } else if (spec.actionId === 'territory.listMyRecords') {
          const res = await runTerritoryListMyRecords({ includeReturned: false }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Não foi possível listar seus territórios.' });
            else {
              setQueryRows(
                (res.data || []).map((r) => ({
                  title: `Território ${r.number}${r.neighborhoodName ? ` · ${r.neighborhoodName}` : ''}`,
                  subtitle: `Retirado em ${r.checkedOutAt} · prazo ${r.dueAt}`,
                  badge: r.status === 'overdue' ? 'Vencido' : `${r.daysUntilDue} dia(s)`,
                }))
              );
            }
          }
        } else if (spec.actionId === 'territory.listRequests') {
          const res = await runTerritoryListRequests({ status: 'pending' }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão para pedidos.' });
            else {
              setQueryRows(
                (res.data || []).map((r) => ({
                  title: `${r.publisherName || r.publisherId} → ${r.territoryNumber ? `Território ${r.territoryNumber}` : 'qualquer território'}`,
                  subtitle: `Pedido em ${r.requestedAt.slice(0, 10)}${r.notes ? ` · ${r.notes}` : ''}`,
                  badge: 'Pendente',
                }))
              );
            }
          }
        } else if (spec.actionId === 'territory.renderS13') {
          const res = await runTerritoryRenderS13({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para o Registro S-13.' });
            else {
              const { report, csvContent, filename } = res.data;
              const s = report.summary;
              setS13Export({ filename, csvContent });
              setFeedback({
                ok: s.overdue === 0,
                text: `Ano de serviço ${report.serviceYear - 1}/${report.serviceYear}: ${s.total} territórios · ${s.available} livres · ${s.checkedOut} em uso · ${s.overdue} vencidos · ${s.neverWorked} nunca trabalhados.`,
              });
              setQueryRows(
                report.rows
                  .filter((row) => row.assignments.some((a) => !a.returnedAt))
                  .slice(0, 30)
                  .map((row) => {
                    const open = row.assignments.find((a) => !a.returnedAt);
                    return {
                      title: `Território ${row.number}${row.neighborhoodName ? ` · ${row.neighborhoodName}` : ''}`,
                      subtitle: open ? `${open.publisherName || 'Publicador'} · prazo ${open.dueAt}` : '',
                      badge: open && open.dueAt < todayIso ? 'Vencido' : 'Em uso',
                    };
                  })
              );
            }
          }
        } else if (spec.actionId === 'assignment.getWeekBoard') {
          const res = await runAssignmentGetWeekBoard({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) {
              setWeekBoardRaw(null);
              setFeedback({ ok: false, text: res.error || 'Sem permissão para o quadro semanal de 7 estados.' });
            } else {
              setWeekBoardRaw(res.data);
            }
          }
        } else if (spec.actionId === 'messaging.getTimeline') {
          const res = await runMessagingGetTimeline({ limit: 25 }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) {
              setFeedback({ ok: false, text: res.error || 'Não foi possível consultar a timeline de mensagens.' });
            } else {
              setQueryRows(
                res.data.items.map((item) => ({
                  title: `[${item.channel}/${item.direction}] ${item.eventType}`,
                  subtitle: `${item.eventAt.slice(0, 16).replace('T', ' ')} · ${item.summaryText || item.status} (${item.resolution})`,
                  badge: item.status,
                }))
              );
            }
          }
        } else if (spec.actionId === 'ai.getFinOpsSummary') {
          const res = await runAiGetFinOpsSummary({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) {
              setFeedback({ ok: false, text: res.error || 'Acesso restrito ao FinOps IA (Governança Técnica).' });
            } else {
              const s = res.data;
              setFeedback({
                ok: s.killSwitchLevel === 'normal',
                text: `${s.monthYm}: US$ ${Number(s.spentUsd).toFixed(4)} / US$ ${Number(s.monthlyBudgetUsd).toFixed(2)} (${s.utilizationPct}%) · kill-switch: ${s.killSwitchLevel} · L0+L1: ${s.deterministicRatio}%`,
              });
              setQueryRows([
                {
                  title: `Orçamento Mensal (${s.monthYm})`,
                  subtitle: `Aviso/L3-off: ${s.warnThresholdPct}% · Parada L2: ${s.hardStopPct}% · L2 sombra: ${s.l2ShadowMode ? 'sim' : 'não'}`,
                  badge: s.killSwitchLevel,
                },
                ...s.byLayer.map((row) => ({
                  title: `${row.layer} · ${row.model}`,
                  subtitle: `${row.decisionCount} dec. · ${row.inputTokens + row.outputTokens} tok · ${row.avgLatencyMs}ms`,
                  badge: `$${Number(row.costUsd).toFixed(4)}`,
                })),
              ]);
            }
          }
        } else if (spec.actionId === 'self.queryMyAssignments') {
          if (!cancelled) {
            setQueryRows(
              upcomingEvents.map((e) => ({
                title: e.title,
                subtitle: `${e.date}${e.start ? ` · ${e.start}${e.end ? `–${e.end}` : ''}` : ''}${e.subtitle ? ` · ${e.subtitle}` : ''}`,
                badge:
                  e.color === 'gold'
                    ? 'Ausência'
                    : e.color === 'blue'
                      ? 'Apoio'
                      : e.color === 'indigo'
                        ? 'Fim Semana'
                        : e.color === 'lilac'
                          ? 'Test. Público'
                          : 'Meio Semana',
              }))
            );
          }
        } else if (spec.actionId === 'calendar.exportIcs') {
          const pubId = actor.actorPublisherId || '';
          if (!pubId) {
            if (!cancelled) {
              setFeedback({ ok: false, text: 'Conta sem publicador vinculado para exportar calendário .ics.' });
            }
            return;
          }
          const res = await runCalendarExportIcs(
            { publisherId: pubId, startDate: todayIso, endDate: addDaysIso(todayIso, 90) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok || !res.data) {
              setFeedback({ ok: false, text: res.error || 'Falha ao montar feed .ics.' });
            } else {
              const { feed, icsContent, filename } = res.data;
              setIcsExport({ filename, icsContent, count: feed.items.length });
              setFeedback({
                ok: true,
                text: `${feed.items.length} evento(s) unificado(s) nos próximos 90 dias pronto(s) para baixar (.ics).`,
              });
              setQueryRows(
                feed.items.slice(0, 20).map((item) => ({
                  title: item.title,
                  subtitle: `${formatIsoDatePt(item.eventDate)}${item.startTime ? ` · ${item.startTime}${item.endTime ? `–${item.endTime}` : ''}` : ''}${item.subtitle ? ` · ${item.subtitle}` : ''}`,
                  badge: humanizeCalendarCategoryPt(item.category),
                }))
              );
            }
          }
        } else if (spec.actionId === 'support.listSlots') {
          const res = await runSupportListSlots(
            { startDate: todayIso, endDate: addDaysIso(todayIso, 30) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão para escalas de apoio.' });
            else {
              setQueryRows(
                (res.data || []).slice(0, 30).map((s) => ({
                  title: `${s.slotDate} · ${s.templateLabel}`,
                  subtitle:
                    s.assigneeName ||
                    (s.assignedFieldGroupName ? `Grupo ${s.assignedFieldGroupName}` : 'Sem designação'),
                  badge: s.status,
                }))
              );
            }
          }
        } else if (spec.actionId === 'weekend.listPrograms') {
          const res = await runWeekendListPrograms(
            { startDate: todayIso, endDate: addDaysIso(todayIso, 60) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão para fim de semana.' });
            else {
              setQueryRows(
                (res.data || []).slice(0, 20).map((p) => ({
                  title: `${p.meetingDate} · ${
                    p.talkTitle || (p.outlineNumber ? `Esboço #${p.outlineNumber}` : 'Discurso Público')
                  }`,
                  subtitle:
                    [
                      p.chairmanName ? `Pres.: ${p.chairmanName}` : null,
                      p.watchtowerReaderName ? `Leitor: ${p.watchtowerReaderName}` : null,
                      p.speakerName ? `Orador: ${p.speakerName}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Programação em preparação',
                  badge: p.isCircuitOverseerVisit ? 'Visita SC' : p.status,
                }))
              );
            }
          }
        } else if (spec.actionId === 'attendance.getS88Summary') {
          const res = await runAttendanceGetS88Summary(undefined, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão.' });
            else {
              setQueryRows(
                (res.data || []).slice(0, 12).map((r) => ({
                  title: `${String(r.referenceMonth).padStart(2, '0')}/${r.referenceYear} · ${r.meetingType === 'weekend' ? 'Fim de Semana' : 'Meio de Semana'}`,
                  subtitle: `${r.meetingsCount} reunião(ões) · Presencial: ${r.totalInPerson} · Online: ${r.totalOnline}`,
                  badge: `Média ${r.averageAttendance}`,
                }))
              );
            }
          }
        } else if (spec.actionId === 'report.listMissing') {
          const res = await runReportListMissing(
            { referenceYear: Number(refYear), referenceMonth: Number(refMonth) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão.' });
            else {
              setFeedback({
                ok: true,
                text: `${res.data.submittedCount}/${res.data.totalActivePublishers} enviados · ${res.data.missingCount} pendente(s).`,
              });
              setQueryRows(
                res.data.missingPublishers.slice(0, 25).map((p) => ({
                  title: p.publisherName,
                  subtitle: p.fieldGroupName ? `Grupo ${p.fieldGroupName}` : 'Sem grupo',
                  badge: 'Em falta',
                }))
              );
            }
          }
        } else if (spec.actionId === 'directory.listUnified') {
          const res = await runDirectoryListUnified(actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão.' });
            else {
              setQueryRows(
                (res.data || []).slice(0, 30).map((p) => ({
                  title: p.name,
                  subtitle: `${p.condition}${p.fieldGroupName ? ` · Grupo ${p.fieldGroupName}` : ''}`,
                  badge: p.isServing ? 'Ativo' : 'Inativo',
                }))
              );
            }
          }
        } else if (spec.actionId === 'governance.listUiAccess') {
          const res = await runGovernanceListUiAccess(actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok) setFeedback({ ok: false, text: res.error || 'Sem permissão.' });
            else {
              setQueryRows(
                (res.data || []).map((r) => ({
                  title: r.publisherName,
                  subtitle: `${r.uiCapability} · ${r.source}`,
                  badge: 'Concedido',
                }))
              );
            }
          }
        } else if (spec.actionId === 'announcement.list') {
          const res = await runAnnouncementList({ includeArchived: false }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar anúncios.' });
            else {
              setQueryRows(
                res.data.rows.slice(0, 25).map((a) => ({
                  title: `${a.pinned ? '📌 ' : ''}${a.title}`,
                  subtitle: `${a.body.slice(0, 90)}${a.expiresAt ? ` · até ${formatIsoDatePt(a.expiresAt)}` : ''}`,
                  badge: humanizeAnnouncementCategoryPt(a.category),
                }))
              );
            }
          }
        } else if (spec.actionId === 'events.listCongregationEvents') {
          const res = await runEventsListCongregationEvents(
            { startDate: todayIso, endDate: addDaysIso(todayIso, 180) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar eventos.' });
            else {
              setQueryRows(
                res.data.slice(0, 25).map((ev) => ({
                  title: ev.title,
                  subtitle: `${ev.startDate}${ev.endDate !== ev.startDate ? ` a ${ev.endDate}` : ''}${ev.notes ? ` · ${ev.notes}` : ''}`,
                  badge: ev.eventType,
                }))
              );
            }
          }
        } else if (spec.actionId === 'pw.listShifts') {
          const res = await runPwListShifts(
            { startDate: todayIso, endDate: addDaysIso(todayIso, 30) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar turnos TP.' });
            else {
              setQueryRows(
                res.data.slice(0, 30).map((sh) => ({
                  title: `${sh.shiftDate} · ${sh.locationName || sh.locationCode}`,
                  subtitle: `${sh.startTime.slice(0, 5)}–${sh.endTime.slice(0, 5)} · ${sh.assignments.map((p) => p.publisherName).join(', ') || 'Sem designados'}`,
                  badge: sh.assignments.length ? `${sh.assignments.length} designado(s)` : undefined,
                }))
              );
            }
          }
        } else if (spec.actionId === 'pw.listLocations') {
          const res = await runPwListLocations(actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar pontos TP.' });
            else {
              setQueryRows(
                res.data.map((loc) => ({
                  title: loc.name,
                  subtitle: `${loc.code}${loc.address ? ` · ${loc.address}` : ''}`,
                  badge: loc.isActive ? 'Ativo' : 'Inativo',
                }))
              );
            }
          }
        } else if (spec.actionId === 'weekend.listSpeakers') {
          const res = await runWeekendListSpeakers({ includeVisiting: true }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para catálogo de oradores.' });
            else {
              setQueryRows(
                res.data.slice(0, 30).map((sp) => ({
                  title: sp.speakerName,
                  subtitle: `${sp.otherCongregationName || (sp.isLocal ? 'Local' : 'Visitante')}${sp.outlineNumbers.length ? ` · Esboços: ${sp.outlineNumbers.slice(0, 6).join(', ')}` : ''}`,
                  badge: !sp.isLocal ? 'Visitante' : 'Local',
                }))
              );
            }
          }
        } else if (spec.actionId === 'midweek.queryWeek' || spec.actionId === 'midweek.getProgramSheet') {
          const res = spec.actionId === 'midweek.queryWeek'
            ? await runMidweekQueryWeek({}, actor, { shell: 'mobile' })
            : await runMidweekGetProgramSheet({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar programação RVM.' });
            else {
              setFeedback({
                ok: true,
                text: `Semana ${res.data.weekDisplay || res.data.weekId} · ${res.data.parts.length} parte(s).`,
              });
              setQueryRows(
                res.data.parts.slice(0, 30).map((p) => ({
                  title: p.tipo_parte || p.part_title || 'Parte',
                  subtitle: `${p.publisher_name || 'A designar'} · ${p.funcao || 'Titular'}`,
                  badge: p.status ?? undefined,
                }))
              );
            }
          }
        } else if (spec.actionId === 'midweek.listFsmRoleInversions') {
          const res = await runMidweekListFsmRoleInversions({ status: 'all' }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) {
              setFeedback({ ok: false, text: res.error || 'Falha ao consultar pedidos de inversão.' });
            } else {
              const pendingCount = res.data.filter((r) => r.status === 'pending').length;
              setFeedback({
                ok: true,
                text: `${res.data.length} pedido(s) de inversão (${pendingCount} aguardando confirmação no WhatsApp).`,
              });
              setQueryRows(
                res.data.slice(0, 20).map((r) => ({
                  title: `${r.partTitle || 'Demonstração'} (${r.weekId})`,
                  subtitle:
                    r.status === 'pending'
                      ? `${r.requesterPublisherName} → Ajudante · Aguardando confirmação de ${r.partnerPublisherName} pelo botão no WhatsApp (lembrete diário 08h)`
                      : `${r.requesterPublisherName} ↔ ${r.partnerPublisherName}${r.responseNote ? ` · ${r.responseNote}` : ''}`,
                  badge:
                    r.status === 'pending'
                      ? 'Pendente (Zap)'
                      : r.status === 'accepted'
                      ? 'Aceita'
                      : r.status === 'declined'
                      ? 'Mantida'
                      : r.status,
                }))
              );
            }
          }
        } else if (spec.actionId === 'midweek.getRotationAuditMatrix') {
          const res = await runMidweekGetRotationAuditMatrix({ monthsBack: 6 }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar matriz de rotação.' });
            else {
              setFeedback({
                ok: true,
                text: `Auditoria ${res.data.monthsBack} meses · ${res.data.rows.length} publicador(es).`,
              });
              setQueryRows(
                res.data.rows.slice(0, 25).map((r) => ({
                  title: r.publisher_name,
                  subtitle: `Total: ${r.total_assignments} · Última: ${r.last_overall_date || '—'}`,
                  badge: r.condition,
                }))
              );
            }
          }
        } else if (spec.actionId === 'report.listMonthReports') {
          const res = await runReportListMonthReports(
            { referenceYear: Number(refYear), referenceMonth: Number(refMonth) },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para listar S-4 do mês.' });
            else {
              setFeedback({
                ok: true,
                text: `${res.data.s1Summary.reportsCount}/${res.data.rows.length} relatórios S-4 em ${refMonth.padStart(2, '0')}/${refYear}.`,
              });
              setQueryRows(
                res.data.rows.slice(0, 30).map((r) => ({
                  title: r.publisher_name,
                  subtitle: `${r.submitted ? (r.has_preached ? 'Pregou' : 'Não pregou') : 'Pendente'}${r.hours ? ` · ${r.hours}h` : ''}${r.bible_studies ? ` · ${r.bible_studies} est.` : ''}`,
                  badge: r.submitted ? 'OK' : 'Falta',
                }))
              );
            }
          }
        } else if (spec.actionId === 'report.getS21Card') {
          const res = await runReportGetS21Card(
            { publisherId: targetPubId.trim() || actor.actorPublisherId || '' },
            actor,
            { shell: 'mobile' }
          );
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para Cartão S-21.' });
            else {
              setFeedback({
                ok: true,
                text: `S-21 de ${res.data.publisher.name} · Ano ${res.data.serviceYear} · ${res.data.totals.monthsPreached} mês(es) ativos · ${res.data.totals.totalHours}h.`,
              });
              setQueryRows(
                res.data.months.map((m) => ({
                  title: `${String(m.referenceMonth).padStart(2, '0')}/${m.referenceYear}`,
                  subtitle: `${m.hasPreached ? 'Pregou' : 'Sem atividade'}${m.hours ? ` · ${m.hours}h` : ''}${m.bibleStudies ? ` · ${m.bibleStudies} est.` : ''}`,
                  badge: m.submitted ? 'Enviado' : '—',
                }))
              );
            }
          }
        } else if (spec.actionId === 'report.getS10Analysis') {
          const res = await runReportGetS10Analysis({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para Análise S-10.' });
            else {
              setFeedback({
                ok: true,
                text: `S-10 Ano ${res.data.serviceYear}: ${res.data.headcount.activePublishers} ativos · ${res.data.headcount.regularPioneers} PR · ${res.data.headcount.inactivePublishers} inativos.`,
              });
              setQueryRows(
                res.data.monthly.map((m) => ({
                  title: `${String(m.referenceMonth).padStart(2, '0')}/${m.referenceYear}`,
                  subtitle: `${m.totalReporting} relatórios · ${m.totalHours}h · ${m.totalStudies} estudos`,
                  badge: `${m.regPioneersCount} PR`,
                }))
              );
            }
          }
        } else if (spec.actionId === 'directory.listFieldGroups') {
          const res = await runDirectoryListFieldGroups({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para grupos de campo.' });
            else {
              setQueryRows(
                res.data.map((g) => ({
                  title: g.name,
                  subtitle: `Dirigente: ${g.overseerName || '—'} · Ajudante: ${g.assistantName || '—'}`,
                  badge: `${g.memberCount} pub.`,
                }))
              );
            }
          }
        } else if (spec.actionId === 'congregation.getSettings') {
          const res = await runCongregationGetSettings({}, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Falha ao consultar dados da congregação.' });
            else {
              const c = res.data;
              setQueryRows([
                { title: c.name, subtitle: `Nº ${c.congregationNumber || '—'} · Fuso ${c.timezone}`, badge: `${c.schoolSize} sala(s)` },
                { title: 'Meio de Semana', subtitle: `Dia ${c.midweekDow} às ${c.midweekTime.slice(0, 5)}`, badge: 'RVM' },
                { title: 'Fim de Semana', subtitle: `Dia ${c.weekendDow} às ${c.weekendTime.slice(0, 5)}`, badge: 'FDS' },
              ]);
            }
          }
        } else if (spec.actionId === 'audit.getCanonical5WLog') {
          const res = await runAdminCanonical5WLog({ daysBack: 7, limit: 30 }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Exclusivo do Administrador Técnico.' });
            else {
              setFeedback({
                ok: true,
                text: `Log Canônico 5 W's (7d): ${res.data.total} eventos · ${(res.data.summaryBySeverity.error || 0) + (res.data.summaryBySeverity.critical || 0)} erro(s).`,
              });
              setQueryRows(
                res.data.items.map((it) => ({
                  title: `[${it.category}] ${it.whoActor} → ${it.whoTarget}`,
                  subtitle: `${it.occurredAtBrt} · ${it.whatSummary} (${it.whyReason})`,
                  badge: it.severity.toUpperCase(),
                }))
              );
            }
          }
        } else if (spec.actionId === 'activity.listCongregationLog') {
          const res = await runActivityListCongregationLog({ daysBack: 14, limit: 30 }, actor, { shell: 'mobile' });
          if (!cancelled) {
            if (!res.ok || !res.data) setFeedback({ ok: false, text: res.error || 'Sem permissão para Log de Atividade.' });
            else {
              setQueryRows(
                res.data.items.map((it) => ({
                  title: `[${it.category}] ${it.actorLabel}`,
                  subtitle: `${it.occurredAt.slice(0, 16).replace('T', ' ')} · ${it.summary}`,
                  badge: it.status,
                }))
              );
            }
          }
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    };

    void loadQuery();
    return () => {
      cancelled = true;
    };
  }, [actor, refMonth, refYear, spec, todayIso, upcomingEvents]);

  useEffect(() => {
    const isPersonalDelegable =
      spec?.actionId === 'absence.upsert' ||
      spec?.actionId === 'self.registerAbsence' ||
      spec?.actionId === 'report.submitS4' || spec?.actionId === 'calendar.exportIcs';
    if (!isPersonalDelegable || !actor.actorPublisherId) {
      setFamilyDelegators([]);
      return;
    }
    let cancelled = false;
    runSelfGetFamilyContext({}, actor, { shell: 'mobile' })
      .then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        const allowed = res.data.delegators.filter((d) =>
          spec?.actionId === 'calendar.exportIcs' ? d.isActive && d.canConfirmAssignments : spec?.actionId === 'report.submitS4' ? d.canSubmitReport : d.canRegisterAbsence
        );
        setFamilyDelegators(allowed);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [actor, spec?.actionId]);

  const effectivePersonalPubId = selectedFamilyTargetId || actor.actorPublisherId || targetPubId;
  const activePersonalDelegator =
    effectivePersonalPubId && effectivePersonalPubId !== actor.actorPublisherId
      ? familyDelegators.find((d) => d.delegatorPublisherId === effectivePersonalPubId) || null
      : null;

  const executeConfirmedCommand = async () => {
    if (!spec) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (spec.actionId === 'absence.upsert' || spec.actionId === 'self.registerAbsence') {
        const res = await runAbsenceUpsert(
          {
            publisherId: effectivePersonalPubId,
            startDate,
            endDate,
            pwOnly,
            reason: reason.trim() || undefined,
          },
          actor,
          { shell: 'mobile', confirmed: true, target: { targetPublisherId: effectivePersonalPubId } }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? activePersonalDelegator
              ? `Ausência registrada em nome de ${activePersonalDelegator.delegatorName} (${startDate} a ${endDate}).`
              : `Ausência registrada (${startDate} a ${endDate}) e sincronizada com o motor.`
            : res.error || 'Falha ao registrar ausência.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'attendance.recordMeeting') {
        const res = await runAttendanceRecordMeeting(
          {
            meetingDate,
            meetingType,
            inPersonCount: Number(inPerson) || 0,
            onlineCount: Number(online) || 0,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Assistência registrada: ${res.data.totalCount} total (média S-88 do mês: ${res.data.monthAverageS88 ?? '-'}).`
              : res.error || 'Falha ao lançar assistência.',
        });
      } else if (spec.actionId === 'report.submitS4') {
        const res = await runReportSubmitS4(
          {
            publisherId: effectivePersonalPubId,
            referenceYear: Number(refYear),
            referenceMonth: Number(refMonth),
            hasPreached,
            hours: hours.trim() ? Number(hours) : null,
            bibleStudies: Number(bibleStudies) || 0,
            isAuxiliaryPioneer: isAuxPioneer,
          },
          actor,
          { shell: 'mobile', confirmed: true, target: { targetPublisherId: effectivePersonalPubId } }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? activePersonalDelegator
              ? `Relatório S-4 (${refMonth.padStart(2, '0')}/${refYear}) enviado em nome de ${activePersonalDelegator.delegatorName}.`
              : `Relatório S-4 (${refMonth.padStart(2, '0')}/${refYear}) enviado com sucesso.`
            : res.error || 'Falha ao enviar S-4.',
        });
      } else if (spec.actionId === 'report.closeMonth') {
        const res = await runReportCloseMonth(
          {
            referenceYear: Number(refYear),
            referenceMonth: Number(refMonth),
            status: closureStatus,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Mês ${refMonth.padStart(2, '0')}/${refYear} atualizado para "${res.data.status}" (${res.data.summary.reportsCount} relatórios).`
              : res.error || 'Falha ao fechar mês.',
        });
      } else if (spec.actionId === 'directory.setFieldGroup') {
        const res = await runDirectorySetFieldGroup(
          { publisherId: targetPubId.trim(), fieldGroupName: fieldGroupName.trim() || null },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok ? 'Grupo de campo atualizado via diretório soberano.' : res.error || 'Falha.',
        });
      } else if (spec.actionId === 'directory.upsertEmergencyContact') {
        const res = await runDirectoryUpsertEmergencyContact(
          {
            publisherId: targetPubId.trim() || actor.actorPublisherId || '',
            contactName: contactName.trim(),
            relationship: contactRelation.trim() || undefined,
            phone: contactPhone.trim() || undefined,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok ? `Contato de emergência "${contactName}" salvo.` : res.error || 'Falha.',
        });
      } else if (spec.actionId === 'governance.setUiAccess') {
        const res = await runGovernanceSetUiAccess(
          { publisherId: targetPubId.trim(), shell: targetShell, grant: grantUi },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? `Acesso à interface "${targetShell}" ${grantUi ? 'concedido' : 'revogado'} com sucesso.`
            : res.error || 'Falha na concessão técnica.',
        });
      } else if (
        spec.actionId === 'support.assignAvSlot' ||
        spec.actionId === 'support.assignAttendantSlot' ||
        spec.actionId === 'support.assignCleaningSlot'
      ) {
        const scheduleTypeCode: SupportScheduleTypeCode =
          supportTypeForAction(spec.actionId) || 'av_sound';
        const res = await runSupportAssignSlot(
          {
            slotDate,
            scheduleTypeCode,
            templateCode,
            publisherId: targetPubId.trim() || null,
            fieldGroupId: cleaningGroupId.trim() || null,
            notes: slotNotes.trim() || undefined,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Posto "${res.data.templateLabel}" em ${res.data.slotDate} salvo (${res.data.assigneeName || res.data.assignedFieldGroupName || 'designado'}).`
              : res.error || 'Falha ao escalar posto de apoio.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'weekend.upsertProgram') {
        const parsedOutline = outlineNumber.trim() ? Number(outlineNumber.trim()) : null;
        const res = await runWeekendUpsertProgram(
          {
            meetingDate,
            chairmanPublisherId: chairmanPubId.trim() || null,
            watchtowerConductorPublisherId: conductorPubId.trim() || null,
            watchtowerReaderPublisherId: readerPubId.trim() || null,
            outlineNumber: parsedOutline && Number.isFinite(parsedOutline) ? parsedOutline : null,
            talkTitleOverride: talkTitleOverride.trim() || null,
            isCircuitOverseerVisit: isCoVisit,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Programação de Fim de Semana (${res.data.meetingDate}) salva com status "${res.data.status}".`
              : res.error || 'Falha ao salvar programação de fim de semana.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'pw.assignShift') {
        const res = await runPwAssignShift(
          {
            shiftDate,
            startTime: shiftStart,
            endTime: shiftEnd,
            locationCode: locationCode.trim() || 'ponto_central',
            publisherIds: pwPublisherIds,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Turno de Testemunho Público (${res.data.shiftDate} ${res.data.startTime}–${res.data.endTime}) salvo com ${res.data.assignedCount} publicador(es).`
              : res.error || 'Falha ao escalar turno de Testemunho Público.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'territory.request') {
        const res = await runTerritoryRequest(
          { territoryId: selectedTerritoryId || null },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Pedido ${res.data.territoryNumber ? `do território ${res.data.territoryNumber}` : 'de território'} registrado e enviado à fila de aprovação.`
              : res.error || 'Falha ao pedir território.',
        });
      } else if (spec.actionId === 'territory.return') {
        const res = await runTerritoryReturn(
          { territoryId: selectedTerritoryId, completed: true },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Território ${res.data.territoryNumber} devolvido como concluído em ${res.data.returnedAt}.`
              : res.error || 'Falha ao devolver território.',
        });
      } else if (spec.actionId === 'territory.markDoNotCall') {
        const res = await runTerritoryMarkDoNotCall(
          {
            territoryId: selectedTerritoryId,
            street: dncStreet,
            houseNumber: dncNumber.trim() || null,
            reason: dncReason.trim() || undefined,
            doNotCall: dncFlag,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? res.data.doNotCall
                ? `Endereço marcado como "Não Visitar"${res.data.reviewAt ? ` (revisão em ${res.data.reviewAt})` : ''}.`
                : 'Marcação "Não Visitar" removida.'
              : res.error || 'Falha ao atualizar o endereço.',
        });
      } else if (spec.actionId === 'territory.checkout') {
        const res = await runTerritoryCheckout(
          {
            territoryId: selectedTerritoryId,
            publisherId: targetPubId.trim(),
            dueDays: Number(dueDays) || 120,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Território ${res.data.territoryNumber} designado a ${res.data.publisherName} (prazo ${res.data.dueAt}).`
              : res.error || 'Falha ao designar território.',
        });
      } else if (spec.actionId === 'territory.approveRequest') {
        const picked = requestOptions.find((r) => r.id === selectedRequestId);
        const res = await runTerritoryApproveRequest(
          {
            requestId: selectedRequestId,
            approve: approveRequest,
            territoryId: picked?.territoryId || selectedTerritoryId || null,
            dueDays: Number(dueDays) || 120,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? res.data.status === 'approved'
                ? `Pedido aprovado${res.data.dueAt ? ` (prazo ${res.data.dueAt})` : ''}.`
                : 'Pedido rejeitado.'
              : res.error || 'Falha ao decidir pedido.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'absence.delete') {
        const res = await runAbsenceDelete(
          {
            absenceId: absenceIdToDelete.trim(),
            publisherId: actor.actorPublisherId || targetPubId || undefined,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok ? 'Ausência removida com sucesso.' : res.error || 'Falha ao remover ausência.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'self.confirmOrRefuseAssignment') {
        const res = await runSelfConfirmOrRefuseAssignment(
          {
            partId: selectedConfirmPartId.trim() || undefined,
            token: confirmToken.trim() || undefined,
            response: confirmDecision,
            reason: confirmDecision === 'refused' ? reason.trim() || null : null,
            publisherId: actor.actorPublisherId,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? confirmDecision === 'confirmed'
              ? 'Designação confirmada com sucesso.'
              : 'Impossibilidade registrada com sucesso.'
            : res.error || 'Falha ao registrar confirmação.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'self.requestFsmRoleInversion') {
        const res = await runSelfRequestFsmRoleInversion(
          { partId: selectedInversionPartId.trim() },
          actor,
          {
            shell: 'mobile',
            confirmed: true,
            target: { targetPublisherId: actor.actorPublisherId },
          }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok && res.data ? res.data.message : res.error || 'Não foi possível enviar pedido de inversão.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'support.confirmSlot') {
        const res = await runSupportConfirmSlot(
          {
            slotId: slotIdToConfirm.trim(),
            accept: slotAccept,
            notes: slotNotes.trim() || undefined,
            assigneePublisherId: actor.actorPublisherId,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? slotAccept
              ? 'Escala de Apoio confirmada com sucesso.'
              : 'Impedimento da escala de Apoio registrado.'
            : res.error || 'Falha ao confirmar escala de Apoio.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'pw.setAvailability') {
        const res = await runPwSetAvailability(
          {
            publisherId: actor.actorPublisherId || targetPubId.trim(),
            weekday: Number(pwWeekday),
            period: pwPeriod,
            isAvailable: pwAvailable,
            notes: slotNotes.trim() || undefined,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok ? 'Disponibilidade de Testemunho Público atualizada.' : res.error || 'Falha ao atualizar disponibilidade.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'announcement.upsert') {
        const res = await runAnnouncementUpsert(
          {
            title: annTitle.trim(),
            body: annBody.trim(),
            category: annCategory,
            audience: annAudience,
            pinned: annPinned,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok ? `Aviso "${annTitle.trim()}" publicado no Quadro de Anúncios.` : res.error || 'Falha ao publicar aviso.',
        });
        if (res.ok) onDataMutated?.();
      } else if (spec.actionId === 'report.queueMissingReminders') {
        const missingRes = await runReportListMissing(
          { referenceYear: Number(refYear), referenceMonth: Number(refMonth) },
          actor,
          { shell: 'mobile' }
        );
        const ids = missingRes.ok && missingRes.data
          ? missingRes.data.missingPublishers.map((p) => p.publisherId)
          : [];
        if (ids.length === 0) {
          setFeedback({ ok: true, text: 'Nenhum publicador faltante para lembrar neste mês.' });
        } else {
          const res = await runReportQueueMissingReminders(
            {
              referenceYear: Number(refYear),
              referenceMonth: Number(refMonth),
              publisherIds: ids,
            },
            actor,
            { shell: 'mobile', confirmed: true }
          );
          setFeedback({
            ok: res.ok,
            text: res.ok
              ? `Lembretes S-4 enfileirados para ${ids.length} publicador(es) faltante(s).`
              : res.error || 'Falha ao enfileirar lembretes S-4.',
          });
        }
      } else if (spec.actionId === 'ai.setBudgetPolicy') {
        const res = await runAiSetBudgetPolicy(
          {
            monthlyBudgetUsd: Number(monthlyBudgetUsd),
            warnThresholdPct: Number(warnThresholdPct),
            hardStopPct: Number(hardStopPct),
            l2ShadowMode,
            l3Enabled,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text:
            res.ok && res.data
              ? `Política FinOps IA atualizada: teto US$ ${Number(res.data.monthlyBudgetUsd).toFixed(2)} (warn ${res.data.warnThresholdPct}% / hard ${res.data.hardStopPct}%).`
              : res.error || 'Falha ao atualizar política de orçamento IA.',
        });
      } else {
        setFeedback({
          ok: false,
          text: `Ação "${spec.actionId}" disponível — utilize a interface Conversa ou aguarde o formulário dedicado.`,
        });
      }
      setConfirmStep(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rvm-runner-window">
      <div className="rvm-runner-header">
        <button
          type="button"
          className="rvm-btn-secondary"
          onClick={onClose}
          aria-label="Voltar ao início"
        >
          ←
        </button>
        <div
          className="rvm-app-glyph is-mini"
          style={{ width: 28, height: 28, background: app.icon.bg, color: app.icon.fg ?? '#fff', fontSize: 12 }}
        >
          {app.icon.symbol}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>{app.name}</div>
          <div style={{ fontSize: 10.5, color: 'var(--mob-muted)' }}>
            {app.description || (spec ? spec.title : 'Ação do RVM')}
          </div>
        </div>
      </div>

      <div className="rvm-runner-body">
        {spec?.actionId === 'self.queryMyAssignments' ||
        spec?.actionId === 'self.confirmOrRefuseAssignment' ||
        spec?.actionId === 'midweek.listFsmRoleInversions' ? (
          <MobileMyAssignmentsPanel
            mode={
              spec.actionId === 'self.confirmOrRefuseAssignment'
                ? 'confirm-s89'
                : spec.actionId === 'midweek.listFsmRoleInversions'
                  ? 'inversions'
                  : 'assignments'
            }
            actor={actor}
            upcomingEvents={upcomingEvents}
            onDataMutated={onDataMutated}
          />
        ) : spec?.kind === 'query' || spec?.actionId === 'calendar.exportIcs' || spec?.actionId === 'territory.renderS13' ? (
          <>
            {spec?.actionId === 'territory.renderS13' && s13Export ? (
              <div className="rvm-card-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="rvm-btn-primary"
                  onClick={() => triggerFileDownload(s13Export.filename, s13Export.csvContent, 'text/csv;charset=utf-8')}
                >
                  ⬇ Baixar {s13Export.filename}
                </button>
              </div>
            ) : null}
            {spec?.actionId === 'assignment.getWeekBoard' && weekBoardRaw ? (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  color: 'var(--mob-muted)',
                  marginBottom: 8,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={showChairmanDerived}
                  onChange={(e) => setShowChairmanDerived(e.target.checked)}
                />
                Exibir partes herdadas do Presidente
              </label>
            ) : null}
            {busy ? <p style={{ fontSize: 12.5, color: 'var(--mob-muted)' }}>Carregando informações…</p> : null}
            {feedback ? (
              <div className={feedback.ok ? 'rvm-alert-ok' : 'rvm-alert-err'}>{feedback.text}</div>
            ) : null}
            {spec?.actionId === 'calendar.exportIcs' && actor.actorPublisherId && (
              <>
                <FamilyContextBar selfPublisherId={actor.actorPublisherId} delegators={familyDelegators} selectedPublisherId={effectivePersonalPubId} onSelect={setSelectedFamilyTargetId} />
                <CalendarSubscriptionPanel key={activePersonalDelegator ? effectivePersonalPubId : actor.actorPublisherId} publisherId={activePersonalDelegator ? effectivePersonalPubId : actor.actorPublisherId}
                  actor={{...actor,delegatedPublisherIds:new Set(familyDelegators.map(d=>d.delegatorPublisherId))}} shell="mobile" />
              </>
            )}
            {spec?.actionId === 'calendar.exportIcs' && icsExport ? (
              <div className="rvm-card-box" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="rvm-btn-primary"
                  onClick={() => triggerIcsDownload(icsExport.filename, icsExport.icsContent)}
                >
                  ⬇ Baixar {icsExport.filename} ({icsExport.count} eventos)
                </button>
                <button
                  type="button"
                  className="rvm-btn-secondary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(icsExport.icsContent);
                    setFeedback({ ok: true, text: 'Conteúdo .ics copiado para a área de transferência.' });
                  }}
                >
                  Copiar texto RFC 5545 (.ics)
                </button>
              </div>
            ) : null}
            {queryRows.length === 0 && !busy ? (
              <div className="rvm-card-box" style={{ fontSize: 12.5, color: 'var(--mob-muted)' }}>
                Nenhum registro retornado para este escopo.
              </div>
            ) : (
              queryRows.map((row, idx) => (
                <div key={idx} className="rvm-card-box" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{row.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--mob-muted)', marginTop: 2 }}>{row.subtitle}</div>
                  </div>
                  {row.badge ? (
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
                      {row.badge}
                    </span>
                  ) : null}
                </div>
              ))
            )}
          </>
        ) : (
          <>
            <div className="rvm-card-box">
              <div style={{ fontSize: 12, color: 'var(--mob-muted)', marginBottom: 10 }}>
                {app.description || spec?.title} · Operador: <strong>{actorName}</strong>
              </div>

              {(spec?.actionId === 'absence.upsert' || spec?.actionId === 'self.registerAbsence') && (
                <>
                  <div style={{ marginBottom: 10 }}>
                    <FamilyContextBar
                      selfPublisherId={actor.actorPublisherId || ''}
                      delegators={familyDelegators}
                      selectedPublisherId={effectivePersonalPubId}
                      onSelect={setSelectedFamilyTargetId}
                    />
                  </div>
                  <div className="rvm-field">
                    <label>Data inicial</label>
                    <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                  </div>
                  <div className="rvm-field">
                    <label>Data final</label>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                  </div>
                  <div className="rvm-field">
                    <label>Motivo (opcional)</label>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Viagem, saúde, compromisso..." />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 10 }}>
                    <input type="checkbox" checked={pwOnly} onChange={(e) => setPwOnly(e.target.checked)} />
                    Apenas Testemunho Público
                  </label>
                </>
              )}

              {spec?.actionId === 'attendance.recordMeeting' && (
                <>
                  <div className="rvm-field">
                    <label>Data da reunião</label>
                    <input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} />
                  </div>
                  <div className="rvm-field">
                    <label>Tipo de reunião</label>
                    <select value={meetingType} onChange={(e) => setMeetingType(e.target.value as MeetingAttendanceType)}>
                      <option value="midweek">Meio de Semana</option>
                      <option value="weekend">Fim de Semana</option>
                      <option value="memorial">Celebração</option>
                      <option value="special">Especial</option>
                    </select>
                  </div>
                  <div className="rvm-field">
                    <label>Presenciais no Salão</label>
                    <input type="number" min={0} value={inPerson} onChange={(e) => setInPerson(e.target.value)} />
                  </div>
                  <div className="rvm-field">
                    <label>Online / Videoconferência</label>
                    <input type="number" min={0} value={online} onChange={(e) => setOnline(e.target.value)} />
                  </div>
                </>
              )}

              {spec?.actionId === 'report.submitS4' && (
                <>
                  <div style={{ marginBottom: 10 }}>
                    <FamilyContextBar
                      selfPublisherId={actor.actorPublisherId || ''}
                      delegators={familyDelegators}
                      selectedPublisherId={effectivePersonalPubId}
                      onSelect={setSelectedFamilyTargetId}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="rvm-field">
                      <label>Mês</label>
                      <input type="number" min={1} max={12} value={refMonth} onChange={(e) => setRefMonth(e.target.value)} />
                    </div>
                    <div className="rvm-field">
                      <label>Ano</label>
                      <input type="number" min={2024} max={2035} value={refYear} onChange={(e) => setRefYear(e.target.value)} />
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 8 }}>
                    <input type="checkbox" checked={hasPreached} onChange={(e) => setHasPreached(e.target.checked)} />
                    Participei no ministério este mês
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 10 }}>
                    <input type="checkbox" checked={isAuxPioneer} onChange={(e) => setIsAuxPioneer(e.target.checked)} />
                    Pioneiro Auxiliar
                  </label>
                  <div className="rvm-field">
                    <label>Estudos bíblicos</label>
                    <input type="number" min={0} value={bibleStudies} onChange={(e) => setBibleStudies(e.target.value)} />
                  </div>
                  <div className="rvm-field">
                    <label>Horas (apenas pioneiros — I-6)</label>
                    <input type="number" min={0} step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="Opcional" />
                  </div>
                </>
              )}

              {spec?.actionId === 'report.closeMonth' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="rvm-field">
                      <label>Mês</label>
                      <input type="number" min={1} max={12} value={refMonth} onChange={(e) => setRefMonth(e.target.value)} />
                    </div>
                    <div className="rvm-field">
                      <label>Ano</label>
                      <input type="number" min={2024} max={2035} value={refYear} onChange={(e) => setRefYear(e.target.value)} />
                    </div>
                  </div>
                  <div className="rvm-field">
                    <label>Novo status do período</label>
                    <select value={closureStatus} onChange={(e) => setClosureStatus(e.target.value as MonthClosureStatus)}>
                      <option value="open">Aberto</option>
                      <option value="closed">Fechado</option>
                      <option value="submitted_branch">Enviado à Filial (S-1)</option>
                    </select>
                  </div>
                </>
              )}

              {spec?.actionId === 'directory.setFieldGroup' && (
                <>
                  <MobilePublisherPicker
                    label="Publicador"
                    options={publisherOptions}
                    value={targetPubId}
                    onChange={setTargetPubId}
                    loading={pickerLoading}
                  />
                  {fieldGroupOptions.length > 0 ? (
                    <MobileSelectField
                      label="Grupo de Campo"
                      options={fieldGroupOptions.map((g) => ({
                        id: g.name,
                        label: g.label,
                        subtitle: g.subtitle,
                      }))}
                      value={fieldGroupName}
                      onChange={setFieldGroupName}
                      emptyOptionLabel="Sem grupo (remover)"
                      loading={pickerLoading}
                    />
                  ) : (
                    <div className="rvm-field">
                      <label>Nome do Grupo de Campo</label>
                      <input
                        value={fieldGroupName}
                        onChange={(e) => setFieldGroupName(e.target.value)}
                        placeholder="Ex.: Grupo 3"
                      />
                    </div>
                  )}
                </>
              )}

              {spec?.actionId === 'directory.upsertEmergencyContact' && (
                <>
                  <MobilePublisherPicker
                    label="Publicador"
                    options={publisherOptions}
                    value={targetPubId}
                    onChange={setTargetPubId}
                    loading={pickerLoading}
                  />
                  <div className="rvm-field">
                    <label>Nome do contato</label>
                    <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Nome completo" />
                  </div>
                  <div className="rvm-field">
                    <label>Parentesco / Relação</label>
                    <input value={contactRelation} onChange={(e) => setContactRelation(e.target.value)} placeholder="Cônjuge, filho(a)..." />
                  </div>
                  <div className="rvm-field">
                    <label>Telefone</label>
                    <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="(DDD) 9...." />
                  </div>
                </>
              )}

              {spec?.actionId === 'governance.setUiAccess' && (
                <>
                  <MobilePublisherPicker
                    label="Publicador"
                    options={publisherOptions}
                    value={targetPubId}
                    onChange={setTargetPubId}
                    loading={pickerLoading}
                  />
                  <div className="rvm-field">
                    <label>Interface de acesso</label>
                    <select value={targetShell} onChange={(e) => setTargetShell(e.target.value as UiShellKey)}>
                      <option value="mobile">UI 3 · Celular Android</option>
                      <option value="conversa">UI 2 · Conversa RVM</option>
                      <option value="classic_rvm">UI 1 · Console Original</option>
                      <option value="desktop_suite">UI 4 · Desktop Modular</option>
                    </select>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 10 }}>
                    <input type="checkbox" checked={grantUi} onChange={(e) => setGrantUi(e.target.checked)} />
                    Conceder acesso (desmarque para revogar)
                  </label>
                </>
              )}

              {(spec?.actionId === 'support.assignAvSlot' ||
                spec?.actionId === 'support.assignAttendantSlot' ||
                spec?.actionId === 'support.assignCleaningSlot') && (() => {
                const st = supportTypeForAction(spec.actionId) || 'av_sound';
                const options = SUPPORT_TEMPLATE_OPTIONS[st];
                return (
                  <>
                    <div className="rvm-field">
                      <label>Data da escala</label>
                      <input type="date" value={slotDate} onChange={(e) => setSlotDate(e.target.value)} />
                    </div>
                    <div className="rvm-field">
                      <label>Posto / Função</label>
                      <select value={templateCode} onChange={(e) => setTemplateCode(e.target.value)}>
                        {options.map((o) => (
                          <option key={o.code} value={o.code}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <MobilePublisherPicker
                      label={`Publicador${st === 'cleaning' ? ' (opcional se usar grupo)' : ''}`}
                      options={publisherOptions}
                      value={targetPubId}
                      onChange={setTargetPubId}
                      optional={st === 'cleaning'}
                      loading={pickerLoading}
                    />
                    {st === 'cleaning' ? (
                      <MobileSelectField
                        label="Grupo de Campo (opcional)"
                        options={fieldGroupOptions}
                        value={cleaningGroupId}
                        onChange={setCleaningGroupId}
                        emptyOptionLabel="Nenhum grupo (escala individual)"
                        loading={pickerLoading}
                      />
                    ) : null}
                    <div className="rvm-field">
                      <label>Observações (opcional)</label>
                      <input
                        value={slotNotes}
                        onChange={(e) => setSlotNotes(e.target.value)}
                        placeholder="Instruções do posto..."
                      />
                    </div>
                  </>
                );
              })()}

              {spec?.actionId === 'weekend.upsertProgram' && (
                <>
                  <div className="rvm-field">
                    <label>Data da Reunião de Fim de Semana</label>
                    <input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} />
                  </div>
                  <MobilePublisherPicker
                    label="Presidente da Reunião"
                    options={publisherOptions}
                    value={chairmanPubId}
                    onChange={setChairmanPubId}
                    optional
                    loading={pickerLoading}
                  />
                  <MobilePublisherPicker
                    label="Dirigente de A Sentinela"
                    options={publisherOptions}
                    value={conductorPubId}
                    onChange={setConductorPubId}
                    optional
                    loading={pickerLoading}
                  />
                  <MobilePublisherPicker
                    label="Leitor de A Sentinela"
                    options={publisherOptions}
                    value={readerPubId}
                    onChange={setReaderPubId}
                    optional
                    loading={pickerLoading}
                  />
                  <div className="rvm-field">
                    <label>Número do Esboço (opcional)</label>
                    <input
                      type="number"
                      min={1}
                      value={outlineNumber}
                      onChange={(e) => setOutlineNumber(e.target.value)}
                      placeholder="Ex.: 42"
                    />
                  </div>
                  <div className="rvm-field">
                    <label>Título do Discurso (opcional)</label>
                    <input
                      value={talkTitleOverride}
                      onChange={(e) => setTalkTitleOverride(e.target.value)}
                      placeholder="Tema do discurso público"
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 10 }}>
                    <input
                      type="checkbox"
                      checked={isCoVisit}
                      onChange={(e) => setIsCoVisit(e.target.checked)}
                    />
                    Visita do Superintendente de Circuito
                  </label>
                </>
              )}

              {spec?.actionId === 'pw.assignShift' && (
                <>
                  <div className="rvm-field">
                    <label>Data do turno</label>
                    <input type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="rvm-field">
                      <label>Início</label>
                      <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} />
                    </div>
                    <div className="rvm-field">
                      <label>Fim</label>
                      <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} />
                    </div>
                  </div>
                  {pwLocationOptions.length > 0 ? (
                    <MobileSelectField
                      label="Ponto de Testemunho Público"
                      options={pwLocationOptions}
                      value={locationCode}
                      onChange={setLocationCode}
                      loading={pickerLoading}
                    />
                  ) : (
                    <div className="rvm-field">
                      <label>Local do Ponto</label>
                      <input
                        value={locationCode}
                        onChange={(e) => setLocationCode(e.target.value)}
                        placeholder="Nome do ponto"
                      />
                    </div>
                  )}
                  <MobilePublisherMultiPicker
                    label="Publicadores do Turno"
                    options={publisherOptions}
                    values={pwPublisherIds}
                    onChange={setPwPublisherIds}
                    loading={pickerLoading}
                  />
                </>
              )}

              {(spec?.actionId === 'territory.request' ||
                spec?.actionId === 'territory.return' ||
                spec?.actionId === 'territory.markDoNotCall' ||
                spec?.actionId === 'territory.checkout') && (
                <div className="rvm-field">
                  <label>
                    Território{spec.actionId === 'territory.request' ? ' (opcional — vazio = qualquer)' : ''}
                  </label>
                  <select value={selectedTerritoryId} onChange={(e) => setSelectedTerritoryId(e.target.value)}>
                    {spec.actionId === 'territory.request' ? <option value="">Qualquer território</option> : null}
                    {territoryOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {spec?.actionId === 'territory.markDoNotCall' && (
                <>
                  <div className="rvm-field">
                    <label>Rua</label>
                    <input value={dncStreet} onChange={(e) => setDncStreet(e.target.value)} placeholder="Nome da rua" />
                  </div>
                  <div className="rvm-field">
                    <label>Número (opcional)</label>
                    <input value={dncNumber} onChange={(e) => setDncNumber(e.target.value)} placeholder="Ex.: 120" />
                  </div>
                  <div className="rvm-field">
                    <label>Motivo (opcional)</label>
                    <input value={dncReason} onChange={(e) => setDncReason(e.target.value)} placeholder="Pedido do morador..." />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 10 }}>
                    <input type="checkbox" checked={dncFlag} onChange={(e) => setDncFlag(e.target.checked)} />
                    Marcar como "Não Visitar" (desmarque para remover — exclusivo do Servo de Territórios)
                  </label>
                </>
              )}

              {spec?.actionId === 'territory.checkout' && (
                <>
                  <MobilePublisherPicker
                    label="Publicador"
                    options={publisherOptions}
                    value={targetPubId}
                    onChange={setTargetPubId}
                    loading={pickerLoading}
                  />
                  <div className="rvm-field">
                    <label>Prazo de devolução (dias)</label>
                    <input type="number" min={1} max={365} value={dueDays} onChange={(e) => setDueDays(e.target.value)} />
                  </div>
                </>
              )}

              {spec?.actionId === 'territory.approveRequest' && (
                <>
                  <div className="rvm-field">
                    <label>Pedido pendente</label>
                    <select value={selectedRequestId} onChange={(e) => setSelectedRequestId(e.target.value)}>
                      {requestOptions.length === 0 ? <option value="">Nenhum pedido pendente</option> : null}
                      {requestOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rvm-field">
                    <label>Território (obrigatório se o pedido for genérico)</label>
                    <select value={selectedTerritoryId} onChange={(e) => setSelectedTerritoryId(e.target.value)}>
                      <option value="">Conforme o pedido</option>
                      {territoryOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="rvm-field">
                    <label>Prazo de devolução (dias)</label>
                    <input type="number" min={1} max={365} value={dueDays} onChange={(e) => setDueDays(e.target.value)} />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 10 }}>
                    <input type="checkbox" checked={approveRequest} onChange={(e) => setApproveRequest(e.target.checked)} />
                    Aprovar (desmarque para rejeitar)
                  </label>
                </>
              )}

              {spec?.actionId === 'absence.delete' && (
                <MobileSelectField
                  label="Ausência a Remover"
                  options={absenceOptions}
                  value={absenceIdToDelete}
                  onChange={setAbsenceIdToDelete}
                  emptyListHint="Nenhuma ausência ativa encontrada na sua agenda."
                  loading={pickerLoading}
                />
              )}

              {spec?.actionId === 'self.confirmOrRefuseAssignment' && (
                <>
                  <MobileSelectField
                    label="Designação S-89"
                    options={confirmPartOptions}
                    value={selectedConfirmPartId}
                    onChange={setSelectedConfirmPartId}
                    emptyListHint="Nenhuma designação futura pendente encontrada."
                    loading={pickerLoading}
                  />
                  <div className="rvm-field">
                    <label>Resposta</label>
                    <select
                      value={confirmDecision}
                      onChange={(e) => setConfirmDecision(e.target.value as 'confirmed' | 'refused')}
                    >
                      <option value="confirmed">Confirmar presença</option>
                      <option value="refused">Informar impossibilidade</option>
                    </select>
                  </div>
                  {confirmDecision === 'refused' && (
                    <div className="rvm-field">
                      <label>Motivo (opcional)</label>
                      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: Viagem, saúde..." />
                    </div>
                  )}
                  <details className="rvm-fallback-details">
                    <summary>Responder usando código do convite recebido</summary>
                    <div className="rvm-field" style={{ marginTop: 8 }}>
                      <label>Código do convite (opcional)</label>
                      <input
                        value={confirmToken}
                        onChange={(e) => setConfirmToken(e.target.value)}
                        placeholder="Cole aqui apenas se recebeu um link externo"
                      />
                    </div>
                  </details>
                </>
              )}

              {spec?.actionId === 'self.requestFsmRoleInversion' && (
                <>
                  <div className="rvm-field">
                    <label>Sua demonstração como Titular</label>
                    {myDemoOptions.length === 0 ? (
                      <div style={{ fontSize: 12, opacity: 0.85, padding: '6px 0' }}>
                        Nenhuma demonstração futura elegível encontrada onde você esteja como Titular.
                      </div>
                    ) : (
                      <select
                        value={selectedInversionPartId}
                        onChange={(e) => setSelectedInversionPartId(e.target.value)}
                      >
                        {myDemoOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'rgba(37, 99, 235, 0.12)',
                      marginBottom: 8,
                    }}
                  >
                    ⚠️ <strong>Importante:</strong> seu parceiro receberá os botões <em>"✅ Aceitar inversão"</em> e{' '}
                    <em>"❌ Manter como está"</em> no WhatsApp (com lembrete diário às 08h) e também poderá responder pelas UIs 2 ou 3. A troca só acontece se ele(a) confirmar. Na sua próxima 1 demonstração você atuará como Ajudante.
                  </div>
                </>
              )}

              {spec?.actionId === 'support.confirmSlot' && (
                <>
                  <MobileSelectField
                    label="Escala de Apoio"
                    options={supportSlotOptions}
                    value={slotIdToConfirm}
                    onChange={setSlotIdToConfirm}
                    emptyListHint="Nenhuma escala de apoio futura encontrada para confirmar."
                    loading={pickerLoading}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 8 }}>
                    <input type="checkbox" checked={slotAccept} onChange={(e) => setSlotAccept(e.target.checked)} />
                    Confirmar (desmarque para informar impedimento)
                  </label>
                  <div className="rvm-field">
                    <label>Observação (opcional)</label>
                    <input value={slotNotes} onChange={(e) => setSlotNotes(e.target.value)} placeholder="Observação..." />
                  </div>
                </>
              )}

              {spec?.actionId === 'pw.setAvailability' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="rvm-field">
                      <label>Dia da Semana</label>
                      <select value={pwWeekday} onChange={(e) => setPwWeekday(e.target.value)}>
                        <option value="1">Segunda</option>
                        <option value="2">Terça</option>
                        <option value="3">Quarta</option>
                        <option value="4">Quinta</option>
                        <option value="5">Sexta</option>
                        <option value="6">Sábado</option>
                        <option value="0">Domingo</option>
                      </select>
                    </div>
                    <div className="rvm-field">
                      <label>Período</label>
                      <select value={pwPeriod} onChange={(e) => setPwPeriod(e.target.value as PwPeriod)}>
                        <option value="morning">Manhã</option>
                        <option value="afternoon">Tarde</option>
                        <option value="evening">Noite</option>
                      </select>
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 8 }}>
                    <input type="checkbox" checked={pwAvailable} onChange={(e) => setPwAvailable(e.target.checked)} />
                    Disponível neste turno
                  </label>
                </>
              )}

              {spec?.actionId === 'announcement.upsert' && (
                <>
                  <div className="rvm-field">
                    <label>Título do Aviso</label>
                    <input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="Título claro do aviso" />
                  </div>
                  <div className="rvm-field">
                    <label>Mensagem</label>
                    <input value={annBody} onChange={(e) => setAnnBody(e.target.value)} placeholder="Detalhes do aviso..." />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="rvm-field">
                      <label>Categoria</label>
                      <select value={annCategory} onChange={(e) => setAnnCategory(e.target.value as AnnouncementCategory)}>
                        <option value="general">Geral</option>
                        <option value="meetings">Reuniões</option>
                        <option value="field_service">Campo</option>
                        <option value="assembly">Assembleia</option>
                        <option value="maintenance">Manutenção</option>
                        <option value="elders">Anciãos</option>
                      </select>
                    </div>
                    <div className="rvm-field">
                      <label>Público</label>
                      <select value={annAudience} onChange={(e) => setAnnAudience(e.target.value as AnnouncementAudience)}>
                        <option value="all">Todos</option>
                        <option value="publishers">Publicadores</option>
                        <option value="elders_ms">Anciãos e SM</option>
                        <option value="elders">Somente Anciãos</option>
                      </select>
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 8 }}>
                    <input type="checkbox" checked={annPinned} onChange={(e) => setAnnPinned(e.target.checked)} />
                    Fixar no topo do quadro
                  </label>
                </>
              )}

              {spec?.actionId === 'report.queueMissingReminders' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div className="rvm-field">
                    <label>Ano</label>
                    <input type="number" value={refYear} onChange={(e) => setRefYear(e.target.value)} />
                  </div>
                  <div className="rvm-field">
                    <label>Mês (1–12)</label>
                    <input type="number" min={1} max={12} value={refMonth} onChange={(e) => setRefMonth(e.target.value)} />
                  </div>
                </div>
              )}

              {spec?.actionId === 'ai.setBudgetPolicy' && (
                <>
                  <div className="rvm-field">
                    <label>Teto mensal de IA (US$)</label>
                    <input
                      type="number"
                      step="0.50"
                      min={0}
                      value={monthlyBudgetUsd}
                      onChange={(e) => setMonthlyBudgetUsd(e.target.value)}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="rvm-field">
                      <label>Aviso / L3 off (%)</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={warnThresholdPct}
                        onChange={(e) => setWarnThresholdPct(e.target.value)}
                      />
                    </div>
                    <div className="rvm-field">
                      <label>Parada L2 (%)</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={hardStopPct}
                        onChange={(e) => setHardStopPct(e.target.value)}
                      />
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 6 }}>
                    <input type="checkbox" checked={l2ShadowMode} onChange={(e) => setL2ShadowMode(e.target.checked)} />
                    Camada L2 em modo sombra (somente log)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 10 }}>
                    <input type="checkbox" checked={l3Enabled} onChange={(e) => setL3Enabled(e.target.checked)} />
                    Permitir L3 abaixo do teto de aviso
                  </label>
                </>
              )}

              {!confirmStep ? (
                <button
                  type="button"
                  className="rvm-btn-primary"
                  disabled={busy}
                  onClick={() => setConfirmStep(true)}
                >
                  Revisar e Confirmar Execução
                </button>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: 'rgba(234, 88, 12, 0.16)',
                      border: '1px solid #ea580c',
                      fontSize: 12,
                    }}
                  >
                    Confirmar <strong>{app.name}</strong>?
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      className="rvm-btn-secondary"
                      disabled={busy}
                      onClick={() => setConfirmStep(false)}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="rvm-btn-primary"
                      disabled={busy}
                      onClick={() => void executeConfirmedCommand()}
                    >
                      {busy ? 'Executando…' : 'Confirmar'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {feedback ? (
              <div className={feedback.ok ? 'rvm-alert-ok' : 'rvm-alert-err'}>{feedback.text}</div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
