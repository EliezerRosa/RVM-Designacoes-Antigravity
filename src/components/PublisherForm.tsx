import { useState, useEffect, useCallback } from 'react'
import type { Condition, Funcao, Gender, Publisher, PublisherPrivileges, PublisherPrivilegesBySection } from '../types'
import { getWeekMondayId, canDisplayElderStudentPartsPrivilege, confirmPresidePrivilegeChange } from '../services/eligibilityService'
import {
    CANONICAL_PRIVILEGE_CATALOG,
    isPrivilegeAllowedForPublisher,
    normalizeCanonicalProfile,
    projectLegacyPrivilegesFromCanonical,
    type CanonicalPrivilegeDomain,
    type CanonicalPrivilegeKey,
} from '../contracts/canonicalPublisherContract'
import { curatorKnowledgeBaseService, type CuratorProfile } from '../services/curatorKnowledgeBaseService'
import { congregationRoleService, type CongregationRole } from '../services/congregationRoleService'
import { RoleManagerModal } from './admin/RoleManagerModal'

type PrivilegeDomainTab = 'midweek' | 'weekend' | 'support' | 'field_cleaning'

const PRIVILEGE_DOMAIN_TABS: ReadonlyArray<{
    id: PrivilegeDomainTab
    label: string
    domains: CanonicalPrivilegeDomain[]
}> = [
    { id: 'midweek', label: 'Meio de Semana (18)', domains: ['midweek'] },
    { id: 'weekend', label: 'Fim de Semana (6)', domains: ['weekend'] },
    { id: 'support', label: 'Apoio & A/V (9)', domains: ['support'] },
    { id: 'field_cleaning', label: 'Campo & Limpeza (4)', domains: ['field', 'cleaning'] },
]

function inferExtendedPrivilegesFromLegacy(p: Publisher): CanonicalPrivilegeKey[] {
    const out = new Set<CanonicalPrivilegeKey>()
    const subject = { gender: p.gender, condition: p.condition, isBaptized: p.isBaptized }
    const addIfAllowed = (key: CanonicalPrivilegeKey) => {
        if (isPrivilegeAllowedForPublisher(key, subject)) out.add(key)
    }
    if (p.privileges?.canPreside) addIfAllowed('midweek.chairman')
    if (p.privileges?.canConductCBS) addIfAllowed('midweek.cbs_conductor')
    if (p.privileges?.canReadCBS) addIfAllowed('midweek.cbs_reader')
    if (p.privileges?.canPray) {
        addIfAllowed('midweek.prayer')
        addIfAllowed('midweek.open_prayer')
        addIfAllowed('midweek.close_prayer')
    }
    if (p.privileges?.canGiveTalks) {
        if (p.privilegesBySection?.canParticipateInTreasures) {
            addIfAllowed('midweek.treasures_talk')
            addIfAllowed('midweek.gems')
        }
        if (p.privilegesBySection?.canParticipateInLife) {
            addIfAllowed('midweek.life_talk')
            addIfAllowed('midweek.local_needs')
        }
        if (p.privilegesBySection?.canParticipateInMinistry) {
            addIfAllowed('midweek.ministry_discussion')
        }
    }
    if (p.privileges?.canGiveStudentTalks) addIfAllowed('midweek.student_talk')
    if (p.privilegesBySection?.canParticipateInTreasures) addIfAllowed('midweek.bible_reading')
    if (p.privilegesBySection?.canParticipateInMinistry) {
        addIfAllowed('midweek.student_init_call')
        addIfAllowed('midweek.student_return_visit')
        addIfAllowed('midweek.student_bible_study')
        addIfAllowed('midweek.student_helper')
    }
    return Array.from(out).sort()
}

function syncCanonicalAndLegacyPrivileges(
    prev: Publisher,
    rawExtPrivs: ReadonlyArray<CanonicalPrivilegeKey>,
    overrides?: {
        gender?: Gender
        condition?: Condition
        isBaptized?: boolean
        elderCanDoStudentParts?: boolean
    }
): Publisher {
    const gender = overrides?.gender ?? prev.gender
    const condition = overrides?.condition ?? prev.condition
    const isBaptized = overrides?.isBaptized ?? prev.isBaptized
    const existingElderStudent =
        overrides?.elderCanDoStudentParts !== undefined
            ? overrides.elderCanDoStudentParts
            : Boolean(prev.privileges?.elderCanDoStudentParts)

    const allowedExtPrivs = rawExtPrivs.filter((k) =>
        isPrivilegeAllowedForPublisher(k, { gender, condition, isBaptized })
    )
    const { privileges, privilegesBySection, isHelperOnly } = projectLegacyPrivilegesFromCanonical(
        allowedExtPrivs,
        {
            gender,
            condition,
            isBaptized,
            preserveElderStudentParts: true,
            existingElderCanDoStudentParts: existingElderStudent,
        }
    )
    const canonicalProfile = normalizeCanonicalProfile({
        ...(prev.canonicalProfile || {}),
        serviceStatus: !prev.isServing
            ? 'inactive'
            : (prev.canonicalProfile?.serviceStatus && prev.canonicalProfile.serviceStatus !== 'unbaptized_publisher' && isBaptized
                ? prev.canonicalProfile.serviceStatus
                : isBaptized
                    ? 'baptized_publisher'
                    : 'unbaptized_publisher'),
        extendedPrivileges: allowedExtPrivs,
        updatedAt: new Date().toISOString(),
    })

    return {
        ...prev,
        gender,
        condition,
        isBaptized,
        isHelperOnly,
        privileges,
        privilegesBySection,
        canonicalProfile,
    }
}

