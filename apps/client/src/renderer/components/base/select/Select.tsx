import { Select as BaseSelect } from '@base-ui/react/select';
import { CaretDown,Check } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

import {
    type SelectAppearance,
    selectAppearanceClassName,
    selectItemBaseClassName,
    type SelectSize,
    selectSizeClassName,
    selectTriggerBaseClassName,
} from './selectStyles';

interface SelectOption {
    value: string;
    label: ReactNode;
    icon?: ReactNode;
    disabled?: boolean;
}

interface SelectProps {
    'options': SelectOption[];
    'value': string;
    'placeholder'?: string;
    'size'?: SelectSize;
    'appearance'?: SelectAppearance;
    'showChevron'?: boolean;
    'valueContent'?: ReactNode;
    'disabled'?: boolean;
    'name'?: string;
    'required'?: boolean;
    'className'?: string;
    'aria-label'?: string;
    'onValueChange'(value: string): void;
}

// Select 应用内基础单选框
export function Select(props: SelectProps) {
    const { options, value, placeholder = '请选择', size = 'md', appearance = 'field', showChevron = true, valueContent, disabled, name, required, className, onValueChange } = props;
    const selectedOption = options.find((option) => option.value === value);
    const sizeClassName = selectSizeClassName[size];

    // 返回
    return (
        <BaseSelect.Root
            items={options}
            value={selectedOption ? value : null}
            disabled={disabled}
            name={name}
            required={required}
            onValueChange={(nextValue) => onValueChange(typeof nextValue === 'string' ? nextValue : '')}
        >
            {/* 显示当前选择 */}
            <BaseSelect.Trigger
                aria-label={props['aria-label']}
                className={cn(
                    selectTriggerBaseClassName,
                    selectAppearanceClassName[appearance],
                    sizeClassName.trigger,
                    className,
                )}
            >
                <BaseSelect.Value placeholder={placeholder} className="min-w-0 data-placeholder:text-[var(--color-text-soft)]">
                    {valueContent ?? (selectedOption ? (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                            {selectedOption.icon && (
                                <span className={cn('inline-flex shrink-0 items-center justify-center [&>svg]:size-full', sizeClassName.icon)}>{selectedOption.icon}</span>
                            )}
                            <span className="min-w-0 truncate">{selectedOption.label}</span>
                        </span>
                    ) : placeholder)}
                </BaseSelect.Value>
                {showChevron && (
                    <BaseSelect.Icon className="shrink-0 text-[var(--app-text-soft)]">
                        <CaretDown className={sizeClassName.icon} />
                    </BaseSelect.Icon>
                )}
            </BaseSelect.Trigger>

            {/* 选择选项 */}
            <BaseSelect.Portal>
                <BaseSelect.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-[80] outline-none">
                    <BaseSelect.Popup className={cn(
                        'max-h-[min(20rem,var(--available-height))] min-w-[var(--anchor-width)]',
                        'origin-[var(--transform-origin)] overflow-y-auto rounded-[var(--radius-md)] bg-[var(--app-surface)]',
                        'p-1.5 text-[var(--app-text)] shadow-[var(--app-shadow-overlay)] transition-[transform,opacity]',
                        'duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95',
                        'data-starting-style:opacity-0',
                    )}>
                        <BaseSelect.List>
                            {options.map((option) => (
                                <BaseSelect.Item
                                    key={option.value}
                                    value={option.value}
                                    disabled={option.disabled}
                                    className={cn(
                                        selectItemBaseClassName,
                                        sizeClassName.item,
                                    )}
                                >
                                    <span className="flex min-w-0 items-center gap-2">
                                        {option.icon && (
                                            <span className={cn('inline-flex shrink-0 items-center justify-center [&>svg]:size-full', sizeClassName.icon)}>{option.icon}</span>
                                        )}
                                        <BaseSelect.ItemText className="min-w-0 truncate">{option.label}</BaseSelect.ItemText>
                                    </span>
                                    <BaseSelect.ItemIndicator className="shrink-0 text-[var(--app-text)]">
                                        <Check className={sizeClassName.icon} />
                                    </BaseSelect.ItemIndicator>
                                </BaseSelect.Item>
                            ))}
                        </BaseSelect.List>
                    </BaseSelect.Popup>
                </BaseSelect.Positioner>
            </BaseSelect.Portal>
        </BaseSelect.Root>
    );
}
