import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function collectFiles(dir: string, exts: string[]): string[] {
    if (!fs.existsSync(dir)) return [];
    let out: string[] = [];
    for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
            out = out.concat(collectFiles(full, exts));
        } else if (exts.some((e) => entry.endsWith(e))) {
            out.push(full);
        }
    }
    return out;
}

test('Boundary Isolation: src/core/directory não importa componentes de UI nem o motor legado M-0…M-12', () => {
    const dirRoot = path.resolve(process.cwd(), 'src', 'core', 'directory');
    const files = collectFiles(dirRoot, ['.ts', '.tsx']).filter((f) => !f.includes('__tests__'));

    assert.ok(files.length >= 4, 'Esperados ao menos 4 módulos em src/core/directory/');

    const violations: string[] = [];
    const forbiddenImport =
        /from\s+['"][^'"]*(components\/|App['"]|eligibilityService|unifiedRotationService|features\/conversa)/i;

    for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        if (forbiddenImport.test(content)) {
            violations.push(path.relative(process.cwd(), file));
        }
    }

    assert.deepEqual(violations, [], `Acoplamento indevido detectado em src/core/directory/: ${violations.join(', ')}`);
});

test('Neutralidade V-2: src/core/directory e migrations M0-M2 não contêm dialeto de sistemas externos', () => {
    const dirRoot = path.resolve(process.cwd(), 'src', 'core', 'directory');
    const migDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const files = [
        ...collectFiles(dirRoot, ['.ts', '.tsx']),
        ...['20261129010000_m0_congregations_groups_identities.sql',
            '20261129020000_m1_privileges_roles_catalog.sql',
            '20261129030000_m2_capabilities_and_projection.sql']
            .map((f) => path.join(migDir, f))
            .filter((f) => fs.existsSync(f)),
    ];

    const forbiddenTerm = new RegExp(['hour' + 'glass', 'hg' + '-sync', 'hg' + '_id'].join('|'), 'i');
    const leaks: string[] = [];
    for (const file of files) {
        if (file.endsWith('boundary.test.ts')) continue;
        const content = fs.readFileSync(file, 'utf8');
        if (forbiddenTerm.test(content)) {
            leaks.push(path.relative(process.cwd(), file));
        }
    }

    assert.deepEqual(leaks, [], `Termos de sistema externo encontrados no núcleo neutro: ${leaks.join(', ')}`);
});
