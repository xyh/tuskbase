import { startTransition, useEffect, useEffectEvent, useImperativeHandle, useRef, useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';
import { Ellipsis, FolderPlus, Funnel, GripVertical, ListFilter, LoaderCircle, Plus, Trash2, X } from 'lucide-react';
import type { DragEvent, KeyboardEvent, Ref } from 'react';

import { Button, Input, Select } from '@/components/base';
import { countNodes, fieldFilterOptions, findNode, inferValueType, moveFilterNode, newCondition, removeNode, updateNode } from '@/page/workbench/service/filterTree';
import { isList, isRange, listValues, noValue, validateValue } from '@/page/workbench/service/query';
import type { FilterCondition, FilterGroup, FilterNode, Logic, Operator, ValueType } from '@/types/builder';
import { emptyGroup, MAX_FILTER_NODES, MAX_GROUP_DEPTH } from '@/types/builder';
import type { Column } from '@/types/column';
import { cn } from '@/utils/cn';

const operatorOptions: { value: Operator; label: string }[] = [
    { value: 'eq', label: '等于' }, { value: 'ne', label: '不等于' },
    { value: 'contains', label: '包含' }, { value: 'notContains', label: '不包含' },
    { value: 'startsWith', label: '开头是' }, { value: 'endsWith', label: '结尾是' },
    { value: 'gt', label: '>' }, { value: 'gte', label: '≥' }, { value: 'lt', label: '<' }, { value: 'lte', label: '≤' },
    { value: 'in', label: '属于 IN' }, { value: 'notIn', label: '不属于 NOT IN' },
    { value: 'between', label: '区间 [a, b]' }, { value: 'betweenLeftOpen', label: '区间 (a, b]' },
    { value: 'betweenRightOpen', label: '区间 [a, b)' }, { value: 'betweenOpen', label: '区间 (a, b)' },
    { value: 'isNull', label: '为 NULL' }, { value: 'notNull', label: '非 NULL' },
];
const typeOptions: { value: ValueType; label: string }[] = [
    { value: 'auto', label: '自动' }, { value: 'text', label: '文本' }, { value: 'number', label: '数字' },
    { value: 'boolean', label: '布尔' }, { value: 'date', label: '日期' }, { value: 'timestamp', label: '时间' },
    { value: 'timestamptz', label: '带时区时间' }, { value: 'uuid', label: 'UUID' }, { value: 'json', label: 'JSON' },
];
const logicOptions = [{ value: 'AND', label: 'AND' }, { value: 'OR', label: 'OR' }];
const groupBackgrounds = ['#f5f5f5', '#eaeaea', '#dfdfdf'];
const invalidValueClassName = [
    'not-focus:border-[var(--color-red-5)] not-focus:bg-[var(--color-red-3)] not-focus:text-[var(--color-red-11)]',
    'not-focus:placeholder:text-[var(--color-red-9)] not-focus:hover:border-[var(--color-red-9)] not-focus:hover:bg-[var(--color-red-4)]',
].join(' ');
const placeholders: Record<ValueType, string> = {
    auto: '由 PostgreSQL 推断类型', text: '输入文本', number: '例如 42 或 3.14', boolean: 'true 或 false', date: 'YYYY-MM-DD',
    timestamp: '2026-01-01 12:00:00', timestamptz: '2026-01-01 12:00:00+08:00', uuid: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', json: '{"key": "value"}',
};
interface DropTarget { group: string; before?: string }
interface EditingValue { id: string; field: 'value' | 'valueTo' }

export interface FilterBuilderHandle { getValue: () => FilterGroup }

export function FilterBuilder({ value: committed, columns, onChange: onCommit, ref }: {
    value: FilterGroup; columns: Column[]; onChange: (where: FilterGroup) => void; ref?: Ref<FilterBuilderHandle>;
}) {
    // 回显只更新当前编辑器，不等待整个工作台、SQL预览和本地存储更新。
    const [local, setLocal] = useState({ draft: committed, external: committed });
    if (local.external !== committed) {
        setLocal({ external: committed, draft: local.draft === local.external ? committed : local.draft });
    }
    const value = local.draft;
    const onChange = (draft: FilterGroup) => setLocal(current => ({ ...current, draft }));
    useImperativeHandle(ref, () => ({ getValue: () => value }), [value]);
    const process = useEffectEvent((draft: FilterGroup) => startTransition(() => onCommit(draft)));
    useEffect(() => {
        if (value === committed) return;
        const timer = window.setTimeout(() => process(value), 150);
        return () => window.clearTimeout(timer);
    }, [value, committed]);
    const dragging = useRef<string | null>(null);
    const dragPreview = useRef<HTMLElement | null>(null);
    useEffect(() => () => dragPreview.current?.remove(), []);
    const [dragged, setDragged] = useState<string | null>(null);
    const [drop, setDrop] = useState<DropTarget | null>(null);
    const [notice, setNotice] = useState('');
    const [editing, setEditing] = useState<EditingValue | null>(null);
    const [checkedValues, setCheckedValues] = useState<Set<string>>(() => new Set());
    const total = countNodes(value);
    const patch = (id: string, change: Partial<FilterCondition>) => onChange(updateNode(value, id, node => ({ ...node, ...change }) as FilterNode));
    const editingNode = editing ? findNode(value, editing.id) : undefined;
    function add(group: FilterGroup, kind: 'condition' | 'group') {
        const node = kind === 'group' ? emptyGroup() : newCondition(columns[0].name, columns[0].type);
        onChange(updateNode(value, group.id, item => item.type === 'group' ? { ...item, children: [...item.children, node] } : item));
    }
    function start(event: DragEvent, id: string) {
        event.stopPropagation();
        event.dataTransfer.setData('application/x-tuskbase-filter', id); event.dataTransfer.effectAllowed = 'move';
        const card = event.currentTarget.closest<HTMLElement>(findNode(value, id)?.type === 'group' ? '[data-filter-group]' : '[data-filter-node]');
        if (card) {
            // 单独快照整张卡片，避免原位变淡也让跟手预览过淡。
            dragPreview.current?.remove();
            const preview = card.cloneNode(true) as HTMLElement;
            const rect = card.getBoundingClientRect();
            const style = getComputedStyle(card);
            preview.inert = true;
            preview.setAttribute('aria-hidden', 'true');
            preview.dataset.filterDragPreview = '';
            Object.assign(preview.style, {
                position: 'fixed', left: '-10000px', top: '0', width: `${rect.width}px`, margin: '0',
                pointerEvents: 'none', opacity: '1', font: style.font, color: style.color,
                backgroundColor: getComputedStyle(card.closest('[data-filter-group]')!).backgroundColor,
                borderRadius: 'calc(var(--radius-md) + 2px)', boxShadow: '0 8px 24px rgb(0 0 0 / 0.18)',
            });
            document.body.append(preview);
            dragPreview.current = preview;
            event.dataTransfer.setDragImage(preview, Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
                Math.max(0, Math.min(rect.height, event.clientY - rect.top)));
        }
        dragging.current = id; setDragged(id); setNotice('');
    }
    function finish() {
        dragPreview.current?.remove(); dragPreview.current = null;
        dragging.current = null; setDragged(null); setDrop(null);
    }
    function destination(event: DragEvent, group: FilterGroup, node: FilterNode): DropTarget {
        const rect = event.currentTarget.getBoundingClientRect();
        const y = (event.clientY - rect.top) / rect.height;
        const index = group.children.findIndex(item => item.id === node.id);
        return { group: group.id, before: y < 0.5 ? node.id : group.children[index + 1]?.id };
    }
    function over(event: DragEvent, target: DropTarget) {
        if (!dragging.current) return;
        event.stopPropagation();
        // 落点提示与实际移动共用校验，禁止祖先事件把无效落点重新标成可放置。
        if (moveFilterNode(value, dragging.current, target.group, target.before) === value) {
            event.dataTransfer.dropEffect = 'none'; setDrop(null);
            return;
        }
        event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop(target);
    }
    function accept(event: DragEvent, target: DropTarget) {
        event.preventDefault(); event.stopPropagation();
        if (dragging.current) {
            const next = moveFilterNode(value, dragging.current, target.group, target.before);
            if (next !== value) onChange(next);
            else setNotice('无法放到这里：不能拖入自身或子组，也不能超过分组层数上限。');
        }
        finish();
    }
    function moveWithKeyboard(event: KeyboardEvent, group: FilterGroup, node: FilterNode) {
        if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        const index = group.children.findIndex(item => item.id === node.id);
        if (event.key === 'ArrowUp' && index > 0) onChange(moveFilterNode(value, node.id, group.id, group.children[index - 1].id));
        if (event.key === 'ArrowDown' && index < group.children.length - 1) {
            onChange(moveFilterNode(value, node.id, group.id, group.children[index + 2]?.id));
        }
    }
    function handle(node: FilterNode, parent: FilterGroup, name: string) {
        return <button type="button" draggable aria-label={`拖动${name}`}
            title="拖动排序或移入分组；Alt + ↑/↓ 在组内移动" className="shrink-0 cursor-grab rounded p-1 text-muted outline-none hover:bg-gray-200 focus-visible:bg-gray-200"
            onDragStart={event => start(event, node.id)} onDragEnd={finish} onKeyDown={event => moveWithKeyboard(event, parent, node)}>
            <GripVertical className="size-3.5" />
        </button>;
    }
    function valueInput(node: FilterCondition, label: string, field: 'value' | 'valueTo') {
        const text = node[field];
        const list = field === 'value' && isList(node.operator);
        const key = `${node.id}:${field}`;
        const invalid = checkedValues.has(key) && !!text.trim()
            && (list ? listValues(node) : [text]).some(value => !!validateValue(value, node.valueType));
        const name = `${label} ${field === 'valueTo' ? '上限' : '值'}`;
        const actual = findNode(committed, node.id);
        const processing = text !== (actual?.type === 'condition' ? actual[field] : '');
        let control;
        if (node.valueType === 'boolean' && !list) {
            control = <div className="min-w-0 flex-1"><Select size="sm" className={cn('[&>span:first-child]:pr-5', invalid && invalidValueClassName)} aria-label={name} value={text}
                onValueChange={next => patch(node.id, { [field]: next })}
                options={[{ value: 'true', label: 'true' }, { value: 'false', label: 'false' }]} /></div>;
        } else if (text.includes('\n') || list) {
            control = <button type="button" aria-label={name} aria-invalid={invalid || undefined} onClick={() => setEditing({ id: node.id, field })}
                className={cn('h-8 w-full min-w-0 truncate rounded-md border border-line bg-white py-1 pl-2 pr-8 text-left text-sm hover:bg-panel',
                    invalid && invalidValueClassName)}>
                {list ? `${text.split(/\r?\n/).filter(line => line.trim()).length} 个值 · 点击编辑` : `${text.split('\n')[0]} ↵`}
            </button>;
        } else {
            control = <Input size="sm" className={cn('min-w-0 flex-1 pr-8', invalid && invalidValueClassName)} maxLength={10000}
                aria-label={name} aria-invalid={invalid || undefined} placeholder={placeholders[node.valueType]}
                value={text} onValueChange={next => patch(node.id, { [field]: next })} />;
        }
        return <div className="flex min-w-0 flex-1 items-center gap-1" aria-busy={processing}>
            <div className="relative min-w-0 flex-1" onBlurCapture={() => {
                setCheckedValues(current => current.has(key) ? current : new Set([...current, key]));
            }}>
                {control}
                {processing && <LoaderCircle role="status" aria-label={`${name}处理中`} className={cn(
                    'pointer-events-none absolute top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted opacity-50 motion-reduce:animate-none',
                    node.valueType === 'boolean' && !list ? 'right-7' : 'right-2.5',
                )} />}
            </div>
            <Button size="xs" appearance="ghost" isIconOnly aria-label={`${name}多行编辑`}
                title="多行编辑" onPress={() => setEditing({ id: node.id, field })}><Ellipsis className="size-4" /></Button>
        </div>;
    }
    function renderGroup(group: FilterGroup, depth: number, parent?: FilterGroup, path = '') {
        const root = !parent;
        const groupName = root ? '条件关系' : `分组 ${path} 关系`;
        const footerClassName = cn('relative flex flex-wrap items-center gap-1 py-1 pl-[1.625rem]',
            drop?.group === group.id && !drop.before && 'after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-px after:bg-accent');
        return <section key={group.id} data-filter-group={group.id} data-filter-depth={depth} aria-label={root ? '筛选条件' : '条件分组'}
            style={{ backgroundColor: groupBackgrounds[depth] }}
            className={cn('min-w-0 rounded-[calc(var(--radius-md)+2px)] px-1.5 py-1', !root && 'my-1.5', dragged === group.id && 'opacity-25')}>
            <div className="flex min-w-0 flex-wrap items-center gap-1 py-1"
                onDragOver={event => { event.stopPropagation(); event.dataTransfer.dropEffect = 'none'; setDrop(null); }}
                onDrop={event => { event.preventDefault(); event.stopPropagation(); finish(); }}>
                {parent && handle(group, parent, `分组 ${path}`)}
                {root && <ListFilter data-root-logic-icon aria-hidden="true" className="mx-1 size-4 shrink-0 text-muted" />}
                <div className="w-20 min-w-0 shrink-0"><Select size="sm" aria-label={groupName} value={group.logic}
                    onValueChange={logic => onChange(updateNode(value, group.id, node => ({ ...node, logic: logic as Logic })))} options={logicOptions} /></div>
                {parent && <Button size="xs" appearance="ghost" isIconOnly className="ml-auto" aria-label={`删除分组 ${path}`}
                    title="删除分组及其条件" onPress={() => onChange(removeNode(value, group.id))}><Trash2 className="size-3.5" /></Button>}
            </div>
            <div>{group.children.map((node, index) => {
                const number = path ? `${path}.${index + 1}` : String(index + 1);
                const label = `条件 ${number}`;
                const field = columns.find(column => column.name === (node.type === 'condition' ? node.column : ''));
                const choices = fieldFilterOptions(field?.type || '');
                const nodeClassName = cn('relative min-w-0', drop?.group === group.id && drop.before === node.id
                    && 'after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-px after:bg-accent');
                return <div key={node.id} data-filter-node={node.id} className={nodeClassName}
                    onDragOver={event => over(event, destination(event, group, node))}
                    onDrop={event => accept(event, destination(event, group, node))}>
                    {node.type === 'group' ? renderGroup(node, depth + 1, group, number) : <div
                        className={cn('min-w-0 py-1.5', dragged === node.id && 'opacity-25')}>
                        <div className="flex min-w-0 items-center gap-1">
                            {handle(node, group, label)}
                            <div className="min-w-0 flex-1"><Select size="sm" aria-label={`${label} 字段`} placeholder="选择字段" value={node.column}
                                options={columns.map(column => ({ value: column.name, label: column.name, badge: column.type }))} onValueChange={column => {
                                    const columnType = columns.find(item => item.name === column)?.type || '';
                                    const type = inferValueType(columnType);
                                    const operators = fieldFilterOptions(columnType).operators;
                                    patch(node.id, { column, valueType: type, operator: operators.includes(node.operator) ? node.operator : 'eq',
                                        value: type === 'boolean' ? 'true' : '', valueTo: '' });
                                }} /></div>
                            <div className="w-28 min-w-0 shrink-0"><Select size="sm" aria-label={`${label} 运算符`} value={node.operator}
                                options={operatorOptions.filter(option => choices.operators.includes(option.value))}
                                onValueChange={operator => patch(node.id, { operator: operator as Operator })} /></div>
                            <Button size="xs" appearance="ghost" isIconOnly aria-label={`删除${label}`} title="删除条件"
                                onPress={() => onChange(removeNode(value, node.id))}><X className="size-3.5" /></Button>
                        </div>
                        {!noValue(node.operator) && <div className="mt-2 space-y-1.5 pl-6">
                            <div className="flex min-w-0 gap-1">
                                <div className="w-24 min-w-0 shrink-0"><Select size="sm" aria-label={`${label} 值类型`} value={node.valueType}
                                    options={typeOptions.filter(option => choices.valueTypes.includes(option.value))} onValueChange={type => patch(node.id, {
                                        valueType: type as ValueType, ...(type === 'boolean' && !isList(node.operator) ? { value: 'true', valueTo: 'false' } : {}),
                                    })} /></div>
                                {valueInput(node, label, 'value')}
                            </div>
                            {isRange(node.operator) && <div className="flex min-w-0 items-center gap-1">
                                <span className="w-24 shrink-0 px-2 text-xs text-muted">至</span>{valueInput(node, label, 'valueTo')}
                            </div>}
                            {isList(node.operator) && <p className="text-xs text-muted">每行一个值，点击省略号编辑列表。</p>}
                        </div>}
                        {index < group.children.length - 1 && <span className="sr-only">{group.logic}</span>}
                    </div>}
                </div>;
            })}</div>
            <div className={footerClassName}
                onDragOver={event => over(event, { group: group.id })} onDrop={event => accept(event, { group: group.id })}>
                <Button size="sm" appearance="ghost" isDisabled={!columns.length || total >= MAX_FILTER_NODES}
                    aria-label={root ? '添加条件' : `分组 ${path} 添加条件`} onPress={() => add(group, 'condition')}><Plus className="size-4" />添加条件</Button>
                <Button size="sm" appearance="ghost" isDisabled={depth >= MAX_GROUP_DEPTH - 1 || total >= MAX_FILTER_NODES}
                    aria-label={root ? '添加分组' : `分组 ${path} 添加分组`} onPress={() => add(group, 'group')}><FolderPlus className="size-4" />添加分组</Button>
                {!group.children.length && <span className="px-1 text-xs text-muted">{dragged ? '拖到这里移入分组' : root ? '尚未添加条件' : '空分组不参与筛选'}</span>}
            </div>
        </section>;
    }
    return <div onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDrop(null); }}
        onBlurCapture={event => {
            // 离开编辑器时同步提交；运行、保存和切换标签不丢失最后几个字。
            if (!event.currentTarget.contains(event.relatedTarget as Node) && value !== committed) onCommit(value);
        }}>
        <h3 className="mb-2 flex items-center gap-1.5 text-base font-medium"><Funnel className="size-4 shrink-0" />筛选条件</h3>
        {renderGroup(value, 0)}
        {total >= MAX_FILTER_NODES && <p className="text-xs text-muted">已达条件数量上限（含分组共 {MAX_FILTER_NODES} 项）。</p>}
        {notice && <p role="status" className="mt-1 text-xs text-muted">{notice}</p>}
        {editing && editingNode?.type === 'condition' && <ValueEditor key={`${editing.id}:${editing.field}`} node={editingNode} field={editing.field}
            onClose={() => setEditing(null)} onApply={next => { patch(editing.id, { [editing.field]: next }); setEditing(null); }} />}
    </div>;
}

