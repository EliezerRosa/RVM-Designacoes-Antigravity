import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const MOBILE_DIR = path.resolve(process.cwd(), 'src', 'features', 'mobile');

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (entry.isFile() && /\.(tsx?|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Fronteira Arquitetural & LGPD da UI 3 (src/features/mobile/)', () => {
  it('não importa motor legado M-0…M-12 nem componentes operacionais da UI 1', () => {
    const files = collectSourceFiles(MOBILE_DIR);
    assert.ok(files.length >= 8, 'Esperado módulos completos em src/features/mobile/');

    const forbidden = [
      /eligibilityService/,
      /unifiedRotationService/,
      /workbookAssignmentService/,
      /agentActionService/,
      /WorkbookManager/,
      /AdminDashboard/,
      /MonthlyReportTab/,
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const rx of forbidden) {
        assert.equal(
          rx.test(content),
          false,
          `Acoplamento proibido em ${path.basename(file)}: ${rx}`
        );
      }
    }
  });

  it('mantém vocabulário neutro (zero termos externos) e zero dados pessoais de referência', () => {
    const files = collectSourceFiles(MOBILE_DIR);
    const forbidden = [
      new RegExp('hour' + 'glass', 'i'),
      new RegExp('hg' + '-sync', 'i'),
      new RegExp('hg' + '_id', 'i'),
      /Edimilson|Yasmin|Kleber/i,
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const rx of forbidden) {
        assert.equal(
          rx.test(content),
          false,
          `Conteúdo não permitido encontrado em ${path.basename(file)}`
        );
      }
    }
  });
});
