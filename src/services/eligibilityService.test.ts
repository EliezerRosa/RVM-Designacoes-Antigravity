import test from 'node:test';
import assert from 'node:assert/strict';
import type { HistoryRecord, Publisher } from '../types';
import { EnumModalidade, EnumFuncao, EnumSecao } from '../types';
import { checkEligibility, canDisplayPresidePrivilege, confirmPresidePrivilegeChange, ELIGIBILITY_RULES_VERSION, isFsmNextAsHelperOncePending } from './eligibilityService';
import { RULES_TEXT_VERSION } from './contextBuilder';

const elder: Publisher = {
    id: 'e1', name: 'Ancião Teste', gender: 'brother', condition: 'Ancião', funcao: null, phone: '',
    isBaptized: true, isServing: true, ageGroup: 'Adulto', parentIds: [], isHelperOnly: false, canPairWithNonParent: true,
    privileges: { canGiveTalks: true, canGiveStudentTalks: true, canConductCBS: true, canReadCBS: true, canPray: true, canPreside: true },
    privilegesBySection: { canParticipateInTreasures: true, canParticipateInMinistry: true, canParticipateInLife: true },
    availability: { mode: 'always', exceptionDates: [], availableDates: [] }, aliases: [],
};

const brother: Publisher = {
    ...elder, id: 'b1', name: 'Irmão Teste', condition: 'Publicador',
    privileges: { canGiveTalks: false, canGiveStudentTalks: true, canConductCBS: false, canReadCBS: true, canPray: true, canPreside: false },
};

test('texto com "irmã" NÃO restringe gênero em modalidade exclusiva de irmãos (Discurso Tesouros)', () => {
    const result = checkEligibility(elder, EnumModalidade.DISCURSO_ENSINO, EnumFuncao.TITULAR, {
        secao: EnumSecao.TESOUROS,
        partTitle: 'Discurso Tesouros',
        partDescription: 'Como uma irmã pode fortalecer a fé da família',
    });
    assert.equal(result.eligible, true, result.reason);
});

test('texto com "irmã" CONTINUA restringindo gênero em demonstração (modalidade mista)', () => {
    const result = checkEligibility(brother, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: 'Iniciando Conversas',
        partDescription: 'Demonstração: uma irmã conversa com a vizinha',
    });
    assert.equal(result.eligible, false);
    assert.match(result.reason || '', /exige irmã/);
});

// ===== TESTES DA BLINDAGEM BIDIRECIONAL (Titular ↔ Ajudante) =====

const sister: Publisher = {
    ...brother,
    id: 's1',
    name: 'Irmã Teste',
    gender: 'sister',
    condition: 'Publicador',
    privileges: { canGiveTalks: false, canGiveStudentTalks: false, canConductCBS: false, canReadCBS: false, canPray: false, canPreside: false },
};

const wifeSister: Publisher = {
    ...sister,
    id: 's_wife',
    name: 'Irmã Esposa',
    spouseId: 'b1',
};

const daughterSister: Publisher = {
    ...sister,
    id: 's_daughter',
    name: 'Filha Irmã',
    parentIds: ['b1'],
};

const motherSister: Publisher = {
    ...sister,
    id: 's_mother',
    name: 'Mãe Irmã',
};

const sonBrother: Publisher = {
    ...brother,
    id: 'b_son',
    name: 'Filho Irmão',
    parentIds: ['s_mother'],
};

test('BLINDAGEM BIDIRECIONAL: Titular varão NÃO pode ser titular se ajudante já designada for irmã sem parentesco', () => {
    const result = checkEligibility(brother, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'sister',
        assistantPublisherId: sister.id,
    });
    assert.equal(result.eligible, false);
    assert.match(result.reason || '', /Irmão não pode ser titular com ajudante irmã/);
});

test('BLINDAGEM BIDIRECIONAL: Titular irmã NÃO pode ser titular se ajudante já designado for varão sem parentesco', () => {
    const result = checkEligibility(sister, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'brother',
        assistantPublisherId: brother.id,
    });
    assert.equal(result.eligible, false);
    assert.match(result.reason || '', /Irmã não pode ser titular com ajudante irmão/);
});

