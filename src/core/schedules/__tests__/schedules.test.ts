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
  runEventsUpsertCongregationEvent,
  runPwListAvailability,
  runPwManageAvailability,
  runPwUpsertLocation,
  runSupportAssignSlot,
  runSupportUpsertTemplate,
  runWeekendUpsertAwayTalk,
  runWeekendUpsertOtherCongregation,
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
        assigneeName: input.publisherId ? 'Irmão Som' : null,
        assignedFieldGroupId: input.fieldGroupId ?? null,
        assignedFieldGroupName: input.fieldGroupId ? 'Grupo 1' : null,
        status: 'assigned',
      };
    },
    async listSupportSlotsRpc() {
      return [];
    },
    async confirmSupportSlotRpc(params) {
      return { id: params.slotId, status: params.accept ? 'confirmed' : 'refused' };
    },
    async listSlotTemplatesRpc() {
      return [
        {
          id: 'tpl-1',
          scheduleTypeCode: 'av_sound',
          scheduleTypeLabel: 'Áudio, Vídeo & Transmissão',
          supportsFieldGroup: false,
          code: 'audio_console',
          label: 'Operador de Áudio',
          requiredPrivilegeKey: 'support.audio_console',
          location: null,
          defaultSlotsPerEvent: 1,
          sortOrder: 10,
          isActive: true,
        },
      ];
    },
    async upsertSlotTemplateRpc(input) {
      calls.push(`support.upsertTemplate:${input.scheduleTypeCode}:${input.code}`);
      return {
        id: 'tpl-new',
        scheduleTypeCode: input.scheduleTypeCode,
        code: input.code,
        label: input.label,
        location: input.location ?? null,
      };
    },
    async upsertWeekendProgramRpc(input) {
      calls.push(`weekend.upsert:${input.meetingDate}`);
      return { id: 'wk-1', meetingDate: input.meetingDate, outlineId: 'ol-1', status: 'scheduled' };
    },
    async listWeekendProgramsRpc() {
      return [];
    },
    async listSpeakersRpc() {
      return [];
    },
    async upsertSpeakerRpc(input) {
      return { id: 'spk-1', speakerName: input.speakerName, isLocal: input.isLocal ?? true };
    },
    async listOutlinesRpc() {
      return [];
    },
    async upsertOutlineRpc(input) {
      return {
        id: 'ol-1',
        outlineNumber: input.outlineNumber,
        title: input.title,
        lastDateGiven: input.lastDateGiven ?? null,
      };
    },
    async listOtherCongregationsRpc() {
      return [];
    },
    async upsertOtherCongregationRpc(input) {
      calls.push(`weekend.upsertOtherCong:${input.name}`);
      return {
        id: 'oc-1',
        name: input.name,
        city: input.city ?? null,
        meetingDay: input.meetingDay ?? null,
        meetingTime: input.meetingTime ?? null,
        coordinatorName: input.coordinatorName ?? null,
        coordinatorPhone: input.coordinatorPhone ?? null,
        directExchange: input.directExchange ?? false,
      };
    },
    async listAwayTalksRpc() {
      return [];
    },
    async upsertAwayTalkRpc(input) {
      calls.push(`weekend.upsertAwayTalk:${input.talkDate}:${input.speakerId}`);
      return {
        id: 'at-1',
        talkDate: input.talkDate,
        speakerId: input.speakerId,
        status: input.status ?? 'scheduled',
      };
    },
    async listCongregationEventsRpc() {
      return [];
    },
    async upsertCongregationEventRpc(input) {
      calls.push(`events.upsert:${input.eventType}:${input.startDate}`);
      return {
        id: 'ev-1',
        eventType: input.eventType,
        title: input.title,
        startDate: input.startDate,
        endDate: input.endDate,
        customNewWeekday: input.customNewWeekday ?? null,
        showOnMeetingSchedule: input.showOnMeetingSchedule ?? true,
        cancelsMidweek: input.cancelsMidweek ?? false,
        cancelsWeekend: input.cancelsWeekend ?? false,
        notes: input.notes ?? null,
      };
    },
    async deleteCongregationEventRpc(id) {
      calls.push(`events.delete:${id}`);
      return { id, deleted: true };
    },
    async listPwLocationsRpc() {
      return [];
    },
    async upsertPwLocationRpc(input) {
      calls.push(`pw.upsertLocation:${input.code}`);
      return {
        id: 'loc-1',
        code: input.code,
        name: input.name,
        address: input.address ?? null,
        isActive: input.isActive ?? true,
      };
    },
    async listPwShiftsRpc() {
      return [];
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
    async listPwAvailabilityRpc() {
      return [];
    },
    async setPwAvailabilityRpc(input) {
      calls.push(`pw.setAvailability:${input.publisherId}:${input.weekday}:${input.period}`);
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

describe('Onda 2 · M6 + Fase 2 — Escalas de Apoio, Fim de Semana, Eventos, TP & Calendário .ics', () => {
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

  it('Portão DAV isola capabilities por domínio (av vs attendants vs weekend vs field_ministry) e permite export .ics próprio', async () => {
    const { deps } = makeMockSchedulesDeps();

    const avOverseer: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-av',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile', 'schedules.av.manage']),
    };

    const okAv = await runSupportAssignSlot(
      { slotDate: '2026-12-03', scheduleTypeCode: 'av_sound', templateCode: 'audio_console', publisherId: 'pub-2' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(okAv.ok, true);

    const deniedAtt = await runSupportAssignSlot(
      { slotDate: '2026-12-03', scheduleTypeCode: 'attendants', templateCode: 'mic_1', publisherId: 'pub-2' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(deniedAtt.ok, false);
    assert.equal(deniedAtt.deniedAtLevel, 'capability');

    const deniedFsm = await runSupportAssignSlot(
      { slotDate: '2026-12-05', scheduleTypeCode: 'field_service_meeting', templateCode: 'fsm_conductor', publisherId: 'pub-2' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(deniedFsm.ok, false);
    assert.equal(deniedFsm.deniedAtLevel, 'capability');

    const deniedWk = await runWeekendUpsertProgram(
      { meetingDate: '2026-12-06', chairmanPublisherId: 'pub-1' },
      avOverseer,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(deniedWk.ok, false);
    assert.equal(deniedWk.deniedAtLevel, 'capability');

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

  it('Fase 2: valida DAVs de eventos congregacionais, congregações vizinhas, discursos fora, modelos RSC e disponibilidade TP', async () => {
    const { deps, calls } = makeMockSchedulesDeps();

    const weekendCoord: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-wk',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>([
        'governance.ui.desktop_suite',
        'schedules.view',
        'schedules.weekend.manage',
      ]),
    };

    const pwCoord: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-pw',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>([
        'governance.ui.desktop_suite',
        'schedules.view',
        'schedules.public_witnessing.manage',
      ]),
    };

    const customMgr: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-cust',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>([
        'governance.ui.desktop_suite',
        'schedules.custom.manage',
        'schedules.cleaning.manage',
      ]),
    };

    const evOk = await runEventsUpsertCongregationEvent(
      {
        eventType: 'co_visit',
        title: 'Visita do Superintendente de Circuito',
        startDate: '2026-12-08',
        endDate: '2026-12-13',
        customNewWeekday: 2,
      },
      weekendCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(evOk.ok, true);

    const invalidDates = await runEventsUpsertCongregationEvent(
      {
        eventType: 'circuit_assembly',
        title: 'Assembleia',
        startDate: '2026-12-15',
        endDate: '2026-12-10',
      },
      weekendCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(invalidDates.ok, false);

    const ocOk = await runWeekendUpsertOtherCongregation(
      { name: 'Congregação Centro', city: 'Curitiba', directExchange: true },
      weekendCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(ocOk.ok, true);

    const awayOk = await runWeekendUpsertAwayTalk(
      { talkDate: '2026-12-20', speakerId: 'spk-1', destinationCongregationName: 'Congregação Centro', outlineNumber: 42 },
      weekendCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(awayOk.ok, true);

    // Coordenador de Fim de Semana NÃO pode gerenciar locais ou disponibilidade TP
    const deniedPwLoc = await runPwUpsertLocation(
      { code: 'praca_sul', name: 'Praça Sul' },
      weekendCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(deniedPwLoc.ok, false);
    assert.equal(deniedPwLoc.deniedAtLevel, 'capability');

    // Coordenador de TP pode criar local e gerenciar disponibilidade de qualquer publicador
    const okPwLoc = await runPwUpsertLocation(
      { code: 'praca_sul', name: 'Praça Sul', address: 'Av. Principal' },
      pwCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okPwLoc.ok, true);

    const okPwList = await runPwListAvailability({}, pwCoord, { shell: 'desktop_suite' }, deps);
    assert.equal(okPwList.ok, true);

    const okPwAvail = await runPwManageAvailability(
      { publisherId: 'pub-outro', weekday: 6, period: 'morning', isAvailable: true },
      pwCoord,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okPwAvail.ok, true);

    // Escala de limpeza por grupo de campo e modelo personalizado
    const okCleanGrp = await runSupportAssignSlot(
      { slotDate: '2026-12-10', scheduleTypeCode: 'cleaning', templateCode: 'cleaning_post_meeting', fieldGroupId: 'grp-1' },
      customMgr,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okCleanGrp.ok, true);

    const okTpl = await runSupportUpsertTemplate(
      { scheduleTypeCode: 'field_service_meeting', code: 'rsc_sabado_g1', label: 'RSC Sábado — Grupo 1', location: 'Casa do Irmão João' },
      customMgr,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okTpl.ok, true);

    assert.ok(calls.includes('events.upsert:co_visit:2026-12-08'));
    assert.ok(calls.includes('weekend.upsertOtherCong:Congregação Centro'));
    assert.ok(calls.includes('pw.upsertLocation:praca_sul'));
    assert.ok(calls.includes('support.upsertTemplate:field_service_meeting:rsc_sabado_g1'));
  });
});
