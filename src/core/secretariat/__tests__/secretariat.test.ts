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
    runReportListMissing,
    runReportSubmitS4,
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
});