interface PublisherFormProps {
    publisher: Publisher | null
    publishers: Publisher[]  // All publishers for parent selection
    onSave: (publisher: Publisher) => void
    onCancel: () => void
}

const defaultPrivileges: PublisherPrivileges = {
    canGiveTalks: false,
    canGiveStudentTalks: true,  // Padrão: true para maioria dos publicadores
    canConductCBS: false,
    canReadCBS: false,
    canPray: false,
    canPreside: false,
    elderCanDoStudentParts: false,
}

const defaultPrivilegesBySection: PublisherPrivilegesBySection = {
    canParticipateInTreasures: true,
    canParticipateInMinistry: true,
    canParticipateInLife: true,
}

const emptyPublisher: Publisher = {
    id: '',
    name: '',
    gender: 'brother',
    condition: 'Publicador',
    funcao: null,
    phone: '',
    email: '',
    isBaptized: false,
    isServing: true,
    ageGroup: 'Adulto',
    parentIds: [],
    isHelperOnly: false,
    canPairWithNonParent: true,
    privileges: { ...defaultPrivileges },
    privilegesBySection: { ...defaultPrivilegesBySection },
    availability: { mode: 'always', exceptionDates: [], availableDates: [] },
    aliases: [],
    isNotQualified: false,
    requestedNoParticipation: false,
    isIndefinitelyPaused: false,
    indefinitePauseReason: '',
    syntheticProfiles: [],
}

// Defensivo: dados legados podem nao ter availability, subcampos completos ou canonicalProfile.
function normalizePublisher(p: Publisher): Publisher {
    const base: Publisher = {
        ...emptyPublisher,
        ...p,
        privileges: { ...defaultPrivileges, ...p.privileges },
        privilegesBySection: { ...defaultPrivilegesBySection, ...p.privilegesBySection },
        availability: {
            mode: p.availability?.mode ?? 'always',
            exceptionDates: p.availability?.exceptionDates ?? [],
            availableDates: p.availability?.availableDates ?? [],
        },
        syntheticProfiles: p.syntheticProfiles ?? [],
    }
    const hasExt = Array.isArray(p.canonicalProfile?.extendedPrivileges)
    if (hasExt) {
        return {
            ...base,
            canonicalProfile: normalizeCanonicalProfile(p.canonicalProfile!),
        }
    }
    const inferred = inferExtendedPrivilegesFromLegacy(base)
    return {
        ...base,
        canonicalProfile: normalizeCanonicalProfile({
            ...(p.canonicalProfile || {}),
            serviceStatus: !base.isServing
                ? 'inactive'
                : base.isBaptized
                    ? 'baptized_publisher'
                    : 'unbaptized_publisher',
            extendedPrivileges: inferred,
        }),
    }
}

