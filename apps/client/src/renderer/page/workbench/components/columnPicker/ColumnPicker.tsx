import { useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';
import { Columns } from '@phosphor-icons/react';

import { Button, Input, ScrollArea } from '@/components/base';
import type { Column } from '@/types/column';

interface ColumnPickerProps {
    columns: Column[];
    selected: string[];
    onChange: (columns: string[]) => void;
}

// ColumnPicker 使用临时选择，确认后才更新查询字段
export function ColumnPicker({ columns, selected, onChange }: ColumnPickerProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [draft, setDraft] = useState<string[]>([]);
    const names = columns.map((column) => column.name);
    const visible = names.filter((name) => name.toLowerCase().includes(search.toLowerCase()));

    return (
        <Dialog.Root open={open} onOpenChange={(next) => {
            if (next) {
                setDraft(selected.length ? selected : names);
                setSearch('');
            }
            setOpen(next);
        }}>
            <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-base font-medium"><Columns aria-hidden="true" className="size-4" />返回字段</h3>
                <Dialog.Trigger className="text-sm text-accent hover:underline focus-visible:underline focus-visible:outline-none">
                    {selected.length ? `编辑已选的 ${selected.length} 个字段` : '编辑全部字段'}
                </Dialog.Trigger>
            </div>
            <Dialog.Portal>
                <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30" />
                <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <Dialog.Popup className="flex max-h-[min(36rem,80vh)] w-full max-w-md flex-col gap-3 rounded-lg border border-line bg-white p-4 shadow-lg outline-none">
                        <Dialog.Title className="text-base font-medium">选择返回字段</Dialog.Title>
                        <Input aria-label="搜索字段" placeholder="搜索字段" value={search} onValueChange={setSearch} />
                        <div className="flex items-center gap-1">
                            <Button appearance="ghost" size="sm" onPress={() => setDraft(names)}>全选</Button>
                            <Button appearance="ghost" size="sm" onPress={() => setDraft([])}>全不选</Button>
                            <Button appearance="ghost" size="sm" onPress={() => setDraft(names.filter((name) => !draft.includes(name)))}>反选</Button>
                            <span className="ml-auto text-xs text-muted">已选 {draft.length} / {names.length}</span>
                        </div>
                        <ScrollArea className="min-h-24 flex-1 rounded-md border border-line" contentClassName="p-1" aria-label="返回字段列表">
                            {visible.map((name) => (
                                <label key={name} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-gray-100">
                                    <input type="checkbox" checked={draft.includes(name)} onChange={() => setDraft((prev) => prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name])} />
                                    <span className="break-all font-mono">{name}</span>
                                </label>
                            ))}
                            {!visible.length && <p className="p-2 text-sm text-muted">没有匹配的字段</p>}
                        </ScrollArea>
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs text-muted">{draft.length === 0 ? '请至少选择一个字段' : ''}</span>
                            <div className="flex gap-2">
                                <Dialog.Close render={<Button appearance="ghost" />}>取消</Dialog.Close>
                                <Button tone="accent" appearance="solid" isDisabled={!draft.length} onPress={() => {
                                    onChange(draft.length === names.length ? [] : names.filter((name) => draft.includes(name)));
                                    setOpen(false);
                                }}>确定</Button>
                            </div>
                        </div>
                    </Dialog.Popup>
                </Dialog.Viewport>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
