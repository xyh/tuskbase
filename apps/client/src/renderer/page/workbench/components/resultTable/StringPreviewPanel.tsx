import { useEffect, useMemo, useRef, useState } from 'react';

import DOMPurify from 'dompurify';
import { ArrowRightToLine, CodeXml, Eye } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { Button } from '@/components/base';
import { CodeEditor } from '@/page/workbench/components/codeEditor/CodeEditor';
import type { JsonStringTarget } from '@/page/workbench/components/codeEditor/jsonStringInspection';
import { PreviewCopyButton } from '@/page/workbench/components/resultTable/PreviewCopyButton';
import { cn } from '@/utils/cn';

interface StringPreviewPanelProps {
    target: JsonStringTarget;
    onClose: () => void;
}

// 格式只作用于本次预览，不修改原始数据、不自动保存字段规则
export function StringPreviewPanel({ target, onClose }: StringPreviewPanelProps) {
    const [format, setFormat] = useState('text');
    const [showSource, setShowSource] = useState(false);
    const markdownRef = useRef<HTMLDivElement>(null);
    // 保留浏览器的光标和选择能力，但拦截所有用户修改入口
    useEffect(() => {
        const element = markdownRef.current;
        if (!element) return;
        const preventChange = (event: Event) => event.preventDefault();
        const events = ['beforeinput', 'paste', 'cut', 'drop'];
        events.forEach(event => element.addEventListener(event, preventChange));
        return () => events.forEach(event => element.removeEventListener(event, preventChange));
    }, [format, showSource]);
    const jsonPreview = useMemo(() => {
        try { return { text: JSON.stringify(JSON.parse(target.value), null, 2), error: false }; }
        catch { return { text: target.value, error: true }; }
    }, [target.value]);
    const html = useMemo(() => format === 'html' ? isolatedHtml(target.value) : '', [target.value, format]);

    return (
        <div role="region" aria-label="字符串深入预览" className="flex h-full min-h-0 min-w-0 flex-col bg-white">
            <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
                <div role="group" aria-label="预览格式" className="mr-auto flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
                    {[
                        { value: 'text', label: '文本' },
                        { value: 'markdown', label: 'Markdown' },
                        { value: 'html', label: 'HTML' },
                        { value: 'json', label: 'JSON' },
                    ].map(option => <Button key={option.value} size="sm" appearance="ghost" isActive={format === option.value}
                        onPress={() => {
                            if (format === option.value) return;
                            setFormat(option.value);
                            setShowSource(false);
                        }}>{option.label}</Button>)}
                </div>
                {
                    (format === 'markdown' || format === 'html') && (
                        <Button
                            appearance="ghost"
                            isIconOnly
                            isActive={showSource}
                            aria-label={showSource ? '查看渲染' : '查看源码'}
                            title={showSource ? '查看渲染' : '查看源码'}
                            onPress={() => setShowSource(!showSource)}
                        >
                            {showSource ? <Eye className="size-4" /> : <CodeXml className="size-4" />}
                        </Button>
                    )
                }
                <PreviewCopyButton key={target.from} value={target.value} label="复制字符串原文" />
                <Button appearance="ghost" isIconOnly aria-label="收起预览" title="收起预览" onPress={onClose}>
                    <ArrowRightToLine className="size-4" />
                </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
                {
                    format === 'text' && (
                        <CodeEditor value={target.value} language="text" label="字符串文本预览" placeholder="（空字符串）" readOnly wrap />
                    )
                }
                {
                    showSource && (format === 'markdown' || format === 'html') && (
                        <CodeEditor value={target.value} language="text" label={format === 'markdown' ? 'Markdown 源码' : 'HTML 源码'} readOnly wrap />
                    )
                }
                {
                    format === 'markdown' && !showSource && (
                        <div
                            ref={markdownRef}
                            role="textbox"
                            aria-label="Markdown 渲染预览"
                            aria-readonly="true"
                            aria-multiline="true"
                            contentEditable
                            suppressContentEditableWarning
                            spellCheck={false}
                            onKeyDown={event => {
                                if (event.nativeEvent.isComposing || ['Backspace', 'Delete', 'Enter', 'Process', 'Dead'].includes(event.key)
                                    || (!event.metaKey && !event.ctrlKey && event.key.length === 1)) {
                                    event.preventDefault();
                                    return;
                                }
                                if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'a') return;
                                event.preventDefault();
                                const range = document.createRange();
                                range.selectNodeContents(event.currentTarget);
                                const selection = window.getSelection();
                                selection?.removeAllRanges();
                                selection?.addRange(range);
                            }}
                            className={cn(
                                'min-h-full cursor-text outline-none break-words p-4 text-base leading-relaxed text-[var(--app-text)] [&>:first-child]:mt-0',
                                '[&_p]:mb-4 [&_ul]:mb-4 [&_ol]:mb-4 [&_pre]:mb-4 [&_table]:mb-4',
                                '[&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-xl [&_h1]:font-medium',
                                '[&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-medium [&_h3]:my-3 [&_h3]:font-medium',
                                '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5',
                                '[&_pre]:overflow-auto [&_pre]:rounded-lg [&_pre]:bg-panel [&_pre]:p-3',
                                '[&_p>code]:rounded [&_p>code]:bg-gray-100 [&_p>code]:px-1 [&_p>code]:py-0.5',
                                '[&_blockquote]:mb-4 [&_blockquote]:rounded-lg [&_blockquote]:border [&_blockquote]:border-line [&_blockquote]:p-3',
                                '[&_table]:w-full [&_table]:border-collapse [&_th]:bg-panel [&_th]:font-medium',
                                '[&_th]:border [&_th]:border-line [&_th]:p-2 [&_td]:border [&_td]:border-line [&_td]:p-2',
                            )}
                        >
                            <Markdown remarkPlugins={[remarkGfm]} skipHtml components={{
                                img: ({ alt }) => <span className="text-muted">[图片：{alt || '外部图片不自动加载'}]</span>,
                                a: ({ children }) => <span className="text-[var(--color-primary)] underline">{children}</span>,
                            }}>{target.value}</Markdown>
                        </div>
                    )
                }
                {
                    format === 'html' && !showSource && (
                        <iframe title="HTML 隔离预览" sandbox="" referrerPolicy="no-referrer" srcDoc={html} className="h-full w-full border-0 bg-white" />
                    )
                }
                {
                    format === 'json' && (
                        <div className="flex h-full min-h-0 flex-col">
                            {
                                jsonPreview.error && (
                                    <div role="status" className="shrink-0 border-b border-line bg-panel px-4 py-3 text-sm text-muted">
                                        内容不是有效的 JSON，以下保留原文。可切换其他格式查看。
                                    </div>
                                )
                            }
                            <div className="min-h-0 flex-1"><CodeEditor value={jsonPreview.text} language="json" label="字符串 JSON 预览" readOnly wrap /></div>
                        </div>
                    )
                }
            </div>
        </div>
    );
}

function isolatedHtml(source: string) {
    const safe = DOMPurify.sanitize(source, {
        FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'base', 'meta', 'link'],
        FORBID_ATTR: ['href', 'srcset', 'action', 'formaction', 'target', 'download'],
    });
    const policy = 'default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:; base-uri \'none\'; form-action \'none\'';
    return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer"><style>
body{margin:16px;font:14px/1.65 system-ui,sans-serif;color:#171717;overflow-wrap:anywhere}
img{max-width:100%;height:auto}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:6px}
</style></head><body>${safe}</body></html>`;
}
