import test from 'node:test';
import assert from 'node:assert/strict';
import {
    canAutoRecoverConflict,
    hasEligibilityAffectingPublisherDiff,
    isRecoverablePrivilegeOrRemovalReason,
} from './publisherEligibilityAuditService';
import { resolveReassignmentMeta } from '../utils/reassignmentReasonMeta';
import type { Publisher, WorkbookPart } from '../types';

test('canAutoRecoverConflict (Modelo 1): decide por reassignment_kind e reassignment_resolution sem depender de texto', () => {
    // Qualquer redação livre em `reassignment_reason` é ignorada quando `reassignment_kind` + `reassignment_resolution` estão preenchidos
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: 'privilege',
            reassignment_resolution: 'open',
            reassignment_reason: 'Texto arbitrário qualquer',
        }),
        true
    );
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: 'removed',
            reassignment_resolution: 'open',
            reassignment_reason: 'Texto arbitrário qualquer',
        }),
        true
    );
    // Decisão já tomada (não está 'open') → NUNCA limpa automaticamente
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: 'privilege',
            reassignment_resolution: 'auto_swap_approved',
            reassignment_reason: 'Ajuste de privilégio/status: ...',
        }),
        false
    );
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: 'privilege',
            reassignment_resolution: 'manual_decision',
            reassignment_reason: 'Ajuste de privilégio/status: ...',
        }),
        false
    );
    // Outros tipos estruturados (`refusal`, `availability`, `manual_review`) → NUNCA limpam automaticamente
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: 'refusal',
            reassignment_resolution: 'open',
            reassignment_reason: 'Ajuste de privilégio/status: texto enganoso',
        }),
        false
    );
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: 'availability',
            reassignment_resolution: 'open',
            reassignment_reason: 'Privilégio',
        }),
        false
    );
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: false,
            reassignment_kind: 'privilege',
            reassignment_resolution: 'open',
            reassignment_reason: 'Ajuste de privilégio/status: ...',
        }),
        false
    );
    // Fallback legado quando `reassignment_kind` é null
    assert.equal(
        canAutoRecoverConflict({
            needs_reassignment: true,
            reassignment_kind: null,
            reassignment_resolution: null,
            reassignment_reason: 'Privilégio de Leitor do EBC removido no cadastro',
        }),
        true
    );
});

test('resolveReassignmentMeta (Modelo 1): prioriza reassignmentKind estruturado sobre parsing textual', () => {
    const basePart = {
        id: 'part-m1',
        weekId: '2026-12-28',
        weekDisplay: '28/12 - 03/01',
        date: '2026-12-28',
        section: 'Nossa Vida Cristã',
        tipoParte: 'Leitor EBC',
        modalidade: 'Leitura',
        tituloParte: 'Leitor do EBC',
        seq: 12,
        funcao: 'Titular',
        status: 'PROPOSTA',
        createdAt: '2026-12-10T10:00:00Z',
        needsReassignment: true,
        reassignmentReason: 'Observação sem palavras-chave',
        reassignmentKind: 'privilege',
        reassignmentResolution: 'open',
    } as WorkbookPart;

    const metaPriv = resolveReassignmentMeta(basePart);
    assert.equal(metaPriv.category, 'privilege');
    assert.equal(metaPriv.chipLabel, '⚠️ Privilégio');

    const metaRefusal = resolveReassignmentMeta({ ...basePart, reassignmentKind: 'refusal' });
    assert.equal(metaRefusal.category, 'refusal');
    assert.equal(metaRefusal.chipLabel, '⚠️ Recusada');
});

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

test('hasEligibilityAffectingPublisherDiff (M-14): detecta alterações em canPairWithNonParent, parentIds e ageGroup', () => {
    const base = {
        id: 'pub-minor-1',
        name: 'Sofia Ficticia',
        gender: 'sister',
        condition: 'Publicador',
        isServing: true,
        isBaptized: false,
        isHelperOnly: false,
        isNotQualified: false,
        requestedNoParticipation: false,
        isIndefinitelyPaused: false,
        ageGroup: 'Jovem',
        canPairWithNonParent: true,
        parentIds: ['p-mom', 'p-dad'],
        privileges: {
            canGiveTalks: false,
            canConductCBS: false,
            canReadCBS: false,
            canPray: false,
            canPreside: false,
            canGiveStudentTalks: false,
        },
        privilegesBySection: {
            canParticipateInTreasures: false,
            canParticipateInMinistry: true,
            canParticipateInLife: false,
        },
        canonicalProfile: { extendedPrivileges: [] },
    } as unknown as Publisher;

    // Mesmos valores (inclusive parentIds apenas reordenados) → false
    assert.equal(
        hasEligibilityAffectingPublisherDiff(base, { ...base, parentIds: ['p-dad', 'p-mom'] }),
        false
    );

    // Alteração em canPairWithNonParent → true
    assert.equal(
        hasEligibilityAffectingPublisherDiff(base, { ...base, canPairWithNonParent: false }),
        true
    );

    // Alteração em parentIds → true
    assert.equal(
        hasEligibilityAffectingPublisherDiff(base, { ...base, parentIds: ['p-mom'] }),
        true
    );

    // Alteração em ageGroup → true
    assert.equal(
        hasEligibilityAffectingPublisherDiff(base, { ...base, ageGroup: 'Adulto' }),
        true
    );
});