test('BLINDAGEM BIDIRECIONAL: Titular varão PODE ser titular se ajudante já designado for varão', () => {
    const result = checkEligibility(brother, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'brother',
        assistantPublisherId: 'b2',
    });
    assert.equal(result.eligible, true);
});

test('BLINDAGEM BIDIRECIONAL: Titular irmã PODE ser titular se ajudante já designada for irmã', () => {
    const result = checkEligibility(sister, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'sister',
        assistantPublisherId: 's2',
    });
    assert.equal(result.eligible, true);
});

test('BLINDAGEM BIDIRECIONAL (Bypass Cônjuge): Titular varão PODE ser titular com esposa como ajudante', () => {
    const brotherWithSpouse = { ...brother, spouseId: 's_wife' };
    const result = checkEligibility(brotherWithSpouse, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'sister',
        assistantPublisherId: wifeSister.id,
        assistantSpouseId: 'b1',
    });
    assert.equal(result.eligible, true);
});

test('BLINDAGEM BIDIRECIONAL (Bypass Pai/Filho): Titular pai (varão) PODE ser titular com filha como ajudante', () => {
    const result = checkEligibility(brother, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'sister',
        assistantPublisherId: daughterSister.id,
        assistantParentIds: ['b1'],
    });
    assert.equal(result.eligible, true);
});

test('BLINDAGEM BIDIRECIONAL (Bypass Filho/Mãe): Titular filho (varão) PODE ser titular com mãe como ajudante', () => {
    const result = checkEligibility(sonBrother, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: 'sister',
        assistantPublisherId: motherSister.id,
        assistantChildIds: ['b_son'],
    });
    assert.equal(result.eligible, true);
});

test('BLINDAGEM BIDIRECIONAL: buildEligibilityContext extrai assistantGender e metadados quando titular avaliado', async () => {
    const { buildEligibilityContext } = await import('./eligibilityService');
    const titularPart: any = {
        id: 'p-tit',
        weekId: '2026-10-26',
        seq: 5,
        tipoParte: 'Demonstração',
        modalidade: 'Demonstração',
        tituloParte: '4. Iniciando conversas',
        funcao: 'Titular',
        date: '2026-10-29',
        section: 'Faça Seu Melhor',
    };

    const ajudantePart: any = {
        id: 'p-ajud',
        weekId: '2026-10-26',
        seq: 5,
        tipoParte: 'Demonstração',
        modalidade: 'Demonstração',
        tituloParte: '4. Iniciando conversas - Ajudante',
        funcao: 'Ajudante',
        date: '2026-10-29',
        section: 'Faça Seu Melhor',
        resolvedPublisherName: 'Irmã Esposa',
        resolvedPublisherId: 's_wife',
    };

    const ctx = buildEligibilityContext(titularPart, [titularPart, ajudantePart], [brother, wifeSister]);
    assert.equal(ctx.assistantGender, 'sister');
    assert.equal(ctx.assistantPublisherId, 's_wife');
    assert.equal(ctx.assistantSpouseId, 'b1');
});

test('BLINDAGEM BIDIRECIONAL (Sentido Ajudante): Ajudante irmã com titular irmão sem parentesco é BLOQUEADA', () => {
    const result = checkEligibility(sister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: 'brother',
        titularPublisherId: brother.id,
    });
    assert.equal(result.eligible, false);
    assert.match(result.reason || '', /Irmã não pode ser ajudante de irmão/);
});

test('BLINDAGEM BIDIRECIONAL (Sentido Ajudante com Bypass Cônjuge): Ajudante irmã esposa de titular irmão é PERMITIDA', () => {
    const result = checkEligibility(wifeSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: 'brother',
        titularPublisherId: 'b1',
    });
    assert.equal(result.eligible, true);
});

test('BLINDAGEM BIDIRECIONAL (Sentido Ajudante com Bypass Pai/Filho): Ajudante filha de titular pai é PERMITIDA', () => {
    const result = checkEligibility(daughterSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: 'brother',
        titularPublisherId: 'b1',
    });
    assert.equal(result.eligible, true);
});

// ===== TESTES DA GOVERNANÇA DA FLAG "PRESIDIR" =====

