import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
    computeDeterministicRenderHash,
    computeS88MonthlySummaries,
    computeServiceYear,
    resolveDefaultPendingReportPeriod,
    sanitizeS4Hours,
    setFamilyDelegation,
    upsertPublisherAbsence,
    type SecretariatDataSource,
} from '../index';
import {
    runAttendanceRecordMeeting,
    runReportGetCoVisitPackage,
    runReportGetS10Analysis,
    runReportGetS21Card,
    runReportListMissing,
    runReportListMonthReports,
    runReportQueueMissingReminders,
    runReportSubmitS4,
    runReportSubmitS4ForPublisher,
    type ActionActorContext,
} from '../../actions';

function makeMockDeps(): { deps: SecretariatDataSource; calls: string[] } {
    const calls: string[] = [];
    const deps: SecretariatDataSource = {
        async upsertAbsenceRpc(input) {
            calls.push(`absence.upsert:${input.publisherId}:${input.startDate}..${input.endDate}`);
            return {
                id: 'abs-1',
                publisherId: input.publisherId,
                startDate: input.startDate,
                endDate: input.endDate,
                pwOnly: Boolean(input.pwOnly),
                reason: input.reason ?? null,
                mirroredExceptionDates: [input.startDate],
            };
        },
        async deleteAbsenceRpc(id) {
            calls.push(`absence.delete:${id}`);
            return { id, publisherId: 'pub-1', removed: true };
        },
        async recordAttendanceRpc(input) {
            calls.push(`attendance.record:${input.meetingDate}:${input.meetingType}:${input.inPersonCount}+${input.onlineCount ?? 0}`);
            const total = input.inPersonCount + (input.onlineCount ?? 0);
            return {
                id: 'att-1',
                meetingDate: input.meetingDate,
                meetingType: input.meetingType,
                inPersonCount: input.inPersonCount,
                onlineCount: input.onlineCount ?? 0,
                totalCount: total,
                monthAverageS88: total,
            };
        },
        async getS88SummaryRpc() {
            calls.push('attendance.s88');
            return [
                {
                    serviceYear: 2027,
                    referenceYear: 2026,
                    referenceMonth: 11,
                    meetingType: 'midweek',
                    meetingsCount: 4,
                    totalInPerson: 320,
                    totalOnline: 40,
                    totalAttendance: 360,
                    averageAttendance: 90,
                },
            ];
        },
        async submitS4ReportRpc(input) {
            calls.push(`report.s4:${input.publisherId}:${input.referenceYear}-${input.referenceMonth}`);
            return {
                id: 'rep-1',
                publisherId: input.publisherId,
                publisherName: 'Publicador Exemplo',
                referenceYear: input.referenceYear,
                referenceMonth: input.referenceMonth,
                serviceYear: computeServiceYear(input.referenceYear, input.referenceMonth),
                hasPreached: input.hasPreached,
                hours: input.hours ?? null,
                bibleStudies: input.bibleStudies ?? 0,
                isAuxiliaryPioneer: Boolean(input.isAuxiliaryPioneer),
            };
        },
        async listMissingReportsRpc(params) {
            calls.push(`report.missing:${params.referenceYear}-${params.referenceMonth}`);
            return {
                referenceYear: params.referenceYear,
                referenceMonth: params.referenceMonth,
                scope: params.fieldGroupId ? 'group' : 'congregation',
                fieldGroupId: params.fieldGroupId ?? null,
                totalActivePublishers: 100,
                submittedCount: 95,
                missingCount: 5,
                missingPublishers: [
                    {
                        publisherId: 'pub-99',
                        publisherName: 'Irmão Pendente',
                        fieldGroupId: params.fieldGroupId ?? 'grp-1',
                        fieldGroupName: 'Grupo 1',
                    },
                ],
            };
        },
        async closeMonthRpc(input) {
            calls.push(`report.close:${input.referenceYear}-${input.referenceMonth}:${input.status}`);
            return {
                id: 'cls-1',
                referenceYear: input.referenceYear,
                referenceMonth: input.referenceMonth,
                serviceYear: computeServiceYear(input.referenceYear, input.referenceMonth),
                status: input.status,
                summary: {
                    reportsCount: 100,
                    preachedCount: 98,
                    totalBibleStudies: 35,
                    auxiliaryPioneersCount: 6,
                    auxiliaryPioneersHours: 180,
                    regularPioneersCount: 12,
                    regularPioneersHours: 600,
                },
            };
        },
        async upsertEmergencyContactRpc(input) {
            calls.push(`emergency:${input.publisherId}:${input.contactName}`);
            return {
                id: 'emg-1',
                publisherId: input.publisherId,
                contactName: input.contactName,
                relationship: input.relationship ?? null,
                isPrimary: input.isPrimary ?? true,
            };
        },
        async setFamilyDelegationRpc(input) {
            calls.push(`delegation:${input.delegatorPublisherId}->${input.delegatePublisherId}`);
            return {
                id: 'del-1',
                delegatorPublisherId: input.delegatorPublisherId,
                delegatePublisherId: input.delegatePublisherId,
                isActive: input.isActive ?? true,
            };
        },
        async setNotificationRecipientRpc(input) {
            calls.push(`notif:${input.areaCode}:${input.publisherId}`);
            return {
                id: 'not-1',
                areaCode: input.areaCode,
                publisherId: input.publisherId,
                channel: input.channel ?? 'whatsapp',
                isActive: input.enabled ?? true,
            };
        },
        async recordFormInstanceRpc(input) {
            calls.push(`form:${input.formCode}:${input.renderHash}`);
            return {
                id: 'frm-1',
                formCode: input.formCode,
                renderHash: input.renderHash,
            };
        },
        async listMonthReportsRpc(params) {
            calls.push(`report.month:${params.referenceYear}-${params.referenceMonth}`);
            return {
                referenceYear: params.referenceYear,
                referenceMonth: params.referenceMonth,
                scope: params.fieldGroupId ? 'group' : 'congregation',
                fieldGroupId: params.fieldGroupId ?? null,
                closure: { status: 'open', submittedAt: null, notes: null },
                s1Summary: {
                    reportsCount: 95,
                    preachedCount: 92,
                    publishersCount: 70,
                    publishersStudies: 20,
                    auxiliaryPioneersCount: 6,
                    auxiliaryPioneersHours: 180,
                    auxiliaryPioneersStudies: 5,
                    regularPioneersCount: 16,
                    regularPioneersHours: 800,
                    regularPioneersStudies: 18,
                    specialPioneersCount: 0,
                    totalHours: 980,
                    totalBibleStudies: 43,
                },
                rows: [],
            };
        },
        async getS21CardRpc(params) {
            calls.push(`report.s21:${params.publisherId}:${params.serviceYear ?? 'curr'}`);
            return {
                serviceYear: params.serviceYear ?? 2026,
                availableServiceYears: [2026, 2025],
                congregation: { name: 'Congregação Teste', congregationNumber: '12345' },
                publisher: {
                    publisherId: params.publisherId,
                    name: 'Publicador Exemplo',
                    gender: 'brother',
                    condition: 'Ancião',
                    serviceStatus: 'regular_pioneer',
                    birthDate: '1985-04-10',
                    baptismDate: '2005-07-20',
                    hopeClass: 'Outras Ovelhas',
                    fieldGroupName: 'Grupo 1',
                    isElder: true,
                    isMinisterialServant: false,
                    isRegularPioneer: true,
                    isSpecialPioneer: false,
                    pioneerStartDate: '2020-09-01',
                },
                months: [],
                totals: {
                    monthsReported: 12,
                    monthsPreached: 12,
                    auxMonthsCount: 0,
                    totalHours: 600,
                    totalStudies: 24,
                    avgHours: 50,
                    avgStudies: 2,
                },
            };
        },
        async getS10AnalysisRpc(params) {
            calls.push(`report.s10:${params?.serviceYear ?? 'curr'}`);
            return {
                serviceYear: params?.serviceYear ?? 2026,
                congregation: { name: 'Congregação Teste', congregationNumber: '12345' },
                headcount: {
                    activePublishers: 111,
                    inactivePublishers: 8,
                    elders: 13,
                    ministerialServants: 6,
                    regularPioneers: 27,
                    continuousAuxPioneers: 2,
                    unbaptizedPublishers: 4,
                    fieldGroups: 7,
                },
                monthly: [],
                annual: {
                    monthsWithData: 12,
                    peakPublishers: 107,
                    avgPublishers: 103.5,
                    avgAuxPioneers: 5.2,
                    avgRegPioneers: 25.4,
                    totalHours: 16200,
                    avgBibleStudies: 58.3,
                    avgMidweekAttendance: 95,
                    avgWeekendAttendance: 112,
                },
            };
        },
        async getCoVisitPackageRpc(params) {
            calls.push(`report.sc:${params?.serviceYear ?? 'curr'}`);
            return {
                generatedAt: '2026-12-03T07:00:00Z',
                serviceYear: params?.serviceYear ?? 2026,
                nextCoVisit: null,
                s10: await this.getS10AnalysisRpc(params),
                fieldGroups: [],
                regularPioneers: [],
                pastoralAttention: [],
            };
        },
        async queueMissingRemindersRpc(input) {
            calls.push(`report.remind:${input.referenceYear}-${input.referenceMonth}`);
            return {
                referenceYear: input.referenceYear,
                referenceMonth: input.referenceMonth,
                queuedCount: 3,
                skippedDuplicates: 1,
                recipients: [
                    { publisherId: 'pub-99', publisherName: 'Irmão Pendente' },
                ],
            };
        },
    };
    return { deps, calls };
}

