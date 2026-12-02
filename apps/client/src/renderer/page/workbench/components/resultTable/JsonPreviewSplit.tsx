import { useState } from 'react';

import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

interface JsonPreviewSplitProps {
    primary: ReactNode;
    secondary?: ReactNode;
}

// 分栏比例只保留在本次弹窗中，小屏改为上下布局
export function JsonPreviewSplit({ primary, secondary }: JsonPreviewSplitProps) {
    const [ratio, setRatio] = useState(50);
    return (
        <div className="flex h-full min-h-0 min-w-0 flex-col md:flex-row">
            <div id="json-source-panel" className="min-h-0 min-w-0 flex-1" style={secondary ? { flexBasis: `${ratio}%`, flexGrow: 0 } : undefined}>
                {primary}
            </div>
            {
                secondary && (
                    <>
                        <div
                            role="separator"
                            tabIndex={0}
                            aria-label="调整 JSON 与深入预览的宽度"
                            aria-orientation="vertical"
                            aria-controls="json-source-panel json-string-preview-panel"
                            aria-valuemin={25}
                            aria-valuemax={75}
                            aria-valuenow={ratio}
                            className={cn(
                                'relative hidden w-px shrink-0 touch-none cursor-col-resize bg-line outline-none md:block',
                                'before:absolute before:-left-1 before:h-full before:w-2 hover:bg-gray-400 focus-visible:bg-gray-400',
                            )}
                            onPointerDown={event => {
                                if (event.button !== 0) return;
                                event.preventDefault();
                                event.currentTarget.focus({ preventScroll: true });
                                event.currentTarget.setPointerCapture(event.pointerId);
                            }}
                            onPointerMove={event => {
                                if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                                const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
                                setRatio(Math.max(25, Math.min(75, (event.clientX - bounds.left) / bounds.width * 100)));
                            }}
                            onPointerUp={event => {
                                if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
                            }}
                            onKeyDown={event => {
                                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                                event.preventDefault();
                                if (event.key === 'Home') setRatio(25);
                                if (event.key === 'End') setRatio(75);
                                if (event.key === 'ArrowLeft') setRatio(previous => Math.max(25, previous - 5));
                                if (event.key === 'ArrowRight') setRatio(previous => Math.min(75, previous + 5));
                            }}
                        />
                        <div id="json-string-preview-panel" className="min-h-0 min-w-0 flex-1 border-t border-line md:border-t-0">{secondary}</div>
                    </>
                )
            }
        </div>
    );
}