test('canDisplayPresidePrivilege: visível apenas para Ancião e Servo Ministerial', () => {
    assert.equal(canDisplayPresidePrivilege('Ancião'), true);
    assert.equal(canDisplayPresidePrivilege('Anciao'), true);
    assert.equal(canDisplayPresidePrivilege('ancião'), true);
    assert.equal(canDisplayPresidePrivilege('Servo Ministerial'), true);
    assert.equal(canDisplayPresidePrivilege('servo ministerial'), true);
    assert.equal(canDisplayPresidePrivilege('Publicador'), false);
    assert.equal(canDisplayPresidePrivilege('Publicadora'), false);
    assert.equal(canDisplayPresidePrivilege('Pioneiro Regular'), false);
    assert.equal(canDisplayPresidePrivilege(null), false);
    assert.equal(canDisplayPresidePrivilege(undefined), false);
});

test('checkEligibility para Presidência: rejeita publicador comum mesmo se tiver canPreside=true', () => {
    const roguePub: Publisher = {
        ...brother,
        privileges: { ...brother.privileges, canPreside: true }
    };
    const res = checkEligibility(roguePub, EnumModalidade.PRESIDENCIA, EnumFuncao.TITULAR);
    assert.equal(res.eligible, false);
    assert.match(res.reason || '', /Presidência restrita a Anciãos e Servos Ministeriais/);
});

test('checkEligibility para Presidência: aceita Ancião e SM com canPreside=true', () => {
    const smWithPreside: Publisher = {
        ...brother,
        condition: 'Servo Ministerial',
        privileges: { ...brother.privileges, canPreside: true }
    };
    const resSm = checkEligibility(smWithPreside, EnumModalidade.PRESIDENCIA, EnumFuncao.TITULAR);
    assert.equal(resSm.eligible, true);

    const resElder = checkEligibility(elder, EnumModalidade.PRESIDENCIA, EnumFuncao.TITULAR);
    assert.equal(resElder.eligible, true);
});

test('confirmPresidePrivilegeChange: Ancião exige 1 confirmação simples', () => {
    const calls: string[] = [];
    const mockConfirm = (msg: string) => {
        calls.push(msg);
        return true;
    };
    const res = confirmPresidePrivilegeChange('Irmão Ancião', false, 'Ancião', mockConfirm);
    assert.equal(res, true);
    assert.equal(calls.length, 1);
    assert.match(calls[0], /habilitar o privilégio de Presidir para o irmão "Irmão Ancião" \(Ancião\)/);
});

test('confirmPresidePrivilegeChange: SM ativando exige DUPLA ATENÇÃO (2 etapas obrigatórias)', () => {
    const calls: string[] = [];
    const mockConfirm = (msg: string) => {
        calls.push(msg);
        return true;
    };
    const res = confirmPresidePrivilegeChange('Irmão SM', false, 'Servo Ministerial', mockConfirm);
    assert.equal(res, true);
    assert.equal(calls.length, 2);
    assert.match(calls[0], /Etapa 1 de 2/);
    assert.match(calls[0], /SERVO MINISTERIAL e não Ancião/);
    assert.match(calls[1], /Etapa 2 de 2/);
    assert.match(calls[1], /CONFIRMAÇÃO FINAL DO MOTOR/);
});

test('confirmPresidePrivilegeChange: SM ativando aborta se qualquer etapa for cancelada', () => {
    // Cancela etapa 1
    const res1 = confirmPresidePrivilegeChange('Irmão SM', false, 'Servo Ministerial', () => false);
    assert.equal(res1, false);

    // Aceita etapa 1, cancela etapa 2
    let step = 0;
    const res2 = confirmPresidePrivilegeChange('Irmão SM', false, 'Servo Ministerial', () => {
        step++;
        return step === 1; // true no 1, false no 2
    });
    assert.equal(res2, false);
});

test('ELIGIBILITY_RULES_VERSION permanece sincronizada com RULES_TEXT_VERSION (invariante de motor)', () => {
    assert.match(ELIGIBILITY_RULES_VERSION, /^\d{4}-\d{2}-\d{2}\.\d{2}$/);
    assert.equal(ELIGIBILITY_RULES_VERSION, RULES_TEXT_VERSION);
    assert.equal(ELIGIBILITY_RULES_VERSION, '2026-12-21.01');
});

