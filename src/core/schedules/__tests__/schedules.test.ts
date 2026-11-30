import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
  generateIcsCalendar,
  planSupportRotation,
  type SchedulesDataSource,
} from '../index';
import {
  runCalendarExportIcs,
  runSupportAssignSlot,
  runWeekendUpsertProgram,
  type ActionActorContext,
} from '../../actions';

function makeMockSchedulesDeps(): { deps: SchedulesDataSource; calls: string[] } {
  const calls: string[] = [];
  const deps: SchedulesDataSource = {
    async assignSupportSlotRpc(input) {
      calls.push(`support.assign:${input.scheduleTypeCode}:${input.templateCode}:${input.slotDate}`);
      return {
        id: 'slot-1',
        slotDate: input.slotDate,
        scheduleTypeCode: input.scheduleTypeCode,
        templateCode: input.templateCode,
        templateLabel: 'Operador de Áudio',
        assigneePublisherId: input.publisherId ?? null,
        assigneeName: 'Irmão Som',
        assignedFieldGroupId: input.fieldGroupId ?? null,
        assignedFieldGroupName: null,
        status: 'assigned',
      };
    },
    async listSupportSlotsRpc() {
      return [];
    },
    async confirmSupportSlotRpc(params) {
      return { id: params.slotId, status: params.accept ? 'confirmed' : 'refused' };
    },
    async upsertWeekendProgramRpc(input) {
      calls.push(`weekend.upsert:${input.meetingDate}`);
      return { id: 'wk-1', meetingDate: input.meetingDate, outlineId: 'ol-1', status: 'scheduled' };
    },
    async listWeekendProgramsRpc() {
      return [];
    },
    async upsertSpeakerRpc(input) {
      return { id: 'spk-1', speakerName: input.speakerName, isLocal: input.isLocal ?? true };
    },
    async upsertOutlineRpc(input) {
      return { id: 'ol-1', outlineNumber: input.outlineNumber, title: input.title, lastDateGiven: input.lastDateGiven ?? null };
    },
    async assignPwShiftRpc(input) {
      return {
        shiftId: 'pw-1',
        shiftDate: input.shiftDate,
        startTime: input.startTime,
        endTime: input.endTime,
        assignedCount: input.publisherIds.length,
      };
    },
    async setPwAvailabilityRpc(input) {
      return {
        id: 'pwa-1',
        publisherId: input.publisherId,
        weekday: input.weekday,
        period: input.period,
        isAvailable: input.isAvailable ?? true,
      };
    },
    async getMyCalendarFeedRpc(params) {
      calls.push(`calendar.feed:${params.publisherId}`);
      return {
        publisherId: params.publisherId,
        startDate: params.startDate ?? '2026-12-01',
        endDate: params.endDate ?? '2026-12-31',
        items: [
          {
            uid: 'midweek-1',
            category: 'midweek',
            eventDate: '2026-12-03',
            endDate: '2026-12-03',
            title: 'Leitura da Bíblia',
            subtitle: 'Tesouros · CONFIRMADA',
            startTime: '19:45',
            endTime: '19:49',
            location: 'Salão do Reino',
          },
          {
            uid: 'absence-1',
            category: 'absence',
            eventDate: '2026-12-14',
            endDate: '2026-12-16',
            title: 'Ausência: Viagem',
            subtitle: 'até 16/12/2026',
            startTime: null,
            endTime: null,
            location: null,
          },
        ],
      };
    },
  };
  return { deps, calls };
}

