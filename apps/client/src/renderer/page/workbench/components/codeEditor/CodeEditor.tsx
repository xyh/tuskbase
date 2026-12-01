import { useState } from 'react';
import type { ReactNode } from 'react';

import { json } from '@codemirror/lang-json';
import { sql } from '@codemirror/lang-sql';
import { foldGutter } from '@codemirror/language';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { createPortal } from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { EditorView } from '@codemirror/view';
import CodeMirror from '@uiw/react-codemirror';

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

interface CodeEditorProps {
    value: string;
    language: 'sql' | 'json';
    readOnly?: boolean;
    wrap?: boolean;
    label: string;
    onChange?: (value: string) => void;
    overlay?: ReactNode;
}

export function CodeEditor({ value, language, readOnly = false, wrap = false, label, onChange, overlay }: CodeEditorProps) {
    const [scroller, setScroller] = useState<HTMLElement | null>(null);
    return <><CodeMirror
        value={value}
        height="100%"
        className="h-full [&_.cm-scroller]:[scrollbar-color:var(--app-text-soft)_transparent] [&_.cm-scroller]:[scrollbar-width:thin] [&_.cm-scroller::-webkit-scrollbar]:h-3 [&_.cm-scroller::-webkit-scrollbar]:w-3 [&_.cm-scroller::-webkit-scrollbar-thumb]:rounded-full [&_.cm-scroller::-webkit-scrollbar-thumb]:border-[3px] [&_.cm-scroller::-webkit-scrollbar-thumb]:border-solid [&_.cm-scroller::-webkit-scrollbar-thumb]:border-transparent [&_.cm-scroller::-webkit-scrollbar-thumb]:bg-[var(--app-text-soft)] [&_.cm-scroller::-webkit-scrollbar-thumb]:bg-clip-padding"
        aria-label={label}
        readOnly={readOnly}
        editable={!readOnly}
        onChange={onChange}
        onCreateEditor={view => setScroller(view.scrollDOM)}
        extensions={[language === 'sql' ? sql() : json(), editorTheme, EditorView.contentAttributes.of({ 'aria-label': label }), ...(language === 'json' ? [jsonFoldGutter] : []), ...(wrap ? [EditorView.lineWrapping] : [])]}
        basicSetup={{ lineNumbers: language === 'json', foldGutter: false, highlightActiveLine: false, highlightActiveLineGutter: false }}
    />
        {
            overlay && scroller && createPortal(
                <div className="absolute right-2 top-2 z-10">{overlay}</div>,
                scroller,
            )
        }
    </>;
}