test('PRIVILÉGIOS GRANULARES (extendedPrivileges): bloqueia SM sem life_talk em Vida Cristã, libera em Joias/EBC e respeita Decisão A2 para Ancião', () => {
    const smErickStyle: Publisher = {
        ...brother,
        id: 'sm-erick',
        name: 'SM Joias e Leitor',
        condition: 'Servo Ministerial',
        privileges: {
            canGiveTalks: true,
            canGiveStudentTalks: true,
            canConductCBS: false,
            canReadCBS: true,
            canPray: true,
            canPreside: false,
            elderCanDoStudentParts: false,
        },
        // Mesmo com flags legados antigos ligados, o perfil granular prevalece
        privilegesBySection: {
            canParticipateInTreasures: false,
            canParticipateInMinistry: true,
            canParticipateInLife: true,
        },
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: [
                'midweek.gems',
                'midweek.cbs_reader',
                'midweek.prayer',
                'midweek.student_init_call',
                'midweek.student_return_visit',
                'midweek.student_bible_study',
                'midweek.student_helper',
                'midweek.student_talk',
            ],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };

    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.DISCURSO_ENSINO, EnumFuncao.TITULAR, {
            secao: EnumSecao.VIDA_CRISTA,
            partTitle: '7. Pense nas consequências',
        }).eligible,
        false
    );
    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.DISCURSO_ENSINO, EnumFuncao.TITULAR, {
            secao: EnumSecao.TESOUROS,
            partTitle: '1. Discurso Tesouros',
        }).eligible,
        false
    );
    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.DISCURSO_ENSINO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Consideração',
        }).eligible,
        false
    );
    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.LEITURA_ESTUDANTE, EnumFuncao.TITULAR, {
            secao: EnumSecao.TESOUROS,
            partTitle: '3. Leitura da Bíblia',
        }).eligible,
        false
    );
    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.DISCURSO_ENSINO, EnumFuncao.TITULAR, {
            secao: EnumSecao.TESOUROS,
            partTitle: '2. Joias espirituais',
        }).eligible,
        true
    );
    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.LEITOR_EBC, EnumFuncao.TITULAR, {
            secao: EnumSecao.VIDA_CRISTA,
            partTitle: 'Leitor do EBC',
        }).eligible,
        true
    );
    assert.equal(
        checkEligibility(smErickStyle, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Iniciando conversas',
        }).eligible,
        true
    );

    const elderWithoutStudent: Publisher = {
        ...elder,
        privileges: { ...elder.privileges, elderCanDoStudentParts: false },
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: [
                'midweek.chairman',
                'midweek.treasures_talk',
                'midweek.gems',
                'midweek.ministry_discussion',
                'midweek.life_talk',
                'midweek.local_needs',
                'midweek.cbs_conductor',
                'midweek.prayer',
            ],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    assert.equal(
        checkEligibility(elderWithoutStudent, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Iniciando conversas',
        }).eligible,
        false
    );
    assert.equal(
        checkEligibility(elderWithoutStudent, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Iniciando conversas - Ajudante',
            titularGender: 'brother',
        }).eligible,
        false
    );

    // S-38-T §6: ancião com matriz granular segue estritamente seus privilégios granulares (flag legado não fura matriz)
    const elderWithLegacyFlagOnly: Publisher = {
        ...elderWithoutStudent,
        privileges: { ...elderWithoutStudent.privileges, elderCanDoStudentParts: true },
    };
    assert.equal(
        checkEligibility(elderWithLegacyFlagOnly, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Iniciando conversas',
        }).eligible,
        false
    );

    const elderWithGranularStudent: Publisher = {
        ...elderWithoutStudent,
        canonicalProfile: {
            ...elderWithoutStudent.canonicalProfile!,
            extendedPrivileges: [
                ...elderWithoutStudent.canonicalProfile!.extendedPrivileges,
                'midweek.student_init_call',
                'midweek.student_helper',
            ],
        },
    };
    assert.equal(
        checkEligibility(elderWithGranularStudent, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Iniciando conversas',
        }).eligible,
        true
    );
    assert.equal(
        checkEligibility(elderWithGranularStudent, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '4. Iniciando conversas - Ajudante',
            titularGender: 'brother',
        }).eligible,
        true
    );
});

