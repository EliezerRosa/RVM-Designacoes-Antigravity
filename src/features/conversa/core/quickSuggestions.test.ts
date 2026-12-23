import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildContextualQuickSuggestions,
  formatAssistantTechMetaLabel,
} from './quickSuggestions';

describe('Onda U4.2 — UI 2 Conversa: atalhos contextuais por perfil e toggle Admin técnico', () => {
  it('retorna sempre exatamente 4 atalhos humanos adaptados ao perfil', () => {
    const pubChips = buildContextualQuickSuggestions({ isAdmin: false, capabilities: [] });
    assert.equal(pubChips.length, 4);
    assert.deepEqual(
      pubChips.map((c) => c.id),
      ['my-assignments', 'week-s140', 'my-pending', 'announcements']
    );

    const srvmChips = buildContextualQuickSuggestions({
      isAdmin: false,
      capabilities: ['schedules.midweek.manage'],
    });
    assert.equal(srvmChips.length, 4);
    assert.equal(srvmChips[0].id, 'vacant-parts');
    assert.ok(srvmChips.some((c) => c.id === 'rotation-rules'));

    const secChips = buildContextualQuickSuggestions({
      isAdmin: false,
      capabilities: ['reports.field_service.enter'],
    });
    assert.equal(secChips.length, 4);
    assert.equal(secChips[0].id, 'missing-reports');
    assert.ok(secChips.some((c) => c.id === 's88-summary'));

    const ccaChips = buildContextualQuickSuggestions({
      isAdmin: false,
      capabilities: ['congregation.admin'],
    });
    assert.equal(ccaChips.length, 4);
    assert.equal(ccaChips[0].id, 'vacant-parts');
    assert.equal(ccaChips[1].id, 'missing-reports');

    const adminChips = buildContextualQuickSuggestions({ isAdmin: true, capabilities: [] });
    assert.equal(adminChips.length, 4);
    assert.deepEqual(
      adminChips.map((c) => c.id),
      ['vacant-parts', 'missing-reports', 'week-s140', 'my-assignments']
    );
  });

  it('formata metadados técnicos compactos e ignora objetos vazios', () => {
    assert.equal(formatAssistantTechMetaLabel(null), null);
    assert.equal(formatAssistantTechMetaLabel({}), null);
    assert.equal(
      formatAssistantTechMetaLabel({
        layer: 'l0-grammar',
        intentId: 'query-my-assignments',
        confidence: 0.96,
        actionType: 'QUERY_PUBLISHER_ASSIGNMENTS',
      }),
      'L0 · query-my-assignments · 96% · QUERY_PUBLISHER_ASSIGNMENTS'
    );
  });

  it('ConversaShell mantém toggle técnico bloqueado a Admin e desligado por padrão', () => {
    const shellSource = readFileSync(
      resolve(process.cwd(), 'src/features/conversa/ui/ConversaShell.tsx'),
      'utf8'
    );
    assert.match(shellSource, /useState\(false\)/);
    assert.match(shellSource, /\{isAdmin && \(/);
    assert.match(shellSource, /isAdmin && showTechMeta && msg\.sender === 'assistant'/);
  });
});
