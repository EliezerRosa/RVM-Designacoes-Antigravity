import React, { useEffect, useMemo, useRef, useState } from 'react';
import { type Publisher, type WorkbookPart, type HistoryRecord } from '../types';
import { checkEligibility, buildEligibilityContext, isPastWeekDate, getTextualConstraintSummary, resolveEffectiveModalidadeForS38 } from '../services/eligibilityService';
import { getBlockInfo, checkMultipleAssignments, type AssignmentWarning } from '../services/cooldownService';
import { getMostRecentFSMRole, wasRecentlyPairedWith, getRotationConfig } from '../services/unifiedRotationService';
import { getHistoryExcludingWeek } from '../services/historyIndexService';
import { collectPublisherKnownNames, normalizePublisherLookupKey } from '../contracts/canonicalPublisherContract';
import { markManualSelection } from '../services/manualSelectionTracker';
import { EnumModalidade, EnumFuncao } from '../types';
import { getRankedEligibleForPart } from '../services/rankedEligibleService';
import { Tooltip } from './Tooltip';
import { ProfileChangeTooltipChip } from './admin/ProfileChangeTooltipChip';
import { fuzzySearchWithScore, normalize } from '../utils/searchUtils';
import type { PublisherProfileChangeNotification } from '../hooks/usePublisherProfileNotifications';

interface PublisherSelectProps {
    part: WorkbookPart;
    publishers: Publisher[];
    value: string; // ID do publicador
    displayName?: string; // Nome para mostrar quando não temos ID
    onChange: (id: string, name: string) => void;
    disabled?: boolean;
    style?: React.CSSProperties;
    /** Lista de partes da semana para verificar múltiplas designações */
    weekParts?: WorkbookPart[];
    /** Histórico completo para cálculo de cooldown (se não fornecido, usa allParts/weekParts mas pode ser incompleto) */
    history?: HistoryRecord[];
    /** Callback para fallback (compatibilidade) */
    allParts?: WorkbookPart[];
    /** Notificacoes de mudanca de perfil carregadas pelo painel pai (evita subscricao por linha). */
    profileChangeNotifications?: PublisherProfileChangeNotification[];
    /** Callback opcional para dispensar uma notificação de mudança de perfil direto no tooltip. */
    onDismissProfileNotification?: (id: number) => Promise<void> | void;
    /** Memória de recusa da semana carregada pelo componente pai (evita fetch/re-render por linha). */
    refusalEntries?: RefusalMemoryEntry[];
    /** Escala de apoio mecânico carregada pelo componente pai (evita fetch/re-render por linha). */
    avAssignments?: AvAssignment[];
    /** Ignorar janelas de bloqueio duro do motor */
    ignoreEngineRules?: boolean;
}

// Importar mapeamento centralizado (substitui definição local)
import { getModalidadeFromTipo } from '../constants/mappings';
import { partsToHistoryRecords } from '../services/historyAdapter';
import { loadRefusalEntriesForWeek, type RefusalMemoryEntry } from '../services/refusalMemoryService';
import { splitDropdownCandidates } from './publisherSelectHelper';
import { formatWeekFromDate, toLocalISODate } from '../utils/dateUtils';
import { loadAvSchedule, findAvAssignmentForPublisher, getMechanicalAbsorptionDescription, getMechanicalAbsorptionLevel, type AvAssignment } from '../services/avScheduleService';
import { buildWeekHorizon, formatCompactHorizonBlocks } from '../services/weekHorizonService';
import { WeekHorizonStrip } from './WeekHorizonStrip';

const EMPTY_REFUSAL_ENTRIES: RefusalMemoryEntry[] = [];
const EMPTY_AV_ASSIGNMENTS: AvAssignment[] = [];
const EMPTY_WEEK_PARTS: WorkbookPart[] = [];

const getModalidade = (part: WorkbookPart): string => {
    const raw = part.modalidade || getModalidadeFromTipo(part.tipoParte, part.section);
    return resolveEffectiveModalidadeForS38(raw as Parameters<typeof resolveEffectiveModalidadeForS38>[0], {
        secao: part.section,
        partTitle: part.tituloParte || part.tipoParte,
        partDescription: part.descricaoParte,
    }).modalidade;
};

