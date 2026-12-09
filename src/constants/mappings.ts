/**
 * Part Type Mappings - RVM Designações
 * 
 * CENTRAL: Mapeamento de tipoParte → modalidade
 * Substitui duplicações em WorkbookManager e PublisherSelect.
 */

import { EnumModalidade } from '../types';

/**
 * Mapeamento de tipo de parte para modalidade de elegibilidade.
 * Esta é a ÚNICA fonte de verdade para este mapeamento.
 */
export const TIPO_TO_MODALIDADE: Record<string, string> = {
    // Presidência
    'Presidente da Reunião': EnumModalidade.PRESIDENCIA,
    'Presidente': EnumModalidade.PRESIDENCIA,
    'Comentários Iniciais': EnumModalidade.PRESIDENCIA,
    'Comentários Finais': EnumModalidade.PRESIDENCIA,
    'Comentarios Iniciais': EnumModalidade.PRESIDENCIA,
    'Comentarios Finais': EnumModalidade.PRESIDENCIA,

    // Cânticos (NÃO designáveis — elegibilidade retorna false)
    'Cântico Inicial': EnumModalidade.CANTICO,
    'Cântico do Meio': EnumModalidade.CANTICO,
    'Cântico Final': EnumModalidade.CANTICO,
    'Cantico Inicial': EnumModalidade.CANTICO,
    'Cantico do Meio': EnumModalidade.CANTICO,
    'Cantico Final': EnumModalidade.CANTICO,

    // Oração
    'Oração Inicial': EnumModalidade.ORACAO,
    'Oração Final': EnumModalidade.ORACAO,

    // Elogios e Conselhos (NÃO designável — é do Presidente)
    'Elogios e Conselhos': EnumModalidade.ACONSELHAMENTO,

    // Tesouros da Palavra de Deus
    'Discurso Tesouros': EnumModalidade.DISCURSO_ENSINO,
    'Discurso na Tesouros': EnumModalidade.DISCURSO_ENSINO,
    'Joias Espirituais': EnumModalidade.DISCURSO_ENSINO,
    'Leitura da Bíblia': EnumModalidade.LEITURA_ESTUDANTE,

    // Faça Seu Melhor no Ministério (Demonstrações)
    'Iniciando Conversas': EnumModalidade.DEMONSTRACAO,
    'Cultivando o Interesse': EnumModalidade.DEMONSTRACAO,
    'Fazendo Discípulos': EnumModalidade.DEMONSTRACAO,
    'Explicando Suas Crenças': EnumModalidade.DEMONSTRACAO,
    'Parte de Estudante': EnumModalidade.DEMONSTRACAO,
    'Discurso de Estudante': EnumModalidade.DISCURSO_ESTUDANTE,
    'Consideração FSM': EnumModalidade.DISCURSO_ENSINO,
    'O que você diria?': EnumModalidade.DISCURSO_ENSINO,
    'O que você diria': EnumModalidade.DISCURSO_ENSINO,
    'O Que Você Diria?': EnumModalidade.DISCURSO_ENSINO,
    'O Que Você Diria': EnumModalidade.DISCURSO_ENSINO,

    // Nossa Vida Cristã
    'Necessidades Locais': EnumModalidade.NECESSIDADES_LOCAIS,
    'Dirigente EBC': EnumModalidade.DIRIGENTE_EBC,
    'Dirigente do EBC': EnumModalidade.DIRIGENTE_EBC,
    'Leitor EBC': EnumModalidade.LEITOR_EBC,
    'Leitor do EBC': EnumModalidade.LEITOR_EBC,

    // Fix: Ensure Teaching Talks are strict (Brother Only)
    'Discurso de Ensino': EnumModalidade.DISCURSO_ENSINO,
    'Parte Vida Cristã': EnumModalidade.DISCURSO_ENSINO,
    'Parte na Vida Cristã': EnumModalidade.DISCURSO_ENSINO,
    'Parte Vida Crista': EnumModalidade.DISCURSO_ENSINO,
};

const TIPO_TO_MODALIDADE_LOWER = new Map<string, string>(
    Object.entries(TIPO_TO_MODALIDADE).map(([k, v]) => [k.toLowerCase(), v])
);
const MODALIDADE_LOOKUP_CACHE = new Map<string, string>();
const MAX_MODALIDADE_CACHE = 2048;

/**
 * Obtém a modalidade para um tipo de parte.
 * v8.3: Busca case-insensitive e flexível para lidar com variações da apostila.
 * v8.5: Fallback baseado na seção — partes Vida Cristã → DISCURSO_ENSINO (só irmãos).
 */
