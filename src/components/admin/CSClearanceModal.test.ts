import test from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveCsClearanceTokenForMember,
    resolveSharedCsToken,
    type PublisherFormTokenRow,
} from './CSClearanceModal';

const sampleTokens: PublisherFormTokenRow[] = [
    { token: 'tok-sec-17', publisher_id: '17', bound_email: 'sec@example.com', label: 'Secretário' },
    { token: 'tok-cca-21', publisher_id: '21', bound_email: 'cca@example.com', label: 'CCA' },
    { token: 'tok-srvm-23', publisher_id: '23', bound_email: null, label: 'SRVM (first-access)' },
];

test('resolveCsClearanceTokenForMember retorna estritamente o token do publisher_id do membro (Fase 9)', () => {
    assert.equal(resolveCsClearanceTokenForMember(sampleTokens, '17'), 'tok-sec-17');
    assert.equal(resolveCsClearanceTokenForMember(sampleTokens, '21'), 'tok-cca-21');
    assert.equal(resolveCsClearanceTokenForMember(sampleTokens, '23'), 'tok-srvm-23');
    // Membro sem token próprio nunca recebe token de outro membro (evita email_mismatch)
    assert.equal(resolveCsClearanceTokenForMember(sampleTokens, '22'), null);
});

test('resolveSharedCsToken retorna null quando todos os tokens são nominais (Fase 9)', () => {
    assert.equal(resolveSharedCsToken(sampleTokens), null);

    const withShared: PublisherFormTokenRow[] = [
        ...sampleTokens,
        { token: 'tok-coletivo', publisher_id: null, bound_email: null, label: 'Coletivo' },
    ];
    assert.equal(resolveSharedCsToken(withShared), 'tok-coletivo');
});
