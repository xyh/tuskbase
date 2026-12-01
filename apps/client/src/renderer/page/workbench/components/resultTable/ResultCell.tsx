import { useEffect, useRef, useState } from 'react';

import { Check, Copy } from 'lucide-react';

import { Button, ContextMenu } from '@/components/base';
import { cn } from '@/utils/cn';

interface ResultCellProps {
    text: string;
    isNull: boolean;
    preview: string;
    onViewRow: () => void;
    onViewJson?: () => void;
}

// ResultCell 保留完整值供复制，按钮浮现时不改变列宽或行高
export function ResultCell({ text, isNull, preview, onViewRow, onViewJson }: ResultCellProps) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const label = status === 'copied' ? '已复制' : status === 'error' ? '复制失败，点击重试' : '复制单元格';

    useEffect(() => () => clearTimeout(resetTimer.current), []);

    async function copyValue() {
        try {
            await navigator.clipboard.writeText(text);
            setStatus('copied');
            clearTimeout(resetTimer.current);
            resetTimer.current = setTimeout(() => setStatus('idle'), 1500);
        } catch {
            setStatus('error');
            clearTimeout(resetTimer.current);
            resetTimer.current = setTimeout(() => setStatus('idle'), 3000);
        }
    }

    const menuItems = [
        { label: '复制单元格内容', preview, onSelect: () => void copyValue() },
        ...(onViewJson ? [{ label: '查看单元格 JSON', onSelect: onViewJson }] : []),
        { label: '查看整行 JSON', separatorBefore: true, onSelect: onViewRow },
    ];

    return (
        <ContextMenu renderTrigger items={menuItems}>
            <td title={text} className={cn(
                'group/cell relative max-w-80 truncate border-r border-b border-gray-100 px-3 py-1 pr-9 font-mono',
                'data-popup-open:bg-blue-100/60',
                isNull ? 'text-gray-300' : 'text-gray-600',
            )}>
                {text}
                <Button
                    appearance="ghost"
                    size="xs"
                    isIconOnly
                    aria-label={label}
                    title={label}
                    onPress={() => void copyValue()}
                    className={cn(
                        'absolute right-1 top-1/2 size-7 -translate-y-1/2 rounded-lg bg-white text-sm motion-reduce:transition-none',
                        'pointer-events-none opacity-0 group-hover/cell:pointer-events-auto group-hover/cell:opacity-100',
                        'group-focus-within/cell:pointer-events-auto group-focus-within/cell:opacity-100',
                        '[@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100',
                        status !== 'idle' && 'pointer-events-auto opacity-100',
                        status === 'error' && 'text-red-600',
                    )}
                >
                    {status === 'copied' && <Check size="1em" />}
                    {status !== 'copied' && <Copy size="1em" />}
                </Button>
                <span role="status" className="sr-only">{status !== 'idle' && label}</span>
            </td>
        </ContextMenu>
    );
}
