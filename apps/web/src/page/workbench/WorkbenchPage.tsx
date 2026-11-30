import { CaretDown, CaretRight, Table as TableIcon, Database, Play, Plus, X, ArrowUpRight, Funnel, SortAscending, ListNumbers, Code, FloppyDisk } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import { api } from '@/api/request';
import { Button, ContextMenu, Field, Input, ScrollArea, Select } from '@/components/base';
import logo from '@/entry/assets/logo.png';
import type { Builder } from '@/types/builder';
import type { Column } from '@/types/column';
import type { QueryResult } from '@/types/queryResult';
import type { Table } from '@/types/table';
import { cn } from '@/utils/cn';

import { ColumnPicker } from './components/columnPicker/ColumnPicker';
import { PanelSeparator } from './components/panelSeparator/PanelSeparator';
import { usePanelLayout } from './service/panelLayout';
import { compileBuilder, parseBuilder } from './service/query';
type Connection = { id: string; name: string };
type WorkspaceTab = { id: string; connection: string; builder: Builder; mode: 'builder' | 'raw'; sql: string };
const tabsKey = 'tuskbase.tabs.v1';
function loadTabs(): { tabs: WorkspaceTab[]; active: string | null } {
    try {
        const data = JSON.parse(localStorage.getItem(tabsKey) || 'null');
        if (!data || !Array.isArray(data.tabs)) return { tabs: [], active: null };
        const tabs: WorkspaceTab[] = data.tabs.filter((t: WorkspaceTab) => t && typeof t.id === 'string' && typeof t.connection === 'string' && typeof t.sql === 'string' && ['builder', 'raw'].includes(t.mode) && isSavedBuilder(t.builder) && t.builder.table);
        return { tabs, active: tabs.some((t) => t.id === data.active) ? data.active : tabs[0]?.id || null };
    } catch { return { tabs: [], active: null }; }
}
type Saved = {
    id: string;
    name: string;
    connection: string;
    mode: 'builder' | 'raw';
    builder: Builder;
    sql: string;
};
const initial: Builder = {
    schema: 'public',
    table: '',
    columns: [],
    logic: 'AND',
    filters: [],
    orderBy: '',
    direction: 'ASC',
    limit: 100,
    offset: 0,
};
const labels = {
    eq: '等于',
    ne: '不等于',
    gt: '大于',
    gte: '大于等于',
    lt: '小于',
    lte: '小于等于',
    contains: '包含',
    isNull: '为空',
    notNull: '不为空',
};
function loadSaved(): Saved[] {
    try {
        const data = JSON.parse(localStorage.getItem('tuskbase.queries.v1') || '[]');
        return Array.isArray(data)
            ? data.filter(
                (x) =>
                    x &&
                      typeof x.id === 'string' &&
                      typeof x.name === 'string' &&
                      typeof x.connection === 'string' &&
                      ['builder', 'raw'].includes(x.mode) &&
                      typeof x.sql === 'string' &&
                      isSavedBuilder(x.builder),
            )
            : [];
    } catch {
        return [];
    }
}
function isSavedBuilder(value: unknown) {
    try {
        parseBuilder(value);
        return true;
    } catch {
        return false;
    }
}
function format(v: unknown) {
    return v === null ? 'NULL' : typeof v === 'object' ? JSON.stringify(v) : String(v);
}
export function WorkbenchPage() {
    const [initialTabs] = useState(loadTabs);
    const [tabs, setTabs] = useState<WorkspaceTab[]>(initialTabs.tabs);
    const [activeTab, setActiveTab] = useState<string | null>(initialTabs.active);
    const [rightPage, setRightPage] = useState<'query' | 'structure'>('query');
    const [connections, setConnections] = useState<Connection[]>([]),
        [connection, setConnection] = useState('');
    const [collapsedSchemas, setCollapsedSchemas] = useState<Set<string>>(() => new Set());
    const [tables, setTables] = useState<Table[]>([]),
        [columns, setColumns] = useState<Column[]>([]),
        [search, setSearch] = useState('');
    const [builder, setBuilder] = useState<Builder>(() => initialTabs.tabs.find((t) => t.id === initialTabs.active)?.builder || initial),
        [mode, setMode] = useState<'builder' | 'raw'>(() => initialTabs.tabs.find((t) => t.id === initialTabs.active)?.mode || 'builder'),
        [sql, setSql] = useState(() => initialTabs.tabs.find((t) => t.id === initialTabs.active)?.sql || 'SELECT current_database(), version();');
    const [result, setResult] = useState<QueryResult | null>(null),
        [busy, setBusy] = useState(false),
        [loading, setLoading] = useState(false),
        [error, setError] = useState(''),
        [notice, setNotice] = useState('');
    const [saved, setSaved] = useState<Saved[]>(loadSaved),
        [name, setName] = useState('');
    const controller = useRef<AbortController | null>(null),
        requestVersion = useRef(0),
        columnsVersion = useRef(0);
    const layout = usePanelLayout(setNotice);
    useEffect(() => {
        if (!activeTab || !connection) return;
        setTabs((prev) => prev.map((t) => t.id === activeTab ? { ...t, builder, mode, sql } : t));
    }, [activeTab, connection, builder, mode, sql]);
    useEffect(() => {
        try { localStorage.setItem(tabsKey, JSON.stringify({ tabs, active: activeTab })); } catch { /* 浏览器存储不可用时保留当前会话 */ }
    }, [tabs, activeTab]);
    const compiled = builder.table ? compileBuilder(builder) : null;
    useEffect(() => {
        let active = true;
        api<Connection[]>('/api/connections')
            .then((data) => {
                if (active) {
                    setConnections(data);
                    const restored = initialTabs.tabs.find((t) => t.id === initialTabs.active);
                    const selected = data.find((c) => c.id === restored?.connection) || data[0];
                    setConnection(selected?.id || '');
                    setLoading(Boolean(selected));
                    if (restored && selected?.id === restored.connection) void run(restored.builder, restored.mode, restored.sql, selected.id);
                }
            })
            .catch((e) => {
                if (active) setError(e.message);
            });
        return () => {
            active = false;
        };
    }, []);
    useEffect(() => {
        if (!connection) return;
        let active = true;
        api<Table[]>(`/api/${connection}/tables`)
            .then((t) => {
                if (active) setTables(t);
            })
            .catch((e) => {
                if (active) setError(e.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [connection]);
    useEffect(() => {
        if (!builder.table || !connection) return;
        // 切换数据表时丢弃旧元数据请求，避免字段串表。
        let active = true;
        const version = ++columnsVersion.current;
        api<Column[]>(`/api/${connection}/columns?schema=${encodeURIComponent(builder.schema)}&table=${encodeURIComponent(builder.table)}`)
            .then((data) => {
                if (active && version === columnsVersion.current) setColumns(data);
            })
            .catch((e) => {
                if (active) setError(e.message);
            });
        return () => {
            active = false;
        };
    }, [connection, builder.schema, builder.table]);
    async function run(query = builder, runMode = mode, raw = sql, connectionId = connection) {
        if (!connectionId || (runMode === 'builder' && !query.table)) return;
        controller.current?.abort();
        const abort = new AbortController();
        controller.current = abort;
        const version = ++requestVersion.current;
        setBusy(true);
        setError('');
        setNotice('');
        setResult(null);
        try {
            const data = await api<QueryResult>(`/api/${connectionId}/query`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(runMode === 'builder' ? { mode: 'builder', query } : { mode: 'raw', sql: raw }),
                signal: abort.signal,
            });
            if (version === requestVersion.current) setResult(data);
        } catch (e) {
            if (version === requestVersion.current && !(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : '查询失败');
        } finally {
            if (version === requestVersion.current) setBusy(false);
        }
    }
    function changeConnection(id: string) {
        controller.current?.abort();
        requestVersion.current++;
        columnsVersion.current++;
        setActiveTab(null);
        setBuilder(initial);
        setColumns([]);
        setTables([]);
        setCollapsedSchemas(new Set());
        setResult(null);
        setBusy(false);
        setError('');
        setLoading(Boolean(id));
        setConnection(id);
    }
    function activateTab(tab: WorkspaceTab) {
        controller.current?.abort();
        requestVersion.current++;
        setBusy(false);
        setColumns([]);
        setResult(null);
        setError('');
        setActiveTab(tab.id);
        setConnection(tab.connection);
        setBuilder(tab.builder);
        setMode(tab.mode);
        setSql(tab.sql);
        setName('');
    }
    function openTable(table: Table) {
        const id = JSON.stringify([connection, table.schema, table.name]);
        const existing = tabs.find((t) => t.id === id);
        const tab: WorkspaceTab = existing || { id, connection, builder: { ...initial, schema: table.schema, table: table.name }, mode: 'builder', sql: 'SELECT current_database(), version();' };
        if (!existing) setTabs((prev) => [...prev, tab]);
        activateTab(tab);
        void run(tab.builder, tab.mode, tab.sql, tab.connection);
    }
    function closeTabs(remaining: WorkspaceTab[]) {
        setTabs(remaining);
        if (remaining.some((tab) => tab.id === activeTab)) return;
        const activeIndex = tabs.findIndex((tab) => tab.id === activeTab);
        const next = remaining[Math.min(Math.max(activeIndex, 0), remaining.length - 1)];
        if (next) { activateTab(next); void run(next.builder, next.mode, next.sql, next.connection); }
        else {
            controller.current?.abort();
            requestVersion.current++;
            setActiveTab(null); setBuilder(initial); setColumns([]); setResult(null); setBusy(false); setError('');
        }
    }
    function closeTab(id: string) {
        closeTabs(tabs.filter((tab) => tab.id !== id));
    }
    function change(patch: Partial<Builder>) {
        setBuilder((q) => ({ ...q, ...patch, offset: patch.offset ?? 0 }));
    }
    function save() {
        if (!name.trim()) {
            setNotice('请先填写查询名称');
            return;
        }
        const item: Saved = {
            id: crypto.randomUUID(),
            name: name.trim(),
            connection,
            mode,
            builder,
            sql,
        };
        const next = [item, ...saved].slice(0, 100);
        try {
            localStorage.setItem('tuskbase.queries.v1', JSON.stringify(next));
            setSaved(next);
            setNotice('查询已保存在当前浏览器');
        } catch {
            setError('浏览器存储不可用，查询未保存');
        }
    }
    function openSaved(s: Saved) {
        if (s.connection !== connection) {
            setNotice('请先切换到该查询所属的连接，再打开查询');
            return;
        }
        const id = JSON.stringify([s.connection, s.builder.schema, s.builder.table]);
        if (s.builder.table) {
            const tab: WorkspaceTab = { id, connection: s.connection, builder: s.builder, mode: s.mode, sql: s.sql };
            setTabs((prev) => [...prev.filter((t) => t.id !== id), tab]);
            setActiveTab(id);
        } else setActiveTab(null);
        controller.current?.abort();
        requestVersion.current++;
        setBusy(false);
        setMode(s.mode);
        if (s.builder.table !== builder.table || s.builder.schema !== builder.schema) setColumns([]);
        setBuilder(s.builder);
        setSql(s.sql);
        setName(s.name);
        setResult(null);
        setError('');
    }
    const canRun = !!connection && (mode === 'raw' ? !!sql.trim() : !!builder.table);
    return (
        <div className="flex h-dvh min-h-160 flex-col overflow-hidden">
            <div ref={layout.containerRef} style={layout.style} className="flex min-h-0 flex-1 lg:grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[var(--workbench-columns)]">
                <aside id="database-panel" data-workbench-panel aria-label="数据库浏览" className="flex min-h-0 min-w-0 w-56 shrink-0 flex-col border-r border-line bg-panel max-sm:w-44 lg:w-auto lg:border-r-0">
                    <div className="flex shrink-0 items-center gap-2 px-2 pt-2 pb-1">
                        <img src={logo} alt="" className="size-9 rounded-lg" />
                        <span className="font-semibold tracking-tight">TUSKBASE</span>
                    </div>
                    <div className="space-y-3 px-2 pb-3 pt-1">
                        <p className="flex items-center gap-1.5 text-xs font-medium text-muted"><Database aria-hidden="true" className="size-4" />数据库连接</p>
                        <Select
                            aria-label="数据库连接"
                            placeholder="数据库连接"
                            value={connection}
                            onValueChange={changeConnection}
                            options={connections.map((c) => ({ value: c.id, label: c.name }))}
                        />
                        <Input aria-label="搜索数据表" placeholder="搜索数据表…" value={search} onValueChange={setSearch} />
                    </div>
                    <ScrollArea className="min-h-0 flex-1" contentClassName="px-2 pb-4">
                        <nav aria-label="数据表">
                            {loading ? (
                                <p className="p-3 text-xs text-muted">正在读取库表…</p>
                            ) : !connection ? (
                                <p className="p-3 text-xs leading-6 text-muted">尚未配置连接。请在服务端 .env 中设置 DATABASE_URL 后重启。</p>
                            ) : tables.length === 0 ? (
                                <p className="p-3 text-xs text-muted">没有可浏览的数据表</p>
                            ) : (
                                [...new Set(tables.map((t) => t.schema))].map((schema) => (
                                    <section key={schema} className="mb-3">
                                        <button
                                            type="button"
                                            aria-expanded={!collapsedSchemas.has(schema)}
                                            onClick={() => setCollapsedSchemas((previous) => {
                                                const next = new Set(previous);
                                                if (next.has(schema)) next.delete(schema);
                                                else next.add(schema);
                                                return next;
                                            })}
                                            className="flex w-full items-center gap-1 rounded-md px-2 py-2 text-left text-xs font-medium text-muted hover:bg-gray-200/60 outline-none focus-visible:bg-blue-50"
                                        >
                                            {collapsedSchemas.has(schema)
                                                ? <CaretRight aria-hidden="true" className="size-3.5 shrink-0" />
                                                : <CaretDown aria-hidden="true" className="size-3.5 shrink-0" />}
                                            <span className="truncate">{schema}</span>
                                        </button>
                                        {!collapsedSchemas.has(schema) && tables
                                            .filter((t) => t.schema === schema && t.name.toLowerCase().includes(search.toLowerCase()))
                                            .map((t) => (
                                                <button
                                                    key={t.name}
                                                    onClick={() => openTable(t)}
                                                    title={`${t.schema}.${t.name} · ${t.kind}`}
                                                    className={cn(
                                                        'flex w-full items-center gap-2 truncate rounded-md px-2 py-1.5 text-left text-sm',
                                                        'outline-none focus-visible:bg-blue-50',
                                                        builder.table === t.name && builder.schema === schema ? 'bg-blue-50 text-accent' : 'text-gray-600 hover:bg-gray-200/60',
                                                    )}
                                                >
                                                    <TableIcon aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                                                    <span className="min-w-0 flex-1 truncate">{t.name}</span>
                                                    <span className="shrink-0 rounded-full bg-gray-200/70 px-1.5 text-2xs tabular-nums text-muted" title={t.estimatedRows == null ? '暂无行数统计' : '估算行数'}>{(t.estimatedRows ?? 0).toLocaleString()}</span>
                                                </button>
                                            ))}
                                    </section>
                                ))
                            )}
                        </nav>
                    </ScrollArea>
                    <section className="max-h-52 overflow-auto border-t border-line px-2 py-3">
                        <p className="mb-2 text-xs text-muted">
                            已保存查询 <span className="float-right">{saved.length}</span>
                        </p>
                        {saved.length === 0 ? (
                            <p className="text-xs text-gray-400">常用查询保存在这里</p>
                        ) : (
                            saved.map((s) => (
                                <div key={s.id} className="flex items-center">
                                    <button className="min-w-0 flex-1 truncate py-1 text-left text-sm hover:text-accent" onClick={() => openSaved(s)}>
                                        {s.name}
                                    </button>
                                    <Button
                                        appearance="ghost"
                                        aria-label={`删除 ${s.name}`}
                                        onPress={() => {
                                            const next = saved.filter((q) => q.id !== s.id);
                                            try {
                                                localStorage.setItem('tuskbase.queries.v1', JSON.stringify(next));
                                                setSaved(next);
                                            } catch {
                                                setError('查询删除失败');
                                            }
                                        }}
                                    >
                                        <X aria-hidden="true" className="size-4" />
                                    </Button>
                                </div>
                            ))
                        )}
                    </section>
                </aside>
                <PanelSeparator {...layout.separatorProps(0)} active={layout.dragging === 0} />
                <main className="flex min-w-0 flex-1 flex-col overflow-auto bg-white lg:contents">
                    <section id="result-panel" data-workbench-panel aria-label="查询结果" className="flex min-h-96 min-w-0 flex-1 flex-col bg-white lg:min-h-0">
                        <ScrollArea horizontal className="h-12 shrink-0 border-b border-line [&_.scroll-area-horizontal-scrollbar]:hidden" viewportClassName="overflow-y-hidden" contentClassName="flex h-full w-max min-w-full items-center gap-1 px-2" aria-label="打开的表">
                            <div className="flex w-max items-center gap-1" role="tablist" aria-label="打开的表">
                                {tabs.map((tab, index) => (
                                    <ContextMenu key={tab.id} items={[
                                        { label: '关闭', onSelect: () => closeTab(tab.id) },
                                        { label: '关闭其他', disabled: tabs.length < 2, onSelect: () => closeTabs([tab]) },
                                        { label: '关闭左侧', disabled: index === 0, onSelect: () => closeTabs(tabs.slice(index)) },
                                        { label: '关闭右侧', disabled: index === tabs.length - 1, onSelect: () => closeTabs(tabs.slice(0, index + 1)) },
                                        { label: '关闭全部', onSelect: () => closeTabs([]) },
                                    ]}>
                                    <div className={cn('group flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-base', activeTab === tab.id ? 'bg-blue-50 text-accent' : 'text-gray-600 hover:bg-gray-100 focus-within:bg-gray-100')}>
                                        <button role="tab" aria-selected={activeTab === tab.id} onClick={() => { activateTab(tab); void run(tab.builder, tab.mode, tab.sql, tab.connection); }} title={tab.builder.schema + '.' + tab.builder.table} className="flex h-full items-center gap-1.5 outline-none focus-visible:bg-blue-100">
                                            <TableIcon aria-hidden="true" className="size-4" />{tab.builder.table}
                                        </button>
                                        <button aria-label={`关闭 ${tab.builder.schema}.${tab.builder.table}`} onClick={() => closeTab(tab.id)} className={cn('rounded p-1 hover:bg-gray-200 focus-visible:bg-gray-200', activeTab !== tab.id && 'invisible group-hover:visible group-focus-within:visible')}><X aria-hidden="true" className="size-3.5" /></button>
                                    </div>
                                    </ContextMenu>
                                ))}
                            </div>
                        </ScrollArea>
                        {error && (
                            <div role="alert" className="m-3 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                                {error}
                            </div>
                        )}
                        <ScrollArea horizontal className="min-h-0 flex-1" aria-busy={busy} aria-label="查询结果内容">
                            {busy ? (
                                <Empty title="正在执行查询…" text="查询超时上限 15 秒。" />
                            ) : result ? (
                                <>
                                    <table className="w-full border-collapse whitespace-nowrap text-left text-sm">
                                        <thead className="sticky top-0 z-10 bg-panel">
                                            <tr>
                                                <th className="w-10 border-r border-b border-line px-2 py-1 text-center font-normal text-gray-400">#</th>
                                                {result.columns.map((c, i) => (
                                                    <th key={i} className="max-w-72 border-r border-b border-line px-3 py-1 font-medium">
                                                        {c}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.rows.map((row, index) => (
                                                <tr key={index} className="hover:bg-blue-50/40">
                                                    <td className="border-r border-b border-gray-100 px-2 py-1 text-center tabular-nums text-gray-400">
                                                        {index + 1 + (mode === 'builder' ? builder.offset : 0)}
                                                    </td>
                                                    {row.map((v, i) => (
                                                        <td
                                                            key={i}
                                                            title={format(v)}
                                                            className={cn(
                                                                'max-w-80 truncate border-r border-b border-gray-100 px-3 py-1 font-mono',
                                                                v === null ? 'text-gray-300' : 'text-gray-600',
                                                            )}
                                                        >
                                                            {format(v)}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {!result.rows.length && <Empty title="查询成功，没有匹配的数据" text="尝试调整筛选条件后重新运行。" />}
                                </>
                            ) : (
                                <Empty
                                    title={connection ? '从一张表开始' : '连接你的 PostgreSQL'}
                                    text={connection ? '在左侧选择数据表，或在右侧编写 SQL。' : '在 .env 配置连接后，即可浏览表结构和数据。数据库凭据不会发送到浏览器。'}
                                />
                            )}
                        </ScrollArea>
                        <footer className="flex h-11 shrink-0 items-center justify-between border-t border-line px-4 text-xs text-muted">
                            <span role="status">
                                {busy ? '执行中' : result ? `${result.rows.length} 行 · ${result.elapsedMs} ms${result.truncated ? ' · 已截断至 500 行' : ''}` : '准备就绪'}
                            </span>
                            {mode === 'builder' && builder.table && (
                                <div className="flex items-center gap-2">
                                    <Button
                                        appearance="ghost"
                                        isDisabled={busy || builder.offset === 0}
                                        onPress={() => {
                                            const q = { ...builder, offset: Math.max(0, builder.offset - builder.limit) };
                                            setBuilder(q);
                                            void run(q);
                                        }}
                                    >
                                        上一页
                                    </Button>
                                    <span>{Math.floor(builder.offset / builder.limit) + 1}</span>
                                    <Button
                                        appearance="ghost"
                                        isDisabled={busy || !result || result.rows.length < builder.limit}
                                        onPress={() => {
                                            const q = { ...builder, offset: builder.offset + builder.limit };
                                            setBuilder(q);
                                            void run(q);
                                        }}
                                    >
                                        下一页
                                    </Button>
                                </div>
                            )}
                        </footer>
                    </section>
                    <PanelSeparator {...layout.separatorProps(1)} active={layout.dragging === 1} />
                    <aside id="query-panel" data-workbench-panel aria-label="查询设置" className="flex min-w-0 w-full shrink-0 flex-col border-t border-line bg-panel lg:w-auto lg:border-t-0">
                        <div className="flex h-12 shrink-0 items-center border-b border-line px-2">
                            <div className="flex gap-1">
                                <Button appearance={rightPage === 'query' && mode === 'builder' ? 'soft' : 'ghost'} onPress={() => { setRightPage('query'); setMode('builder'); }}>
                                    Query Builder
                                </Button>
                                <Button appearance={rightPage === 'query' && mode === 'raw' ? 'soft' : 'ghost'} onPress={() => { setRightPage('query'); setMode('raw'); }}>
                                    Raw SQL
                                </Button>
                                <Button appearance={rightPage === 'structure' ? 'soft' : 'ghost'} onPress={() => setRightPage('structure')}>结构</Button>
                            </div>
                        </div>
                        {rightPage === 'structure' ? (
                            <ScrollArea horizontal className="min-h-0 flex-1" aria-label="表结构">
                                {columns.length ? (
                                    <table className="w-full border-collapse text-left text-sm">
                                        <thead className="sticky top-0 bg-panel text-muted">
                                            <tr>
                                                {['字段', '类型', '可空', '主键'].map((x) => (
                                                    <th key={x} className="border-b border-line px-3 py-1 font-medium">
                                                        {x}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {columns.map((c) => (
                                                <tr key={c.name} className="border-b border-gray-100">
                                                    <td className="px-3 py-1 font-mono">{c.name}</td>
                                                    <td className="px-3 py-1 text-muted">{c.type}</td>
                                                    <td className="px-3 py-1">{c.nullable ? '是' : '否'}</td>
                                                    <td className="px-3 py-1">{c.primary ? '主键' : '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                ) : (
                                    <Empty title="尚未选择数据表" text="从左侧选择一张表，查看字段和类型。" />
                                )}
                            </ScrollArea>
                        ) : <>
                        <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-5 px-2 py-3" aria-label="查询设置内容">
                            {mode === 'builder' ? (
                                <>
                                    <div>
                                        <h2 className="text-base font-medium">可视化查询</h2>
                                        
                                    </div>
                                    {!builder.table ? (
                                        <p className="rounded-md border border-dashed border-line p-4 text-xs text-muted">请先从左侧选择数据表。</p>
                                    ) : (
                                        <>
                                            <section>
                                                <div className="mb-2 flex items-center justify-between">
                                                    <h3 className="flex items-center gap-1.5 text-base font-medium"><Funnel aria-hidden="true" className="size-4" />筛选条件</h3>
                                                    <div className="w-24">
                                                        <Select
                                                            aria-label="条件关系" placeholder="条件关系" size="sm"
                                                            value={builder.logic}
                                                            onValueChange={(v) => change({ logic: v as Builder['logic'] })}
                                                            options={[
                                                                { value: 'AND', label: '全部满足' },
                                                                { value: 'OR', label: '任一满足' },
                                                            ]}
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-2">
                                                    {builder.filters.map((f, i) => (
                                                        <div key={i} className="space-y-2 rounded-md border border-line bg-white p-2">
                                                            <div className="flex gap-2">
                                                                <Select
                                                                    aria-label={`条件 ${i + 1} 字段`} placeholder={`条件 ${i + 1} 字段`}
                                                                    value={f.column}
                                                                    onValueChange={(v) =>
                                                                        change({
                                                                            filters: builder.filters.map((x, j) => (j === i ? { ...x, column: v } : x)),
                                                                        })
                                                                    }
                                                                    options={columns.map((c) => ({ value: c.name, label: c.name }))}
                                                                />
                                                                <div className="w-24 shrink-0">
                                                                    <Select
                                                                        aria-label={`条件 ${i + 1} 运算符`} placeholder={`条件 ${i + 1} 运算符`}
                                                                        value={f.operator}
                                                                        onValueChange={(v) =>
                                                                            change({
                                                                                filters: builder.filters.map((x, j) => (j === i ? { ...x, operator: v as typeof f.operator } : x)),
                                                                            })
                                                                        }
                                                                        options={Object.entries(labels).map(([value, label]) => ({
                                                                            value,
                                                                            label,
                                                                        }))}
                                                                    />
                                                                </div>
                                                                <Button
                                                                    appearance="ghost"
                                                                    aria-label={`删除条件 ${i + 1}`}
                                                                    onPress={() => change({ filters: builder.filters.filter((_, j) => j !== i) })}
                                                                >
                                                                    <X aria-hidden="true" className="size-4" />
                                                                </Button>
                                                            </div>
                                                            {!['isNull', 'notNull'].includes(f.operator) && (
                                                                <Input
                                                                    aria-label={`条件 ${i + 1} 值`}
                                                                    placeholder="输入匹配值"
                                                                    value={f.value}
                                                                    onValueChange={(v) =>
                                                                        change({
                                                                            filters: builder.filters.map((x, j) => (j === i ? { ...x, value: v } : x)),
                                                                        })
                                                                    }
                                                                />
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                                <Button
                                                    className="mt-2 w-full border-dashed"
                                                    isDisabled={!columns.length || builder.filters.length >= 50}
                                                    onPress={() =>
                                                        change({
                                                            filters: [...builder.filters, { column: columns[0].name, operator: 'eq', value: '' }],
                                                        })
                                                    }
                                                >
                                                    <Plus aria-hidden="true" className="size-4" />添加条件
                                                </Button>
                                            </section>
                                            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem_6rem] gap-2">
                                                <Field label={<><SortAscending aria-hidden="true" className="size-4 shrink-0" />排序字段</>} labelClassName="flex items-center gap-1 text-base font-medium text-ink">
                                                    <Select
                                                        aria-label="排序字段" placeholder="排序字段"
                                                        value={builder.orderBy}
                                                        onValueChange={(v) => change({ orderBy: v })}
                                                        options={[{ value: '', label: '不指定排序' }, ...columns.map((c) => ({ value: c.name, label: c.name }))]}
                                                    />
                                                </Field>
                                                <Field label="方向" labelClassName="text-base font-medium text-ink">
                                                    <Select
                                                        aria-label="排序方向" placeholder="排序方向"
                                                        value={builder.direction}
                                                        onValueChange={(v) => change({ direction: v as Builder['direction'] })}
                                                        options={[
                                                            { value: 'ASC', label: '升序' },
                                                            { value: 'DESC', label: '降序' },
                                                        ]}
                                                    />
                                                </Field>
                                                <Field label={<><ListNumbers aria-hidden="true" className="size-4 shrink-0" />每页行数</>} labelClassName="flex items-center gap-1 text-base font-medium text-ink">
                                                    <Select
                                                        aria-label="每页行数" placeholder="每页行数"
                                                        value={String(builder.limit)}
                                                        onValueChange={(v) => change({ limit: Number(v) })}
                                                        options={[25, 50, 100, 200, 500].map((x) => ({
                                                            value: String(x),
                                                            label: `${x} 行`,
                                                        }))}
                                                    />
                                                </Field>
                                            </div>
                                            <ColumnPicker columns={columns} selected={builder.columns} onChange={(columns) => change({ columns })} />
                                            <section>
                                                <div className="mb-2 flex items-center justify-between">
                                                    <h3 className="flex items-center gap-1.5 text-base font-medium">
                                                        <Code aria-hidden="true" className="size-4" />SQL 预览
                                                    </h3>
                                                    <Button
                                                        appearance="ghost"
                                                        onPress={() => {
                                                            if (compiled) {
                                                                setSql(compileBuilder(builder, undefined, true).text);
                                                                setMode('raw');
                                                            }
                                                        }}
                                                    >
                                                        转为 Raw SQL <ArrowUpRight aria-hidden="true" className="size-4" />
                                                    </Button>
                                                </div>
                                                <div className="h-32 min-h-16 resize-y overflow-hidden rounded-md border border-line bg-white">
                                                    <ScrollArea horizontal className="h-full" aria-label="SQL预览">
                                                        <pre className="w-max min-w-full p-3 font-mono text-sm leading-6 text-gray-600">
                                                            {compiled?.text}
                                                        </pre>
                                                    </ScrollArea>
                                                </div>
                                                {!!compiled?.values.length && (
                                                    <p className="mt-2 break-all font-mono text-xs text-muted">参数：{JSON.stringify(compiled.values)}</p>
                                                )}
                                            </section>
                                        </>
                                    )}
                                </>
                            ) : (
                                <>
                                    <div>
                                        <h2 className="text-base font-medium">SQL 查询</h2>
                                        
                                    </div>
                                    <textarea
                                        aria-label="SQL 编辑器"
                                        value={sql}
                                        onChange={(e) => setSql(e.target.value)}
                                        spellCheck={false}
                                        className={cn(
                                            'min-h-64 w-full resize-y rounded-md border border-line bg-white p-3 font-mono text-sm leading-6',
                                            'outline-none focus-visible:bg-blue-50',
                                        )}
                                    />
                                    <p className="text-xs leading-5 text-muted">支持 SELECT / WITH 等可返回数据的查询。结果最多 500 行，运行于只读事务。</p>
                                </>
                            )}
                            <section className="border-t border-line pt-4">
                                <Field label={<><FloppyDisk aria-hidden="true" className="size-4" />保存查询</>} labelClassName="flex items-center gap-1.5 text-base font-medium text-ink">
                                    <div className="flex gap-2">
                                        <Input aria-label="查询名称" value={name} onValueChange={setName} placeholder="为这个查询起个名字" />
                                        <Button isDisabled={!canRun} onPress={save}>
                                            保存
                                        </Button>
                                    </div>
                                </Field>
                                <p role="status" className="mt-2 text-xs leading-5 text-muted">
                                    {notice}
                                </p>
                            </section>
                        </ScrollArea>
                        <div className="shrink-0 border-t border-line px-2 py-3">
                            <Button className="w-full" tone="accent" appearance="solid" isDisabled={!canRun || busy} onPress={() => void run()}>
                                {busy ? '执行中…' : <><Play aria-hidden="true" className="size-4" />运行</>}
                            </Button>
                        </div>
                        </>}
                    </aside>
                </main>
            </div>
        </div>
    );
}
function Empty({ title, text }: { title: string; text: string }) {
    return (
        <div className="flex h-full min-h-48 flex-col items-center justify-center px-8 py-12 text-center">
            <div
                className="mb-4 flex size-10 items-center justify-center rounded-xl border border-line bg-panel text-xl text-gray-400"
                aria-hidden="true"
            >
                <TableIcon aria-hidden="true" className="size-5" />
            </div>
            <h2 className="text-base font-medium text-gray-600">{title}</h2>
            <p className="mt-2 max-w-sm text-xs leading-6 text-muted">{text}</p>
        </div>
    );
}