function ValueEditor({ node, field, onClose, onApply }: {
    node: FilterCondition; field: 'value' | 'valueTo'; onClose: () => void; onApply: (value: string) => void;
}) {
    const [draft, setDraft] = useState(node[field]);
    const list = isList(node.operator);
    return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
        <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                <Dialog.Popup className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-white outline-none">
                    <header className="flex items-start gap-3 border-b border-line px-5 py-4">
                        <div className="min-w-0 flex-1"><Dialog.Title className="font-medium">多行文本编辑</Dialog.Title>
                            <Dialog.Description className="mt-1 break-all text-sm text-muted">{node.column} · {typeOptions.find(type => type.value === node.valueType)?.label}
                                {field === 'valueTo' && ' · 区间上限'}</Dialog.Description></div>
                        <Dialog.Close render={<Button size="sm" appearance="ghost" isIconOnly aria-label="关闭多行编辑"><X className="size-4" /></Button>} />
                    </header>
                    <div className="min-h-0 overflow-auto px-5 py-4">
                        <p className="mb-2 text-xs text-muted">{list ? '每行一个值，不需要添加引号；空行忽略。' : '保留换行、空格和引号，内容作为参数传递，不会当作 SQL 执行。'}</p>
                        <textarea autoFocus aria-label="多行值" maxLength={10000} value={draft} onChange={event => setDraft(event.target.value)}
                            spellCheck={false} className="h-72 w-full resize-y rounded-md border border-line bg-white p-3 font-mono text-sm outline-none focus:border-accent" />
                    </div>
                    <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
                        <span className="mr-auto text-xs tabular-nums text-muted">{draft.length.toLocaleString()} / 10,000 字符</span>
                        <Dialog.Close render={<Button size="sm" appearance="ghost">取消</Button>} />
                        <Button size="sm" tone="accent" appearance="solid" onPress={() => onApply(draft)}>应用</Button>
                    </footer>
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
    </Dialog.Root>;
}