const PublisherSelectInner = ({ part, publishers, value, displayName, onChange, disabled, style, weekParts, allParts, history, profileChangeNotifications = [], onDismissProfileNotification, refusalEntries: refusalEntriesProp, avAssignments: avAssignmentsProp, ignoreEngineRules = false }: PublisherSelectProps) => {
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    // Converter allParts para HistoryRecord[] (Memoizado para uso geral)
    // Se history já for fornecido (preferencial), usa ele.
    const historyRecords = useMemo(() =>
        history || partsToHistoryRecords(allParts || weekParts || []),
        [history, allParts, weekParts]);

    // Memória de Recusa da semana (M-12): recusas reais e trocas com bloqueio explícito (5 W's completos).
    // Quando fornecida pelo componente pai (WorkbookTable), evita 14 fetches + 2º pass de render por troca de semana.
    const [localRefusalEntries, setLocalRefusalEntries] = useState<RefusalMemoryEntry[]>(EMPTY_REFUSAL_ENTRIES);
    useEffect(() => {
        if (refusalEntriesProp !== undefined) return;
        let active = true;
        loadRefusalEntriesForWeek(part.weekId)
            .then(entries => {
                if (active) setLocalRefusalEntries(entries.length > 0 ? entries : EMPTY_REFUSAL_ENTRIES);
            })
            .catch(() => { if (active) setLocalRefusalEntries(EMPTY_REFUSAL_ENTRIES); });
        return () => { active = false; };
    }, [part.weekId, refusalEntriesProp]);
    const refusalEntriesThisWeek = refusalEntriesProp ?? localRefusalEntries;

    // Escala canônica de apoio mecânico (Áudio/Vídeo, Indicadores e Microfones)
    const [localAvAssignments, setLocalAvAssignments] = useState<AvAssignment[]>(EMPTY_AV_ASSIGNMENTS);
    useEffect(() => {
        if (avAssignmentsProp !== undefined) return;
        let active = true;
        loadAvSchedule()
            .then(items => {
                if (active) setLocalAvAssignments(items.length > 0 ? items : EMPTY_AV_ASSIGNMENTS);
            })
            .catch(() => { if (active) setLocalAvAssignments(EMPTY_AV_ASSIGNMENTS); });
        return () => { active = false; };
    }, [avAssignmentsProp]);
    const avAssignments = avAssignmentsProp ?? localAvAssignments;

    // CORRECTION O: Use target date for cooldown reference instead of today
    const referenceDate = useMemo(() => {
        if (!part.date) return new Date();
        // Ensure consistent date parsing (mid-day to avoid timezone shifts)
        if (part.date.includes('T')) return new Date(part.date);
        return new Date(part.date + 'T12:00:00');
    }, [part.date]);

    const weekPartsSnapshot = weekParts || EMPTY_WEEK_PARTS;

    // Memoizar a lista sorted para evitar recálculo excessivo
    const sortedOptions = useMemo(() => {
        return getRankedEligibleForPart(part, weekPartsSnapshot, publishers, historyRecords, {
            applyEngineRules: !ignoreEngineRules,
            excludeAssignedInSameWeek: true,
            refusalEntries: refusalEntriesThisWeek,
            mechanicalAssignments: avAssignments,
        }).allCandidates;
    }, [part, publishers, weekPartsSnapshot, historyRecords, ignoreEngineRules, refusalEntriesThisWeek, avAssignments]);

    const { visibleOptions, refusedOverrideOptions, selectedIneligibleOption } = useMemo(
        () => splitDropdownCandidates(sortedOptions, part, weekPartsSnapshot, value),
        [sortedOptions, part, weekPartsSnapshot, value]
    );

    // Determinar o valor efetivo - tentar encontrar ID pelo nome se não temos ID
    // Agora usa busca fonética/fuzzy para melhor match (ex: "eryc" encontra "Erik")
    const { effectiveValue, foundPublisher, eligibilityInfo } = useMemo(() => {
        if (value) {
            // OTIMIZAÇÃO: Tentar encontrar nos options já calculados (evita rodar checkEligibility de novo)
            const preCalculated = sortedOptions.find(o => o.publisher.id === value);
            if (preCalculated) {
                return {
                    effectiveValue: value,
                    foundPublisher: preCalculated.publisher,
                    eligibilityInfo: { eligible: preCalculated.eligible, reason: preCalculated.reason }
                };
            }

            // Fallback: Se não estiver na lista (ex: lista filtrada externamente?), buscar no raw array
            const pub = publishers.find(p => p.id === value);
            if (pub) {
                const modalidade = getModalidade(part);
                const funcao = part.funcao === 'Ajudante' ? EnumFuncao.AJUDANTE : EnumFuncao.TITULAR;

                // v8.4: Usar helper centralizado
                const eligibilityContext = buildEligibilityContext(part, weekParts, publishers);

                const result = checkEligibility(
                    pub,
                    modalidade as Parameters<typeof checkEligibility>[1],
                    funcao,
                    eligibilityContext
                );
                return {
                    effectiveValue: value,
                    foundPublisher: pub,
                    eligibilityInfo: { eligible: result.eligible, reason: result.reason }
                };
            }
        }

        if (displayName) {
            // Tentar match exato primeiro
            let found = publishers.find(p => p.name === displayName);

            // Se não encontrou, tentar match normalizado (sem acentos, lowercase)
            if (!found) {
                const normalizedDisplay = normalize(displayName);
                found = publishers.find(p => normalize(p.name) === normalizedDisplay);
            }

            // Se ainda não encontrou, tentar busca fonética/fuzzy
            if (!found) {
                const fuzzyResults = fuzzySearchWithScore(
                    displayName,
                    publishers,
                    p => p.name,
                    0.8 // Threshold alto para evitar falsos positivos
                );
                if (fuzzyResults.length > 0) {
                    found = fuzzyResults[0].item;
                }
            }

            if (found) {
                // Tentar reutilizar sortedOptions para o encontrado via nome
                const preCalculated = sortedOptions.find(o => o.publisher.id === found!.id);
                if (preCalculated) {
                    return {
                        effectiveValue: found.id,
                        foundPublisher: found,
                        eligibilityInfo: { eligible: preCalculated.eligible, reason: preCalculated.reason }
                    };
                }

                // Recalculo manual (fallback)
                const modalidade = getModalidade(part);
                const funcao = part.funcao === 'Ajudante' ? EnumFuncao.AJUDANTE : EnumFuncao.TITULAR;

                // v8.4: Usar helper centralizado
                const eligibilityContext = buildEligibilityContext(part, weekParts, publishers);

                const result = checkEligibility(
                    found,
                    modalidade as Parameters<typeof checkEligibility>[1],
                    funcao,
                    eligibilityContext
                );
                return {
                    effectiveValue: found.id,
                    foundPublisher: found,
                    eligibilityInfo: { eligible: result.eligible, reason: result.reason }
                };
            }
        }
        return { effectiveValue: '', foundPublisher: undefined, eligibilityInfo: undefined };
    }, [value, displayName, publishers, part, weekParts, sortedOptions]);

    const selectedCandidate = useMemo(
        () => sortedOptions.find(o => o.publisher.id === effectiveValue),
        [sortedOptions, effectiveValue]
    );

    const selectedAv = useMemo(() => {
        if (!foundPublisher) return undefined;
        return findAvAssignmentForPublisher(avAssignments, foundPublisher.id, foundPublisher.name, part.weekId, part.date);
    }, [avAssignments, foundPublisher, part.weekId, part.date]);

    // Se não encontrou match mas tem displayName, vamos mostrar como opção especial
    const showUnmatchedName = displayName && !foundPublisher;
    const profileNotificationTargetName =
        foundPublisher?.name || displayName || part.resolvedPublisherName || part.rawPublisherName || null;

    // Verificar múltiplas designações na mesma semana ou semanas adjacentes
    const multipleAssignmentWarnings = useMemo((): AssignmentWarning[] => {
        if (!foundPublisher || !weekParts || weekParts.length === 0) return [];

        // Converter weekParts para formato esperado pela função
        const partsForCheck = weekParts.map(p => ({
            id: p.id,
            weekId: p.weekId,
            weekDisplay: p.weekDisplay,
            tipoParte: p.tipoParte,
            tituloParte: p.tituloParte,
            date: p.date,
            rawPublisherName: p.rawPublisherName,
            resolvedPublisherName: p.resolvedPublisherName,
            status: p.status
        }));

        return checkMultipleAssignments(
            foundPublisher.name,
            part.weekId,
            part.id,  // currentPartId (estava faltando)
            partsForCheck,
            true // excluir partes de presidência (normal ter múltiplas)
        );
    }, [foundPublisher, weekParts, part.weekId, part.id]);

    // Cooldown Info do publicador SELECIONADO (para tooltip)
    const selectedCooldownInfo = useMemo(() => {
        if (selectedCandidate) return selectedCandidate.cooldownInfo;
        if (!foundPublisher) return null;
        const historyForCooldown = getHistoryExcludingWeek(historyRecords, part.weekId);
        return getBlockInfo(foundPublisher.name, historyForCooldown, referenceDate, foundPublisher.id);
    }, [selectedCandidate, foundPublisher, part.weekId, historyRecords, referenceDate]);

    // Avisos informativos das regras do Motor automático (Q2 alternância FSM, Q3 par recente).
    // NÃO bloqueiam designação manual — só informam que o Motor evitaria.
    const motorWarnings = useMemo(() => {
        const warnings: { kind: 'alternation' | 'pair' | 'samePart' | 'highVisibility' | 'section'; message: string }[] = [];
        if (!foundPublisher) return warnings;
        const cfg = getRotationConfig();

        // Gates relaxáveis do motor já calculados pela fonte única (rankedEligibleService).
        if (selectedCandidate?.samePartBlocked) {
            warnings.push({ kind: 'samePart', message: `Fez esta mesma parte em ${selectedCandidate.samePartConflictDate || 'data próxima'} (±${cfg.HEAVY_ROLE_RADIUS} sem.) — Motor evita repetir; manual: permitido.` });
        }
        if (selectedCandidate?.highVisibilityBlocked) {
            warnings.push({ kind: 'highVisibility', message: `Papel de alta visibilidade (${selectedCandidate.highVisibilityConflictPart || 'Presidente/Dirigente EBC'} em ${selectedCandidate.highVisibilityConflictDate || 'data próxima'}, ±${cfg.HIGH_VISIBILITY_ELDER_RADIUS_WEEKS} sem.) — Motor evita colar Presidência e EBC; manual: permitido.` });
        }
        if (selectedCandidate?.sectionBlocked && (selectedCandidate.unperformedSectionParts || []).length > 0) {
            warnings.push({ kind: 'section', message: `Ainda deve ${selectedCandidate.unperformedSectionParts!.join(' e ')} nesta seção antes de repetir — Motor prefere rodar; manual: permitido.` });
        }
        const historyExcludingWeek = getHistoryExcludingWeek(historyRecords, part.weekId);
        const t = part.tipoParte.toLowerCase();
        const m = (part.modalidade || '').toLowerCase();
        const partIsFSM = t.includes('ministerio') || t.includes('demonstra') || t.includes('estudante')
            || m.includes('demonstra') || m.includes('estudante') || m.includes('leitura');

        // Q2 — alternância Titular ↔ Ajudante em FSM
        if (partIsFSM && cfg.ROLE_ALTERNATION_WINDOW_WEEKS > 0) {
            const isHelperOnly = foundPublisher.isHelperOnly === true;
            const funcaoAtual: 'Titular' | 'Ajudante' = part.funcao === 'Ajudante' ? 'Ajudante' : 'Titular';
            const lastRole = getMostRecentFSMRole(
                foundPublisher.name,
                historyExcludingWeek,
                referenceDate,
                cfg.ROLE_ALTERNATION_WINDOW_WEEKS,
                foundPublisher.id,
                collectPublisherKnownNames(foundPublisher),
            );
            // Escape: "Só Ajudante" isento de alternância quando recebe Ajudante.
            const isEscape = funcaoAtual === 'Ajudante' && isHelperOnly;
            if (lastRole && lastRole === funcaoAtual && !isEscape) {
                warnings.push({
                    kind: 'alternation',
                    message: `Foi ${lastRole} em parte FSM há ≤${cfg.ROLE_ALTERNATION_WINDOW_WEEKS} sem. — Motor automático tenta alternar; manual: permitido.`,
                });
            }
        }

        // Q3 — não repetir par titular+ajudante em demonstração
        const isDemo = t.includes('demonstra') || m.includes('demonstra');
        if (part.funcao === 'Ajudante' && isDemo && cfg.PAIR_REPETITION_WINDOW_WEEKS > 0) {
            const ctx = buildEligibilityContext(part, weekParts, publishers);
            const titularPub = ctx.titularPublisherId
                ? publishers.find(p => p.id === ctx.titularPublisherId)
                : null;
            if (titularPub) {
                const isBypass =
                    foundPublisher.id === ctx.titularSpouseId ||
                    (ctx.titularParentIds || []).includes(foundPublisher.id) ||
                    (ctx.titularChildIds || []).includes(foundPublisher.id);
                if (!isBypass) {
                    const recently = wasRecentlyPairedWith(
                        foundPublisher.name,
                        titularPub.name,
                        historyExcludingWeek,
                        referenceDate,
                        cfg.PAIR_REPETITION_WINDOW_WEEKS,
                        foundPublisher.id,
                        titularPub.id,
                        collectPublisherKnownNames(foundPublisher),
                        collectPublisherKnownNames(titularPub),
                    );
                    if (recently) {
                        warnings.push({
                            kind: 'pair',
                            message: `Já foi par com ${titularPub.name} há ≤${cfg.PAIR_REPETITION_WINDOW_WEEKS} sem. — Motor automático evita repetir; manual: permitido.`,
                        });
                    }
                }
            }
        }
        return warnings;
    }, [foundPublisher, selectedCandidate, part, historyRecords, referenceDate, weekParts, publishers]);

    // Renderizar conteúdo do tooltip (JSX)
    const renderTooltipContent = () => {
        if (!foundPublisher) {
            if (showUnmatchedName) {
                return (
                    <div>
                        <div style={{ color: '#fca5a5', fontWeight: 'bold', marginBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '4px' }}>
                            ⚠️ Publicador não encontrado
                        </div>
                        <div style={{ marginBottom: '6px' }}>
                            O nome <strong style={{ color: '#fff' }}>"{displayName}"</strong> consta na apostila mas não tem cadastro.
                        </div>
                        <div style={{ fontSize: '0.85em', color: '#9ca3af' }}>
                            👉 Verifique erros de digitação ou crie um novo cadastro.
                        </div>
                    </div>
                );
            }
            return <div>Nenhum publicador selecionado</div>;
        }

        const isEligible = eligibilityInfo?.eligible;
        const reason = eligibilityInfo?.reason;

        // Explicação positiva simplificada
        let explanation = 'Atende os requisitos';
        if (isEligible) {
            const modalidade = getModalidade(part);
            const funcao = part.funcao === 'Ajudante' ? 'Ajudante' : 'Titular';

            if (funcao === 'Ajudante') {
                explanation = 'Pode participar como ajudante';
            } else {
                switch (modalidade) {
                    case EnumModalidade.PRESIDENCIA: explanation = `${foundPublisher.condition} com privilégio de presidir`; break;
                    case EnumModalidade.ORACAO: explanation = 'Irmão batizado apto para orar'; break;
                    case EnumModalidade.DISCURSO_ENSINO:
                        explanation = (foundPublisher.condition === 'Ancião' || foundPublisher.condition === 'Anciao')
                            ? 'Ancião apto para ensino' : 'Servo Ministerial aprovado';
                        break;
                    case EnumModalidade.LEITURA_ESTUDANTE: explanation = 'Publicador apto para leitura'; break;
                    case EnumModalidade.DEMONSTRACAO: explanation = 'Publicador apto para demonstração'; break;
                    case EnumModalidade.DISCURSO_ESTUDANTE: explanation = 'Irmão apto para discurso'; break;
                    case EnumModalidade.DIRIGENTE_EBC: explanation = 'Ancião apto para dirigir EBC'; break;
                    case EnumModalidade.LEITOR_EBC: explanation = 'Irmão apto para ler EBC'; break;
                    default: explanation = 'Elegível para esta designação';
                }
            }
        }
        const isCurrentSlotAssignee = Boolean(
            part.status !== 'CANCELADA' && (
                (part.resolvedPublisherId && String(part.resolvedPublisherId) === String(foundPublisher.id)) ||
                (part.resolvedPublisherName && collectPublisherKnownNames(foundPublisher).has(normalizePublisherLookupKey(part.resolvedPublisherName)))
            )
        );
        return (
            <div>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '6px', marginBottom: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                        <div style={{ fontSize: '1.1em', fontWeight: 'bold', color: '#fff' }}>
                            {foundPublisher.name}
                        </div>
                        {isCurrentSlotAssignee && (
                            <span style={{
                                fontSize: '0.72em',
                                fontWeight: 800,
                                padding: '2px 6px',
                                borderRadius: '999px',
                                background: 'rgba(139, 92, 246, 0.35)',
                                border: '1px solid #c4b5fd',
                                color: '#f5f3ff',
                                letterSpacing: '0.3px',
                            }}>
                                🟪 DESIGNADO AQUI
                            </span>
                        )}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', fontSize: '0.85em', color: '#d1d5db' }}>
                        <span>{foundPublisher.gender === 'brother' ? '👨 Irmão' : '👩 Irmã'}</span>
                        <span>•</span>
                        <span>{foundPublisher.condition}</span>
                    </div>
                </div>

                <div style={{ marginBottom: '4px' }}>
                    {isEligible ? (
                        <div style={{ color: '#4ade80', fontWeight: 'bold' }}>✅ ELEGÍVEL</div>
                    ) : (
                        <div style={{ color: '#f87171', fontWeight: 'bold' }}>❌ NÃO ELEGÍVEL</div>
                    )}
                </div>

                {isEligible ? (
                    <div style={{ fontSize: '0.9em', color: '#e5e7eb' }}>➡️ {explanation}</div>
                ) : (
                    <div>
                        <div
                            style={{ color: '#fca5a5', fontWeight: '500', fontSize: '0.95em' }}
                        >
                            ⚠️ {reason}
                        </div>
                        {selectedCandidate?.refusalDetails5W && (
                            <div
                                style={{
                                    marginTop: '8px',
                                    padding: '8px 10px',
                                    borderRadius: '6px',
                                    background: 'rgba(239, 68, 68, 0.14)',
                                    border: '1px solid rgba(248, 113, 113, 0.35)',
                                    fontSize: '0.82em',
                                    color: '#fecaca',
                                    lineHeight: 1.45,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '3px',
                                }}
                            >
                                <div><strong style={{ color: '#fca5a5' }}>O quê:</strong> {selectedCandidate.refusalDetails5W.what}</div>
                                <div><strong style={{ color: '#fca5a5' }}>Quem:</strong> {selectedCandidate.refusalDetails5W.who}</div>
                                <div><strong style={{ color: '#fca5a5' }}>Quando:</strong> {selectedCandidate.refusalDetails5W.when}</div>
                                <div><strong style={{ color: '#fca5a5' }}>Por quê:</strong> {selectedCandidate.refusalDetails5W.why}</div>
                                <div><strong style={{ color: '#fca5a5' }}>Onde/Como:</strong> {selectedCandidate.refusalDetails5W.whereHow}</div>
                            </div>
                        )}
                    </div>
                )}

                {/* Aviso de Cooldown */}
                {selectedCooldownInfo?.isInCooldown && (
                    <div style={{
                        marginTop: '8px',
                        paddingTop: '8px',
                        borderTop: '1px solid rgba(255,255,255,0.1)'
                    }}>
                        <div style={{ color: '#fcd34d', fontWeight: 'bold', marginBottom: '4px' }}>
                            ⏳ COOLDOWN ATIVO
                        </div>
                        <div style={{ fontSize: '0.85em', color: '#fff' }}>
                            {(selectedCooldownInfo.lastDate || '') <= toLocalISODate()
                                ? <><strong>Participações Passadas:</strong> Fez <strong>{selectedCooldownInfo.lastPartType}</strong> na {selectedCooldownInfo.weekDisplay || formatWeekFromDate(selectedCooldownInfo.lastDate || '')}.</>
                                : <><strong>Designações Futuras:</strong> Designado para <strong>{selectedCooldownInfo.lastPartType}</strong> na {selectedCooldownInfo.weekDisplay || formatWeekFromDate(selectedCooldownInfo.lastDate || '')}.</>
                            }
                            <br />
                            <br />
                            <br />
                            <span style={{ color: '#9ca3af', fontSize: '0.8em', fontStyle: 'italic' }}>
                                (Convenção: Aguardar 3 semanas após partes principais. Pode ser ignorada manualmente.)
                            </span>
                        </div>
                    </div>
                )}

                {/* Avisos do Motor (alternância FSM + par recente) — informativos, não bloqueiam manual */}
                {motorWarnings.length > 0 && (
                    <div style={{
                        marginTop: '8px',
                        paddingTop: '8px',
                        borderTop: '1px solid rgba(255,255,255,0.1)',
                    }}>
                        <div style={{ color: '#fcd34d', fontWeight: 'bold', marginBottom: '4px' }}>
                            🔁 Preferência do Motor automático (não bloqueia manual)
                        </div>
                        {motorWarnings.map((w, idx) => (
                            <div key={idx} style={{
                                fontSize: '0.85em',
                                color: '#fde68a',
                                marginBottom: '3px',
                                lineHeight: 1.35,
                            }}>
                                {w.kind === 'alternation'
                                    ? <><strong>↔️ Alternância de função (FSM):</strong> {w.message}</>
                                    : w.kind === 'pair'
                                        ? <><strong>👥 Repetição de par (demonstração):</strong> {w.message}</>
                                        : w.kind === 'samePart'
                                            ? <><strong>🔁 Mesma parte recente:</strong> {w.message}</>
                                            : <><strong>🧩 Rotação na seção:</strong> {w.message}</>}
                            </div>
                        ))}
                    </div>
                )}

                {/* Score Unificado + Contexto de Proximidade de Papel Pesado */}
                {foundPublisher && (() => {
                    const sd = selectedCandidate?.scoreData;
                    if (!sd) return null;
                    const ci = selectedCooldownInfo; // parte PRINCIPAL mais próxima (passado/futuro)
                    const lastWeekLabel = ci ? (ci.weekDisplay || formatWeekFromDate(ci.lastDate || '')) : '';
                    const lastIsFuture = ci ? ((ci.lastDate || '') > toLocalISODate()) : false;
                    return (
                        <div style={{
                            marginTop: '8px',
                            paddingTop: '8px',
                            borderTop: '1px solid rgba(255,255,255,0.1)',
                            fontSize: '0.8em',
                            color: '#9ca3af'
                        }}>
                            <div>📊 <strong>Critérios:</strong> {sd.explanation}</div>

                            {/* 2) Carga recente (frequência) — QUANTIFICADA */}
                            <div style={{ marginTop: '4px', color: '#d1d5db' }}>
                                🔢 <strong>Carga recente (frequência):</strong> {sd.details.recentCount} parte{sd.details.recentCount === 1 ? '' : 's'} (passadas e futuras, ±12 sem.) — 2ª chave
                            </div>

                            {/* 3) Última parte principal + zona de bloqueio duro */}
                            <div style={{ marginTop: '4px', color: '#d1d5db' }}>
                                📅 <strong>{lastIsFuture ? 'Próxima parte principal:' : 'Última parte principal:'}</strong>{' '}
                                {ci
                                    ? <>{lastWeekLabel} <span style={{ color: '#9ca3af' }}>({ci.lastPartType})</span></>
                                    : <span style={{ color: '#9ca3af' }}>nenhuma registrada</span>}
                                {ci && (
                                    ci.isInCooldown ? (
                                        <span style={{ marginLeft: '6px', padding: '1px 6px', background: 'rgba(245,158,11,0.22)', borderRadius: '4px', color: '#fcd34d', fontWeight: 'bold', fontSize: '0.9em' }}>
                                            ⏳ intervalo curto ({ci.weeksSinceLast} de {ci.weeksSinceLast + ci.cooldownRemaining} sem) — indicador
                                        </span>
                                    ) : (
                                        <span style={{ marginLeft: '6px', padding: '1px 6px', background: 'rgba(16,185,129,0.18)', borderRadius: '4px', color: '#6ee7b7', fontWeight: 'bold', fontSize: '0.9em' }}>
                                            🔓 intervalo ok ({ci.weeksSinceLast} sem)
                                        </span>
                                    )
                                )}
                            </div>
                            {/* 4) Proximidade de parte MAIN — CHAVE PRIMÁRIA da ordenação lexicográfica */}
                            {sd.details.proximityCost > 0 ? (
                                <div style={{ marginTop: '6px', padding: '4px 6px', background: 'rgba(239,68,68,0.18)', borderRadius: '4px', color: '#fca5a5', fontSize: '0.9em', lineHeight: 1.4 }}>
                                    📍 <strong>Proximidade de parte (MAIN):</strong> custo {sd.details.proximityCost.toFixed(2)}
                                    <div style={{ color: '#f87171', fontSize: '0.85em', marginTop: '2px' }}>(parte designável a ≤4 semanas desta data — chave primária de prioridade)</div>
                                </div>
                            ) : (
                                <div style={{ marginTop: '6px', color: '#6ee7b7', fontSize: '0.9em' }}>
                                    📍 <strong>Proximidade de parte (MAIN):</strong> nenhuma (±4 semanas) — prioridade máxima.
                                </div>
                            )}
                            {/* Gate duro de NÃO-REPETIÇÃO da MESMA parte na janela ±4 semanas (Camada 1) */}
                            {sd.details.samePartConflict && (
                                <div style={{ marginTop: '6px', padding: '4px 6px', background: 'rgba(239,68,68,0.28)', borderRadius: '4px', color: '#fca5a5', fontSize: '0.9em', lineHeight: 1.4 }}>
                                    🚫 <strong>Mesma parte na janela:</strong> já fez esta parte{sd.details.samePartConflictDate ? ` em ${new Date(sd.details.samePartConflictDate + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''} (±4 sem)
                                    <div style={{ color: '#f87171', fontSize: '0.85em', marginTop: '2px' }}>bloqueado para esta parte — só escolhido se o pool elegível esvaziar</div>
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* Warnings de múltiplas designações */}
                {multipleAssignmentWarnings.length > 0 && (
                    <div style={{
                        marginTop: '8px',
                        paddingTop: '8px',
                        borderTop: '1px solid rgba(255,255,255,0.1)'
                    }}>
                        <div style={{ color: '#fbbf24', fontWeight: 'bold', marginBottom: '4px' }}>
                            ⚠️ MÚLTIPLAS DESIGNAÇÕES
                        </div>
                        {multipleAssignmentWarnings.map((warning, idx) => (
                            <div key={idx} style={{
                                fontSize: '0.85em',
                                color: warning.type === 'SAME_WEEK' ? '#fca5a5' : '#fcd34d',
                                marginBottom: '2px'
                            }}>
                                {warning.type === 'SAME_WEEK' ? '🔴' : '🟡'} {warning.message}
                            </div>
                        ))}
                    </div>
                )}

                {/* Alerta de Apoio Mecânico (Áudio/Vídeo/Indicador/Microfone) — informativo, baixo peso no motor */}
                {selectedAv && (() => {
                    const level = selectedAv.absorptionLevel ?? getMechanicalAbsorptionLevel(selectedAv.type, selectedAv.label);
                    return (
                        <div style={{
                            marginTop: '8px',
                            paddingTop: '8px',
                            borderTop: '1px solid rgba(255,255,255,0.1)'
                        }}>
                            <div style={{ color: '#f59e0b', fontWeight: 'bold', marginBottom: '4px' }}>
                                🎧 Apoio Mecânico na Mesma Reunião (nível {level}/4)
                            </div>
                            <div style={{ fontSize: '0.85em', color: '#fef3c7' }}>
                                Escalado como <strong>{selectedAv.label}</strong> — {getMechanicalAbsorptionDescription(level)}.
                            </div>
                        </div>
                    );
                })()}

                {/* Régua visual de ±3 semanas em blocos coloridos de alto contraste (mobile-friendly) */}
                <WeekHorizonStrip
                    cells={buildWeekHorizon(part, foundPublisher, historyRecords, avAssignments, weekPartsSnapshot)}
                    tone="dark"
                />
            </div>
        );
    };

    // Detectar semana passada para indicador visual
    const isPastWeek = useMemo(() => isPastWeekDate(part.date), [part.date]);

    // Indicador explícito de restrições textuais da apostila
    const textualConstraintSummary = useMemo(() => {
        const ctx = buildEligibilityContext(part, weekParts, publishers);
        return getTextualConstraintSummary(ctx);
    }, [part, weekParts, publishers]);

    // Quando o nome digitado/importado não corresponde a nenhum publicador cadastrado,
    // exibimos a opção '__unmatched__' como valor selecionado para que o nome apareça no dropdown
    // (ex.: visitas do SC com nome livre).
    const selectValue = showUnmatchedName ? '__unmatched__' : effectiveValue;
    const selectedLabel = foundPublisher?.name || displayName || part.resolvedPublisherName || part.rawPublisherName || '';
    const hasRenderedSelectedOption = Boolean(selectValue) && (
        showUnmatchedName ||
        visibleOptions.some(({ publisher }) => publisher.id === selectValue) ||
        refusedOverrideOptions.some(({ publisher }) => publisher.id === selectValue) ||
        selectedIneligibleOption?.publisher.id === selectValue
    );

    const optionHorizonBlocks = useMemo(() => {
        const blocks = new Map<string, string>();
        for (const { publisher: p } of visibleOptions) {
            const cells = buildWeekHorizon(part, p, historyRecords, avAssignments, weekPartsSnapshot);
            blocks.set(p.id, formatCompactHorizonBlocks(cells));
        }
        return blocks;
    }, [visibleOptions, part, historyRecords, avAssignments, weekPartsSnapshot]);

    const selectHoverTitle = useMemo(() => {
        if (!foundPublisher) return undefined;
        const selectedCand = sortedOptions.find(o => o.publisher.id === foundPublisher.id);
        if (selectedCand?.refusalDetails5W) {
            return selectedCand.refusalDetails5W.tooltipText;
        }
        if (eligibilityInfo && !eligibilityInfo.eligible && eligibilityInfo.reason) {
            return `⚠️ ${foundPublisher.name}: ${eligibilityInfo.reason}`;
        }
        return undefined;
    }, [foundPublisher, sortedOptions, eligibilityInfo]);

    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <select
                value={selectValue}
                title={selectHoverTitle}
                onChange={(e) => {
                    const id = e.target.value;
                    if (!id || id === '__unmatched__') {
                        onChangeRef.current('', ''); // Limpar seleção
                    } else {
                        const pub = publishers.find(p => p.id === id);
                        if (pub) {
                            onChangeRef.current(pub.id, pub.name);
                            // v8.3: Registrar seleção manual para evitar duplicatas na próxima geração
                            markManualSelection(pub.name, part.tipoParte, part.weekId, part.date);
                        }
                    }
                }}
                disabled={disabled}
                style={{
                    ...style,
                    maxWidth: '100%',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    borderColor: showUnmatchedName ? '#f87171' : (style?.borderColor || 'var(--border-color)'),
                    background: showUnmatchedName ? '#fef2f2' : (style?.background || 'var(--bg-secondary)'),
                    color: showUnmatchedName ? '#ef4444' : (style?.color || 'var(--text-primary)')
                }}
            >
                <option value="">Selecione...</option>
                {/* Se temos um nome não encontrado na lista, mostrar como opção selecionada (não desabilitada para que apareça no closed select) */}
                {showUnmatchedName && (
                    <option value="__unmatched__" style={{ fontStyle: 'italic', color: '#ef4444' }}>
                        ⚠️ {displayName} (não cadastrado)
                    </option>
                )}
                {/* Fallback: mantém visível a seleção atual mesmo quando ela não está na lista renderizada */}
                {!showUnmatchedName && !hasRenderedSelectedOption && selectedLabel && selectValue && (
                    <option value={selectValue} disabled style={{ fontStyle: 'italic', color: '#374151' }}>
                        {selectedLabel} (seleção atual)
                    </option>
                )}
                {selectedIneligibleOption && (
                    <option value={selectedIneligibleOption.publisher.id} disabled style={{ fontStyle: 'italic', color: '#DC2626' }}>
                        ⚠️ {selectedIneligibleOption.publisher.name} ({selectedIneligibleOption.reason || 'não elegível no contexto'})
                    </option>
                )}
                {visibleOptions.map(({ publisher: p, cooldownInfo, samePartBlocked, highVisibilityBlocked, highVisibilityConflictPart, highVisibilityConflictDate, sectionBlocked, engineGateReason, mechanicalAssignment, mechanicalConflictLevel }) => {
                    // Marcadores de gate relaxável: o motor pularia enquanto houver alternativa; manual continua livre.
                    const gateIcon = samePartBlocked ? '🔁 ' : highVisibilityBlocked ? '⭐ ' : sectionBlocked ? '🧩 ' : engineGateReason ? '↔️ ' : '';
                    const candAv = mechanicalAssignment || findAvAssignmentForPublisher(avAssignments, p.id, p.name, part.weekId, part.date);
                    const avLevel = candAv ? (mechanicalConflictLevel || candAv.absorptionLevel || getMechanicalAbsorptionLevel(candAv.type, candAv.label)) : 0;
                    const avIcon = candAv ? (avLevel >= 3 ? '🎧 ' : '🎤 ') : '';
                    const icon = `${gateIcon}${avIcon}${cooldownInfo?.isInCooldown ? '⏳ ' : ''}`;
                    const avTitle = candAv ? `🎧 Apoio nesta reunião (nível ${avLevel}/4): ${candAv.label} — ${getMechanicalAbsorptionDescription(avLevel)}` : '';
                    const gateTitle = samePartBlocked ? '🔁 Fez esta mesma parte em ±4 sem. — motor evita repetir'
                        : highVisibilityBlocked ? `⭐ Alta visibilidade: ${highVisibilityConflictPart || 'Presidente/EBC'} em ${highVisibilityConflictDate || 'semana próxima'} — motor evita colar Presidência e Dirigente EBC`
                        : sectionBlocked ? '🧩 Deve outras partes da seção — motor prefere rodar'
                        : engineGateReason ? `↔️ ${engineGateReason}` : '';
                    const horizonBlocks = optionHorizonBlocks.get(p.id) || '';

                    return (
                        <option
                            key={p.id}
                            value={p.id}
                            style={{
                                color: gateIcon ? '#a16207' : (candAv ? '#b45309' : 'inherit'),
                                fontStyle: 'normal',
                                fontWeight: cooldownInfo?.isInCooldown ? 'bold' : 'normal'
                            }}
                            title={[gateTitle, avTitle, cooldownInfo?.isInCooldown
                                ? ((cooldownInfo.lastDate || '') <= toLocalISODate()
                                    ? `⏳ Participações Passadas: Fez ${cooldownInfo.lastPartType} na ${cooldownInfo.weekDisplay || formatWeekFromDate(cooldownInfo.lastDate || '')} `
                                    : `⏳ Designações Futuras: Designado para ${cooldownInfo.lastPartType} na ${cooldownInfo.weekDisplay || formatWeekFromDate(cooldownInfo.lastDate || '')} `)
                                : (gateTitle || avTitle ? '' : '✅ Elegível')].filter(Boolean).join(' · ')}
                        >
                            {icon}{p.name}{horizonBlocks ? `  ${horizonBlocks}` : ''}
                        </option>
                    );
                })}
                {refusedOverrideOptions.length > 0 && (
                    <optgroup label="⚠️ Recusou / bloqueado na troca nesta semana (forçar redesignação)">
                        {refusedOverrideOptions.map(({ publisher: p, reason, refusalDetails5W }) => (
                            <option
                                key={`refused-${p.id}`}
                                value={p.id}
                                style={{ color: '#b91c1c', fontStyle: 'italic' }}
                                title={`${refusalDetails5W ? refusalDetails5W.tooltipText : `⚠️ ${reason || 'Recusou ou foi bloqueado nesta semana'}`}\n\n(O motor continua pulando este publicador; selecione apenas para forçar a redesignação manualmente.)`}
                            >
                                ⚠️ {p.name} ({refusalDetails5W?.dropdownTag || 'recusou/bloqueado — forçar'})
                            </option>
                        ))}
                    </optgroup>
                )}
            </select>

            {textualConstraintSummary.active && (
                <Tooltip content={`Regra textual ativa: ${textualConstraintSummary.labels.join(', ')}`}>
                    <span
                        style={{
                            cursor: 'help',
                            background: 'rgba(168, 85, 247, 0.16)',
                            color: '#7c3aed',
                            borderRadius: '999px',
                            height: '20px',
                            padding: '0 8px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '10px',
                            fontWeight: 700,
                            letterSpacing: '0.2px',
                            flexShrink: 0,
                            border: '1px solid rgba(124, 58, 237, 0.35)'
                        }}
                    >
                        REGRA
                    </span>
                </Tooltip>
            )}

            {Boolean(profileNotificationTargetName) && (
                <ProfileChangeTooltipChip
                    notifications={profileChangeNotifications}
                    publisherName={profileNotificationTargetName}
                    tone="light"
                    onDismiss={onDismissProfileNotification}
                />
            )}

            {/* Ícone de ajuda com tooltip dinâmico (HTML/JSX) — lazy para só renderizar quando aberto */}
            <Tooltip content={renderTooltipContent}>
                <span
                    style={{
                        cursor: 'help',
                        background: showUnmatchedName ? 'rgba(248, 113, 113, 0.2)' : (eligibilityInfo?.eligible === false ? 'rgba(239, 68, 68, 0.2)' : 'rgba(107, 114, 128, 0.2)'),
                        color: showUnmatchedName ? '#f87171' : (eligibilityInfo?.eligible === false ? '#ef4444' : '#6b7280'),
                        borderRadius: '50%',
                        width: '20px',
                        height: '20px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '12px',
                        fontWeight: 'bold',
                        flexShrink: 0,
                        border: showUnmatchedName ? '1px solid rgba(248, 113, 113, 0.4)' : (eligibilityInfo?.eligible === false ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(107, 114, 128, 0.3)')
                    }}
                >
                    {showUnmatchedName ? '!' : '?'}
                </span>
            </Tooltip>
            {isPastWeek && (
                <Tooltip content={<div style={{ fontSize: '12px', padding: '4px' }}>📅 Semana passada — disponibilidade não verificada.<br/>A lista mostra todos os publicadores elegíveis, sem filtrar por indisponibilidade.</div>}>
                    <span
                        style={{
                            cursor: 'help',
                            background: 'rgba(234, 179, 8, 0.15)',
                            color: '#ca8a04',
                            borderRadius: '50%',
                            width: '20px',
                            height: '20px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '12px',
                            flexShrink: 0,
                            border: '1px solid rgba(234, 179, 8, 0.4)'
                        }}
                    >
                        📅
                    </span>
                </Tooltip>
            )}
        </div>
    );
};

export const PublisherSelect = React.memo(PublisherSelectInner, (prev, next) => (
    prev.part === next.part &&
    prev.publishers === next.publishers &&
    prev.value === next.value &&
    prev.displayName === next.displayName &&
    prev.disabled === next.disabled &&
    prev.weekParts === next.weekParts &&
    prev.allParts === next.allParts &&
    prev.history === next.history &&
    prev.profileChangeNotifications === next.profileChangeNotifications &&
    prev.refusalEntries === next.refusalEntries &&
    prev.avAssignments === next.avAssignments &&
    prev.ignoreEngineRules === next.ignoreEngineRules &&
    prev.style?.border === next.style?.border
));
