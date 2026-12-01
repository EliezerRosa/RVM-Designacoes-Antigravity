import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  buildMessageDedupeKey,
  computeDeterministicRatio,
  evaluateKillSwitch,
  isLayerAllowedUnderKillSwitch,
  validateTemplateButtons,
} from '../index';

describe('Onda 4 (M5) — Mensageria Unificada & FinOps IA', () => {
  it('aplica kill-switch progressivo (80% desliga L3/L4; 100% mantém L0/L1/L5 — RVM nunca para)', () => {
    const normal = evaluateKillSwitch(1.2, { monthlyBudgetUsd: 3.0 });
    assert.equal(normal.killSwitchLevel, 'normal');
    assert.equal(normal.utilizationPct, 40);
    assert.equal(isLayerAllowedUnderKillSwitch('L3_small_llm', normal.killSwitchLevel), true);

    const warn = evaluateKillSwitch(2.4, { monthlyBudgetUsd: 3.0 });
    assert.equal(warn.killSwitchLevel, 'degraded_l3_off');
    assert.equal(warn.utilizationPct, 80);
    assert.equal(isLayerAllowedUnderKillSwitch('L3_small_llm', warn.killSwitchLevel), false);
    assert.equal(isLayerAllowedUnderKillSwitch('L2_verifier', warn.killSwitchLevel), true);
    assert.equal(isLayerAllowedUnderKillSwitch('L0_rules', warn.killSwitchLevel), true);

    const hard = evaluateKillSwitch(3.0, { monthlyBudgetUsd: 3.0 });
    assert.equal(hard.killSwitchLevel, 'strict_l0_l1_only');
    assert.equal(isLayerAllowedUnderKillSwitch('L2_verifier', hard.killSwitchLevel), false);
    assert.equal(isLayerAllowedUnderKillSwitch('L0_rules', hard.killSwitchLevel), true);
    assert.equal(isLayerAllowedUnderKillSwitch('L1_cache', hard.killSwitchLevel), true);
    assert.equal(isLayerAllowedUnderKillSwitch('L5_human', hard.killSwitchLevel), true);
  });

  it('invariante I-M1: dedupe_key agrupa envios na mesma janela de 10 minutos e separa janelas distintas', () => {
    const t0 = Date.parse('2026-11-30T10:01:00Z');
    const tSameWindow = Date.parse('2026-11-30T10:09:50Z');
    const tNextWindow = Date.parse('2026-11-30T10:11:00Z');

    const k1 = buildMessageDedupeKey('RESUMO_PROXIMAS', 'pub-1', t0, 10);
    const k2 = buildMessageDedupeKey('RESUMO_PROXIMAS', 'pub-1', tSameWindow, 10);
    const k3 = buildMessageDedupeKey('RESUMO_PROXIMAS', 'pub-1', tNextWindow, 10);

    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
  });

  it('valida limite de no máximo 3 botões nativos e calcula taxa determinística L0+L1', () => {
    assert.equal(
      validateTemplateButtons([
        { id: 'A', label: 'Confirmar' },
        { id: 'B', label: 'Recusar' },
        { id: 'C', label: 'Ajuda' },
      ]).valid,
      true
    );
    assert.equal(
      validateTemplateButtons([
        { id: 'A', label: '1' },
        { id: 'B', label: '2' },
        { id: 'C', label: '3' },
        { id: 'D', label: '4' },
      ]).valid,
      false
    );

    assert.equal(computeDeterministicRatio(0, 0), 100.0);
    assert.equal(computeDeterministicRatio(100, 92), 92.0);
  });

  it('mantém fronteira arquitetural isolada e vocabulário 100% neutro', () => {
    const dir = path.resolve(process.cwd(), 'src', 'core', 'messaging');
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => path.join(dir, f));

    const forbiddenImports = [/components\//, /features\//, /eligibilityService/, /zapiOrchestrator/];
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
  });
});
