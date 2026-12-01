import { useEffect, useRef, useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';
import { Braces, Check, Copy, TextWrap, X } from 'lucide-react';

import { Button } from '@/components/base';
import { CodeEditor } from '@/page/workbench/components/codeEditor/CodeEditor';

const wordWrapKey = 'tuskbase.json-viewer.word-wrap';

interface RowJsonDialogProps {
    row: { columns: string[]; values: unknown[]; typeOids?: (number | undefined)[] } | null;
    cell?: { column: string; value: unknown } | null;
    onClose: () => void;
}

export function RowJsonDialog({ row, cell, onClose }: RowJsonDialogProps) {
    const [parseJson, setParseJson] = useState(false);
    const [wrap, setWrap] = useState(() => {
        try { return localStorage.getItem(wordWrapKey) === 'true'; } catch { return false; }
    });
    function toggleWrap() {
        const next = !wrap;
        setWrap(next);
        try { localStorage.setItem(wordWrapKey, String(next)); } catch { /* 存储不可用时保留当前会话设置 */ }
    }
    const rowValue = row && JSON.stringify(Object.fromEntries(row.columns.map((column, index) => {
        const original = row.values[index];
        if (parseJson && (row.typeOids?.[index] === 114 || row.typeOids?.[index] === 3802) && typeof original === 'string') {
            try { return [column, JSON.parse(original)]; } catch { /* 无效 JSON 保留原值 */ }
        }
        return [column, original];
    })), null, 2);
    const value = cell ? formatCellJson(cell.value) : rowValue;
    return <Dialog.Root open={row !== null || !!cell} onOpenChange={open => { if (!open) onClose(); }}>
        <Dialog.Portal>
            <Dialog.Backdrop forceRender data-testid="row-json-backdrop" className="fixed inset-0 z-50 bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                <Dialog.Popup className="flex h-[min(80rem,92vh)] w-full max-w-[90rem] flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xl outline-none">
                    <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-5 pr-2">
                        <div className="min-w-0 flex-1">
                            <Dialog.Title className="text-lg font-medium">{cell ? '查看单元格 JSON' : '查看整行 JSON'}</Dialog.Title>
                        </div>
                        <div className="flex items-center gap-1">
                            {
                                !cell && (
                                    <Button
                                        appearance="ghost"
                                        tone="neutral"
                                        isIconOnly
                                        isActive={parseJson}
                                        aria-label="解析 JSON 字段"
                                        title="解析 JSON 字段"
                                        onPress={() => setParseJson(!parseJson)}
                                    ><Braces className="size-4" /></Button>
                                )
                            }
                            <Button
                                appearance="ghost"
                                tone="neutral"
                                isIconOnly
                                isActive={wrap}
                                aria-label="自动换行"
                                title="自动换行"
                                onPress={toggleWrap}
                            ><TextWrap className="size-4" /></Button>
                            <Dialog.Close render={<Button appearance="ghost" isIconOnly aria-label="关闭 JSON"><X className="size-4" /></Button>} />
                        </div>
                    </div>
                    <div className="min-h-0 flex-1 pb-5">
                        <CodeEditor
                            value={value ?? ''}
                            language="json"
                            label="JSON 内容"
                            readOnly
                            wrap={wrap}
                            overlay={<PreviewCopyButton key={parseJson ? 'parsed' : 'raw'} value={value ?? ''} />}
                        />
                    </div>
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
    </Dialog.Root>;
}

// 直接复制编辑器的输入文本，不从DOM取值，避免受换行、折叠和滚动影响
function PreviewCopyButton({ value }: { value: string }) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const label = status === 'copied' ? '已复制' : status === 'error' ? '复制失败，点击重试' : '复制 JSON';

    useEffect(() => () => clearTimeout(resetTimer.current), []);

    async function copyPreview() {
        try {
            await navigator.clipboard.writeText(value);
            setStatus('copied');
            clearTimeout(resetTimer.current);
            resetTimer.current = setTimeout(() => setStatus('idle'), 1500);
        } catch {
            setStatus('error');
            clearTimeout(resetTimer.current);
            resetTimer.current = setTimeout(() => setStatus('idle'), 3000);
        }
    }

    return (
        <>
            <Button
                appearance="ghost"
                isIconOnly
                aria-label={label}
                title={label}
                onPress={() => void copyPreview()}
                className="bg-white/95 motion-reduce:transition-none"
            >
                {status === 'copied' && <Check className="size-4" />}
                {status !== 'copied' && <Copy className="size-4" />}
            </Button>
            <span role="status" className="sr-only">{status !== 'idle' && label}</span>
        </>
    );
}

function formatCellJson(value: unknown): string {
    if (typeof value === 'string') {
        try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
    }
    return JSON.stringify(value, null, 2);
}
