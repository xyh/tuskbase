import { Switch as BaseSwitch } from '@base-ui/react/switch';

import { cn } from '@/utils/cn';

interface SwitchProps {
    checked: boolean;
    size?: 'sm' | 'md';
    disabled?: boolean;
    className?: string;
    'aria-label'?: string;
    onCheckedChange(checked: boolean): void;
}

// Switch 应用内布尔状态开关
export function Switch({ checked, size = 'md', disabled, className, onCheckedChange, ...props }: SwitchProps) {
    const rootSize = size === 'sm' ? 'h-5 w-9' : 'h-6 w-10';
    const thumbSize = size === 'sm' ? 'size-4 data-checked:translate-x-4' : 'size-5 data-checked:translate-x-4';

    return <BaseSwitch.Root checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} aria-label={props['aria-label']} className={cn(
        'relative inline-flex shrink-0 cursor-pointer items-center rounded-full bg-[var(--color-border-strong)] p-0.5 outline-none transition-colors duration-150 data-checked:bg-[var(--color-primary-solid)] focus-visible:ring-2 focus-visible:ring-blue-400 data-disabled:cursor-not-allowed data-disabled:opacity-50 motion-reduce:transition-none',
        rootSize,
        className,
    )}>
        <BaseSwitch.Thumb className={cn('rounded-full bg-white shadow-sm transition-transform duration-150 motion-reduce:transition-none', thumbSize)} />
    </BaseSwitch.Root>;
}
