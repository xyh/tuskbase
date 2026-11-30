import { useEffect, useRef, useState } from 'react';

import type { ComponentProps, CSSProperties } from 'react';

type Ratios = [number, number, number];
const storageKey = 'tuskbase.panel-layout.v1';
const defaults: Ratios = [0.16, 0.54, 0.30];
const minimumRem = [12, 20, 22];

// 只接受三个合法比例，损坏或不兼容的存储自动回退
function loadRatios(): Ratios {
    try {
        const data: unknown = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (!Array.isArray(data) || data.length !== 3 || !data.every((value) => typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1)) {
            return defaults;
        }
        const total = data[0] + data[1] + data[2];
        if (Math.abs(total - 1) > 0.001) return defaults;
        return [data[0] / total, data[1] / total, data[2] / total];
    } catch {
        return defaults;
    }
}

// usePanelLayout 管理三栏比例与相邻面板拖动，不改变查询业务状态
export function usePanelLayout(onSaveError: (message: string) => void) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [ratios, setRatios] = useState<Ratios>(loadRatios);
    const [dragging, setDragging] = useState<0 | 1 | null>(null);
    const drag = useRef<{
        index: 0 | 1;
        pointerId: number;
        startX: number;
        widths: Ratios;
        previous: Ratios;
        next: Ratios;
    } | null>(null);

    // 拖动期间避免选中文字；结束或卸载时恢复用户原有样式
    useEffect(() => {
        if (dragging === null) return;
        const { cursor, userSelect } = document.body.style;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        return () => {
            document.body.style.cursor = cursor;
            document.body.style.userSelect = userSelect;
        };
    }, [dragging]);

    function save(next: Ratios) {
        try {
            localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
            onSaveError('面板宽度已调整，但浏览器存储不可用，刷新后不会保留');
        }
    }

    function widths(): Ratios | null {
        const panels = containerRef.current?.querySelectorAll<HTMLElement>('[data-workbench-panel]');
        if (!panels || panels.length !== 3) return null;
        return [panels[0].getBoundingClientRect().width, panels[1].getBoundingClientRect().width, panels[2].getBoundingClientRect().width];
    }

    // 只调整分隔线两边，第三栏的宽度保持不变
    function resize(index: 0 | 1, delta: number, current: Ratios): Ratios {
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const bounded = Math.max(minimumRem[index] * rem - current[index], Math.min(delta, current[index + 1] - minimumRem[index + 1] * rem));
        const next: Ratios = [...current];
        next[index] += bounded;
        next[index + 1] -= bounded;
        const total = next[0] + next[1] + next[2];
        return [next[0] / total, next[1] / total, next[2] / total];
    }

    function finish(cancelled = false) {
        if (!drag.current) return;
        const { previous, next } = drag.current;
        drag.current = null;
        setDragging(null);
        if (cancelled) setRatios(previous);
        else save(next);
    }

    // 分隔线同时支持指针捕获和键盘，触摸拖动不会触发页面平移
    function separatorProps(index: 0 | 1): ComponentProps<'div'> {
        return {
            'role': 'separator',
            'tabIndex': 0,
            'aria-label': index === 0 ? '调整数据库与结果面板宽度' : '调整结果与查询面板宽度',
            'aria-orientation': 'vertical',
            'aria-controls': index === 0 ? 'database-panel result-panel' : 'result-panel query-panel',
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': Math.round(ratios[index] / (ratios[index] + ratios[index + 1]) * 100),
            onPointerDown(event) {
                if (event.button !== 0 || drag.current) return;
                const current = widths();
                if (!current) return;
                event.preventDefault();
                // 分隔线贯穿整个面板，聚焦时禁止浏览器滚动而遮住顶部导航
                event.currentTarget.focus({ preventScroll: true });
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { index, pointerId: event.pointerId, startX: event.clientX, widths: current, previous: ratios, next: ratios };
                setDragging(index);
            },
            onPointerMove(event) {
                const active = drag.current;
                if (!active || active.index !== index || active.pointerId !== event.pointerId) return;
                active.next = resize(index, event.clientX - active.startX, active.widths);
                setRatios(active.next);
            },
            onPointerUp(event) {
                if (drag.current?.pointerId === event.pointerId) finish();
            },
            onPointerCancel() {
                finish(true);
            },
            onLostPointerCapture() {
                finish();
            },
            onKeyDown(event) {
                if (event.key === 'Escape' && drag.current) {
                    event.preventDefault();
                    finish(true);
                    return;
                }
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || drag.current) return;
                const current = widths();
                if (!current) return;
                event.preventDefault();
                const step = parseFloat(getComputedStyle(document.documentElement).fontSize) * (event.shiftKey ? 2 : 0.5);
                const delta = event.key === 'Home' ? -Infinity : event.key === 'End' ? Infinity : event.key === 'ArrowLeft' ? -step : step;
                const next = resize(index, delta, current);
                setRatios(next);
                save(next);
            },
        };
    }

    const style = {
        '--workbench-columns': `minmax(12rem, ${ratios[0] * 100}fr) 0.5rem minmax(20rem, ${ratios[1] * 100}fr) 0.5rem minmax(22rem, ${ratios[2] * 100}fr)`,
    } as CSSProperties;
    return { containerRef, style, dragging, separatorProps };
}
