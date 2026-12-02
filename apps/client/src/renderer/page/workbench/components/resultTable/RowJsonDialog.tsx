import { useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';
import { Braces, TextWrap, X } from 'lucide-react';

import { Button } from '@/components/base';
import { CodeEditor } from '@/page/workbench/components/codeEditor/CodeEditor';
import type { JsonStringTarget } from '@/page/workbench/components/codeEditor/jsonStringInspection';
import { JsonPreviewSplit } from '@/page/workbench/components/resultTable/JsonPreviewSplit';
import { PreviewCopyButton } from '@/page/workbench/components/resultTable/PreviewCopyButton';
import { StringPreviewPanel } from '@/page/workbench/components/resultTable/StringPreviewPanel';
import { cn } from '@/utils/cn';

const wordWrapKey = 'tuskbase.json-viewer.word-wrap';

interface RowJsonDialogProps {
    row: { columns: string[]; values: unknown[]; typeOids?: (number | undefined)[] } | null;
    cell?: { column: string; value: unknown } | null;
    onClose: () => void;
}

export function RowJsonDialog({ row, cell, onClose }: RowJsonDialogProps) {
    const [parseJson, setParseJson] = useState(false);
    const [inspected, setInspected] = useState<JsonStringTarget | null>(null);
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
    return <Dialog.Root open={row !== null || !!cell} onOpenChange={open => {
        if (!open) { setInspected(null); onClose(); }
    }}>
        <Dialog.Portal>
            <Dialog.Backdrop forceRender data-testid="row-json-backdrop" className="fixed inset-0 z-50 bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                <Dialog.Popup className={cn(
                    'flex h-[min(80rem,92vh)] w-full flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xl outline-none',
                    inspected ? 'max-w-[110rem]' : 'max-w-[70rem]',
                )}>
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
                                        onPress={() => { setInspected(null); setParseJson(!parseJson); }}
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
                    <div className="min-h-0 flex-1">
                        <JsonPreviewSplit
                            primary={
                                <CodeEditor
                                    value={value ?? ''}
                                    language="json"
                                    label="JSON 内容"
                                    readOnly
                                    wrap={wrap}
                                    onInspectString={setInspected}
                                    inspectedString={inspected}
                                    overlay={<PreviewCopyButton key={parseJson ? 'parsed' : 'raw'} value={value ?? ''} />}
                                />
                            }
                            secondary={inspected && <StringPreviewPanel key={inspected.from} target={inspected} onClose={() => setInspected(null)} />}
                        />
                    </div>
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
    </Dialog.Root>;
}

function formatCellJson(value: unknown): string {
    if (typeof value === 'string') {
        try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
    }
    return JSON.stringify(value, null, 2);
}
