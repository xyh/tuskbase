import { useState } from 'react';

import { Button, Input } from '@/components/base';
import { cn } from '@/utils/cn';

// InputPage 展示和调试Input的尺寸与状态
export default function InputPage() {
    const [clearableValue, setClearableValue] = useState('Clearable input');
    // 返回
    return (
        <div className="px-8 py-10">
            <div className="mx-auto flex w-full max-w-[64rem] flex-col gap-10">
                {/* 显示页面说明 */}
                <div className="flex items-end justify-between border-b border-[var(--app-border)] pb-4">
                    <div>
                        <div className="text-xl font-semibold">Input</div>
                        <div className="mt-1 text-sm text-[var(--app-text-muted)]">Size and state</div>
                    </div>
                    <span className="font-mono text-xs text-[var(--app-text-soft)]">UI / INPUT</span>
                </div>

                {/* 展示尺寸 */}
                <div>
                    <div className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">SIZE</div>
                    <div className="grid border-l border-t border-[var(--app-border)] lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>md · 2.25rem</span>
                            <Input size="md" placeholder="Medium input" />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>sm · 2rem</span>
                            <Input size="sm" placeholder="Small input" />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>xs · 1.75rem</span>
                            <Input size="xs" placeholder="Extra small input" />
                        </div>
                    </div>
                </div>

                {/* 展示输入框和按钮组合 */}
                <div>
                    <div className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">INPUT + BUTTON</div>
                    <div className="grid border-l border-t border-[var(--app-border)] lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>md · 2.25rem</span>
                            <div className="flex w-full items-center gap-2">
                                <Input size="md" placeholder="Medium input" />
                                <Button size="md">提交</Button>
                            </div>
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>sm · 2rem</span>
                            <div className="flex w-full items-center gap-2">
                                <Input size="sm" placeholder="Small input" />
                                <Button size="sm">提交</Button>
                            </div>
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>xs · 1.75rem</span>
                            <div className="flex w-full items-center gap-2">
                                <Input size="xs" placeholder="Extra small input" />
                                <Button size="xs">提交</Button>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 展示状态 */}
                <div>
                    <div className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">STATE</div>
                    <div className="grid border-l border-t border-[var(--app-border)] lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>value</span>
                            <Input defaultValue="Input value" />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>clearable</span>
                            <Input
                                clearable
                                value={clearableValue}
                                placeholder="Clearable input"
                                onClear={() => setClearableValue('')}
                                onChange={(event) => setClearableValue(event.target.value)}
                            />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>disabled</span>
                            <Input disabled defaultValue="Disabled input" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
