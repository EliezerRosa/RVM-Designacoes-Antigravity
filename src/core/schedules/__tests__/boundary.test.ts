import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SCHED_DIR = path.resolve(process.cwd(), 'src', 'core', 'schedules');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Fronteira Arquitetural de src/core/schedules (Onda 2 · M6)', () => {
  it('nunca importa componentes de UI nem serviços do motor legado M-0…M-12', () => {
    const files = collectTsFiles(SCHED_DIR);
    assert.ok(files.length >= 5, 'Esperado módulos completos em src/core/schedules/');

    const forbidden = [
      /components\//,
      /features\//,
      /eligibilityService/,
      /unifiedRotationService/,
      /workbookAssignmentService/,
      /agentActionService/,
      /zapiOrchestrator/,
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const rx of forbidden) {
        assert.equal(
          rx.test(content),
          false,
          `Violação de fronteira em ${path.basename(file)}: ${rx}`
        );
      }
    }
  });

  it('mantém vocabulário 100% neutro no código e na migration Onda 2', () => {
    const files = collectTsFiles(SCHED_DIR);
    const mig = path.resolve(
      process.cwd(),
      'supabase',
      'migrations',
      '20261130030000_o2_support_weekend_pw_calendar.sql'
    );
    const targets = [...files, mig].filter((f) => fs.existsSync(f));
    const forbidden = [
      new RegExp('hour' + 'glass', 'i'),
      new RegExp('hg' + '-sync', 'i'),
      new RegExp('hg' + '_id', 'i'),
    ];

    for (const file of targets) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const rx of forbidden) {
        assert.equal(
          rx.test(content),
          false,
          `Termo externo proibido encontrado em ${path.basename(file)}`
        );
      }
    }
  });
});
