import { memo, useState } from 'react';

import { json } from '@codemirror/lang-json';
import { sql } from '@codemirror/lang-sql';
import { foldGutter } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import CodeMirror from '@uiw/react-codemirror';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';

import type { JsonStringTarget } from '@/page/workbench/components/codeEditor/jsonStringInspection';
import { jsonStringInspection } from '@/page/workbench/components/codeEditor/jsonStringInspection';
import { cn } from '@/utils/cn';

const jsonFoldGutter = foldGutter({
    markerDOM(open) {
        const marker = document.createElement('span');
        marker.innerHTML = renderToStaticMarkup(open ? <CaretDown size={12} aria-hidden="true" /> : <CaretRight size={12} aria-hidden="true" />);
        return marker;
    },
});

const editorTheme = EditorView.theme({
    '&': { height: '100%', fontSize: '1rem', backgroundColor: 'white' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { overflow: 'auto', fontFamily: 'var(--font-mono, monospace)', lineHeight: '1.6' },
    '.cm-content': { padding: '0.75rem' },
    '.cm-gutters': { backgroundColor: 'white', border: 'none' },
    '.cm-foldGutter span': { display: 'inline-flex', verticalAlign: 'middle', alignItems: 'center', justifyContent: 'center' },
});

const compactEditorTheme = EditorView.theme({
    '.cm-content': { padding: 'calc(0.375rem + 1px) 0' },
    '.cm-line': { padding: '0 calc(0.375rem + 3px)' },
});

interface CodeEditorProps {
    value: string;
    language: 'sql' | 'json' | 'text';
    readOnly?: boolean;
    wrap?: boolean;
    compact?: boolean;
    label: string;
    placeholder?: string;
    onChange?: (value: string) => void;
    overlay?: ReactNode;
    onInspectString?: (target: JsonStringTarget) => void;
    inspectedString?: JsonStringTarget | null;
}

export const CodeEditor = memo(function CodeEditor({
    value, language, readOnly = false, wrap = false, label, placeholder, onChange, overlay, onInspectString, inspectedString, compact = false,
}: CodeEditorProps) {
    const [scroller, setScroller] = useState<HTMLElement | null>(null);
    // readOnly禁止修改，保留editable默认值以支持焦点、光标、选择与复制
    return (
        <>
            <CodeMirror
                value={value}
                height="100%"
                className={cn(
                    'h-full [&_.cm-scroller]:[scrollbar-color:var(--app-text-soft)_transparent] [&_.cm-scroller]:[scrollbar-width:thin]',
                    '[&_.cm-scroller::-webkit-scrollbar]:h-3 [&_.cm-scroller::-webkit-scrollbar]:w-3',
                    '[&_.cm-scroller::-webkit-scrollbar-thumb]:rounded-full [&_.cm-scroller::-webkit-scrollbar-thumb]:border-[3px]',
                    '[&_.cm-scroller::-webkit-scrollbar-thumb]:border-solid [&_.cm-scroller::-webkit-scrollbar-thumb]:border-transparent',
                    '[&_.cm-scroller::-webkit-scrollbar-thumb]:bg-[var(--app-text-soft)] [&_.cm-scroller::-webkit-scrollbar-thumb]:bg-clip-padding',
                )}
                aria-label={label}
                readOnly={readOnly}
                placeholder={placeholder}
                onChange={onChange}
                onCreateEditor={view => setScroller(view.scrollDOM)}
                extensions={[
                    ...(language === 'sql' ? [sql()] : language === 'json' ? [json()] : []),
                    ...(compact ? [compactEditorTheme] : []), editorTheme, EditorView.contentAttributes.of({ 'aria-label': label }),
                    ...(language === 'json' ? [jsonFoldGutter] : []),
                    ...(language === 'json' && onInspectString ? jsonStringInspection(onInspectString, inspectedString) : []),
                    ...(wrap ? [EditorView.lineWrapping] : []),
                ]}
                basicSetup={{ lineNumbers: language === 'json', foldGutter: false, highlightActiveLine: false, highlightActiveLineGutter: false }}
            />
            {
                overlay && scroller && createPortal(
                    <div className="absolute right-2 top-2 z-10">{overlay}</div>,
                    scroller,
                )
            }
        </>
    );
});