describe('Onda 2 · M6 — Escalas de Apoio, Fim de Semana, TP & Calendário .ics', () => {
  it('gera arquivo RFC 5545 .ics válido com eventos com horário e eventos all-day (DTEND exclusivo)', () => {
    const ics = generateIcsCalendar(
      [
        {
          uid: 'mw-1',
          category: 'midweek',
          eventDate: '2026-12-03',
          endDate: '2026-12-03',
          title: 'Discurso, Tesouros; Parte 1',
          subtitle: 'Linha 1\nLinha 2',
          startTime: '19:30',
          endTime: '19:40',
          location: 'Salão do Reino',
        },
        {
          uid: 'abs-1',
          category: 'absence',
          eventDate: '2026-12-10',
          endDate: '2026-12-12',
          title: 'Ausência',
          subtitle: null,
          startTime: null,
          endTime: null,
          location: null,
        },
      ],
      { dtstampUtc: '20261130T040000Z' }
    );

    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.includes('DTSTART;TZID=America/Sao_Paulo:20261203T193000'));
    assert.ok(ics.includes('DTEND;TZID=America/Sao_Paulo:20261203T194000'));
    assert.ok(ics.includes('SUMMARY:Discurso\\, Tesouros\\; Parte 1'));
    assert.ok(ics.includes('DTSTART;VALUE=DATE:20261210'));
    assert.ok(ics.includes('DTEND;VALUE=DATE:20261213')); // +1 dia exclusivo RFC 5545
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  });

  it('planejador de rotação de apoio respeita privilégio, ausência, não-duplicidade na mesma data e menor intervalo', () => {
    const suggestions = planSupportRotation(
      [
        { slotDate: '2026-12-03', templateCode: 'audio_console', requiredPrivilegeKey: 'support.audio_console' },
        { slotDate: '2026-12-03', templateCode: 'video_operator', requiredPrivilegeKey: 'support.video' },
      ],
      [
        {
          publisherId: 'p1',
          name: 'Carlos',
          isServing: true,
          privileges: ['support.audio_console', 'support.video'],
          absentDates: ['2026-12-03'], // Ausente -> bloqueado
          lastAssignedDate: null,
          totalAssignmentsInWindow: 0,
        },
        {
          publisherId: 'p2',
          name: 'Bruno',
          isServing: true,
          privileges: ['support.audio_console', 'support.video'],
          absentDates: [],
          lastAssignedDate: '2026-11-01',
          totalAssignmentsInWindow: 2,
        },
        {
          publisherId: 'p3',
          name: 'André',
          isServing: true,
          privileges: ['support.video'],
          absentDates: [],
          lastAssignedDate: '2026-11-15',
          totalAssignmentsInWindow: 1,
        },
      ]
    );

    assert.equal(suggestions[0].suggestedPublisherId, 'p2');
    assert.equal(suggestions[1].suggestedPublisherId, 'p3'); // p2 já alocado em 2026-12-03!
  });

  it('Portão DAV isola capabilities por domínio (av vs attendants vs weekend) e permite export .ics próprio', async () => {
    const { deps } = makeMockSchedulesDeps();

    const avOverseer: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-av',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile', 'schedules.av.manage']),
    };

    // Pode escalar A/V
    const okAv = await runSupportAssignSlot(
      { slotDate: '2026-12-03', scheduleTypeCode: 'av_sound', templateCode: 'audio_console', publisherId: 'pub-2' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(okAv.ok, true);

    // NÃO pode escalar Indicadores nem Fim de Semana
    const deniedAtt = await runSupportAssignSlot(
      { slotDate: '2026-12-03', scheduleTypeCode: 'attendants', templateCode: 'mic_1', publisherId: 'pub-2' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(deniedAtt.ok, false);
    assert.equal(deniedAtt.deniedAtLevel, 'capability');

    const deniedWk = await runWeekendUpsertProgram(
      { meetingDate: '2026-12-06', chairmanPublisherId: 'pub-1' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(deniedWk.ok, false);
    assert.equal(deniedWk.deniedAtLevel, 'capability');

    // Pode exportar o PRÓPRIO .ics, mas NÃO o de outro publicador
    const ownIcs = await runCalendarExportIcs(
      { publisherId: 'pub-av' },
      avOverseer,
      { shell: 'mobile' },
      deps
    );
    assert.equal(ownIcs.ok, true);
    assert.ok(ownIcs.data?.icsContent.includes('BEGIN:VCALENDAR'));

    const otherIcs = await runCalendarExportIcs(
      { publisherId: 'pub-outro' },
      avOverseer,
      { shell: 'mobile' },
      deps
    );
    assert.equal(otherIcs.ok, false);
    assert.equal(otherIcs.deniedAtLevel, 'scope');
  });
});
