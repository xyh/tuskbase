import type { ComponentPropsWithoutRef } from 'react';

import { cn } from '@/utils/cn';

// Tag 展示简短的分类或属性信息
export function Tag({ className, ...props }: ComponentPropsWithoutRef<'span'>) {
    return <span {...props} className={cn('inline-block max-w-full truncate rounded-[var(--radius-md)] bg-[var(--color-gray-4)] px-2 py-0.5 text-sm text-[var(--color-text-muted)]', className)} />;
}
