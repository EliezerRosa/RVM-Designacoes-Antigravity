import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SEC_DIR = path.resolve(process.cwd(), 'src', 'core', 'secretariat');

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

describe('Fronteira Arquitetural de src/core/secretariat (Desacoplamento Máximo V-2 / V-6 / V-7)', () => {
    it('nunca importa componentes de UI nem serviços do motor legado M-0…M-12', () => {
        const files = collectTsFiles(SEC_DIR);
        assert.ok(files.length >= 4, 'Esperado pelo menos 4 módulos em src/core/secretariat/');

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

    it('mantém vocabulário 100% neutro no núcleo e nas migrations da Onda 1 (1A + 1B)', () => {
        const files = collectTsFiles(SEC_DIR);
        const mig1a = path.resolve(
            process.cwd(),
            'supabase',
            'migrations',
            '20261130010000_o1a_finops_audit_triggers_and_retention.sql'
        );
        const mig1b = path.resolve(
            process.cwd(),
            'supabase',
            'migrations',
            '20261130020000_o1b_secretariat_m4_and_bloco1.sql'
        );
        const targets = [...files, mig1a, mig1b].filter((f) => fs.existsSync(f));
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
                    `Termo externo proibido encontrado em ${path.basename(file)}`
                );
            }
        }
    });
});
