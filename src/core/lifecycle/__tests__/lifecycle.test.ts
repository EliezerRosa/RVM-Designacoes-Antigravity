import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ASSIGNMENT_STATE_DISPLAY,
  buildExplanationFactors,
  deriveAssignmentState,
  filterWeekBoardRows,
  getStateDisplayMeta,
  summarizeWeekBoardCounts,
  type AssignmentDerivedState,
  type LifecycleDataSource,
} from '../index';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
  runMidweekGetProgramSheet,
  runMidweekGetRotationAuditMatrix,
  runMidweekReassignPart,
  runMidweekSetReassignmentFlag,
  type ActionActorContext,
} from '../../actions';

describe('Onda 4 (M3) — Máquina dos 7 Estados Derivados & Explicabilidade', () => {
  it('cobre os 7 estados canônicos + COMPLETED com ícone, rótulo e cor acessível', () => {
    const states: AssignmentDerivedState[] = [
      'UNSENT',
      'PENDING',
      'ACCEPTED',
      'DECLINED',
      'REASSIGNED',
      'CONFLICTING_ABSENCE',
      'POTENTIAL_CONFLICT',
      'COMPLETED',
    ];
    for (const s of states) {
      const meta = getStateDisplayMeta(s);
      assert.equal(meta.state, s);
      assert.ok(meta.labelPt.length >= 4);
      assert.ok(meta.icon.length >= 1);
      assert.match(meta.colorHex, /^#[0-9a-f]{6}$/i);
    }
    assert.equal(Object.keys(ASSIGNMENT_STATE_DISPLAY).length, 8);
  });

  it('respeita precedência rigorosa: COMPLETED > CONFLICTING_ABSENCE > DECLINED > REASSIGNED > POTENTIAL_CONFLICT > ACCEPTED > PENDING > UNSENT', () => {
    // 1. COMPLETED sempre vence
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'CONCLUIDA',
        publisherId: 'p1',
        hasAbsenceConflict: true,
        hadRefusal: true,
      }).state,
      'COMPLETED'
    );

    // 2. CONFLICTING_ABSENCE vence DECLINED e ACCEPTED
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p1',
        hasConfirmed: true,
        hadRefusal: true,
        hasAbsenceConflict: true,
      }).state,
      'CONFLICTING_ABSENCE'
    );

    // 3. DECLINED vence ACCEPTED e POTENTIAL_CONFLICT
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p1',
        hasConfirmed: true,
        hadRefusal: true,
        hasScheduleCollision: true,
      }).state,
      'DECLINED'
    );

    // 4. REASSIGNED quando substituição ainda não teve convite enviado
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p2',
        isSubstitution: true,
        hasSentDispatch: false,
      }).state,
      'REASSIGNED'
    );

    // 5. POTENTIAL_CONFLICT por colisão na mesma data (exceto parte derivada do Presidente)
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p1',
        hasSentDispatch: true,
        hasScheduleCollision: true,
        isChairmanDerived: false,
      }).state,
      'POTENTIAL_CONFLICT'
    );
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p1',
        hasSentDispatch: true,
        hasScheduleCollision: true,
        isChairmanDerived: true,
      }).state,
      'PENDING'
    );

    // 6. Aceite tácito D-2 exclusivo para Ancião/SM com S-89 enviado
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p1',
        partDate: '2026-12-03',
        referenceDate: '2026-12-01',
        hasSentDispatch: true,
        isTacitEligible: true,
      }).state,
      'ACCEPTED'
    );
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'p1',
        partDate: '2026-12-03',
        referenceDate: '2026-12-01',
        hasSentDispatch: true,
        isTacitEligible: false,
      }).state,
      'PENDING'
    );

    // 7. UNSENT quando sem envio
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'APROVADA',
        publisherId: 'p1',
        hasSentDispatch: false,
      }).state,
      'UNSENT'
    );
  });

  it('gera fatores de explicabilidade e resumo de contadores do quadro semanal', () => {
    const factors = buildExplanationFactors({
      publisherId: 'p1',
      publisherName: 'Irmão Exemplo',
      hasAbsenceConflict: true,
      hasScheduleCollision: false,
      hasSentDispatch: true,
      hasConfirmed: false,
      hadRefusal: false,
    });
    assert.equal(factors.length, 5);
    assert.equal(factors.find((f) => f.code === 'absence_check')?.passed, false);

    const summary = summarizeWeekBoardCounts([
      { derived_state: 'ACCEPTED' },
      { derived_state: 'CONFLICTING_ABSENCE' },
      { derived_state: 'POTENTIAL_CONFLICT' },
      { derived_state: 'DECLINED' },
    ]);
    assert.equal(summary.total, 4);
    assert.equal(summary.criticalCount, 2);
    assert.equal(summary.warningCount, 1);
    assert.equal(summary.counts.ACCEPTED, 1);
  });

  it('regressão 2026-11-30: substituição resolvida e confirmada não retorna DECLINED, e partes herdadas do Presidente ficam ocultas por padrão', () => {
    // Titular anterior recusou (hadRefusal histórico), mas parte foi substituída e confirmada pelo novo titular
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'DESIGNADA',
        publisherId: 'pub-substituto',
        isSubstitution: true,
        needsReassignment: false,
        hadRefusal: true,
        hasSentDispatch: true,
        hasConfirmed: true,
      }).state,
      'ACCEPTED'
    );

    // Parte com recusa ativa (status REJEITADA) continua DECLINED mesmo se marcada como substituição
    assert.equal(
      deriveAssignmentState({
        legacyStatus: 'REJEITADA',
        publisherId: 'pub-substituto',
        isSubstitution: true,
        needsReassignment: true,
        hadRefusal: true,
        hasConfirmed: true,
      }).state,
      'DECLINED'
    );

    // Filtro padrão oculta cânticos não-designáveis (sempre) e partes herdadas do Presidente (por padrão)
    const boardRows = [
      { id: '1', tipo_parte: 'Presidente', derived_state: 'ACCEPTED' as AssignmentDerivedState, is_chairman_derived: false },
      { id: 'song-1', tipo_parte: 'Cântico Inicial', derived_state: 'UNSENT' as AssignmentDerivedState, is_chairman_derived: false },
      { id: '2', tipo_parte: 'Oração Inicial', derived_state: 'ACCEPTED' as AssignmentDerivedState, is_chairman_derived: true },
      { id: '3', tipo_parte: 'Comentários Iniciais', derived_state: 'ACCEPTED' as AssignmentDerivedState, is_chairman_derived: true },
      { id: '4', tipo_parte: 'Dirigente EBC', derived_state: 'UNSENT' as AssignmentDerivedState, is_chairman_derived: false },
    ];

    const defaultFiltered = filterWeekBoardRows(boardRows);
    assert.equal(defaultFiltered.visibleRows.length, 2);
    assert.equal(defaultFiltered.hiddenChairmanCount, 2);
    assert.equal(defaultFiltered.summary.total, 2);
    assert.equal(defaultFiltered.summary.counts.ACCEPTED, 1);
    assert.equal(defaultFiltered.summary.counts.UNSENT, 1);

    const optIn = filterWeekBoardRows(boardRows, { includeChairmanDerived: true });
    assert.equal(optIn.visibleRows.length, 4);
    assert.equal(optIn.hiddenChairmanCount, 0);
    assert.equal(optIn.summary.counts.ACCEPTED, 3);
    assert.equal(optIn.visibleRows.some((r) => r.id === 'song-1'), false);
  });

  it('mantém fronteira arquitetural isolada e vocabulário 100% neutro', () => {
    const dir = path.resolve(process.cwd(), 'src', 'core', 'lifecycle');
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => path.join(dir, f));
    const migration = path.resolve(
      process.cwd(),
      'supabase',
      'migrations',
      '20261130050000_o4_m3_assignment_states_and_m5_messaging_finops.sql'
    );

    const forbiddenImports = [/components\//, /features\//, /eligibilityService/, /unifiedRotationService/];
    const forbiddenTerms = [new RegExp('hour' + 'glass', 'i'), new RegExp('hg' + '-sync', 'i')];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const re of forbiddenImports) {
        assert.equal(re.test(content), false, `Import proibido em ${path.basename(file)}: ${re}`);
      }
      for (const re of forbiddenTerms) {
        assert.equal(re.test(content), false, `Termo externo proibido em ${path.basename(file)}: ${re}`);
      }
    }

    const sqlContent = fs.readFileSync(migration, 'utf-8');
    for (const re of forbiddenTerms) {
      assert.equal(re.test(sqlContent), false, `Termo externo proibido na migration Onda 4: ${re}`);
    }

    const p3Migration = path.resolve(
      process.cwd(),
      'supabase',
      'migrations',
      '20261203030000_p3_midweek_audit_matrix_s140_chairman_controls.sql'
    );
    const p3SqlContent = fs.readFileSync(p3Migration, 'utf-8');
    for (const re of forbiddenTerms) {
      assert.equal(re.test(p3SqlContent), false, `Termo externo proibido na migration Fase 3: ${re}`);
    }
  });

  it('Fase 3: DAVs de Matriz de Auditoria, Folha Presidente/S-140 e Redesignação respeitam capabilities e confirmação humana', async () => {
    const calls: string[] = [];
    const mockDeps: LifecycleDataSource = {
      async getWeekBoard() {
        return { weekId: '2026-11-30', scope: 'congregation', total: 0, counts: {}, rows: [] };
      },
      async explainPart() {
        throw new Error('unused');
      },
      async recordExplanation() {
        throw new Error('unused');
      },
      async getRotationAuditMatrix(params) {
        calls.push(`matrix:${params.monthsBack}`);
        return {
          monthsBack: params.monthsBack ?? 12,
          cutoffDate: '2025-12-03',
          buckets: ['Presidente', 'Leitura da Bíblia'],
          rows: [],
        };
      },
      async getWeekProgramSheet(params) {
        calls.push(`sheet:${params.weekId}`);
        return {
          weekId: params.weekId ?? '2026-11-30',
          weekDisplay: '30/11/2026',
          congregation: { name: 'Congregação Teste', schoolSize: 1 },
          events: [],
          parts: [],
        };
      },
      async reassignMidweekPart(input) {
        calls.push(`reassign:${input.partId}:${input.newPublisherId}`);
        return {
          partId: input.partId,
          weekId: '2026-11-30',
          previousPublisherName: 'Antigo',
          newPublisherId: input.newPublisherId,
          newPublisherName: 'Novo',
          isSubstitution: true,
          status: 'DESIGNADA',
        };
      },
      async setReassignmentFlag(input) {
        calls.push(`flag:${input.partId}:${input.needsReassignment}`);
        return {
          partId: input.partId,
          needsReassignment: input.needsReassignment,
          reassignmentReason: input.reason ?? null,
        };
      },
    };

    const viewerOnly: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-view',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.desktop_suite', 'schedules.view']),
    };

    const srvm: ActionActorContext = {
      isAdmin: false,
      actorPublisherId: 'pub-srvm',
      actorCongregationId: 'cong-1',
      capabilities: new Set<CanonicalCapabilityKey>([
        'governance.ui.desktop_suite',
        'schedules.view',
        'schedules.midweek.manage',
      ]),
    };

    const okMatrix = await runMidweekGetRotationAuditMatrix({ monthsBack: 6 }, viewerOnly, { shell: 'desktop_suite' }, mockDeps);
    assert.equal(okMatrix.ok, true);
    assert.equal(okMatrix.data?.monthsBack, 6);

    const okSheet = await runMidweekGetProgramSheet({ weekId: '2026-11-30' }, viewerOnly, { shell: 'desktop_suite' }, mockDeps);
    assert.equal(okSheet.ok, true);

    // Viewer não pode redesignar nem sinalizar substituição
    const deniedReassign = await runMidweekReassignPart(
      { partId: 'part-1', newPublisherId: 'pub-2' },
      viewerOnly,
      { shell: 'desktop_suite', confirmed: true },
      mockDeps
    );
    assert.equal(deniedReassign.ok, false);
    assert.equal(deniedReassign.deniedAtLevel, 'capability');

    // SRVM exige confirmação humana
    const unconfirmed = await runMidweekReassignPart(
      { partId: 'part-1', newPublisherId: 'pub-2' },
      srvm,
      { shell: 'desktop_suite', confirmed: false },
      mockDeps
    );
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.deniedAtLevel, 'confirmation');

    const okReassign = await runMidweekReassignPart(
      { partId: 'part-1', newPublisherId: 'pub-2', reason: 'Viagem' },
      srvm,
      { shell: 'desktop_suite', confirmed: true },
      mockDeps
    );
    assert.equal(okReassign.ok, true);

    const okFlag = await runMidweekSetReassignmentFlag(
      { partId: 'part-1', needsReassignment: true, reason: 'Ausência informada' },
      srvm,
      { shell: 'desktop_suite', confirmed: true },
      mockDeps
    );
    assert.equal(okFlag.ok, true);

    assert.deepEqual(calls, ['matrix:6', 'sheet:2026-11-30', 'reassign:part-1:pub-2', 'flag:part-1:true']);
  });
});
