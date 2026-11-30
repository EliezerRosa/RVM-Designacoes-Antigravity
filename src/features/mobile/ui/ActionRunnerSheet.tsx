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
  runDirectoryListUnified,
  runDirectorySetFieldGroup,
  runDirectoryUpsertEmergencyContact,
  runGovernanceListUiAccess,
  runGovernanceSetUiAccess,
  runReportCloseMonth,
  runReportListMissing,
  runReportSubmitS4,
  type ActionActorContext,
} from '../../../core/actions';
import {
  resolveDefaultPendingReportPeriod,
  type MeetingAttendanceType,
  type MonthClosureStatus,
} from '../../../core/secretariat';
import type { UiShellKey } from '../../../core/directory/capabilityResolver';
import type { LauncherAgendaEvent, LauncherAppDef } from '../launcher';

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

  useEffect(() => {
    if (!spec || spec.kind !== 'query') return;
    let cancelled = false;

    const loadQuery = async () => {
      setBusy(true);
      setFeedback(null);
      try {
        if (spec.actionId === 'self.queryMyAssignments') {
          if (!cancelled) {
            setQueryRows(
              upcomingEvents.map((e) => ({
                title: e.title,
                subtitle: `${e.date}${e.subtitle ? ` · ${e.subtitle}` : ''}`,
                badge: e.color === 'gold' ? 'Ausência' : 'Designação',
              }))
            );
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
  }, [actor, refMonth, refYear, spec, upcomingEvents]);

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
        {spec?.kind === 'query' ? (
          <>
            {busy ? <p style={{ fontSize: 12.5, color: 'var(--mob-muted)' }}>Consultando Portão DAV…</p> : null}
            {feedback ? (
              <div className={feedback.ok ? 'rvm-alert-ok' : 'rvm-alert-err'}>{feedback.text}</div>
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
