import { Dialog } from '@base-ui/react/dialog';
import { Braces, TextWrap, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/base';
import { CodeEditor } from '@/page/workbench/components/codeEditor/CodeEditor';

const wordWrapKey = 'tuskbase.json-viewer.word-wrap';

export function RowJsonDialog({ row, onClose }: { row: { columns: string[]; values: unknown[]; typeOids?: (number | undefined)[] } | null; onClose: () => void }) {
    const [parseJson, setParseJson] = useState(false);
    const [wrap, setWrap] = useState(() => {
        try { return localStorage.getItem(wordWrapKey) === 'true'; } catch { return false; }
    });
    function toggleWrap() {
        const next = !wrap;
        setWrap(next);
        try { localStorage.setItem(wordWrapKey, String(next)); } catch { /* 存储不可用时保留当前会话设置 */ }
    }
    const value = row && JSON.stringify(Object.fromEntries(row.columns.map((column, index) => {
        const original = row.values[index];
        if (parseJson && (row.typeOids?.[index] === 114 || row.typeOids?.[index] === 3802) && typeof original === 'string') {
            try { return [column, JSON.parse(original)]; } catch { /* 无效 JSON 保留原值 */ }
        }
        return [column, original];
    })), null, 2);
    return <Dialog.Root open={row !== null} onOpenChange={open => { if (!open) onClose(); }}>
        <Dialog.Portal>
            <Dialog.Backdrop forceRender data-testid="row-json-backdrop" className="fixed inset-0 z-50 bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                <Dialog.Popup className="flex h-[min(65rem,85vh)] w-full max-w-[70rem] flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xl outline-none">
                    <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-5 pr-2">
                        <Dialog.Title className="text-lg font-medium">查看 JSON</Dialog.Title>
                        <div className="flex items-center gap-1">
                            <Button appearance="ghost" tone={parseJson ? 'accent' : 'neutral'} isIconOnly isActive={parseJson} aria-label="解析 JSON 字段" title="解析 JSON 字段" onPress={() => setParseJson(!parseJson)}><Braces className="size-4" /></Button>
                            <Button appearance="ghost" tone={wrap ? 'accent' : 'neutral'} isIconOnly isActive={wrap} aria-label="自动换行" title="自动换行" onPress={toggleWrap}><TextWrap className="size-4" /></Button>
                            <Dialog.Close render={<Button appearance="ghost" isIconOnly aria-label="关闭 JSON"><X className="size-4" /></Button>} />
                        </div>
                    </div>
                    <div className="min-h-0 flex-1 pb-5"><CodeEditor value={value ?? ''} language="json" label="JSON 内容" readOnly wrap={wrap} /></div>
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
    </Dialog.Root>;
}
