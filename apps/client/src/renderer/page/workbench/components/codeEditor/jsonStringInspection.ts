import { createElement } from 'react';

import { syntaxTree } from '@codemirror/language';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import { Search } from 'lucide-react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import { cn } from '@/utils/cn';

export interface JsonStringTarget {
    from: number;
    to: number;
    value: string;
    path: (string | number)[];
}

// 只识别JSON字符串值，不将字段名或整行中的其他值误认为目标
export function stringAtPosition(view: EditorView, position: number, side: -1 | 1 = 1): JsonStringTarget | null {
    const node = syntaxTree(view.state).resolveInner(position, side);
    if (node.name !== 'String') return null;
    let value: unknown;
    try { value = JSON.parse(view.state.doc.sliceString(node.from, node.to)); } catch { return null; }
    if (typeof value !== 'string') return null;
    const path: (string | number)[] = [];
    let current = node;
    while (current.parent) {
        const parent = current.parent;
        if (parent.name === 'Property') {
            const key = parent.getChild('PropertyName');
            if (key) {
                try { path.unshift(JSON.parse(view.state.doc.sliceString(key.from, key.to))); } catch { return null; }
            }
        }
        if (parent.name === 'Array') {
            let index = 0;
            for (let child = parent.firstChild; child && child.from < current.from; child = child.nextSibling) {
                if (['String', 'Object', 'Array', 'Number', 'True', 'False', 'Null'].includes(child.name)) index++;
            }
            path.unshift(index);
        }
        current = parent;
    }
    return { from: node.from, to: node.to, value, path };
}

export function jsonStringInspection(onInspect: (target: JsonStringTarget) => void, selected?: JsonStringTarget | null) {
    return [
        ViewPlugin.fromClass(class {
            decorations: DecorationSet;
            constructor(view: EditorView) { this.decorations = stringButtons(view, onInspect); }
            update(update: ViewUpdate) {
                if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) {
                    this.decorations = stringButtons(update.view, onInspect);
                }
            }
        }, { decorations: plugin => plugin.decorations }),
        keymap.of([{
            key: 'Mod-Enter',
            run(view) {
                const target = stringAtPosition(view, view.state.selection.main.head);
                if (!target) return false;
                onInspect(target);
                return true;
            },
        }]),
        EditorView.decorations.of(Decoration.set(selected ? [
            Decoration.mark({ class: 'bg-blue-100 rounded-sm' }).range(selected.from, selected.to),
        ] : [])),
        EditorView.theme({
            // 零宽锚点放在字符串值起点，不新增gutter、不占位，也不改变正文缩进
            '.json-string-view-anchor': { display: 'inline-block', position: 'relative', width: '0', height: '1.6rem', verticalAlign: 'top' },
            '.json-string-view-anchor::before': {
                content: '\'\'', position: 'absolute', left: '0', bottom: '100%', width: '6rem', height: '2rem', pointerEvents: 'none',
            },
            '.cm-line:hover .json-string-view-anchor::before': { pointerEvents: 'auto' },
            '.json-string-view-entry': { visibility: 'hidden', opacity: '0', pointerEvents: 'none' },
            '.cm-line:hover .json-string-view-entry, .json-string-view-entry:focus-visible': {
                visibility: 'visible', opacity: '1', pointerEvents: 'auto',
            },
        }),
    ];
}

export function stringPathLabel(path: (string | number)[]) {
    return path.reduce<string>((label, part) => {
        if (typeof part === 'number') return `${label}[${part}]`;
        return /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(part) ? `${label}.${part}` : `${label}[${JSON.stringify(part)}]`;
    }, '$');
}

function stringButtons(view: EditorView, onInspect: (target: JsonStringTarget) => void) {
    const decorations: ReturnType<Decoration['range']>[] = [];
    const positions = new Set<number>();
    for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
            from, to,
            enter(node) {
                if (node.name !== 'String' || positions.has(node.from)) return;
                const target = stringAtPosition(view, node.from + 1);
                if (!target) return;
                positions.add(node.from);
                decorations.push(Decoration.widget({ widget: new StringViewButton(target, onInspect), side: -1 }).range(target.from));
            },
        });
    }
    return Decoration.set(decorations, true);
}

class StringViewButton extends WidgetType {
    private root?: Root;
    constructor(private target: JsonStringTarget, private onInspect: (target: JsonStringTarget) => void) { super(); }
    eq(other: StringViewButton) {
        return this.target.from === other.target.from && this.target.to === other.target.to
            && this.target.value === other.target.value && this.onInspect === other.onInspect;
    }
    toDOM() {
        const dom = document.createElement('span');
        dom.className = 'json-string-view-anchor';
        this.root = createRoot(dom);
        // 沿用小尺寸控件的h-8 / px-2.5 / text-sm规格，不使用Button组件
        this.root.render(createElement('div', {
            'role': 'button', 'tabIndex': 0, 'aria-label': '查看', 'title': '查看（⌘ Enter）',
            'className': cn(
                'json-string-view-entry absolute bottom-full left-0 z-10 translate-y-0.5',
                'inline-flex h-8 cursor-pointer items-center justify-center gap-2 whitespace-nowrap px-2.5 text-sm',
                'rounded-[var(--radius-md)] bg-white font-sans font-normal leading-none text-[var(--color-gray-11)] shadow-sm outline-none',
                'hover:bg-[var(--color-gray-4)] focus-visible:bg-[var(--color-gray-4)]',
            ),
            'onClick': () => this.onInspect(this.target),
            'onKeyDown': event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                this.onInspect(this.target);
            },
        }, createElement(Search, { 'className': 'size-4', 'aria-hidden': true }), '查看'));
        return dom;
    }
    destroy() {
        const root = this.root;
        queueMicrotask(() => root?.unmount());
    }
    ignoreEvent() { return true; }
}
