import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ACTIONS_DIR = path.resolve(process.cwd(), 'src', 'core', 'actions');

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

describe('Fronteira Arquitetural de src/core/actions (Desacoplamento Máximo V-2 / V-6 / V-7)', () => {
    it('nunca importa componentes da UI 1, UI 2 nem serviços do motor legado M-0…M-12', () => {
        const files = collectTsFiles(ACTIONS_DIR);
        assert.ok(files.length >= 5, 'Esperado pelo menos 5 módulos em src/core/actions/');

        const forbiddenImports = [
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
            for (const pattern of forbiddenImports) {
                assert.equal(
                    pattern.test(content),
                    false,
                    `Violação de fronteira em ${path.basename(file)}: import proibido ${pattern}`
                );
            }
        }
    });

    it('mantém vocabulário 100% neutro sem qualquer referência a sistemas externos proprietários', () => {
        const files = collectTsFiles(ACTIONS_DIR);
        const migrationFile = path.resolve(
            process.cwd(),
            'supabase',
            'migrations',
            '20261129120000_o0_atomic_actions_and_ui_gates.sql'
        );
        const targets = [...files, migrationFile];
        const forbiddenTerms = [
            new RegExp('hour' + 'glass', 'i'),
            new RegExp('hg' + '-sync', 'i'),
            new RegExp('hg' + '_id', 'i'),
        ];

        for (const file of targets) {
            const content = fs.readFileSync(file, 'utf-8');
            for (const term of forbiddenTerms) {
                assert.equal(
                    term.test(content),
                    false,
                    `Termo externo proibido encontrado em ${path.basename(file)}: ${term}`
                );
            }
        }
    });
});
