import { useState } from 'react';

import { FileText, Folder, MagnifyingGlass, Gear } from '@phosphor-icons/react';

import { Button, Select } from '@/components/base';
import { cn } from '@/utils/cn';

const options = [
    { value: 'one', label: '选项一' },
    { value: 'two', label: '选项二' },
    { value: 'three', label: '不可用选项', disabled: true },
    { value: 'four', label: '选项四' },
];
const iconOptions = [
    { value: 'one', label: '文档', icon: <FileText /> },
    { value: 'two', label: '目录', icon: <Folder /> },
    { value: 'three', label: '搜索', icon: <MagnifyingGlass />, disabled: true },
    { value: 'four', label: '设置', icon: <Gear /> },
];

// SelectPage 展示和调试Select的尺寸与状态
export default function SelectPage() {
    const [mediumValue, setMediumValue] = useState('');
    const [smallValue, setSmallValue] = useState('two');

    // 返回
    return (
        <div className="px-8 py-10">
            <div className="mx-auto flex w-full max-w-[64rem] flex-col gap-10">
                {/* 显示页面说明 */}
                <div className="flex items-end justify-between border-b border-[var(--app-border)] pb-4">
                    <div>
                        <div className="text-xl font-semibold">Select</div>
                        <div className="mt-1 text-sm text-[var(--app-text-muted)]">Basic single selection</div>
                    </div>
                    <span className="font-mono text-xs text-[var(--app-text-soft)]">UI / SELECT</span>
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
                            <Select aria-label="中尺寸选择器" options={options} value={mediumValue} placeholder="选择一个选项" size="md" onValueChange={setMediumValue} />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>sm · 2rem</span>
                            <Select aria-label="小尺寸选择器" options={options} value={smallValue} size="sm" onValueChange={setSmallValue} />
                        </div>
                        <div className="min-h-36 border-b border-r border-[var(--app-border)]" />
                    </div>
                </div>

                {/* 展示外观 */}
                <div>
                    <div className="mb-3 font-mono text-xs text-[var(--app-text-muted)]">APPEARANCE</div>
                    <div className="grid border-l border-t border-[var(--app-border)] lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>field</span>
                            <Select aria-label="标准外观选择器" options={iconOptions} value={smallValue} appearance="field" size="sm" onValueChange={setSmallValue} />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>ghost</span>
                            <Select aria-label="透明外观选择器" options={iconOptions} value={smallValue} appearance="ghost" size="sm" onValueChange={setSmallValue} />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>ghost · custom value</span>
                            <Select aria-label="自定义选择器"
                                options={iconOptions}
                                value={smallValue}
                                appearance="ghost"
                                showChevron={false}
                                valueContent={<span className="inline-flex items-center gap-1.5"><Gear size={13} />自定义</span>}
                                size="sm"
                                onValueChange={setSmallValue}
                            />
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
                            )}>placeholder</span>
                            <Select aria-label="占位选择器" options={options} value="" placeholder="请选择" onValueChange={() => undefined} />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>disabled</span>
                            <Select aria-label="禁用选择器" options={options} value="two" disabled onValueChange={() => undefined} />
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-[var(--app-border)] px-8">
                            <span className={cn(
                                'absolute left-0 top-0 border-b border-r border-[var(--app-border)] px-2 py-1 font-mono text-2xs',
                                'text-[var(--app-text-soft)]',
                            )}>select + button</span>
                            <div className="flex w-full items-center gap-2">
                                <Select aria-label="组合选择器" options={options} value={smallValue} size="sm" onValueChange={setSmallValue} />
                                <Button size="sm">确认</Button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
