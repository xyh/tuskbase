import { Button as BaseButton } from '@base-ui/react/button';
import { CircleNotch } from '@phosphor-icons/react';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cn } from '@/utils/cn';

interface ButtonProps extends Omit<ComponentPropsWithoutRef<typeof BaseButton>, 'disabled' | 'onClick'> {
    // tone 决定颜色语义：neutral为黑白灰普通操作，accent为少量主色强调操作，danger为删除等危险操作
    tone?: 'neutral' | 'accent' | 'danger';

    // appearance 决定视觉强度：soft为默认柔和底色，solid为高对比实色，ghost为默认透明且hover时显示背景
    appearance?: 'solid' | 'soft' | 'ghost';

    // size 决定按钮的高度、间距和文字尺寸：md建议搭配1.1429rem图标，sm建议搭配1rem图标，xs建议搭配0.8571rem图标
    size?: 'xs' | 'sm' | 'md';

    // isIconOnly 将按钮收敛为与当前size高度一致的正方形图标按钮
    isIconOnly?: boolean;

    // isDisabled 禁止按钮交互
    isDisabled?: boolean;

    // isPending 表示操作正在执行，并禁止重复触发
    isPending?: boolean;

    // isActive 表示切换型按钮当前处于激活状态，并保持对应颜色语义的高亮样式
    isActive?: boolean;

    // onPress 响应按钮的主要点击操作
    onPress?: () => void;

    // children 表示按钮展示的文字、图标或其他内容
    children?: ReactNode;
}

// Button 应用内按钮
export function Button(props: ButtonProps) {
    const injectedOnClick = (props as ComponentPropsWithoutRef<typeof BaseButton>).onClick;
    const { tone = 'neutral', appearance = 'soft', size = 'md', isIconOnly, isDisabled, isPending, isActive, onPress, className, children, type, ...rest } = props;
    const classNameValue = typeof className === 'string' ? className : '';

    // 设置按钮外观
    let appearanceClassName = '';
    if (tone === 'neutral' && appearance === 'soft') {
        appearanceClassName = cn(
            'bg-[var(--color-gray-4)] text-[var(--color-gray-12)] hover:bg-[var(--color-gray-5)]',
            'focus-visible:bg-[var(--color-gray-5)]',
        );
    }
    if (tone === 'neutral' && appearance === 'solid') {
        appearanceClassName = 'bg-[var(--color-gray-12)] text-[var(--color-gray-1)] hover:opacity-90 focus-visible:opacity-90';
    }
    if (tone === 'neutral' && appearance === 'ghost') {
        appearanceClassName = cn(
            'bg-transparent text-[var(--color-gray-11)] hover:bg-[var(--color-gray-4)]',
            'focus-visible:bg-[var(--color-gray-4)] hover:text-[var(--color-gray-12)]',
            'focus-visible:text-[var(--color-gray-12)]',
        );
    }
    if (tone === 'accent' && appearance === 'solid') {
        appearanceClassName = cn(
            'bg-[var(--color-primary-solid)] text-[var(--color-primary-solid-text)]',
            'hover:bg-[var(--color-primary-solid-hover)] focus-visible:bg-[var(--color-primary-solid-hover)]',
        );
    }
    if (tone === 'accent' && appearance === 'soft') {
        appearanceClassName = cn(
            'bg-[var(--color-primary-bg)] text-[var(--color-primary)] hover:bg-[var(--color-primary-hover)]',
            'focus-visible:bg-[var(--color-primary-hover)]',
        );
    }
    if (tone === 'accent' && appearance === 'ghost') {
        appearanceClassName = cn(
            'bg-transparent text-[var(--color-primary)] hover:bg-[var(--color-primary-bg)]',
            'focus-visible:bg-[var(--color-primary-bg)]',
        );
    }
    if (tone === 'danger' && appearance === 'solid') {
        appearanceClassName = cn(
            'bg-[var(--color-red-9)] text-[var(--color-red-1)] hover:bg-[var(--color-red-10)]',
            'focus-visible:bg-[var(--color-red-10)]',
        );
    }
    if (tone === 'danger' && appearance === 'soft') {
        appearanceClassName = cn(
            'bg-[var(--color-red-3)] text-[var(--color-red-11)] hover:bg-[var(--color-red-4)]',
            'focus-visible:bg-[var(--color-red-4)]',
        );
    }
    if (tone === 'danger' && appearance === 'ghost') {
        appearanceClassName = 'bg-transparent text-[var(--color-red-11)] hover:bg-[var(--color-red-3)] focus-visible:bg-[var(--color-red-3)]';
    }

    // 设置按钮激活状态
    let activeClassName = '';
    if (tone === 'neutral' && appearance === 'solid') {
        activeClassName = 'aria-pressed:bg-[var(--color-gray-4)] aria-pressed:text-[var(--color-gray-12)]';
    }
    if (tone === 'neutral' && appearance !== 'solid') {
        activeClassName = 'aria-pressed:bg-[var(--color-gray-5)] aria-pressed:text-[var(--color-gray-12)]';
    }
    if (tone === 'accent') {
        activeClassName = 'aria-pressed:bg-[var(--color-primary-bg)] aria-pressed:text-[var(--color-primary)]';
    }
    if (tone === 'danger' && appearance === 'solid') {
        activeClassName = 'aria-pressed:bg-[var(--color-red-10)] aria-pressed:text-[var(--color-red-1)]';
    }
    if (tone === 'danger' && appearance === 'soft') {
        activeClassName = 'aria-pressed:bg-[var(--color-red-5)] aria-pressed:text-[var(--color-red-11)]';
    }
    if (tone === 'danger' && appearance === 'ghost') {
        activeClassName = 'aria-pressed:bg-[var(--color-red-4)] aria-pressed:text-[var(--color-red-11)]';
    }

    // 设置按钮尺寸
    let sizeClassName = 'h-9 px-3 text-base';
    if (size === 'sm') {
        sizeClassName = 'h-8 px-2.5 text-sm';
    }
    if (size === 'xs') {
        sizeClassName = 'h-7 px-2 text-xs';
    }
    if (size === 'md' && isIconOnly) {
        sizeClassName = 'size-9 p-0 text-base';
    }
    if (size === 'sm' && isIconOnly) {
        sizeClassName = 'size-8 p-0 text-sm';
    }
    if (size === 'xs' && isIconOnly) {
        sizeClassName = 'size-7 p-0 text-xs';
    }

    // 返回
    return (
        <BaseButton
            {...rest}
            type={type ?? 'button'}
            disabled={isDisabled || isPending}
            focusableWhenDisabled={isPending}
            aria-busy={isPending}
            aria-pressed={isActive}
            onClick={onPress ?? injectedOnClick}
            className={cn(
                'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap',
                'rounded-[var(--radius-md)] border-0 font-[inherit] font-normal leading-none outline-none',
                'transition-[background-color,color,opacity] duration-150 disabled:cursor-not-allowed',
                'disabled:opacity-50 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50',
                sizeClassName,
                appearanceClassName,
                activeClassName,
                classNameValue,
            )}
        >
            <span className={cn('inline-flex items-center justify-center gap-2', isPending && 'invisible')}>{children}</span>
            {isPending && <CircleNotch className="absolute size-4 animate-spin motion-reduce:animate-none" />}
        </BaseButton>
    );
}
