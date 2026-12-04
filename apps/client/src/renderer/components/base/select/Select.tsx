import { Select as BaseSelect } from '@base-ui/react/select';
import { CaretDown } from '@phosphor-icons/react';
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { popupBaseClassName } from '@/components/base/popupStyles';
import { ScrollArea } from '@/components/base/scrollArea/ScrollArea';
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
    badge?: string;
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

function OptionLabel({ option }: { option: SelectOption }) {
    return <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 truncate">{option.label}</span>
        {option.badge && <span aria-hidden="true" title={option.badge}
            className="max-w-[50%] shrink-0 truncate rounded-full bg-gray-200/70 px-1.5 text-2xs font-normal text-muted">{option.badge}</span>}
    </span>;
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
            onValueChange={(nextValue) => {
                // 动态选项切换时，忽略清理旧选项产生的空值回调。
                if (typeof nextValue === 'string' && options.some(option => option.value === nextValue)) onValueChange(nextValue);
            }}
        >
            {/* 显示当前选择 */}
            <BaseSelect.Trigger
                aria-label={props['aria-label']}
                aria-description={selectedOption?.badge}
                className={cn(
                    selectTriggerBaseClassName,
                    selectAppearanceClassName[appearance],
                    sizeClassName.trigger,
                    className,
                )}
            >
                <BaseSelect.Value placeholder={placeholder} className="min-w-0 flex-1 text-left data-placeholder:text-[var(--color-text-soft)]">
                    {valueContent ?? (selectedOption ? (
                        <span className="flex min-w-0 items-center gap-1.5">
                            {selectedOption.icon && (
                                <span className={cn('inline-flex shrink-0 items-center justify-center [&>svg]:size-full', sizeClassName.icon)}>{selectedOption.icon}</span>
                            )}
                            <OptionLabel option={selectedOption} />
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
                    <BaseSelect.Popup data-select-popup className={cn(
                        popupBaseClassName,
                        'min-w-[var(--anchor-width)] overflow-hidden',
                    )}>
                        <ScrollArea viewportRender={<BaseSelect.List />}
                            viewportClassName="max-h-[calc(min(20rem,var(--available-height))-0.75rem)]">
                            {options.map((option) => (
                                <BaseSelect.Item
                                    key={option.value}
                                    value={option.value}
                                    disabled={option.disabled}
                                    aria-description={option.badge}
                                    className={cn(
                                        selectItemBaseClassName,
                                        sizeClassName.item,
                                    )}
                                >
                                    <span className="flex min-w-0 flex-1 items-center gap-2">
                                        {option.icon && (
                                            <span className={cn('inline-flex shrink-0 items-center justify-center [&>svg]:size-full', sizeClassName.icon)}>{option.icon}</span>
                                        )}
                                        <BaseSelect.ItemText className="min-w-0 flex-1"><OptionLabel option={option} /></BaseSelect.ItemText>
                                    </span>
                                    <BaseSelect.ItemIndicator className="shrink-0 text-[var(--app-text)]">
                                        <Check className={sizeClassName.icon} />
                                    </BaseSelect.ItemIndicator>
                                </BaseSelect.Item>
                            ))}
                        </ScrollArea>
                    </BaseSelect.Popup>
                </BaseSelect.Positioner>
            </BaseSelect.Portal>
        </BaseSelect.Root>
    );
}
