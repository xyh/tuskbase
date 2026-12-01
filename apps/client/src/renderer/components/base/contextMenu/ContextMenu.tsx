import { Fragment, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';

import { popupBaseClassName, popupItemBaseClassName } from '@/components/base/popupStyles';
import { cn } from '@/utils/cn';

interface ContextMenuProps {
    children: ReactNode;
    renderTrigger?: boolean;
    items: { label: string; preview?: string; separatorBefore?: boolean; disabled?: boolean; onSelect: () => void }[];
}

// ContextMenu 为指定区域提供键盘可操作的右键菜单
export function ContextMenu({ children, items, renderTrigger = false }: ContextMenuProps) {
    return (
        <BaseContextMenu.Root>
            {
                renderTrigger && isValidElement(children)
                    ? <BaseContextMenu.Trigger render={children as ReactElement} />
                    : <BaseContextMenu.Trigger>{children}</BaseContextMenu.Trigger>
            }
            <BaseContextMenu.Portal>
                <BaseContextMenu.Positioner className="z-[80] outline-none" sideOffset={6}>
                    <BaseContextMenu.Popup className={cn(
                        popupBaseClassName,
                        'max-h-[var(--available-height)] min-w-36 text-base',
                    )}>
                        {items.map((item) => (
                            <Fragment key={item.label}>
                                {item.separatorBefore && <BaseContextMenu.Separator className="mx-1 my-1 h-px bg-line" />}
                                <BaseContextMenu.Item
                                    disabled={item.disabled}
                                    onClick={item.onSelect}
                                    className={cn(
                                        popupItemBaseClassName,
                                        'h-9 gap-6 px-2.5 text-base',
                                    )}
                                >
                                    <span className="shrink-0">{item.label}</span>
                                    {
                                        item.preview !== undefined && (
                                            <span className="max-w-48 truncate whitespace-pre text-right font-mono text-sm text-[var(--app-text-muted)]">{item.preview}</span>
                                        )
                                    }
                                </BaseContextMenu.Item>
                            </Fragment>
                        ))}
                    </BaseContextMenu.Popup>
                </BaseContextMenu.Positioner>
            </BaseContextMenu.Portal>
        </BaseContextMenu.Root>
    );
}