test('PRIVILÉGIO MESTRE ORAÇÃO (midweek.prayer): inibe e aprova qualquer tipo de oração (inicial ou final)', () => {
    // Sem midweek.prayer: bloqueado tanto em Oração Inicial quanto Oração Final, mesmo com open_prayer/close_prayer/chairman residuais
    const elderWithoutMasterPrayer: Publisher = {
        ...elder,
        id: 'e-no-prayer',
        name: 'Ancião Sem Oração Mestre',
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: ['midweek.chairman', 'midweek.open_prayer', 'midweek.close_prayer'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const resInitBlocked = checkEligibility(elderWithoutMasterPrayer, EnumModalidade.ORACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.INICIO_REUNIAO,
        partTitle: 'Oração Inicial',
        isOracaoInicial: true,
    });
    assert.equal(resInitBlocked.eligible, false);
    assert.match(resInitBlocked.reason || '', /Não tem privilégio de orar/);

    const resFinalBlocked = checkEligibility(elderWithoutMasterPrayer, EnumModalidade.ORACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.FINAL_REUNIAO,
        partTitle: 'Oração Final',
        isOracaoFinal: true,
    });
    assert.equal(resFinalBlocked.eligible, false);
    assert.match(resFinalBlocked.reason || '', /Não tem privilégio de orar/);

    // Com midweek.prayer (mesmo sem open_prayer/close_prayer): aprova Oração Final para irmão batizado e Oração Inicial para quem preside
    const brotherMasterPrayerOnly: Publisher = {
        ...brother,
        id: 'b-master-prayer',
        name: 'Irmão Com Oração Mestre',
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: ['midweek.prayer'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    assert.equal(
        checkEligibility(brotherMasterPrayerOnly, EnumModalidade.ORACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.FINAL_REUNIAO,
            partTitle: 'Oração Final',
            isOracaoFinal: true,
        }).eligible,
        true
    );
    assert.equal(
        checkEligibility(brotherMasterPrayerOnly, EnumModalidade.ORACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.INICIO_REUNIAO,
            partTitle: 'Oração Inicial',
            isOracaoInicial: true,
        }).eligible,
        false
    );

    const elderMasterPrayerOnly: Publisher = {
        ...elder,
        id: 'e-master-prayer',
        name: 'Ancião Com Oração Mestre',
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: ['midweek.chairman', 'midweek.prayer'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    assert.equal(
        checkEligibility(elderMasterPrayerOnly, EnumModalidade.ORACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.INICIO_REUNIAO,
            partTitle: 'Oração Inicial',
            isOracaoInicial: true,
        }).eligible,
        true
    );
    assert.equal(
        checkEligibility(elderMasterPrayerOnly, EnumModalidade.ORACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.FINAL_REUNIAO,
            partTitle: 'Oração Final',
            isOracaoFinal: true,
        }).eligible,
        true
    );
});

test('S-38-T (8/26) §7, §8, §10 e §11: família de sexo oposto permitida em Iniciando/Explicando (demo) e BLOQUEADA em Cultivando/Fazendo discípulos', () => {
    // §8 Cultivando o interesse: cônjuge e filha de sexo oposto BLOQUEADOS (km 5/97 p. 3)
    const resCultivandoWife = checkEligibility(wifeSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '5. Cultivando o interesse - Ajudante',
        titularGender: 'brother',
        titularPublisherId: 'b1',
    });
    assert.equal(resCultivandoWife.eligible, false);
    assert.match(resCultivandoWife.reason || '', /Cultivando o interesse exige ajudante do mesmo sexo \(S-38 §8\)/);

    const resCultivandoTitular = checkEligibility({ ...brother, spouseId: 's_wife' }, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '5. Cultivando o interesse',
        assistantGender: 'sister',
        assistantPublisherId: wifeSister.id,
        assistantSpouseId: 'b1',
    });
    assert.equal(resCultivandoTitular.eligible, false);
    assert.match(resCultivandoTitular.reason || '', /S-38 §8/);

    // §10 Fazendo discípulos: pai+filha de sexo oposto BLOQUEADO (km 5/97 p. 3)
    const resFazendoDaughter = checkEligibility(daughterSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '6. Fazendo discípulos - Ajudante',
        titularGender: 'brother',
        titularPublisherId: 'b1',
    });
    assert.equal(resFazendoDaughter.eligible, false);
    assert.match(resFazendoDaughter.reason || '', /Fazendo discípulos exige ajudante do mesmo sexo \(S-38 §10\)/);

    // §11 Explicando suas crenças (demonstração): cônjuge de sexo oposto PERMITIDO
    const resExplicandoDemoWife = checkEligibility(wifeSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '6. Explicando suas crenças - Ajudante',
        partDescription: 'Demonstração. Use um vídeo...',
        titularGender: 'brother',
        titularPublisherId: 'b1',
    });
    assert.equal(resExplicandoDemoWife.eligible, true);
});

