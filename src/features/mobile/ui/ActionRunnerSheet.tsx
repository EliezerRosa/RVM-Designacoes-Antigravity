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
  runAbsenceUpsert,
  runAttendanceGetS88Summary,
  runAttendanceRecordMeeting,
  runCalendarExportIcs,
  runDirectoryListUnified,
  runDirectorySetFieldGroup,
  runDirectoryUpsertEmergencyContact,
  runGovernanceListUiAccess,
  runGovernanceSetUiAccess,
  runPwAssignShift,
  runReportCloseMonth,
  runReportListMissing,
  runReportSubmitS4,
  runSupportAssignSlot,
  runSupportListSlots,
  runWeekendListPrograms,
  runWeekendUpsertProgram,
  type ActionActorContext,
} from '../../../core/actions';
import type { SupportScheduleTypeCode } from '../../../core/schedules';
import {
  resolveDefaultPendingReportPeriod,
  type MeetingAttendanceType,
  type MonthClosureStatus,
} from '../../../core/secretariat';
import type { UiShellKey } from '../../../core/directory/capabilityResolver';
import type { LauncherAgendaEvent, LauncherAppDef } from '../launcher';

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

function triggerIcsDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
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
  const [readerPubId, setReaderPubId] = useState('');
  const [outlineNumber, setOutlineNumber] = useState('');
  const [talkTitleOverride, setTalkTitleOverride] = useState('');
  const [isCoVisit, setIsCoVisit] = useState(false);

  const [shiftDate, setShiftDate] = useState(todayIso);
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('11:00');
  const [locationCode, setLocationCode] = useState('ponto_central');
  const [pwPublisherIdsText, setPwPublisherIdsText] = useState(actor.actorPublisherId || '');

  const [icsExport, setIcsExport] = useState<{ filename: string; icsContent: string; count: number } | null>(null);

  useEffect(() => {
    const st = supportTypeForAction(spec?.actionId);
    if (st) {
      setTemplateCode(SUPPORT_TEMPLATE_OPTIONS[st][0].code);
    }
  }, [spec?.actionId]);

  useEffect(() => {
    if (!spec || (spec.kind !== 'query' && spec.actionId !== 'calendar.exportIcs')) return;
    let cancelled = false;

    const loadQuery = async () => {
      setBusy(true);
      setFeedback(null);
      setIcsExport(null);
      try {
        if (spec.actionId === 'self.queryMyAssignments') {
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
                text: `${feed.items.length} evento(s) unificado(s) nos próximos 90 dias pronto(s) para download .ics (RFC 5545).`,
              });
              setQueryRows(
                feed.items.slice(0, 20).map((item) => ({
                  title: item.title,
                  subtitle: `${item.eventDate}${item.startTime ? ` · ${item.startTime}${item.endTime ? `–${item.endTime}` : ''}` : ''}${item.subtitle ? ` · ${item.subtitle}` : ''}`,
                  badge: item.category,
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

  const executeConfirmedCommand = async () => {
    if (!spec) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (spec.actionId === 'absence.upsert' || spec.actionId === 'self.registerAbsence') {
        const res = await runAbsenceUpsert(
          {
            publisherId: actor.actorPublisherId || targetPubId,
            startDate,
            endDate,
            pwOnly,
            reason: reason.trim() || undefined,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? `Ausência registrada (${startDate} a ${endDate}) e sincronizada com o motor.`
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
            publisherId: actor.actorPublisherId || targetPubId,
            referenceYear: Number(refYear),
            referenceMonth: Number(refMonth),
            hasPreached,
            hours: hours.trim() ? Number(hours) : null,
            bibleStudies: Number(bibleStudies) || 0,
            isAuxiliaryPioneer: isAuxPioneer,
          },
          actor,
          { shell: 'mobile', confirmed: true }
        );
        setFeedback({
          ok: res.ok,
          text: res.ok
            ? `Relatório S-4 (${refMonth.padStart(2, '0')}/${refYear}) enviado com sucesso.`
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
            ? `Acesso à UI "${targetShell}" ${grantUi ? 'concedido' : 'revogado'} (trava V-6).`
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
        const ids = pwPublisherIdsText
          .split(/[\s,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const res = await runPwAssignShift(
          {
            shiftDate,
            startTime: shiftStart,
            endTime: shiftEnd,
            locationCode: locationCode.trim() || 'ponto_central',
            publisherIds: ids,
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
      } else {
        setFeedback({
          ok: false,
          text: `Micro-função "${spec.actionId}" pronta no catálogo DAV; utilize a UI 2 Conversa ou aguarde o micro-formulário dedicado.`,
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
            {spec ? `DAV · ${spec.actionId}` : app.description || 'Micro-função RVM'}
          </div>
        </div>
      </div>

      <div className="rvm-runner-body">
        {spec?.kind === 'query' || spec?.actionId === 'calendar.exportIcs' ? (
          <>
            {busy ? <p style={{ fontSize: 12.5, color: 'var(--mob-muted)' }}>Consultando Portão DAV…</p> : null}
            {feedback ? (
              <div className={feedback.ok ? 'rvm-alert-ok' : 'rvm-alert-err'}>{feedback.text}</div>
            ) : null}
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
                  <div className="rvm-field">
                    <label>ID do Publicador</label>
                    <input value={targetPubId} onChange={(e) => setTargetPubId(e.target.value)} placeholder="Ex.: 23" />
                  </div>
                  <div className="rvm-field">
                    <label>Nome do Grupo de Campo</label>
                    <input value={fieldGroupName} onChange={(e) => setFieldGroupName(e.target.value)} placeholder="Ex.: Grupo 3" />
                  </div>
                </>
              )}

              {spec?.actionId === 'directory.upsertEmergencyContact' && (
                <>
                  <div className="rvm-field">
                    <label>ID do Publicador</label>
                    <input value={targetPubId} onChange={(e) => setTargetPubId(e.target.value)} />
                  </div>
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
                  <div className="rvm-field">
                    <label>ID do Publicador</label>
                    <input value={targetPubId} onChange={(e) => setTargetPubId(e.target.value)} placeholder="Ex.: 23" />
                  </div>
                  <div className="rvm-field">
                    <label>Interface (Nível 1 · Trava V-6)</label>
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
                    <div className="rvm-field">
                      <label>
                        ID do Publicador {st === 'cleaning' ? '(opcional se usar grupo)' : ''}
                      </label>
                      <input
                        value={targetPubId}
                        onChange={(e) => setTargetPubId(e.target.value)}
                        placeholder="Ex.: 23"
                      />
                    </div>
                    {st === 'cleaning' ? (
                      <div className="rvm-field">
                        <label>UUID do Grupo de Campo (opcional)</label>
                        <input
                          value={cleaningGroupId}
                          onChange={(e) => setCleaningGroupId(e.target.value)}
                          placeholder="Opcional para escala por grupo"
                        />
                      </div>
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
                  <div className="rvm-field">
                    <label>ID do Presidente</label>
                    <input
                      value={chairmanPubId}
                      onChange={(e) => setChairmanPubId(e.target.value)}
                      placeholder="Ex.: 12"
                    />
                  </div>
                  <div className="rvm-field">
                    <label>ID do Leitor de A Sentinela</label>
                    <input
                      value={readerPubId}
                      onChange={(e) => setReaderPubId(e.target.value)}
                      placeholder="Ex.: 18"
                    />
                  </div>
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
                  <div className="rvm-field">
                    <label>Código do Ponto</label>
                    <input
                      value={locationCode}
                      onChange={(e) => setLocationCode(e.target.value)}
                      placeholder="ponto_central"
                    />
                  </div>
                  <div className="rvm-field">
                    <label>IDs dos Publicadores (separados por vírgula)</label>
                    <input
                      value={pwPublisherIdsText}
                      onChange={(e) => setPwPublisherIdsText(e.target.value)}
                      placeholder="Ex.: 12, 34"
                    />
                  </div>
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
                    Confirmar execução determinística da micro-função <strong>{spec?.actionId}</strong>?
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