describe('Onda 1 · Bloco 1B — Núcleo de Secretaria (M4 + S-88 + DAV)', () => {
    it('calcula Invariantes I-1 (ano de serviço), I-2 (mês pendente) e I-6 (horas apenas pioneiros)', () => {
        assert.equal(computeServiceYear(2026, 8), 2026);
        assert.equal(computeServiceYear(2026, 9), 2027);
        assert.equal(computeServiceYear(2026, 12), 2027);

        const jan = resolveDefaultPendingReportPeriod(new Date('2026-01-15T12:00:00Z'));
        assert.deepEqual(jan, { referenceYear: 2025, referenceMonth: 12, serviceYear: 2026 });

        const oct = resolveDefaultPendingReportPeriod(new Date('2026-10-05T12:00:00Z'));
        assert.deepEqual(oct, { referenceYear: 2026, referenceMonth: 9, serviceYear: 2027 });

        assert.equal(sanitizeS4Hours(25, false), null);
        assert.equal(sanitizeS4Hours(30.5, true), 30.5);
        assert.equal(sanitizeS4Hours(-5, true), 0);
    });

    it('calcula médias mensais S-88 corretamente somando presencial + online por data distinta', () => {
        const rows = computeS88MonthlySummaries([
            { meetingDate: '2026-11-05', meetingType: 'midweek', inPersonCount: 80, onlineCount: 10 },
            { meetingDate: '2026-11-12', meetingType: 'midweek', inPersonCount: 90, onlineCount: 20 },
            { meetingDate: '2026-11-08', meetingType: 'weekend', inPersonCount: 110, onlineCount: 15 },
        ]);

        assert.equal(rows.length, 2);
        const midweek = rows.find((r) => r.meetingType === 'midweek')!;
        assert.equal(midweek.serviceYear, 2027);
        assert.equal(midweek.meetingsCount, 2);
        assert.equal(midweek.totalAttendance, 200);
        assert.equal(midweek.averageAttendance, 100);
    });

    it('gera renderHash determinístico independente da ordem das chaves no JSON', () => {
        const h1 = computeDeterministicRenderHash({ b: 2, a: 1, nested: { y: 'ok', x: true } });
        const h2 = computeDeterministicRenderHash({ nested: { x: true, y: 'ok' }, a: 1, b: 2 });
        assert.equal(h1, h2);
        assert.match(h1, /^fnv1a-[0-9a-f]{16}$/);
    });

    it('valida invariantes de domínio em ausência e delegação familiar', async () => {
        const { deps } = makeMockDeps();
        const badDates = await upsertPublisherAbsence(
            { publisherId: 'pub-1', startDate: '2026-12-20', endDate: '2026-12-10' },
            deps
        );
        assert.equal(badDates.ok, false);

        const selfDel = await setFamilyDelegation(
            { delegatorPublisherId: 'pub-1', delegatePublisherId: 'pub-1' },
            deps
        );
        assert.equal(selfDel.ok, false);
    });

    it('Portão DAV bloqueia assistência sem attendance.enter e aplica escopo em S-4 e relatórios em falta', async () => {
        const { deps, calls } = makeMockDeps();

        const publisherActor: ActionActorContext = {
            isAdmin: false,
            actorPublisherId: 'pub-42',
            actorCongregationId: 'cong-1',
            actorFieldGroupId: 'grp-1',
            capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile', 'governance.ui.conversa']),
        };

        // Sem attendance.enter -> bloqueado no Nível 2
        const deniedAtt = await runAttendanceRecordMeeting(
            { meetingDate: '2026-11-26', meetingType: 'midweek', inPersonCount: 85, onlineCount: 12 },
            publisherActor,
            { shell: 'mobile', confirmed: true },
            deps
        );
        assert.equal(deniedAtt.ok, false);
        assert.equal(deniedAtt.deniedAtLevel, 'capability');

        // Próprio S-4 sem confirmação -> bloqueado por confirmation
        const unconfirmedS4 = await runReportSubmitS4(
            { publisherId: 'pub-42', referenceYear: 2026, referenceMonth: 11, hasPreached: true, bibleStudies: 2 },
            publisherActor,
            { shell: 'mobile', confirmed: false },
            deps
        );
        assert.equal(unconfirmedS4.ok, false);
        assert.equal(unconfirmedS4.deniedAtLevel, 'confirmation');

        // Próprio S-4 confirmado -> permitido
        const okS4 = await runReportSubmitS4(
            { publisherId: 'pub-42', referenceYear: 2026, referenceMonth: 11, hasPreached: true, bibleStudies: 2 },
            publisherActor,
            { shell: 'mobile', confirmed: true },
            deps
        );
        assert.equal(okS4.ok, true);
        assert.equal(okS4.data?.bibleStudies, 2);

        // Dirigente de grupo consulta faltantes do próprio grupo (permitido), mas não de outro grupo (bloqueado)
        const groupLeader: ActionActorContext = {
            isAdmin: false,
            actorPublisherId: 'pub-sg',
            actorCongregationId: 'cong-1',
            actorFieldGroupId: 'grp-1',
            capabilities: new Set<CanonicalCapabilityKey>([
                'governance.ui.conversa',
                'reports.group.view',
                'attendance.enter',
            ]),
        };

        const ownGroupMissing = await runReportListMissing(
            { referenceYear: 2026, referenceMonth: 11, fieldGroupId: 'grp-1' },
            groupLeader,
            { shell: 'conversa' },
            deps
        );
        assert.equal(ownGroupMissing.ok, true);
        assert.equal(ownGroupMissing.data?.missingCount, 5);

        const otherGroupMissing = await runReportListMissing(
            { referenceYear: 2026, referenceMonth: 11, fieldGroupId: 'grp-2' },
            groupLeader,
            { shell: 'conversa' },
            deps
        );
        assert.equal(otherGroupMissing.ok, false);
        assert.equal(otherGroupMissing.deniedAtLevel, 'scope');

        // Com attendance.enter confirmado -> lança assistência S-88
        const okAtt = await runAttendanceRecordMeeting(
            { meetingDate: '2026-11-26', meetingType: 'midweek', inPersonCount: 85, onlineCount: 12 },
            groupLeader,
            { shell: 'conversa', confirmed: true },
            deps
        );
        assert.equal(okAtt.ok, true);
        assert.equal(okAtt.data?.totalCount, 97);
        assert.ok(calls.some((c) => c.startsWith('attendance.record:2026-11-26:midweek:85+12')));
    });

    it('Fase 4: valida S-4 em nome de terceiros (Secretário vs Dirigente), S-21, S-10, Pacote SC e lembretes M5', async () => {
        const { deps, calls } = makeMockDeps();

        const groupLeader: ActionActorContext = {
            isAdmin: false,
            actorPublisherId: 'pub-sg',
            actorCongregationId: 'cong-1',
            actorFieldGroupId: 'grp-1',
            capabilities: new Set<CanonicalCapabilityKey>([
                'governance.ui.desktop_suite',
                'reports.group.view',
                'reports.group.enter',
            ]),
        };

        const secretary: ActionActorContext = {
            isAdmin: false,
            actorPublisherId: 'pub-sec',
            actorCongregationId: 'cong-1',
            actorFieldGroupId: 'grp-1',
            capabilities: new Set<CanonicalCapabilityKey>([
                'governance.ui.desktop_suite',
                'reports.group.view',
                'reports.group.enter',
                'reports.field_service.enter',
            ]),
        };

        // Dirigente lança S-4 de membro do PRÓPRIO grupo (ok), mas bloqueado em outro grupo
        const okGrpS4 = await runReportSubmitS4ForPublisher(
            { publisherId: 'pub-membro', targetFieldGroupId: 'grp-1', referenceYear: 2026, referenceMonth: 10, hasPreached: true },
            groupLeader,
            { shell: 'desktop_suite', confirmed: true },
            deps
        );
        assert.equal(okGrpS4.ok, true);

        const deniedOtherGrpS4 = await runReportSubmitS4ForPublisher(
            { publisherId: 'pub-outro', targetFieldGroupId: 'grp-2', referenceYear: 2026, referenceMonth: 10, hasPreached: true },
            groupLeader,
            { shell: 'desktop_suite', confirmed: true },
            deps
        );
        assert.equal(deniedOtherGrpS4.ok, false);
        assert.equal(deniedOtherGrpS4.deniedAtLevel, 'scope');

        // Dirigente NÃO acessa S-10 / Pacote SC da congregação inteira
        const deniedS10 = await runReportGetS10Analysis({ serviceYear: 2026 }, groupLeader, { shell: 'desktop_suite' }, deps);
        assert.equal(deniedS10.ok, false);
        assert.equal(deniedS10.deniedAtLevel, 'capability');

        // Secretário acessa lista mensal, S-21 de qualquer grupo, S-10, Pacote SC e lembretes (com confirmação)
        const okMonth = await runReportListMonthReports({ referenceYear: 2026, referenceMonth: 10 }, secretary, { shell: 'desktop_suite' }, deps);
        assert.equal(okMonth.ok, true);
        assert.equal(okMonth.data?.s1Summary.preachedCount, 92);

        const okS21 = await runReportGetS21Card({ publisherId: 'pub-outro', serviceYear: 2026, targetFieldGroupId: 'grp-2' }, secretary, { shell: 'desktop_suite' }, deps);
        assert.equal(okS21.ok, true);
        assert.equal(okS21.data?.totals.totalHours, 600);

        const okS10 = await runReportGetS10Analysis({ serviceYear: 2026 }, secretary, { shell: 'desktop_suite' }, deps);
        assert.equal(okS10.ok, true);
        assert.equal(okS10.data?.annual.peakPublishers, 107);

        const okSc = await runReportGetCoVisitPackage({ serviceYear: 2026 }, secretary, { shell: 'desktop_suite' }, deps);
        assert.equal(okSc.ok, true);

        const unconfirmedRemind = await runReportQueueMissingReminders(
            { referenceYear: 2026, referenceMonth: 10 },
            secretary,
            { shell: 'desktop_suite', confirmed: false },
            deps
        );
        assert.equal(unconfirmedRemind.ok, false);
        assert.equal(unconfirmedRemind.deniedAtLevel, 'confirmation');

        const okRemind = await runReportQueueMissingReminders(
            { referenceYear: 2026, referenceMonth: 10 },
            secretary,
            { shell: 'desktop_suite', confirmed: true },
            deps
        );
        assert.equal(okRemind.ok, true);
        assert.equal(okRemind.data?.queuedCount, 3);
        assert.ok(calls.includes('report.remind:2026-10'));
    });
});