test('S-38-T (8/26) §9 e §11: "O que você diria?" resolve como Consideração de Ensino e "Explicando suas crenças" distingue Discurso vs Demonstração', () => {
    const elderMinistryDisc: Publisher = {
        ...elder,
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: ['midweek.ministry_discussion'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    // §9 Mesmo quando registro legado chega como Demonstração/Parte Ministério, "O que você diria?" exige Ancião/SM com ministry_discussion
    assert.equal(
        checkEligibility(elderMinistryDisc, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '6. O que você diria?',
            partDescription: 'Consideração. DE CASA EM CASA.',
        }).eligible,
        true
    );
    assert.equal(
        checkEligibility(sister, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '6. O que você diria?',
            partDescription: 'Consideração. DE CASA EM CASA.',
        }).eligible,
        false
    );

    // §11 Explicando suas crenças como Discurso → só irmão com student_talk; irmã bloqueada
    const brotherTalk: Publisher = {
        ...brother,
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: ['midweek.student_talk'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    const sisterDemo: Publisher = {
        ...sister,
        canonicalProfile: {
            contractVersion: '2026-12-06.01',
            extendedPrivileges: ['midweek.student_bible_study'],
            congregationRoles: [],
            domainCapabilities: [],
        },
    };
    assert.equal(
        checkEligibility(sisterDemo, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '6. Explicando suas crenças',
            partDescription: 'Discurso. ijwbq artigo 195 — Tema: O que significa amar os inimigos?',
        }).eligible,
        false
    );
    assert.equal(
        checkEligibility(brotherTalk, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '6. Explicando suas crenças',
            partDescription: 'Discurso. ijwbq artigo 195 — Tema: O que significa amar os inimigos?',
        }).eligible,
        true
    );
    // §11 Explicando suas crenças como Demonstração → irmã com student_bible_study APROVADA
    assert.equal(
        checkEligibility(sisterDemo, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
            secao: EnumSecao.MINISTERIO,
            partTitle: '6. Explicando suas crenças',
            partDescription: 'Demonstração. ijwfq artigo 66 — Tema: Como as Testemunhas tratam...',
        }).eligible,
        true
    );
});

