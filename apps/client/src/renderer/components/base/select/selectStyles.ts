import { cn } from '@/utils/cn';
export type SelectSize = 'sm' | 'md';
export type SelectAppearance = 'field' | 'ghost';

// selectTriggerBaseClassName定义标准Select触发器的基础样式
export const selectTriggerBaseClassName = cn(
    'inline-flex w-full appearance-none items-center justify-between gap-2 rounded-[var(--radius-md)]',
    'border font-[inherit] font-normal leading-none outline-none',
    'transition-[background-color,border-color,color,box-shadow] duration-150 disabled:cursor-not-allowed',
    'disabled:opacity-50',
);

// selectAppearanceClassName定义标准Select外观规格
export const selectAppearanceClassName: Record<SelectAppearance, string> = {
    field: cn(
        'border-[var(--color-border)] bg-[var(--color-field)] text-[var(--color-text)]',
        'hover:border-[var(--color-border-strong)] hover:bg-[var(--color-field-hover)] focus:outline-none',
        'focus-visible:outline-none focus-visible:border-[var(--color-gray-9)] ',
    ),
    ghost: cn(
        'border-transparent bg-transparent text-[var(--color-text-muted)] hover:bg-[var(--color-gray-4)]',
        'hover:text-[var(--color-text)] focus-visible:bg-[var(--color-gray-4)]',
        'focus-visible:text-[var(--color-text)]',
    ),
};

// selectSizeClassName定义标准Select尺寸规格
export const selectSizeClassName: Record<SelectSize, {
    trigger: string;
    item: string;
    icon: string;
    text: string;
}> = {
    sm: {
        trigger: 'h-8 pl-2.5 pr-2 text-sm',
        item: 'h-8 px-2.5 text-sm',
        icon: 'size-[0.9230769rem]',
        text: 'text-sm',
    },
    md: {
        trigger: 'h-9 pl-3 pr-2.5 text-base',
        item: 'h-9 px-2.5 text-base',
        icon: 'size-4',
        text: 'text-base',
    },
};

// selectItemBaseClassName定义标准Select选项的基础样式
export const selectItemBaseClassName = cn(
    'flex cursor-default items-center justify-between gap-3 rounded-[var(--radius-sm)] font-normal',
    'outline-none data-disabled:opacity-50 data-highlighted:bg-[var(--color-gray-4)]',
);
