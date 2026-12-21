import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  filterPickerOptions,
  formatIsoDateBr,
  normalizeSearchText,
  type MobilePickerOption,
} from './MobileEntityPickers';

describe('Onda U4.1 — UI 3 Mobile: 0 inputs de ID técnico e busca humana', () => {
  it('ActionRunnerSheet.tsx não solicita ID numérico, UUID nem jargão técnico ao usuário leigo', () => {
    const filePath = resolve(process.cwd(), 'src/features/mobile/ui/ActionRunnerSheet.tsx');
    const source = readFileSync(filePath, 'utf8');

    const forbiddenUiPatterns = [
      /<label>\s*ID do /i,
      /<label>\s*ID da /i,
      /<label>\s*IDs dos /i,
      /<label>\s*UUID do /i,
      /placeholder="UUID /i,
      /placeholder="Ex\.: 23"/i,
      /placeholder="Ex\.: 12, 34"/i,
      /placeholder="Cole o token do link S-89"/i,
      /Confirmar execução determinística da micro-função/i,
    ];

    for (const pattern of forbiddenUiPatterns) {
      assert.equal(
        pattern.test(source),
        false,
        `Padrão técnico proibido encontrado em ActionRunnerSheet.tsx: ${pattern}`
      );
    }
  });

  it('filterPickerOptions busca por nome e subtitulo com acento-insensibilidade e multiplos termos', () => {
    const options: MobilePickerOption[] = [
      { id: '1', label: 'Eliezer Rosa', subtitle: 'Ancião · Grupo 1' },
      { id: '2', label: 'João Marcos', subtitle: 'Servo Ministerial · Grupo 3' },
      { id: '3', label: 'Vitoria Emanuelle', subtitle: 'Publicadora · Grupo 2' },
    ];

    assert.equal(normalizeSearchText('  Ancião  '), 'anciao');

    const byAccent = filterPickerOptions(options, 'joao grupo 3');
    assert.equal(byAccent.length, 1);
    assert.equal(byAccent[0].id, '2');

    const byRole = filterPickerOptions(options, 'anciao');
    assert.equal(byRole.length, 1);
    assert.equal(byRole[0].id, '1');

    const all = filterPickerOptions(options, '');
    assert.equal(all.length, 3);
  });

  it('formatIsoDateBr converte YYYY-MM-DD para DD/MM/YYYY preservando entradas nao ISO', () => {
    assert.equal(formatIsoDateBr('2027-01-06'), '06/01/2027');
    assert.equal(formatIsoDateBr('2026-12-21T10:00:00Z'), '21/12/2026');
    assert.equal(formatIsoDateBr('Semana especial'), 'Semana especial');
  });
});
