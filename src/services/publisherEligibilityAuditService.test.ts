import test from 'node:test';
import assert from 'node:assert/strict';
import { isRecoverablePrivilegeOrRemovalReason } from './publisherEligibilityAuditService';

test('isRecoverablePrivilegeOrRemovalReason: reconhece motivos de privilégio/status (padrão e legado) e remoção', () => {
    assert.equal(
        isRecoverablePrivilegeOrRemovalReason('Ajuste de privilégio/status: Sem privilégio de Leitura da Bíblia (Alterado por Israel Vieira em 07/12/2026 21:58)'),
        true
    );
    assert.equal(
        isRecoverablePrivilegeOrRemovalReason('Privilégio de Leitor do EBC removido no cadastro (Alterado por Israel Vieira em 09/11/2026 22:04)'),
        true
    );
    assert.equal(
        isRecoverablePrivilegeOrRemovalReason('Publicador inativado/excluído do cadastro (Alterado por Marcos em 06/12/2026 20:06)'),
        true
    );
    assert.equal(
        isRecoverablePrivilegeOrRemovalReason('Publicador excluído do cadastro'),
        true
    );
});

test('isRecoverablePrivilegeOrRemovalReason: NUNCA limpa recusas, indisponibilidades ou decisões de troca já registradas', () => {
    assert.equal(isRecoverablePrivilegeOrRemovalReason('Recusado via WhatsApp'), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason('refused_via_portal'), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason('Indisponível na data da reunião'), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason('Ausência informada no cadastro'), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason('Substituição autorizada por Marcos em 10/12/2026 09:00'), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason('Mantido esta vez por Edmardo em 10/12/2026 09:00'), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason(null), false);
    assert.equal(isRecoverablePrivilegeOrRemovalReason(''), false);
});
