import { ContextMenu as BaseContextMenu } from '@base-ui/react/context-menu';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';

interface ContextMenuProps {
    children: ReactNode;
    renderTrigger?: boolean;
    items: { label: string; disabled?: boolean; onSelect: () => void }[];
}

// ContextMenu 为指定区域提供键盘可操作的右键菜单
export function ContextMenu({ children, items, renderTrigger = false }: ContextMenuProps) {
    return (
        <BaseContextMenu.Root>
            {renderTrigger && isValidElement(children) ? <BaseContextMenu.Trigger render={children as ReactElement} /> : <BaseContextMenu.Trigger>{children}</BaseContextMenu.Trigger>}
            <BaseContextMenu.Portal>
                <BaseContextMenu.Positioner className="z-50" sideOffset={4}>
                    <BaseContextMenu.Popup className="min-w-36 rounded-md border border-line bg-white p-1 text-base shadow-lg outline-none">
                        {items.map((item) => (
                            <BaseContextMenu.Item
                                key={item.label}
                                disabled={item.disabled}
                                onClick={item.onSelect}
                                className="cursor-pointer rounded px-3 py-1.5 outline-none data-highlighted:bg-gray-100 data-disabled:cursor-not-allowed data-disabled:opacity-40"
                            >
                                {item.label}
                            </BaseContextMenu.Item>
                        ))}
                    </BaseContextMenu.Popup>
                </BaseContextMenu.Positioner>
            </BaseContextMenu.Portal>
        </BaseContextMenu.Root>
    );
}
