import type { ReactNode } from 'react';

export interface FloatingMicroUiItem {
    id: string;
    title: string;
    subtitle?: string;
    badge?: string;
    accent: string;
    content: ReactNode;
}

export interface ChatActionChipItem {
    id: string;
    label: string;
    onClick: () => void;
    tone?: 'default' | 'accent';
}

export interface PostResponseActionItem {
    id: string;
    label: string;
    onClick: () => void;
    variant?: 'default' | 'primary' | 'subtle';
}