export function getModalidadeFromTipo(tipoParte: string, section?: string): string {
    if (!tipoParte) return EnumModalidade.DEMONSTRACAO;

    const cacheKey = `${tipoParte}|${section || ''}`;
    const cached = MODALIDADE_LOOKUP_CACHE.get(cacheKey);
    if (cached !== undefined) return cached;

    const remember = (result: string): string => {
        if (MODALIDADE_LOOKUP_CACHE.size >= MAX_MODALIDADE_CACHE) {
            MODALIDADE_LOOKUP_CACHE.clear();
        }
        MODALIDADE_LOOKUP_CACHE.set(cacheKey, result);
        return result;
    };

    const normalized = tipoParte.toLowerCase().trim();

    // 1. Match exato (normalizado) em O(1)
    const exact = TIPO_TO_MODALIDADE_LOWER.get(normalized);
    if (exact) return remember(exact);

    // 2. Partes NÃO designáveis (devem retornar modalidade que bloqueia)
    if (normalized.includes('cântico') || normalized.includes('cantico')) {
        return remember(EnumModalidade.CANTICO);
    }
    if (normalized.includes('elogio') || normalized.includes('conselho')) {
        return remember(EnumModalidade.ACONSELHAMENTO);
    }
    if (normalized.includes('comentário') || normalized.includes('comentarios') || normalized.includes('comentários')) {
        return remember(EnumModalidade.PRESIDENCIA);
    }

    // 3. Procura por palavras-chave em partes de estudante (Demonstrações)
    if (normalized.includes('conversas') ||
        normalized.includes('interesse') ||
        normalized.includes('discípulos') ||
        normalized.includes('crenças') ||
        normalized.includes('demonstração')) {
        return remember(EnumModalidade.DEMONSTRACAO);
    }

    // 4. Outros casos conhecidos
    if (normalized.includes('leitura')) return remember(EnumModalidade.LEITURA_ESTUDANTE);
    if (normalized.includes('discurso de estudante')) return remember(EnumModalidade.DISCURSO_ESTUDANTE);
    if (normalized.includes('oração') || normalized.includes('oracao')) return remember(EnumModalidade.ORACAO);
    if (normalized.includes('presidente')) return remember(EnumModalidade.PRESIDENCIA);
    if (normalized.includes('necessidades locais')) return remember(EnumModalidade.NECESSIDADES_LOCAIS);
    if (normalized.includes('o que você diria') || normalized.includes('o que voce diria')) return remember(EnumModalidade.DISCURSO_ENSINO);

    // FIX: Stronger check for Teaching Talks / Life and Ministry parts
    if (normalized.includes('vida cristã') || normalized.includes('vida crista') || normalized.includes('discurso de ensino')) {
        return remember(EnumModalidade.DISCURSO_ENSINO);
    }

    // 5. Fallback baseado na SEÇÃO da parte
    // Partes da Vida Cristã e Tesouros são discursos de ensino (só irmãos Anciãos/SMs).
    // Partes do Ministério são demonstrações (aberto a todos).
    if (section) {
        const sec = section.toLowerCase();
        if (sec.includes('vida cristã') || sec.includes('vida crista') || sec.includes('tesouros')) {
            console.warn(`[Mappings] tipoParte desconhecido: "${tipoParte}" — seção "${section}" → DISCURSO_ENSINO`);
            return remember(EnumModalidade.DISCURSO_ENSINO);
        }
    }

    console.warn(`[Mappings] tipoParte desconhecido: "${tipoParte}" seção: "${section || 'N/A'}" — fallback para DEMONSTRACAO`);
    return remember(EnumModalidade.DEMONSTRACAO); // Fallback para estudantes (seção Ministério ou desconhecida)
}

/**
 * Determina se uma parte deve ter seu publicador LIMPO (Null/Blank).
 * Ex: Cânticos.
 */
export function isCleanablePart(tipoParte: string): boolean {
    if (!tipoParte) return false;
    const n = tipoParte.toLowerCase().trim();
    return (
        n.includes('cântico') || n.includes('cantico')
    );
}

/**
 * Determina se uma parte é atribuída automaticamente ao Presidente da Reunião.
 * Ex: Oração Inicial, Comentários, Elogios.
 */
export function isAutoAssignedToChairman(tipoParte: string): boolean {
    if (!tipoParte) return false;
    const n = tipoParte.toLowerCase().trim();
    return (
        n.includes('comentários iniciais') || n.includes('comentarios iniciais') ||
        n.includes('comentários finais') || n.includes('comentarios finais') ||
        n.includes('elogios') || n.includes('elogio') ||
        n.includes('oração inicial') || n.includes('oracao inicial')
    );
}

/**
 * Determina se uma parte NÃO deve receber designação MANUAL via algoritmo de rotação.
 * Combina partes limpáveis (Cânticos) e auto-atribuídas (Presidente).
 */
export function isNonDesignatablePart(tipoParte: string): boolean {
    return isCleanablePart(tipoParte) || isAutoAssignedToChairman(tipoParte);
}

// Ordem lógica de uma reunião (para ordenar dropdown e relatórios)
export const TIPO_ORDER = [
    'Presidente',
    'Tesouros da Palavra de Deus', 'Discurso Tesouros', 'Joias Espirituais',
    'Leitura da Bíblia', 'Leitura da Biblia',
    'Iniciando Conversas', 'Cultivando o Interesse', 'Fazendo Discípulos', 'Explicando Suas Crenças',
    'Discurso de Estudante', // Genérico ou legado
    'Necessidades Locais', 'Necessidades da Congregação',
    'Dirigente EBC', 'Leitor EBC', 'Estudo Bíblico de Congregação',
    'Oração Final', 'Oracao Final'
];

// Tipos que geralmente são "ocultos" da visão principal ou estatísticas
// Usado para filtros de UI "Mostrar Ocultos"
// NOTA: Presidente NÃO é oculto — precisa de dropdown para designação manual e envio de WhatsApp
export const HIDDEN_VIEW_TYPES = [
    'Comentários Iniciais', 'Comentarios Iniciais',
    'Comentários Finais', 'Comentarios Finais',
    'Cântico Inicial', 'Cântico do Meio', 'Cântico Final', 'Cântico', 'Cantico',
    'Oração Inicial', 'Oracao Inicial',
    'Elogios e Conselhos', 'Elogios e conselhos',
];
