import { useEffect, useRef, useState } from 'react';

import { Check, Copy } from 'lucide-react';

import { Button } from '@/components/base';

// 复制数据文本而非DOM，换行、折叠和滚动不影响完整性
export function PreviewCopyButton({ value, label = '复制 JSON' }: { value: string; label?: string }) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const description = status === 'copied' ? '已复制' : status === 'error' ? '复制失败，点击重试' : label;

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
                aria-label={description}
                title={description}
                onPress={() => void copyPreview()}
                className="bg-white/95 motion-reduce:transition-none"
            >
                {status === 'copied' && <Check className="size-4" />}
                {status !== 'copied' && <Copy className="size-4" />}
            </Button>
            <span role="status" className="sr-only">{status !== 'idle' && description}</span>
        </>
    );
}