export default function PublisherForm({ publisher, publishers, onSave, onCancel }: PublisherFormProps) {
    const [formData, setFormData] = useState<Publisher>(() => normalizePublisher(publisher || emptyPublisher))
    const [curatorProfiles, setCuratorProfiles] = useState<CuratorProfile[]>([])
    const [availableRoles, setAvailableRoles] = useState<CongregationRole[]>([])
    const [isRoleModalOpen, setIsRoleModalOpen] = useState(false)
    const [privDomainTab, setPrivDomainTab] = useState<PrivilegeDomainTab>('midweek')
    const [newExceptionDate, setNewExceptionDate] = useState('')
    const [newAvailableDate, setNewAvailableDate] = useState('')
    const [newAlias, setNewAlias] = useState('')

    const loadRoles = useCallback(async () => {
        try {
            const list = await congregationRoleService.listRoles()
            setAvailableRoles(list)
        } catch (err) {
            console.warn('[PublisherForm] Erro ao carregar funções:', err)
        }
    }, [])

    useEffect(() => {
        curatorKnowledgeBaseService.fetchCuratorProfiles().then(setCuratorProfiles).catch(console.error);
        loadRoles();
    }, [loadRoles])

    useEffect(() => {
        if (publisher) {
            setFormData(normalizePublisher(publisher))
        }
    }, [publisher])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target
        const checked = type === 'checkbox' ? (e.target as HTMLInputElement).checked : undefined

        if (name === 'gender') {
            const nextGender = value as Gender
            setFormData(prev => {
                const currentExt = prev.canonicalProfile?.extendedPrivileges ?? inferExtendedPrivilegesFromLegacy(prev)
                return syncCanonicalAndLegacyPrivileges(prev, currentExt, {
                    gender: nextGender,
                    elderCanDoStudentParts: nextGender === 'brother' ? Boolean(prev.privileges?.elderCanDoStudentParts) : false,
                })
            })
            return
        }

        if (name === 'condition') {
            const nextCondition = value as Condition
            setFormData(prev => {
                const currentExt = prev.canonicalProfile?.extendedPrivileges ?? inferExtendedPrivilegesFromLegacy(prev)
                const elderCanDoStudentParts = canDisplayElderStudentPartsPrivilege(nextCondition)
                    ? Boolean(prev.privileges.elderCanDoStudentParts)
                    : false
                return syncCanonicalAndLegacyPrivileges(prev, currentExt, {
                    condition: nextCondition,
                    elderCanDoStudentParts,
                })
            })
            return
        }

        if (name === 'isBaptized') {
            const nextBaptized = Boolean(checked)
            setFormData(prev => {
                const currentExt = prev.canonicalProfile?.extendedPrivileges ?? inferExtendedPrivilegesFromLegacy(prev)
                return syncCanonicalAndLegacyPrivileges(prev, currentExt, {
                    isBaptized: nextBaptized,
                })
            })
            return
        }

        if (name === 'privileges.elderCanDoStudentParts') {
            setFormData(prev => {
                const currentExt = prev.canonicalProfile?.extendedPrivileges ?? inferExtendedPrivilegesFromLegacy(prev)
                return syncCanonicalAndLegacyPrivileges(prev, currentExt, {
                    elderCanDoStudentParts: Boolean(checked),
                })
            })
            return
        }

        if (name.startsWith('privileges.')) {
            const key = name.split('.')[1] as keyof PublisherPrivileges
            setFormData(prev => ({
                ...prev,
                privileges: {
                    ...prev.privileges,
                    [key]: checked
                }
            }))
        } else if (name.startsWith('section.')) {
            const key = name.split('.')[1] as keyof PublisherPrivilegesBySection
            setFormData(prev => ({
                ...prev,
                privilegesBySection: {
                    ...prev.privilegesBySection,
                    [key]: checked
                }
            }))
        } else {
            setFormData(prev => ({
                ...prev,
                [name]: type === 'checkbox' ? checked : value
            }))
        }
    }

    const handleToggleCanonicalPrivilege = (privKey: CanonicalPrivilegeKey) => {
        if (privKey === 'midweek.chairman' || privKey === 'midweek.chairman_aux') {
            const currentVal = (formData.canonicalProfile?.extendedPrivileges ?? []).includes(privKey)
            const confirmed = confirmPresidePrivilegeChange(
                formData.name || 'este publicador',
                currentVal,
                formData.condition
            )
            if (!confirmed) return
        }

        setFormData(prev => {
            const currentExt = prev.canonicalProfile?.extendedPrivileges ?? inferExtendedPrivilegesFromLegacy(prev)
            const hasKey = currentExt.includes(privKey)
            const nextExt = hasKey
                ? currentExt.filter(k => k !== privKey)
                : [...currentExt, privKey]
            return syncCanonicalAndLegacyPrivileges(prev, nextExt)
        })
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        const currentExt = formData.canonicalProfile?.extendedPrivileges ?? inferExtendedPrivilegesFromLegacy(formData)
        const synced = syncCanonicalAndLegacyPrivileges(formData, currentExt)
        onSave(synced)
    }

    return (
        <div className="modal-overlay">
            <div className="modal">
                <div className="modal-header">
                    <h2>{publisher ? 'Editar Publicador' : 'Novo Publicador'}</h2>
                    <button className="modal-close" onClick={onCancel}>&times;</button>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="modal-body">
                        <div className="form-group">
                            <label>Nome Completo *</label>
                            <input
                                type="text"
                                name="name"
                                value={formData.name}
                                onChange={handleChange}
                                required
                                placeholder="Ex: João Silva"
                            />
                        </div>

                        <div className="form-row">
                            <div className="form-group">
                                <label>Gênero</label>
                                <select name="gender" value={formData.gender} onChange={handleChange}>
                                    <option value="brother">Irmão</option>
                                    <option value="sister">Irmã</option>
                                </select>
                            </div>

                            <div className="form-group">
                                <label>Condição</label>
                                <select name="condition" value={formData.condition} onChange={handleChange}>
                                    <option value="Publicador">Publicador</option>
                                    <option value="Servo Ministerial">Servo Ministerial</option>
                                    <option value="Ancião">Ancião</option>
                                </select>
                            </div>
                        </div>

                        {formData.gender === 'brother' && (() => {
                            const normalizedCond = formData.condition === 'Anciao' ? 'Ancião' : formData.condition;
                            const eligible = availableRoles.filter(r => r.allowedConditions.includes(normalizedCond as any));
                            if (eligible.length === 0) return null;

                            return (
                                <div className="form-row">
                                    <div className="form-group" style={{ width: '100%' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                            <label style={{ margin: 0 }}>Função Congregacional</label>
                                            <button
                                                type="button"
                                                onClick={() => setIsRoleModalOpen(true)}
                                                style={{
                                                    background: 'none',
                                                    border: 'none',
                                                    color: '#38bdf8',
                                                    cursor: 'pointer',
                                                    fontSize: '0.8rem',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '4px',
                                                    padding: 0,
                                                    fontWeight: 500,
                                                }}
                                                title="Gerenciar funções cadastradas no sistema"
                                            >
                                                ⚙️ Gerenciar Funções
                                            </button>
                                        </div>
                                        <select
                                            name="funcao"
                                            value={formData.funcao || ''}
                                            onChange={(e) => setFormData(prev => ({ ...prev, funcao: (e.target.value || null) as Funcao }))}
                                        >
                                            <option value="">Sem função específica</option>
                                            {eligible.map(r => (
                                                <option key={r.id} value={r.name}>{r.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            );
                        })()}

                        <div className="form-row">
                            <div className="form-group">
                                <label>Telefone</label>
                                <input
                                    type="tel"
                                    name="phone"
                                    value={formData.phone}
                                    onChange={handleChange}
                                    placeholder="(27) 99999-9999"
                                />
                            </div>

                            <div className="form-group">
                                <label>E-mail (Google)</label>
                                <input
                                    type="email"
                                    name="email"
                                    value={formData.email || ''}
                                    onChange={handleChange}
                                    placeholder="exemplo@gmail.com"
                                    title="E-mail usado pelo publicador para login Google. Vincula o usuário ao registro nos portais (confirmação, disponibilidade)."
                                />
                            </div>

                            <div className="form-group">
                                <label>Faixa Etária</label>
                                <select name="ageGroup" value={formData.ageGroup} onChange={handleChange}>
                                    <option value="Adulto">Adulto</option>
                                    <option value="Jovem">Jovem</option>
                                    <option value="Criança">Criança</option>
                                </select>
                            </div>
                        </div>

                        <div className="form-group">
                            <div className="checkbox-group">
                                <label className="checkbox-item">
                                    <input
                                        type="checkbox"
                                        name="isBaptized"
                                        checked={formData.isBaptized}
                                        onChange={handleChange}
                                    />
                                    Batizado
                                </label>
                                <label className="checkbox-item">
                                    <input
                                        type="checkbox"
                                        name="isServing"
                                        checked={formData.isServing}
                                        onChange={handleChange}
                                    />
                                    Ativo
                                </label>
                                <label className="checkbox-item">
                                    <input
                                        type="checkbox"
                                        name="isHelperOnly"
                                        checked={formData.isHelperOnly}
                                        onChange={handleChange}
                                    />
                                    Apenas Ajudante
                                </label>
                            </div>
                        </div>

                        <h4 style={{ marginBottom: 'var(--spacing-md)', marginTop: 'var(--spacing-lg)', color: 'var(--color-warning)' }}>
                            🚫 Status de Participação
                        </h4>
                        <div className="form-group">
                            <div className="checkbox-group">
                                <label className="checkbox-item" style={{ color: formData.isNotQualified ? 'var(--color-warning)' : 'inherit' }}>
                                    <input
                                        type="checkbox"
                                        name="isNotQualified"
                                        checked={formData.isNotQualified || false}
                                        onChange={handleChange}
                                    />
                                    ⚠️ Não Apto para Participar
                                </label>
                                <label className="checkbox-item" style={{ color: formData.requestedNoParticipation ? 'var(--color-warning)' : 'inherit' }}>
                                    <input
                                        type="checkbox"
                                        name="requestedNoParticipation"
                                        checked={formData.requestedNoParticipation || false}
                                        onChange={handleChange}
                                    />
                                    🙅 Pediu para Não Participar
                                </label>
                                <label className="checkbox-item" style={{ color: formData.isIndefinitelyPaused ? 'var(--color-error)' : 'inherit' }}>
                                    <input
                                        type="checkbox"
                                        name="isIndefinitelyPaused"
                                        checked={formData.isIndefinitelyPaused || false}
                                        onChange={handleChange}
                                    />
                                    ⏸️ Pausado (Admin)
                                </label>
                            </div>
                        </div>

                        {formData.isIndefinitelyPaused && (
                            <div className="form-group" style={{ marginTop: '-10px' }}>
                                <label style={{ color: 'var(--color-error)' }}>Motivo da Pausa (Admin) *</label>
                                <input
                                    type="text"
                                    name="indefinitePauseReason"
                                    value={formData.indefinitePauseReason || ''}
                                    onChange={handleChange}
                                    required={formData.isIndefinitelyPaused}
                                    placeholder="Ex: Mudança temporária, Viagem longa..."
                                    style={{ borderColor: 'var(--color-error)' }}
                                />
                            </div>
                        )}

                        {/* Youth & Parent Settings - only visible for non-adults */}
                        {(formData.ageGroup === 'Jovem' || formData.ageGroup === 'Crianca') && (
                            <>
                                <h4 style={{ marginBottom: 'var(--spacing-md)', marginTop: 'var(--spacing-lg)', color: 'var(--primary-500)' }}>
                                    👨‍👩‍👧 Configurações de Jovem/Criança
                                </h4>
                                <div className="form-group">
                                    <div className="checkbox-group">
                                        <label className="checkbox-item">
                                            <input
                                                type="checkbox"
                                                name="canPairWithNonParent"
                                                checked={formData.canPairWithNonParent}
                                                onChange={handleChange}
                                            />
                                            ✅ Liberado(a) pelos pais para participar com outro par (não apenas com os pais)
                                        </label>
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="form-label">Pais/Responsáveis</label>

                                    {/* Phase 3.4: Display current parents above dropdown */}
                                    {formData.parentIds && formData.parentIds.length > 0 && (
                                        <div style={{
                                            marginBottom: '8px',
                                            padding: '8px 12px',
                                            background: 'rgba(34, 197, 94, 0.1)',
                                            borderRadius: '6px',
                                            fontSize: '0.85rem',
                                            color: 'var(--success-500)'
                                        }}>
                                            <strong>✓ Selecionados:</strong>{' '}
                                            {formData.parentIds.map(id => {
                                                const parent = publishers.find(p => p.id === id);
                                                return parent?.name || id;
                                            }).join(', ')}
                                        </div>
                                    )}

                                    <select
                                        multiple
                                        value={formData.parentIds || []}
                                        onChange={(e) => {
                                            const selected = Array.from(e.target.selectedOptions, option => option.value);
                                            setFormData(prev => ({
                                                ...prev,
                                                parentIds: selected
                                            }));
                                        }}
                                        style={{
                                            width: '100%',
                                            minHeight: '120px',
                                            padding: '8px',
                                            borderRadius: '8px',
                                            border: '1px solid var(--border-color)',
                                            background: 'var(--bg-secondary)',
                                            color: 'var(--text-primary)',
                                        }}
                                    >
                                        {/* Phase 3.7: Sort parents alphabetically */}
                                        {publishers
                                            .filter(p => p.ageGroup === 'Adulto' && p.id !== formData.id)
                                            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                                            .map(p => (
                                                <option key={p.id} value={p.id}>
                                                    {p.name} ({p.gender === 'brother' ? 'Irmão' : 'Irmã'})
                                                </option>
                                            ))
                                        }
                                    </select>
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                        Ctrl+Click para selecionar múltiplos. Selecione os pais ou responsáveis deste jovem/criança.
                                    </p>
                                </div>
                            </>
                        )}

                        {/* Spouse Settings */}
                        <h4 style={{ marginBottom: 'var(--spacing-md)', marginTop: 'var(--spacing-lg)', color: 'var(--primary-500)' }}>
                            👫 Cônjuge
                        </h4>
                        <div className="form-group">
                            {formData.spouseId && (
                                <div style={{
                                    marginBottom: '8px',
                                    padding: '8px 12px',
                                    background: 'rgba(236, 72, 153, 0.1)',
                                    borderRadius: '6px',
                                    fontSize: '0.85rem',
                                    color: '#db2777'
                                }}>
                                    <strong>✓ Cônjuge:</strong>{' '}
                                    {publishers.find(p => p.id === formData.spouseId)?.name || formData.spouseId}
                                </div>
                            )}
                            <select
                                value={formData.spouseId || ''}
                                onChange={(e) => setFormData(prev => ({ ...prev, spouseId: e.target.value || undefined }))}
                                style={{
                                    width: '100%',
                                    padding: '8px',
                                    borderRadius: '8px',
                                    border: '1px solid var(--border-color)',
                                    background: 'var(--bg-secondary)',
                                    color: 'var(--text-primary)',
                                }}
                            >
                                <option value="">— Nenhum —</option>
                                {publishers
                                    .filter(p => p.id !== formData.id)
                                    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
                                    .map(p => (
                                        <option key={p.id} value={p.id}>
                                            {p.name} ({p.gender === 'brother' ? 'Irmão' : 'Irmã'})
                                        </option>
                                    ))
                                }
                            </select>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                Casais podem ser ajudantes um do outro mesmo sendo de gêneros diferentes.
                            </p>
                        </div>

                        {/* Filhos/Dependentes vinculados (derivado, somente leitura) */}
                        {formData.id && (() => {
                            const filhos = publishers.filter(p =>
                                (p.parentIds ?? []).includes(formData.id!)
                            );
                            if (filhos.length === 0) return null;
                            return (
                                <div style={{
                                    marginTop: '12px',
                                    padding: '10px 12px',
                                    background: 'rgba(139, 92, 246, 0.08)',
                                    borderRadius: '8px',
                                    fontSize: '0.85rem',
                                    color: '#7c3aed',
                                }}>
                                    <strong>👶 Filhos/Dependentes vinculados:</strong>
                                    <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                                        {filhos.map(f => (
                                            <span key={f.id} style={{
                                                padding: '2px 8px',
                                                background: 'rgba(139, 92, 246, 0.15)',
                                                borderRadius: '12px',
                                                fontSize: '0.8rem',
                                            }}>
                                                {f.name}
                                            </span>
                                        ))}
                                    </div>
                                    <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                        Pai/mãe e filhos podem ser ajudantes um do outro.
                                    </p>
                                </div>
                            );
                        })()}

                        {/* Perfis Sintéticos Curador IA (Multi-Seleção) */}
                        <div style={{
                            marginTop: 'var(--spacing-lg)',
                            marginBottom: 'var(--spacing-md)',
                            padding: '16px',
                            background: 'rgba(139, 92, 246, 0.05)',
                            border: '1px solid rgba(139, 92, 246, 0.25)',
                            borderRadius: '12px'
                        }}>
                            <h4 style={{ margin: '0 0 6px 0', color: '#8b5cf6', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.05rem' }}>
                                <span>🧠</span> Perfis Sintéticos do Curador IA (+1)
                            </h4>
                            <p style={{ margin: '0 0 12px 0', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                                Associe perfis pedagógicos e estilos típicos aplicáveis a este publicador. O Curador IA usará estes perfis como <strong>ponto de partida determinístico (+300 pts)</strong>, mantendo flexibilidade na análise.
                            </p>

                            {/* Tags selecionadas */}
                            {formData.syntheticProfiles && formData.syntheticProfiles.length > 0 && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                                    {formData.syntheticProfiles.map(profileId => {
                                        const profile = curatorProfiles.find(p => p.id === profileId);
                                        const label = profile?.nome || profileId;
                                        return (
                                            <span 
                                                key={profileId}
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '6px',
                                                    padding: '4px 10px',
                                                    background: '#8b5cf6',
                                                    color: '#ffffff',
                                                    borderRadius: '20px',
                                                    fontSize: '0.85rem',
                                                    fontWeight: 500,
                                                    boxShadow: '0 2px 4px rgba(139, 92, 246, 0.2)'
                                                }}
                                                title={profile?.descricao}
                                            >
                                                <span>💎 {label}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setFormData(prev => ({
                                                            ...prev,
                                                            syntheticProfiles: (prev.syntheticProfiles || []).filter(id => id !== profileId)
                                                        }));
                                                    }}
                                                    style={{
                                                        background: 'rgba(255, 255, 255, 0.25)',
                                                        border: 'none',
                                                        borderRadius: '50%',
                                                        width: '18px',
                                                        height: '18px',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        cursor: 'pointer',
                                                        color: '#ffffff',
                                                        fontSize: '12px',
                                                        padding: 0,
                                                        lineHeight: 1
                                                    }}
                                                >
                                                    ×
                                                </button>
                                            </span>
                                        );
                                    })}
                                </div>
                            )}

                            {/* Dropdown seletor para adicionar (+1) */}
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <select
                                    value=""
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        if (!val) return;
                                        setFormData(prev => ({
                                            ...prev,
                                            syntheticProfiles: Array.from(new Set([...(prev.syntheticProfiles || []), val]))
                                        }));
                                    }}
                                    style={{
                                        width: '100%',
                                        padding: '10px 12px',
                                        borderRadius: '8px',
                                        border: '1px solid rgba(139, 92, 246, 0.3)',
                                        background: 'var(--bg-secondary)',
                                        color: 'var(--text-primary)',
                                        fontSize: '0.9rem'
                                    }}
                                >
                                    <option value="">➕ Selecionar perfil aplicável para adicionar (+1)...</option>
                                    {curatorProfiles
                                        .filter(p => p.id !== 'nenhum' && !(formData.syntheticProfiles || []).includes(p.id))
                                        .map(p => (
                                            <option key={p.id} value={p.id}>
                                                [{p.categoria}] {p.nome} — {p.descricao.substring(0, 70)}...
                                            </option>
                                        ))
                                    }
                                </select>
                            </div>
                        </div>

                        {/* Availability Settings */}
                        <h4 style={{ marginBottom: 'var(--spacing-md)', marginTop: 'var(--spacing-lg)', color: 'var(--info-500)' }}>
                            📅 Disponibilidade
                        </h4>
                        {formData.availabilityMeta && (
                            <div style={{
                                fontSize: '12px',
                                color: 'var(--text-secondary)',
                                marginBottom: 'var(--spacing-sm)',
                                padding: '6px 10px',
                                background: 'rgba(59,130,246,0.08)',
                                borderLeft: '3px solid #3b82f6',
                                borderRadius: '4px',
                            }}>
                                Atualizado em {new Date(formData.availabilityMeta.updatedAt).toLocaleString('pt-BR')} por <strong>{formData.availabilityMeta.updatedBy}</strong>
                                {formData.availabilityMeta.source && ` · origem: ${formData.availabilityMeta.source}`}
                            </div>
                        )}
                        <div style={{ marginBottom: '12px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            <em>Nota: A disponibilidade é organizada por semanas. Independentemente do dia escolhido, o sistema registrará a <strong>semana correspondente (iniciada na segunda-feira)</strong>.</em>
                        </div>
                        <div className="form-group">
                            <label className="form-label">Datas Indisponíveis</label>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                                <input
                                    type="date"
                                    value={newExceptionDate}
                                    onChange={(e) => setNewExceptionDate(e.target.value)}
                                    style={{
                                        flex: 1,
                                        padding: '8px',
                                        borderRadius: '8px',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-secondary)',
                                        color: 'var(--text-primary)',
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (newExceptionDate) {
                                            const weekId = getWeekMondayId(newExceptionDate);
                                            // Check for conflict with available dates
                                            if (formData.availability.availableDates?.some(d => getWeekMondayId(d) === weekId)) {
                                                alert('⚠️ Esta semana já está na lista de Disponíveis. Remova-a primeiro.');
                                                return;
                                            }
                                            if (!formData.availability.exceptionDates.some(d => getWeekMondayId(d) === weekId)) {
                                                setFormData(prev => ({
                                                    ...prev,
                                                    availability: {
                                                        ...prev.availability,
                                                        exceptionDates: [...prev.availability.exceptionDates, weekId].sort()
                                                    }
                                                }));
                                                setNewExceptionDate('');
                                            }
                                        }
                                    }}
                                    style={{
                                        padding: '8px 16px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: 'var(--primary-500)',
                                        color: 'white',
                                        cursor: 'pointer',
                                    }}
                                >
                                    ➕ Adicionar
                                </button>
                            </div>

                            {formData.availability.exceptionDates.length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                    {formData.availability.exceptionDates.map((date, idx) => (
                                        <span
                                            key={idx}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                padding: '4px 10px',
                                                borderRadius: '16px',
                                                background: 'rgba(239, 68, 68, 0.1)',
                                                color: 'var(--danger-500)',
                                                fontSize: '0.85rem',
                                            }}
                                        >
                                            📅 Semana de {new Date(date + 'T12:00:00').toLocaleDateString('pt-BR')}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        availability: {
                                                            ...prev.availability,
                                                            exceptionDates: prev.availability.exceptionDates.filter(d => d !== date)
                                                        }
                                                    }));
                                                }}
                                                style={{
                                                    background: 'none',
                                                    border: 'none',
                                                    color: 'var(--danger-500)',
                                                    cursor: 'pointer',
                                                    padding: '0 2px',
                                                    fontSize: '1rem',
                                                }}
                                            >
                                                ✕
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            ) : (
                                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Nenhuma data indisponível cadastrada. O publicador está disponível em todas as datas.
                                </p>
                            )}
                        </div>

                        {/* Available Dates (Positive Scale) */}
                        <div className="form-group">
                            <label className="form-label" style={{ color: 'var(--success-500)' }}>✅ Datas Disponíveis (Escala Positiva)</label>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                                <input
                                    type="date"
                                    value={newAvailableDate}
                                    onChange={(e) => setNewAvailableDate(e.target.value)}
                                    style={{
                                        flex: 1,
                                        padding: '8px',
                                        borderRadius: '8px',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-secondary)',
                                        color: 'var(--text-primary)',
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (newAvailableDate) {
                                            // Check for conflict with unavailable dates
                                            const weekId = getWeekMondayId(newAvailableDate);
                                            if (formData.availability.exceptionDates.some(d => getWeekMondayId(d) === weekId)) {
                                                alert('⚠️ Esta semana já está na lista de Indisponíveis. Remova-a primeiro.');
                                                return;
                                            }
                                            if (!formData.availability.availableDates?.some(d => getWeekMondayId(d) === weekId)) {
                                                setFormData(prev => ({
                                                    ...prev,
                                                    availability: {
                                                        ...prev.availability,
                                                        availableDates: [...(prev.availability.availableDates || []), weekId].sort()
                                                    }
                                                }));
                                                setNewAvailableDate('');
                                            }
                                        }
                                    }}
                                    style={{
                                        padding: '8px 16px',
                                        borderRadius: '8px',
                                        border: 'none',
                                        background: 'var(--success-500)',
                                        color: 'white',
                                        cursor: 'pointer',
                                    }}
                                >
                                    ➕ Adicionar
                                </button>
                            </div>

                            {formData.availability.availableDates && formData.availability.availableDates.length > 0 ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                    {formData.availability.availableDates.map((date, idx) => (
                                        <span
                                            key={idx}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                padding: '4px 10px',
                                                borderRadius: '16px',
                                                background: 'rgba(34, 197, 94, 0.1)',
                                                color: 'var(--success-500)',
                                                fontSize: '0.85rem',
                                            }}
                                        >
                                            ✅ Semana de {new Date(date + 'T12:00:00').toLocaleDateString('pt-BR')}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        availability: {
                                                            ...prev.availability,
                                                            availableDates: (prev.availability.availableDates || []).filter(d => d !== date)
                                                        }
                                                    }));
                                                }}
                                                style={{
                                                    background: 'none',
                                                    border: 'none',
                                                    color: 'var(--success-500)',
                                                    cursor: 'pointer',
                                                    padding: '0 2px',
                                                    fontSize: '1rem',
                                                }}
                                            >
                                                ✕
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            ) : (
                                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    Nenhuma data específica marcada como disponível.
                                </p>
                            )}
                        </div>

                        <h4 style={{ marginBottom: '8px', marginTop: 'var(--spacing-lg)' }}>
                            Privilégios Granulares (Padrão Canônico)
                        </h4>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
                            Espelho direto da Matriz de Privilégios ({(formData.canonicalProfile?.extendedPrivileges || []).length} ativo(s)). Itens incompatíveis com gênero, condição ou batismo são bloqueados automaticamente.
                        </p>

                        {canDisplayElderStudentPartsPrivilege(formData.condition) && (
                            <div className="form-group" style={{ marginBottom: '10px' }}>
                                <label className="checkbox-item" style={{
                                    background: 'rgba(59, 130, 246, 0.08)',
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: '1px dashed rgba(59, 130, 246, 0.3)'
                                }} title="Quando ativado, o ancião entra na regra de seca de 13 semanas (Faixa 0) para partes de estudante">
                                    <input
                                        type="checkbox"
                                        name="privileges.elderCanDoStudentParts"
                                        checked={Boolean(formData.privileges?.elderCanDoStudentParts)}
                                        onChange={handleChange}
                                    />
                                    Partes de Estudante <span style={{ fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>🎓 (Seca / Faixa 0)</span>
                                </label>
                            </div>
                        )}

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                            {PRIVILEGE_DOMAIN_TABS.map(tab => {
                                const isActive = privDomainTab === tab.id
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setPrivDomainTab(tab.id)}
                                        style={{
                                            padding: '5px 10px',
                                            borderRadius: '6px',
                                            border: isActive ? '1px solid var(--primary-500)' : '1px solid var(--border-color)',
                                            background: isActive ? 'var(--primary-500)' : 'var(--bg-secondary)',
                                            color: isActive ? '#ffffff' : 'var(--text-primary)',
                                            fontSize: '0.8rem',
                                            fontWeight: isActive ? 600 : 400,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {tab.label}
                                    </button>
                                )
                            })}
                        </div>

                        <div className="form-group">
                            <div className="checkbox-group" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '6px 12px' }}>
                                {(() => {
                                    const activeTab = PRIVILEGE_DOMAIN_TABS.find(t => t.id === privDomainTab) || PRIVILEGE_DOMAIN_TABS[0]
                                    const extSet = new Set(formData.canonicalProfile?.extendedPrivileges || [])
                                    return CANONICAL_PRIVILEGE_CATALOG
                                        .filter(item => activeTab.domains.includes(item.domain))
                                        .map(item => {
                                            const allowed = isPrivilegeAllowedForPublisher(item.key, {
                                                gender: formData.gender,
                                                condition: formData.condition,
                                                isBaptized: formData.isBaptized,
                                            })
                                            const checked = allowed && extSet.has(item.key)
                                            return (
                                                <label
                                                    key={item.key}
                                                    className="checkbox-item"
                                                    style={{ opacity: allowed ? 1 : 0.45, cursor: allowed ? 'pointer' : 'not-allowed' }}
                                                    title={allowed ? item.key : `Inelegível estruturalmente (${item.minCondition}, ${item.sexRule === 'male' ? 'irmão' : 'qualquer'}${item.requiresBaptism ? ', batizado' : ''})`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        disabled={!allowed}
                                                        onChange={() => handleToggleCanonicalPrivilege(item.key)}
                                                    />
                                                    <span>{item.label}</span>
                                                </label>
                                            )
                                        })
                                })()}
                            </div>
                        </div>

                        <div style={{
                            marginBottom: '12px',
                            padding: '8px 10px',
                            borderRadius: '6px',
                            background: 'var(--bg-secondary)',
                            fontSize: '0.78rem',
                            color: 'var(--text-muted)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '10px',
                        }}>
                            <span><strong>Projeção Seções RVM:</strong></span>
                            <span>Tesouros: {formData.privilegesBySection.canParticipateInTreasures ? 'Sim' : 'Não'}</span>
                            <span>· Ministério: {formData.privilegesBySection.canParticipateInMinistry ? 'Sim' : 'Não'}</span>
                            <span>· Nossa Vida: {formData.privilegesBySection.canParticipateInLife ? 'Sim' : 'Não'}</span>
                        </div>
                    </div>

                    {/* Aliases Section */}
                    <div className="form-section">
                        <h4 style={{ marginBottom: '12px', color: '#888' }}>📝 Aliases (Nomes Alternativos)</h4>
                        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                            <input
                                type="text"
                                placeholder="Adicionar nome alternativo..."
                                value={newAlias}
                                onChange={(e) => setNewAlias(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (newAlias.trim() && !formData.aliases.includes(newAlias.trim())) {
                                            setFormData(prev => ({
                                                ...prev,
                                                aliases: [...prev.aliases, newAlias.trim()]
                                            }));
                                            setNewAlias('');
                                        }
                                    }
                                }}
                                style={{ flex: 1 }}
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    if (newAlias.trim() && !formData.aliases.includes(newAlias.trim())) {
                                        setFormData(prev => ({
                                            ...prev,
                                            aliases: [...prev.aliases, newAlias.trim()]
                                        }));
                                        setNewAlias('');
                                    }
                                }}
                                className="btn-secondary"
                                style={{ padding: '8px 16px' }}
                            >
                                + Adicionar
                            </button>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {formData.aliases.length === 0 ? (
                                <span style={{ color: '#666', fontSize: '0.9em' }}>Nenhum alias cadastrado</span>
                            ) : (
                                formData.aliases.map((alias, idx) => (
                                    <span
                                        key={idx}
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            background: '#3b82f633',
                                            color: '#60a5fa',
                                            padding: '4px 10px',
                                            borderRadius: '16px',
                                            fontSize: '0.85em'
                                        }}
                                    >
                                        {alias}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setFormData(prev => ({
                                                    ...prev,
                                                    aliases: prev.aliases.filter((_, i) => i !== idx)
                                                }));
                                            }}
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                color: '#f87171',
                                                cursor: 'pointer',
                                                padding: '0 2px',
                                                fontSize: '14px'
                                            }}
                                            title="Remover alias"
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))
                            )}
                        </div>
                    </div>

                    <div className="modal-footer">
                        <button type="button" className="btn-secondary" onClick={onCancel}>
                            Cancelar
                        </button>
                        <button type="submit" className="btn-primary">
                            {publisher ? 'Salvar Alterações' : 'Criar Publicador'}
                        </button>
                    </div>
                </form>

                {isRoleModalOpen && (
                    <RoleManagerModal
                        isOpen={isRoleModalOpen}
                        onClose={() => setIsRoleModalOpen(false)}
                        onRolesChanged={loadRoles}
                    />
                )}
            </div>
        </div>
    )
}
