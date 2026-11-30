import { Copy } from '@phosphor-icons/react';

import { Button } from '@/components/base';
import { cn } from '@/utils/cn';

// ButtonPage 展示和调试Button的各种样式
export default function ButtonPage() {
    // 返回
    return (
        <section className="px-8 py-10">
            <div className="mx-auto flex w-full max-w-[64rem] flex-col gap-10">
                <header className="flex items-end justify-between border-b border-[var(--app-border)] pb-4">
                    <div>
                        <h1 className="text-xl font-semibold">Button</h1>
                        <p className="mt-1 text-sm text-[var(--app-text-muted)]">Tone, appearance, size and state</p>
                    </div>
                    <span className="font-mono text-xs text-[var(--app-text-soft)]">UI / BUTTON</span>
                </header>

                <section>
                    <h2 className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">APPEARANCE MATRIX</h2>
                    <div className="grid border-l border-t border-[var(--app-border)] sm:grid-cols-2 lg:grid-cols-3">
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · soft</span>
                            <Button appearance="soft">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · solid</span>
                            <Button appearance="solid">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · ghost</span>
                            <Button appearance="ghost">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>accent · soft</span>
                            <Button tone="accent" appearance="soft">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>accent · solid</span>
                            <Button tone="accent" appearance="solid">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>accent · ghost</span>
                            <Button tone="accent" appearance="ghost">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>danger · soft</span>
                            <Button tone="danger" appearance="soft">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>danger · solid</span>
                            <Button tone="danger" appearance="solid">Button</Button>
                        </div>
                        <div className="relative flex min-h-40 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>danger · ghost</span>
                            <Button tone="danger" appearance="ghost">Button</Button>
                        </div>
                    </div>
                </section>

                <section>
                    <h2 className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">SIZE AND STATE</h2>
                    <div className="grid border-l border-t border-[var(--app-border)] sm:grid-cols-2 lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>md · text</span>
                            <Button size="md">Medium</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>sm · text</span>
                            <Button size="sm">Small</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>xs · text</span>
                            <Button size="xs">Extra Small</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>md · icon</span>
                            <Button size="md" appearance="ghost" isIconOnly title="复制"><Copy className="size-[1.1429rem]" /></Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>sm · icon</span>
                            <Button size="sm" appearance="ghost" isIconOnly title="复制"><Copy className="size-[1rem]" /></Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>xs · icon</span>
                            <Button size="xs" appearance="ghost" isIconOnly title="复制"><Copy className="size-[0.8571rem]" /></Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>disabled</span>
                            <Button isDisabled>Disabled</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>active · ghost · xs</span>
                            <Button appearance="ghost" size="xs" isIconOnly isActive title="已激活"><Copy className="size-[0.8571rem]" /></Button>
                        </div>
                    </div>
                </section>

                <section>
                    <h2 className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">PENDING</h2>
                    <div className="grid border-l border-t border-[var(--app-border)] sm:grid-cols-2 lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · soft · md</span>
                            <Button isPending>Pending</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · solid · md</span>
                            <Button appearance="solid" isPending>Pending</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · ghost · md</span>
                            <Button appearance="ghost" isPending>Pending</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>accent · solid · sm</span>
                            <Button tone="accent" appearance="solid" size="sm" isPending>Pending</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>danger · soft · sm</span>
                            <Button tone="danger" size="sm" isPending>Pending</Button>
                        </div>
                        <div className="relative flex min-h-36 items-center justify-center border-b border-r border-[var(--app-border)]">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>neutral · ghost · icon</span>
                            <Button appearance="ghost" size="sm" isIconOnly isPending title="复制"><Copy className="size-[1rem]" /></Button>
                        </div>
                    </div>
                </section>
            </div>
        </section>
    );
}
