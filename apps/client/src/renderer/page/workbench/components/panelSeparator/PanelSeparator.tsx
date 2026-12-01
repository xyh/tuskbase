import type { ComponentProps } from 'react';

import { cn } from '@/utils/cn';

// PanelSeparator 以细线显示边界，保留更宽的鼠标和触摸命中区域
export function PanelSeparator({ active, ...props }: ComponentProps<'div'> & { active: boolean }) {
    return (
        <div
            {...props}
            className={cn(
                'group relative z-10 hidden w-px touch-none cursor-col-resize select-none items-stretch justify-center outline-none before:absolute before:inset-y-0 before:-left-1 before:w-2 before:content-[\'\'] lg:flex',
                active && 'bg-blue-50',
            )}
        >
            <span className={cn(
                'w-px bg-line transition-colors group-hover:bg-accent group-focus-visible:bg-accent',
                active && 'bg-accent',
            )} />
        </div>
    );
}
