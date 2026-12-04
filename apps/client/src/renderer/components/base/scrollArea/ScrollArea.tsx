import { ScrollArea as BaseScrollArea } from '@base-ui/react/scroll-area';
import type { ComponentPropsWithoutRef, KeyboardEventHandler, ReactElement, ReactNode, Ref, TouchEventHandler, UIEventHandler, WheelEventHandler } from 'react';

import { cn } from '@/utils/cn';

interface ScrollAreaProps extends ComponentPropsWithoutRef<typeof BaseScrollArea.Root> {
    children: ReactNode;
    viewportClassName?: string;
    contentClassName?: string;
    viewportRef?: Ref<HTMLDivElement>;
    viewportRender?: ReactElement;
    horizontal?: boolean;
    showScrollbarOnHover?: boolean;
    onViewportScroll?: UIEventHandler<HTMLDivElement>;
    onViewportWheel?: WheelEventHandler<HTMLDivElement>;
    onViewportTouchStart?: TouchEventHandler<HTMLDivElement>;
    onViewportTouchMove?: TouchEventHandler<HTMLDivElement>;
    onViewportKeyDown?: KeyboardEventHandler<HTMLDivElement>;
}

// ScrollArea 应用内滚动区域
export function ScrollArea(props: ScrollAreaProps) {
    const {
        children, className, viewportClassName, contentClassName, viewportRef, viewportRender, horizontal, showScrollbarOnHover = true,
        onViewportScroll, onViewportWheel, onViewportTouchStart, onViewportTouchMove, onViewportKeyDown, ...rest
    } = props;
    const classNameValue = typeof className === 'string' ? className : '';

    // 返回
    return (
        <BaseScrollArea.Root {...rest} className={cn('relative min-h-0 overflow-hidden', classNameValue)}>
            <BaseScrollArea.Viewport
                ref={viewportRef}
                render={viewportRender}
                className={cn('h-full min-h-0 overscroll-contain outline-none', viewportClassName)}
                onScroll={onViewportScroll}
                onWheel={onViewportWheel}
                onTouchStart={onViewportTouchStart}
                onTouchMove={onViewportTouchMove}
                onKeyDown={onViewportKeyDown}
            >
                <BaseScrollArea.Content className={contentClassName} style={{ width: '100%', minWidth: 0 }}>{children}</BaseScrollArea.Content>
            </BaseScrollArea.Viewport>
            <BaseScrollArea.Scrollbar
                className={cn(
                    'scroll-area-scrollbar pointer-events-none absolute right-0 z-20 flex w-3 justify-center opacity-0',
                    'transition-opacity duration-150 data-scrolling:pointer-events-auto data-scrolling:opacity-100 data-scrolling:duration-0',
                    showScrollbarOnHover && 'data-hovering:pointer-events-auto data-hovering:opacity-100',
                    horizontal ? 'bottom-3 top-0' : 'top-0 h-full',
                )}
            >
                <BaseScrollArea.Thumb className="scroll-area-thumb my-1 w-1.5 rounded-full bg-[var(--app-text-soft)]" />
            </BaseScrollArea.Scrollbar>
            {
                horizontal && (
                    <BaseScrollArea.Scrollbar
                        orientation="horizontal"
                        className={cn(
                            'scroll-area-scrollbar scroll-area-horizontal-scrollbar pointer-events-none absolute bottom-0 left-0 right-3 z-20',
                            'flex h-3 items-center opacity-0 transition-opacity duration-150',
                            'data-scrolling:pointer-events-auto data-scrolling:opacity-100 data-scrolling:duration-0',
                            showScrollbarOnHover && 'data-hovering:pointer-events-auto data-hovering:opacity-100',
                        )}
                    >
                        <BaseScrollArea.Thumb className="scroll-area-thumb mx-1 h-1.5 rounded-full bg-[var(--app-text-soft)]" />
                    </BaseScrollArea.Scrollbar>
                )
            }
        </BaseScrollArea.Root>
    );
}
