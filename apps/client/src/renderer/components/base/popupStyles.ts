import { cn } from '@/utils/cn';

// Select 与右键菜单共用浮层和选项的视觉规格
export const popupBaseClassName = cn(
    'origin-[var(--transform-origin)] overflow-y-auto rounded-[var(--radius-md)] bg-[var(--app-surface)]',
    'p-1.5 text-[var(--app-text)] shadow-[var(--app-shadow-overlay)] outline-none',
    'transition-[transform,opacity] duration-150 motion-reduce:transition-none',
    'data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
);

export const popupItemBaseClassName = cn(
    'flex cursor-default items-center justify-between gap-3 rounded-[var(--radius-sm)] font-normal',
    'outline-none data-disabled:opacity-50 data-highlighted:bg-[var(--color-gray-4)]',
);