test('Inversão FSM (1-shot temporária): bloqueia Titular só em Demonstração, libera Ajudante/Leitura/Discurso e expira após 1 demonstração como Ajudante', () => {
    const pubWithInversion: Publisher = {
        ...brother,
        id: 'pub-inv-1',
        name: 'Carlos Inversão',
        fsmNextAsHelperOnce: {
            active: true,
            sourceWeekId: '2027-01-04',
            sourcePartId: 'part-src',
            requestedAt: '2026-12-20T12:00:00Z',
        },
    };

    const mkHist = (overrides: Partial<HistoryRecord>): HistoryRecord => ({
        id: 'h-1',
        weekId: '2027-01-04',
        weekDisplay: '4-10 Jan',
        date: '2027-01-04',
        section: EnumSecao.MINISTERIO,
        tipoParte: 'Iniciando Conversas',
        modalidade: EnumModalidade.DEMONSTRACAO,
        tituloParte: '4. Iniciando conversas',
        descricaoParte: '',
        detalhesParte: '',
        seq: 1,
        funcao: 'Ajudante',
        duracao: 3,
        horaInicio: '20:00',
        horaFim: '20:03',
        rawPublisherName: pubWithInversion.name,
        resolvedPublisherId: pubWithInversion.id,
        resolvedPublisherName: pubWithInversion.name,
        status: 'APPROVED',
        importSource: 'Manual',
        importBatchId: 'test',
        createdAt: '2026-12-20T12:00:00Z',
        ...overrides,
    });

    // 1. Na mesma semana (sourceWeekId) ou anterior: NÃO ativa
    assert.equal(isFsmNextAsHelperOncePending(pubWithInversion, '2027-01-04', []), false);
    assert.equal(isFsmNextAsHelperOncePending(pubWithInversion, '2026-12-28', []), false);

    // 2. Em semana futura após sourceWeekId (mesmo que tenha sido Ajudante na própria sourceWeekId porque parceiro aceitou!): ATIVA
    const histSameWeekAsHelper = [mkHist({ weekId: '2027-01-04', date: '2027-01-04', funcao: 'Ajudante' })];
    assert.equal(isFsmNextAsHelperOncePending(pubWithInversion, '2027-01-11', histSameWeekAsHelper), true);

    // 3. checkEligibility: bloqueia Titular em Demonstração, mas libera Ajudante, Leitura da Bíblia e Discurso de Estudante
    const resTitDemo = checkEligibility(pubWithInversion, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        fsmNextAsHelperOncePending: true,
    });
    assert.equal(resTitDemo.eligible, false);
    assert.match(resTitDemo.reason || '', /inversão Titular→Ajudante/i);

    const resAjDemo = checkEligibility(pubWithInversion, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: 'brother',
        fsmNextAsHelperOncePending: true,
    });
    assert.equal(resAjDemo.eligible, true, resAjDemo.reason);

    const resLeitura = checkEligibility(pubWithInversion, EnumModalidade.LEITURA_ESTUDANTE, EnumFuncao.TITULAR, {
        secao: EnumSecao.TESOUROS,
        partTitle: '3. Leitura da Bíblia',
        fsmNextAsHelperOncePending: true,
    });
    assert.equal(resLeitura.eligible, true, resLeitura.reason);

    const resDiscurso = checkEligibility(pubWithInversion, EnumModalidade.DISCURSO_ESTUDANTE, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '6. Discurso',
        fsmNextAsHelperOncePending: true,
    });
    assert.equal(resDiscurso.eligible, true, resDiscurso.reason);

    // 4. Participação como Ajudante em uma semana posterior (2027-01-18) consome a 1-shot para semanas seguintes (2027-01-25)
    const histAfterOneHelperDemo = [
        ...histSameWeekAsHelper,
        mkHist({ id: 'h-2', weekId: '2027-01-18', date: '2027-01-18', funcao: 'Ajudante' }),
    ];
    // Na própria semana 2027-01-18 em edição ainda conta como pendente (estabilidade de dropdown)
    assert.equal(isFsmNextAsHelperOncePending(pubWithInversion, '2027-01-18', histAfterOneHelperDemo), true);
    // A partir de 2027-01-25 expirou automaticamente -> volta ao normal!
    assert.equal(isFsmNextAsHelperOncePending(pubWithInversion, '2027-01-25', histAfterOneHelperDemo), false);

    // 5. Registro REJECTED não consome a 1-shot
    const histRejectedHelper = [
        mkHist({ id: 'h-rej', weekId: '2027-01-18', date: '2027-01-18', funcao: 'Ajudante', status: 'REJECTED' }),
    ];
    assert.equal(isFsmNextAsHelperOncePending(pubWithInversion, '2027-01-25', histRejectedHelper), true);
});

