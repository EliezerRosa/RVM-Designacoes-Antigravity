/**
 * Tooltip Component - Posicionamento dinâmico para não ser cortado
 * Usa position:fixed e calcula posição baseada na viewport
 * COMPORTAMENTO: Click toggle (clique para abrir, clique novamente para fechar)
 */

import React, { useState, useRef, useCallback, useEffect, useId, type ReactNode, type CSSProperties } from 'react';
void React;

const TOOLTIP_OPEN_EVENT = 'rvm:tooltip-open';

interface TooltipProps {
    content: ReactNode | (() => ReactNode);
    children: ReactNode;
    /** Estilo adicional para o ícone/trigger */
    triggerStyle?: CSSProperties;
    /** Classe adicional para o trigger */
    triggerClassName?: string;
    /** Quando true, abre o box rico ao passar o mouse (além de click toggle em touch/desktop). */
    openOnHover?: boolean;
}

export function Tooltip({ content, children, triggerStyle, triggerClassName, openOnHover = false }: TooltipProps) {
    const instanceId = useId();
    const [isVisible, setIsVisible] = useState(false);
    const [pinnedByClick, setPinnedByClick] = useState(false);
    const [position, setPosition] = useState({ top: 0, left: 0 });
    const triggerRef = useRef<HTMLSpanElement>(null);
    const tooltipRef = useRef<HTMLSpanElement>(null);

    const calculatePosition = useCallback(() => {
        if (!triggerRef.current) return;

        const triggerRect = triggerRef.current.getBoundingClientRect();
        const tooltipWidth = 280; // Estimativa - será ajustado após render
        const tooltipHeight = 100; // Estimativa inicial
        const padding = 12; // Margem das bordas da viewport

        // Posição preferencial: acima e centralizado
        let top = triggerRect.top - tooltipHeight - 8;
        let left = triggerRect.left + (triggerRect.width / 2) - (tooltipWidth / 2);

        // Ajustar se sair pela esquerda
        if (left < padding) {
            left = padding;
        }

        // Ajustar se sair pela direita
        if (left + tooltipWidth > window.innerWidth - padding) {
            left = window.innerWidth - tooltipWidth - padding;
        }

        // Se não couber acima, mostrar abaixo
        // Offset de 22px: o ponteiro do mouse tem ~18px de altura; abaixo de 8px o cursor cobre a 1ª linha
        if (top < padding) {
            top = triggerRect.bottom + 22;
        }

        // Atualizar após tooltip renderizar para usar dimensões reais
        if (tooltipRef.current) {
            const actualRect = tooltipRef.current.getBoundingClientRect();
            if (actualRect.width > 0 && actualRect.height > 0) {
                // Recalcular com dimensões reais
                const actualTop = triggerRect.top - actualRect.height - 8;
                const actualLeft = triggerRect.left + (triggerRect.width / 2) - (actualRect.width / 2);

                // Ajustes finais
                let finalLeft = actualLeft;
                let finalTop = actualTop;

                if (finalLeft < padding) finalLeft = padding;
                if (finalLeft + actualRect.width > window.innerWidth - padding) {
                    finalLeft = window.innerWidth - actualRect.width - padding;
                }
                if (finalTop < padding) {
                    finalTop = triggerRect.bottom + 22;
                }

                setPosition({ top: finalTop, left: finalLeft });
                return;
            }
        }

        setPosition({ top, left });
    }, []);

    // Click toggle handler (fecha outros tooltips abertos para evitar empilhamento)
    const handleClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation(); // Evitar propagação do click
        setIsVisible(prev => {
            const newVisible = openOnHover ? (pinnedByClick ? false : true) : !prev;
            setPinnedByClick(newVisible);
            if (newVisible) {
                window.dispatchEvent(new CustomEvent(TOOLTIP_OPEN_EVENT, { detail: instanceId }));
                // Calcular posição ao abrir
                requestAnimationFrame(calculatePosition);
            }
            return newVisible;
        });
    }, [calculatePosition, instanceId, openOnHover, pinnedByClick]);

    const handleMouseEnter = useCallback(() => {
        if (!openOnHover) return;
        window.dispatchEvent(new CustomEvent(TOOLTIP_OPEN_EVENT, { detail: instanceId }));
        setIsVisible(true);
        requestAnimationFrame(calculatePosition);
    }, [calculatePosition, instanceId, openOnHover]);

    const handleMouseLeave = useCallback(() => {
        if (!openOnHover || pinnedByClick) return;
        setIsVisible(false);
    }, [openOnHover, pinnedByClick]);

    // Fechar ao clicar fora ou quando outro Tooltip abrir
    useEffect(() => {
        if (!isVisible) return;

        const handleClickOutside = (e: MouseEvent) => {
            if (triggerRef.current && !triggerRef.current.contains(e.target as Node)) {
                setIsVisible(false);
                setPinnedByClick(false);
            }
        };

        const handleOtherTooltipOpen = (e: Event) => {
            const custom = e as CustomEvent<string>;
            if (custom.detail !== instanceId) {
                setIsVisible(false);
                setPinnedByClick(false);
            }
        };

        // Fechar ao scrollar
        const handleScroll = () => {
            setIsVisible(false);
            setPinnedByClick(false);
        };

        document.addEventListener('click', handleClickOutside);
        window.addEventListener(TOOLTIP_OPEN_EVENT, handleOtherTooltipOpen);
        window.addEventListener('scroll', handleScroll, true);

        return () => {
            document.removeEventListener('click', handleClickOutside);
            window.removeEventListener(TOOLTIP_OPEN_EVENT, handleOtherTooltipOpen);
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [isVisible, instanceId]);

    // Recalcular posição quando visível
    useEffect(() => {
        if (isVisible) {
            calculatePosition();
            requestAnimationFrame(calculatePosition);
        }
    }, [isVisible, calculatePosition]);

    return (
        <span
            ref={triggerRef}
            className={triggerClassName}
            style={{ ...triggerStyle, position: 'relative', display: 'inline-flex', cursor: 'pointer' }}
            onClick={handleClick}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
        >
            {children}
            {isVisible && (
                <span
                    ref={tooltipRef}
                    className="tooltip-content-fixed"
                    style={{
                        position: 'fixed',
                        top: position.top,
                        left: position.left,
                        visibility: 'visible',
                        opacity: 1,
                        zIndex: 99999,
                        // Estilos visuais
                        background: 'linear-gradient(135deg, #1f2937 0%, #111827 100%)',
                        color: '#f9fafb',
                        padding: '12px 16px',
                        borderRadius: '10px',
                        fontSize: '14px',
                        fontWeight: 500,
                        lineHeight: 1.6,
                        whiteSpace: 'pre-line',
                        textAlign: 'left',
                        minWidth: '220px',
                        maxWidth: 'min(320px, calc(100vw - 40px))',
                        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.3), 0 4px 10px rgba(0, 0, 0, 0.2), 0 0 0 1px rgba(255, 255, 255, 0.1)',
                        pointerEvents: 'auto', // Permitir interação com o tooltip
                    }}
                    onClick={(e) => e.stopPropagation()} // Evitar fechar ao clicar no tooltip
                >
                    {typeof content === 'function' ? content() : content}
                </span>
            )}
        </span>
    );
}

export default Tooltip;
