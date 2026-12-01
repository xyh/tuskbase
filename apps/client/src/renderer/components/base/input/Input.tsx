import { type ComponentPropsWithoutRef, forwardRef, useRef, useState } from 'react';

import { Input as BaseInput } from '@base-ui/react/input';
import { X } from '@phosphor-icons/react';

import { Button } from '@/components/base/button/Button';
import { cn } from '@/utils/cn';

interface InputProps extends Omit<ComponentPropsWithoutRef<typeof BaseInput>, 'size'> {
    // size 决定输入框高度、水平间距和文字尺寸，与Button的同名size保持一致
    size?: 'xs' | 'sm' | 'md';

    // clearable 控制输入框有内容时是否显示清除按钮
    clearable?: boolean;

    // onClear 响应清除按钮操作，受控输入应在此同步清空value
    onClear?: () => void;
}

// Input 应用内输入框
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(props, forwardedRef) {
    const {
        size = 'md',
        clearable = false,
        onClear,
        className,
        value,
        defaultValue,
        disabled,
        readOnly,
        onChange,
        ...rest
    } = props;
    const inputRef = useRef<HTMLInputElement>(null);
    const [uncontrolledHasValue, setUncontrolledHasValue] = useState(() => String(defaultValue ?? '').length > 0);
    const classNameValue = typeof className === 'string' ? className : '';
    const hasValue = value === undefined ? uncontrolledHasValue : String(value).length > 0;

    // 设置输入框尺寸
    let sizeClassName = 'h-9 px-[0.7857rem] text-base';
    let clearableClassName = 'pr-9';
    if (size === 'sm') {
        sizeClassName = 'h-8 px-2.5 text-sm';
        clearableClassName = 'pr-8';
    }
    if (size === 'xs') {
        sizeClassName = 'h-7 px-2 text-xs';
        clearableClassName = 'pr-7';
    }

    // clearInput 清除输入内容并恢复输入焦点
    function clearInput() {
        if (value === undefined && inputRef.current) {
            inputRef.current.value = '';
            setUncontrolledHasValue(false);
        }
        onClear?.();
        inputRef.current?.focus();
    }

    // 返回
    return (
        <div className="relative inline-flex w-full min-w-0">
            <BaseInput
                {...rest}
                ref={(element) => {
                    const input = element as HTMLInputElement | null;
                    inputRef.current = input;
                    if (typeof forwardedRef === 'function') {
                        forwardedRef(input);
                    } else if (forwardedRef) {
                        forwardedRef.current = input;
                    }
                }}
                value={value}
                defaultValue={defaultValue}
                disabled={disabled}
                readOnly={readOnly}
                onChange={(event) => {
                    setUncontrolledHasValue(event.target.value.length > 0);
                    onChange?.(event);
                }}
                className={cn(
                    'w-full appearance-none rounded-[var(--radius-md)] border border-[var(--color-border)]',
                    'bg-[var(--color-field)] font-[inherit] leading-5 text-[var(--color-text)] outline-none',
                    'transition-[background-color,border-color,box-shadow] duration-150',
                    'placeholder:text-[var(--color-text-soft)] hover:border-[var(--color-border-strong)]',
                    'hover:bg-[var(--color-field-hover)] focus:border-[var(--app-text-soft)] focus:outline-none',
                    'focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
                    sizeClassName,
                    clearable && clearableClassName,
                    classNameValue,
                )}
            />
            {
                clearable && hasValue && !disabled && !readOnly && (
                    <Button
                        appearance="ghost"
                        size="xs"
                        isIconOnly
                        className="absolute right-1 top-1/2 size-5.5 -translate-y-1/2 rounded-full"
                        aria-label="清除输入内容"
                        title="清除"
                        onPointerDown={(event) => event.preventDefault()}
                        onPress={clearInput}
                    >
                        <X size={13} />
                    </Button>
                )
            }
        </div>
    );
});