test('M-14: canPairWithNonParent === false bloqueia pareamento com terceiros em ambos os sentidos e respeita S-38 §8/§10', () => {
    const restrictedDaughter: Publisher = {
        ...sister,
        id: 's_minor',
        name: 'Menor Restrita Teste',
        ageGroup: 'Jovem',
        canPairWithNonParent: false,
        parentIds: [motherSister.id, brother.id],
    };

    const restrictedWithoutParents: Publisher = {
        ...restrictedDaughter,
        id: 's_minor_noparent',
        name: 'Menor Sem Pais Teste',
        parentIds: [],
    };

    const unrelatedSister: Publisher = {
        ...sister,
        id: 's_unrelated',
        name: 'Terceira Irmã Teste',
    };

    // 1. Menor sem pais vinculados não pode fazer demonstração
    const noParentsRes = checkEligibility(restrictedWithoutParents, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
    });
    assert.equal(noParentsRes.eligible, false);
    assert.match(noParentsRes.reason || '', /sem pais\/responsáveis/i);

    // 2. Titular menor restrita -> Ajudante fora de parentIds (mesmo sexo) É BLOQUEADA
    const thirdPartyHelperRes = checkEligibility(unrelatedSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: restrictedDaughter.gender,
        titularPublisherId: restrictedDaughter.id,
        titularParentIds: restrictedDaughter.parentIds,
        titularCanPairWithNonParent: false,
    });
    assert.equal(thirdPartyHelperRes.eligible, false);
    assert.match(thirdPartyHelperRes.reason || '', /Titular menor\/restrito/i);

    // 3. Titular menor restrita -> Mãe (em parentIds) É APROVADA em §7 e §8
    const motherHelperInitRes = checkEligibility(motherSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: restrictedDaughter.gender,
        titularPublisherId: restrictedDaughter.id,
        titularParentIds: restrictedDaughter.parentIds,
        titularCanPairWithNonParent: false,
    });
    assert.equal(motherHelperInitRes.eligible, true, motherHelperInitRes.reason);

    const motherHelperCultRes = checkEligibility(motherSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '5. Cultivando o interesse',
        titularGender: restrictedDaughter.gender,
        titularPublisherId: restrictedDaughter.id,
        titularParentIds: restrictedDaughter.parentIds,
        titularCanPairWithNonParent: false,
    });
    assert.equal(motherHelperCultRes.eligible, true, motherHelperCultRes.reason);

    // 4. Titular menor restrita -> Pai (em parentIds, sexo oposto) É APROVADO em §7, mas BLOQUEADO em §8
    const fatherHelperInitRes = checkEligibility(brother, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: restrictedDaughter.gender,
        titularPublisherId: restrictedDaughter.id,
        titularParentIds: restrictedDaughter.parentIds,
        titularCanPairWithNonParent: false,
    });
    assert.equal(fatherHelperInitRes.eligible, true, fatherHelperInitRes.reason);

    const fatherHelperCultRes = checkEligibility(brother, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '5. Cultivando o interesse',
        titularGender: restrictedDaughter.gender,
        titularPublisherId: restrictedDaughter.id,
        titularParentIds: restrictedDaughter.parentIds,
        titularCanPairWithNonParent: false,
    });
    assert.equal(fatherHelperCultRes.eligible, false);
    assert.match(fatherHelperCultRes.reason || '', /mesmo sexo/i);

    // 5. Menor restrita como Ajudante -> Titular fora de parentIds É BLOQUEADA; Titular mãe É APROVADA
    const minorAsHelperWithThirdParty = checkEligibility(restrictedDaughter, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: unrelatedSister.gender,
        titularPublisherId: unrelatedSister.id,
        titularParentIds: [],
        titularCanPairWithNonParent: true,
    });
    assert.equal(minorAsHelperWithThirdParty.eligible, false);
    assert.match(minorAsHelperWithThirdParty.reason || '', /Publicador menor\/restrito/i);

    const minorAsHelperWithMother = checkEligibility(restrictedDaughter, EnumModalidade.DEMONSTRACAO, EnumFuncao.AJUDANTE, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        titularGender: motherSister.gender,
        titularPublisherId: motherSister.id,
        titularParentIds: [],
        titularCanPairWithNonParent: true,
    });
    assert.equal(minorAsHelperWithMother.eligible, true, minorAsHelperWithMother.reason);

    // 6. Simetria: Titular avaliado com Ajudante já definido (ambos os sentidos)
    const restrictedTitularWithThirdPartyHelper = checkEligibility(restrictedDaughter, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: unrelatedSister.gender,
        assistantPublisherId: unrelatedSister.id,
        assistantCanPairWithNonParent: true,
    });
    assert.equal(restrictedTitularWithThirdPartyHelper.eligible, false);

    const thirdPartyTitularWithRestrictedHelper = checkEligibility(unrelatedSister, EnumModalidade.DEMONSTRACAO, EnumFuncao.TITULAR, {
        secao: EnumSecao.MINISTERIO,
        partTitle: '4. Iniciando conversas',
        assistantGender: restrictedDaughter.gender,
        assistantPublisherId: restrictedDaughter.id,
        assistantParentIds: restrictedDaughter.parentIds,
        assistantCanPairWithNonParent: false,
    });
    assert.equal(thirdPartyTitularWithRestrictedHelper.eligible, false);
    assert.match(thirdPartyTitularWithRestrictedHelper.reason || '', /Ajudante menor\/restrito/i);
});



