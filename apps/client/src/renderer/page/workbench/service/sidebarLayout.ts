import { useEffect, useRef, useState } from 'react';

const storageKey = 'tuskbase.sidebar-layout.v1';
const minimum = 0.15;
const maximum = 0.75;

export function useSidebarLayout(onSaveError: (message: string) => void) {
    const containerRef = useRef<HTMLDivElement>(null);
    const drag = useRef<{ pointerId: number; previous: number; next: number } | null>(null);
    const [ratio, setRatio] = useState(() => {
        try {
            const value = Number(localStorage.getItem(storageKey));
            return value >= minimum && value <= maximum ? value : 0.25;
        } catch { return 0.25; }
    });
    const [dragging, setDragging] = useState(false);
    useEffect(() => {
        if (!dragging) return;
        const { cursor, userSelect } = document.body.style;
        document.body.style.cursor = 'row-resize';
        document.body.style.userSelect = 'none';
        return () => { document.body.style.cursor = cursor; document.body.style.userSelect = userSelect; };
    }, [dragging]);
    function save(value: number) {
        try { localStorage.setItem(storageKey, String(value)); } catch { onSaveError('面板高度已调整，但无法保存'); }
    }
    function finish(cancelled = false) {
        if (!drag.current) return;
        const { previous, next } = drag.current;
        drag.current = null;
        setDragging(false);
        if (cancelled) setRatio(previous); else save(next);
    }
    function clamp(value: number) { return Math.max(minimum, Math.min(maximum, value)); }
    return {
        containerRef, ratio, dragging,
        separatorProps: {
            role: 'separator' as const,
            tabIndex: 0,
            'aria-label': '调整数据表与已保存查询面板高度',
            'aria-orientation': 'horizontal' as const,
            'aria-controls': 'sidebar-tree sidebar-saved',
            'aria-valuemin': minimum * 100,
            'aria-valuemax': maximum * 100,
            'aria-valuenow': Math.round(ratio * 100),
            onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
                if (event.button !== 0 || drag.current) return;
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { pointerId: event.pointerId, previous: ratio, next: ratio };
                setDragging(true);
            },
            onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
                if (!drag.current || drag.current.pointerId !== event.pointerId || !containerRef.current) return;
                const rect = containerRef.current.getBoundingClientRect();
                drag.current.next = clamp((rect.bottom - event.clientY) / rect.height);
                setRatio(drag.current.next);
            },
            onPointerUp(event: React.PointerEvent<HTMLDivElement>) { if (drag.current?.pointerId === event.pointerId) finish(); },
            onPointerCancel() { finish(true); },
            onLostPointerCapture() { finish(); },
            onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
                if (event.key === 'Escape' && drag.current) { event.preventDefault(); finish(true); return; }
                if (drag.current || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? minimum : event.key === 'End' ? maximum : clamp(ratio + (event.key === 'ArrowUp' ? 0.02 : -0.02));
                setRatio(next);
                save(next);
            },
        },
    };
}
