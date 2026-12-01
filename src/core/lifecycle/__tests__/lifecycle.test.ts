import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ASSIGNMENT_STATE_DISPLAY,
  buildExplanationFactors,
  deriveAssignmentState,
  getStateDisplayMeta,
  summarizeWeekBoardCounts,
  type AssignmentDerivedState,
} from '../index';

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
  });
});
