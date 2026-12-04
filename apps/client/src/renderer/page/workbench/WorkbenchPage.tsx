import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { ArrowUpRight, CaretDown, CaretLeft, CaretRight, CircleNotch, Code, FloppyDisk,Funnel, ListNumbers, Play, Plug, Plus, SortAscending, Table as TableIcon, Timer, X } from '@phosphor-icons/react';
import { Database, FileCode2, Folder, Search, Server, Star, Table2, Trash2 } from 'lucide-react';

import { databaseConnectionId, loadConnections, proxyRequest, resolveDatabaseConnection, saveConnections } from '@/api/connections';
import { api } from '@/api/request';
import type { StatisticsTarget } from '@/api/statistics';
import { Button, ContextMenu, Field, Input, ScrollArea, Select, Switch } from '@/components/base';
import logo from '@/entry/assets/logo.png';
import { SettingsDialog } from '@/page/settings/SettingsDialog';
import { CodeEditor } from '@/page/workbench/components/codeEditor/CodeEditor';
import { InstanceManagerDialog } from '@/page/workbench/components/instanceManager/InstanceManagerDialog';
import { StatisticsDialog } from '@/page/workbench/components/statistics/StatisticsDialog';
import type { Builder } from '@/types/builder';
import type { Column } from '@/types/column';
import type { ConnectionConfig } from '@/types/connection';
import type { QueryResult } from '@/types/queryResult';
import type { Table } from '@/types/table';
import { cn } from '@/utils/cn';

import { ColumnPicker } from './components/columnPicker/ColumnPicker';
import { PanelSeparator } from './components/panelSeparator/PanelSeparator';
import { ResultTable } from './components/resultTable/ResultTable';
import { usePanelLayout } from './service/panelLayout';
import { compileBuilder, parseBuilder } from './service/query';
import { useSidebarLayout } from './service/sidebarLayout';
import { compareNames, moveInstance } from './service/treeOrder';
const favoritesKey = 'tuskbase.favorite-tables.v1';
function loadFavorites(): Set<string> {
    try {
        const value: unknown = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
        return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
    } catch { return new Set(); }
}
const tableKey = (connection: string, table: Pick<Table, 'schema' | 'name'>) => JSON.stringify([connection, table.schema, table.name]);
const activeConnectionsKey = 'tuskbase.active-connections.v1';
function loadActiveConnections(): string[] {
    try {
        const value = JSON.parse(localStorage.getItem(activeConnectionsKey) || '[]');
        return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    } catch { return []; }
}
type WorkspaceTab = { id: string; connection: string; builder: Builder; mode: 'builder' | 'raw'; sql: string };
type TabLoadStatus = 'idle' | 'loading' | 'loaded' | 'error';
type TabSnapshot = {
    loadStatus: TabLoadStatus;
    result: QueryResult | null;
    countTarget: { query: Builder; connection: string } | null;
    totalCount: string | null;
    countError: string;
    error: string;
};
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
    limit: 50,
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
export function WorkbenchPage({ active = true }: { active?: boolean }) {
    const [proxyVersion, setProxyVersion] = useState(0);
    const [initialTabs] = useState(loadTabs);
    const [tabs, setTabs] = useState<WorkspaceTab[]>(initialTabs.tabs);
    const [activeTab, setActiveTab] = useState<string | null>(initialTabs.active);
    const [rightPage, setRightPage] = useState<'query' | 'structure'>('query');
    const [connections, setConnections] = useState<ConnectionConfig[]>([]),
        [connection, setConnection] = useState('');
    const [instanceNames, setInstanceNames] = useState<Record<string, string>>({});
    useEffect(() => {
        let current = true;
        for (const config of connections) {
            if (config.type !== 'proxy') continue;
            proxyRequest<{ instances: { id: string; name: string }[] }>(config, '/v2/instances/list').then(result => {
                if (current) setInstanceNames(previous => ({ ...previous,
                    [config.id]: result.instances.find(item => item.id === config.instanceId)?.name?.trim() || '',
                }));
            }).catch(() => { /* 不用实例ID或自造名称替代服务端名称 */ });
        }
        return () => { current = false; };
    }, [connections]);
    const [statisticsTarget, setStatisticsTarget] = useState<StatisticsTarget | null>(null);
    const draggedInstance = useRef<string | null>(null);
    const [dropPosition, setDropPosition] = useState<{ id: string; after: boolean } | null>(null);
    function reorderInstance(source: string, target: string, after: boolean) {
        const next = moveInstance(connections, source, target, after);
        if (next === connections) return;
        try { saveConnections(next); setConnections(next); }
        catch { setNotice('实例顺序未能保存到本地'); }
    }
    const [managedConnection, setManagedConnection] = useState<ConnectionConfig | null>(null);
    useEffect(() => {
        const leave = () => { setManagedConnection(null); setStatisticsTarget(null); };
        window.addEventListener('tuskbase:leave-workbench', leave);
        return () => window.removeEventListener('tuskbase:leave-workbench', leave);
    }, []);
    const [writeProtected, setWriteProtected] = useState(true);
    const [activeConnections, setActiveConnections] = useState<string[]>(loadActiveConnections);
    const [treeTables, setTreeTables] = useState<Record<string, Table[]>>({});
    const [treeErrors, setTreeErrors] = useState<Record<string, string>>({});
    const [treeLoading, setTreeLoading] = useState<Set<string>>(new Set());
    const [collapsedDatabases, setCollapsedDatabases] = useState<Set<string>>(new Set());
    const [collapsedConnections, setCollapsedConnections] = useState<Set<string>>(new Set());
    const [collapsedSchemas, setCollapsedSchemas] = useState<Set<string>>(() => new Set());
    const [columns, setColumns] = useState<Column[]>([]);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [onlyFavorites, setOnlyFavorites] = useState(false);
    const [favorites, setFavorites] = useState(loadFavorites);
    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedSearch(search), 200);
        return () => window.clearTimeout(timer);
    }, [search]);
    let searchPattern: RegExp | null = null;
    let invalidSearch = false;
    try { if (debouncedSearch) searchPattern = new RegExp(debouncedSearch, 'i'); } catch { invalidSearch = true; }
    const filtering = Boolean(debouncedSearch) || onlyFavorites;
    function toggleFavorite(key: string) {
        const next = new Set(favorites);
        if (next.has(key)) next.delete(key); else next.add(key);
        setFavorites(next);
        try { localStorage.setItem(favoritesKey, JSON.stringify([...next])); } catch { setNotice('收藏未能保存到本地'); }
    }
    const [builder, setBuilder] = useState<Builder>(() => initialTabs.tabs.find((t) => t.id === initialTabs.active)?.builder || initial),
        [mode, setMode] = useState<'builder' | 'raw'>(() => initialTabs.tabs.find((t) => t.id === initialTabs.active)?.mode || 'builder'),
        [sql, setSql] = useState(() => initialTabs.tabs.find((t) => t.id === initialTabs.active)?.sql || 'SELECT current_database(), version();');
    const [result, setResult] = useState<QueryResult | null>(null),
        [loadStatus, setLoadStatus] = useState<TabLoadStatus>('idle'),
        [error, setError] = useState(''),
        [notice, setNotice] = useState('');
    const busy = loadStatus === 'loading';
    const isLoaded = loadStatus === 'loaded';
    const [countTarget, setCountTarget] = useState<{ query: Builder; connection: string } | null>(null);
    const [totalCount, setTotalCount] = useState<string | null>(null);
    const [countBusy, setCountBusy] = useState(false);
    const [countError, setCountError] = useState('');
    const countVersion = useRef(0);
    const snapshots = useRef(new Map<string, TabSnapshot>());
    const [saved, setSaved] = useState<Saved[]>(loadSaved),
        [name, setName] = useState('');
    const didRestoreConnection = useRef(false);
    const controller = useRef<AbortController | null>(null),
        requestVersion = useRef(0),
        columnsVersion = useRef(0);
    const layout = usePanelLayout(setNotice);
    const sidebarLayout = useSidebarLayout(setNotice);
    const [savedCollapsed, setSavedCollapsed] = useState(false);
    useEffect(() => {
        if (!activeTab || !connection) return;
        setTabs((prev) => prev.map((t) => t.id === activeTab ? { ...t, builder, mode, sql } : t));
    }, [activeTab, connection, builder, mode, sql]);
    useEffect(() => {
        try { localStorage.setItem(tabsKey, JSON.stringify({ tabs, active: activeTab })); } catch { /* 浏览器存储不可用时保留当前会话 */ }
    }, [tabs, activeTab]);
    const compiled = builder.table ? compileBuilder(builder) : null;
    useEffect(() => {
        const configs = loadConnections();
        setConnections(configs);
        setInstanceNames({});
        setActiveConnections(previous => previous.flatMap(value => {
            const selected = resolveDatabaseConnection(value);
            return selected && configs.some(config => config.id === selected.id) ? [databaseConnectionId(selected.id, selected.database)] : [];
        }));
        setTabs(previous => previous.map(tab => {
            const selected = resolveDatabaseConnection(tab.connection);
            return selected ? { ...tab, connection: databaseConnectionId(selected.id, selected.database) } : tab;
        }));
        const restored = initialTabs.tabs.find(tab => tab.id === initialTabs.active);
        if (restored && !didRestoreConnection.current) {
            didRestoreConnection.current = true;
            const selected = resolveDatabaseConnection(restored.connection);
            if (selected) setConnection(databaseConnectionId(selected.id, selected.database));
        }
    }, [proxyVersion]);
    useEffect(() => {
        try { localStorage.setItem(activeConnectionsKey, JSON.stringify(activeConnections)); } catch { /* 保留当前会话状态 */ }
    }, [activeConnections]);
    useEffect(() => {
        let cancelled = false;
        for (const id of activeConnections) {
            setTreeLoading(previous => new Set(previous).add(id));
            api<Table[]>(`/api/${id}/tables`).then(tables => {
                if (cancelled) return;
                setTreeTables(previous => ({ ...previous, [id]: tables }));
                setTreeErrors(previous => { const next = { ...previous }; delete next[id]; return next; });
            }).catch(error => {
                if (!cancelled) setTreeErrors(previous => ({ ...previous, [id]: error instanceof Error ? error.message : '连接失败' }));
            }).finally(() => {
                if (!cancelled) setTreeLoading(previous => { const next = new Set(previous); next.delete(id); return next; });
            });
        }
        return () => { cancelled = true; };
    }, [activeConnections, proxyVersion]);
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
    function clearCount() {
        countVersion.current++;
        setCountTarget(null);
        setTotalCount(null);
        setCountBusy(false);
        setCountError('');
    }
    async function countRows() {
        if (!countTarget) return;
        const version = ++countVersion.current;
        setCountBusy(true);
        setCountError('');
        try {
            const data = await api<QueryResult>(`/api/${countTarget.connection}/query`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode: 'count', query: countTarget.query, readOnly: true }),
            });
            const value = data.rows[0]?.[0];
            if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error('统计结果无效');
            if (version === countVersion.current) setTotalCount(value);
        } catch (error) {
            if (version === countVersion.current) setCountError(error instanceof Error ? error.message : '统计失败');
        } finally {
            if (version === countVersion.current) setCountBusy(false);
        }
    }
    async function run(query = builder, runMode = mode, raw = sql, connectionId = connection, readOnly = writeProtected) {
        if (!connectionId || (runMode === 'builder' && !query.table)) return;
        controller.current?.abort();
        const abort = new AbortController();
        controller.current = abort;
        const version = ++requestVersion.current;
        setLoadStatus('loading');
        setError('');
        setNotice('');
        setResult(null);
        clearCount();
        try {
            const data = await api<QueryResult>(`/api/${connectionId}/query`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(runMode === 'builder' ? { mode: 'builder', query, readOnly } : { mode: 'raw', sql: raw, readOnly }),
                signal: abort.signal,
            });
            if (version === requestVersion.current) {
                setResult(data);
                setLoadStatus('loaded');
                if (runMode === 'builder') setCountTarget({ query: structuredClone(query), connection: connectionId });
            }
        } catch (e) {
            if (version === requestVersion.current) {
                if (e instanceof DOMException && e.name === 'AbortError') setLoadStatus('idle');
                else {
                    setError(e instanceof Error ? e.message : '查询失败');
                    setLoadStatus('error');
                }
            }
        } finally {
            if (version === requestVersion.current) controller.current = null;
        }
    }
    // 所有激活入口共用补载生命周期；不以result是否为null判断，也不因编辑查询条件而自动重跑
    const loadActiveTab = useEffectEvent(() => {
        const tab = tabs.find(item => item.id === activeTab);
        if (!tab || tab.connection !== connection || !activeConnections.includes(connection) || loadStatus !== 'idle') return;
        if (controller.current && !controller.current.signal.aborted) return;
        void run(builder, mode, sql, connection, true);
    });
    useEffect(() => {
        loadActiveTab();
    }, [activeTab, connection, activeConnections, loadStatus]);
    useEffect(() => () => {
        controller.current?.abort();
        requestVersion.current++;
    }, []);
    async function activateConnection(id: string) {
        if (activeConnections.includes(id)) return;
        const tables = await api<Table[]>(`/api/${id}/tables`);
        setTreeTables(previous => ({ ...previous, [id]: tables }));
        setActiveConnections(previous => [...previous, id]);
    }
    function disconnectConnection(id: string) {
        setActiveConnections(previous => previous.filter(item => item !== id));
        closeTabs(tabs.filter(tab => tab.connection !== id));
        if (connection === id && !tabs.some(tab => tab.connection !== id)) setConnection('');
    }
    function activateTab(tab: WorkspaceTab) {
        if (tab.id === activeTab) return;
        if (activeTab) snapshots.current.set(activeTab, { loadStatus: busy ? 'idle' : loadStatus, result, countTarget, totalCount, countError, error });
        const snapshot = snapshots.current.get(tab.id);
        controller.current?.abort();
        requestVersion.current++;
        controller.current = null;
        if (tab.connection !== connection || tab.builder.schema !== builder.schema || tab.builder.table !== builder.table) setColumns([]);
        setResult(snapshot?.result ?? null);
        setLoadStatus(snapshot?.loadStatus ?? 'idle');
        clearCount();
        setCountTarget(snapshot?.countTarget ?? null);
        setTotalCount(snapshot?.totalCount ?? null);
        setCountError(snapshot?.countError ?? '');
        setError(snapshot?.error ?? '');
        setActiveTab(tab.id);
        setConnection(tab.connection);
        setBuilder(tab.builder);
        setMode(tab.mode);
        setSql(tab.sql);
        setName('');
    }
    function selectTab(tab: WorkspaceTab) {
        const previousStatus = tab.id === activeTab ? loadStatus : snapshots.current.get(tab.id)?.loadStatus;
        activateTab(tab);
        // 显式点击失败的Tab允许重试，生命周期本身不会自动循环重试
        if (previousStatus === 'error') setLoadStatus('idle');
    }
    function openTable(table: Table, connectionId = connection) {
        const id = JSON.stringify([connectionId, table.schema, table.name]);
        const existing = tabs.find((t) => t.id === id);
        const tab: WorkspaceTab = existing || { id, connection: connectionId, builder: { ...initial, schema: table.schema, table: table.name }, mode: 'builder', sql: 'SELECT current_database(), version();' };
        if (!existing) setTabs((prev) => [...prev, tab]);
        selectTab(tab);
    }
    function closeTabs(remaining: WorkspaceTab[]) {
        setTabs(remaining);
        const remainingIds = new Set(remaining.map(tab => tab.id));
        for (const id of snapshots.current.keys()) if (!remainingIds.has(id)) snapshots.current.delete(id);
        if (remaining.some((tab) => tab.id === activeTab)) return;
        const activeIndex = tabs.findIndex((tab) => tab.id === activeTab);
        const next = remaining[Math.min(Math.max(activeIndex, 0), remaining.length - 1)];
        if (next) {
            activateTab(next);
            if (activeTab) snapshots.current.delete(activeTab);
        }
        else {
            controller.current?.abort();
            requestVersion.current++;
            setActiveTab(null); setBuilder(initial); setColumns([]); setResult(null); clearCount(); setLoadStatus('idle'); setError('');
        }
    }
    function closeTab(id: string) {
        closeTabs(tabs.filter((tab) => tab.id !== id));
    }
    // Command+W 关闭当前标签，不关闭工作台窗口
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!active || !event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'w') return;
            event.preventDefault();
            if (activeTab) closeTab(activeTab);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [active, activeTab, tabs]);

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
        const savedConnection = resolveDatabaseConnection(s.connection);
        const savedId = savedConnection ? databaseConnectionId(savedConnection.id, savedConnection.database) : s.connection;
        if (!activeConnections.includes(savedId)) {
            setNotice('请先连接该查询所属的数据库');
            return;
        }
        const id = JSON.stringify([savedId, s.builder.schema, s.builder.table]);
        if (s.builder.table) {
            const tab: WorkspaceTab = { id, connection: savedId, builder: s.builder, mode: s.mode, sql: s.sql };
            activateTab(tab);
            setTabs((prev) => [...prev.filter((t) => t.id !== id), tab]);
            setActiveTab(id);
        } else setActiveTab(null);
        setConnection(savedId);
        controller.current?.abort();
        requestVersion.current++;
        setLoadStatus('idle');
        setMode(s.mode);
        if (savedId !== connection || s.builder.table !== builder.table || s.builder.schema !== builder.schema) setColumns([]);
        setBuilder(s.builder);
        setSql(s.sql);
        setName(s.name);
        setResult(null);
        clearCount();
        setError('');
        void run(s.builder, s.mode, s.sql, savedId);
    }
    const canRun = activeConnections.includes(connection) && (mode === 'raw' ? !!sql.trim() : !!builder.table);
    useEffect(() => {
        function onKeyDown(event: KeyboardEvent) {
            if (!active || !event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'r') return;
            if (document.querySelector('[role="dialog"]')) return;
            event.preventDefault();
            if (rightPage === 'query' && canRun && !busy) void run();
        }
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });
    return (
        <div className="flex h-dvh min-h-160 flex-col overflow-hidden">
            {managedConnection && <InstanceManagerDialog key={managedConnection.id} connection={managedConnection} instanceName={instanceNames[managedConnection.id] || ''}
                preferredDatabase={activeConnections.map(resolveDatabaseConnection).find(item => item?.id === managedConnection.id)?.database}
                active={activeConnections} writeProtected={writeProtected} onWriteProtectedChange={setWriteProtected}
                onClose={() => setManagedConnection(null)} onConnect={activateConnection}
                onDeleted={database => disconnectConnection(databaseConnectionId(managedConnection.id, database))} />}
            <div ref={layout.containerRef} style={layout.style} className="flex min-h-0 flex-1 lg:grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[var(--workbench-columns)]">
                <aside id="database-panel" data-workbench-panel aria-label="数据库浏览" className="flex min-h-0 min-w-0 w-56 shrink-0 flex-col border-r border-line bg-panel max-sm:w-44 lg:w-auto lg:border-r-0">
                    <div className="h-9 shrink-0 [-webkit-app-region:drag]" aria-hidden="true" />
                    <div className="flex shrink-0 items-center gap-2 px-4 pt-4 pb-2">
                        <img src={logo} alt="" className="size-11 rounded-lg" />
                        <span className="min-w-0 flex-1 text-[1.2rem] font-semibold tracking-tight">TUSKBASE</span>
                        <SettingsDialog onChange={() => setProxyVersion((value) => value + 1)} activeConnections={activeConnections}
                            onConnect={activateConnection} instanceNames={instanceNames} />
                    </div>
                    <div className="flex shrink-0 items-center gap-1 px-3 pt-2 pb-2">
                        <div className="relative min-w-0 flex-1">
                            <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" />
                            <Input size="sm" aria-label="筛选数据表" aria-invalid={invalidSearch} title={invalidSearch ? '正则表达式无效' : '支持正则表达式'} placeholder="筛选数据表" value={search} onChange={event => setSearch(event.target.value)} className="pl-8" />
                        </div>
                        <Button size="sm" appearance="ghost" isIconOnly isActive={onlyFavorites} aria-label="只看收藏" title="只看收藏" onPress={() => setOnlyFavorites(!onlyFavorites)}>
                            <Star className={cn('size-4', onlyFavorites && 'fill-amber-400 text-amber-500')} />
                        </Button>
                    </div>
                    {invalidSearch && <p role="alert" className="px-3 pb-2 text-xs text-red-600">正则表达式无效</p>}
                    <div ref={sidebarLayout.containerRef} className="flex min-h-0 flex-1 flex-col">
                    <ScrollArea id="sidebar-tree" className="min-h-0 flex-1" contentClassName="px-2 pb-4">
                        <nav aria-label="数据表">
                            {activeConnections.length === 0 && <p className="p-3 text-xs text-muted">在设置中选择连接</p>}
                            {connections.filter(config => activeConnections.some(id => resolveDatabaseConnection(id)?.id === config.id)).map(config => {
                                const ids = activeConnections.filter(id => resolveDatabaseConnection(id)?.id === config.id)
                                    .sort((a, b) => compareNames(resolveDatabaseConnection(a)?.database || '', resolveDatabaseConnection(b)?.database || ''));
                                const collapsed = collapsedConnections.has(config.id);
                                const visibleInstances = connections.filter(item => activeConnections.some(id => resolveDatabaseConnection(id)?.id === item.id));
                                const instanceIndex = visibleInstances.findIndex(item => item.id === config.id);
                                return <section key={config.id} data-instance-id={config.id} className={cn('relative mb-1 text-base text-gray-600',
                                    dropPosition?.id === config.id && (dropPosition.after ? 'after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-accent'
                                        : 'before:absolute before:inset-x-0 before:top-0 before:border-t-2 before:border-accent'))}>
                                    <ContextMenu renderTrigger items={[{ label: '管理实例', onSelect: () => setManagedConnection(config) },
                                        { label: '上移实例', separatorBefore: true, disabled: instanceIndex === 0,
                                            onSelect: () => reorderInstance(config.id, visibleInstances[instanceIndex - 1].id, false) },
                                        { label: '下移实例', disabled: instanceIndex === visibleInstances.length - 1,
                                            onSelect: () => reorderInstance(config.id, visibleInstances[instanceIndex + 1].id, true) },
                                    ]}>
                                        <button type="button" draggable title="拖动调整实例顺序，也可右键上移或下移"
                                            onDragStart={event => {
                                                draggedInstance.current = config.id;
                                                event.dataTransfer.setData('application/x-tuskbase-instance', config.id);
                                                event.dataTransfer.effectAllowed = 'move';
                                            }}
                                            onDragOver={event => {
                                                if (!draggedInstance.current || draggedInstance.current === config.id) return;
                                                event.preventDefault(); event.dataTransfer.dropEffect = 'move';
                                                const rect = event.currentTarget.getBoundingClientRect();
                                                setDropPosition({ id: config.id, after: event.clientY > rect.top + rect.height / 2 });
                                            }}
                                            onDragLeave={() => setDropPosition(null)}
                                            onDrop={event => {
                                                event.preventDefault();
                                                const source = draggedInstance.current;
                                                const rect = event.currentTarget.getBoundingClientRect();
                                                if (source) reorderInstance(source, config.id, event.clientY > rect.top + rect.height / 2);
                                                draggedInstance.current = null; setDropPosition(null);
                                            }}
                                            onDragEnd={() => { draggedInstance.current = null; setDropPosition(null); }}
                                            aria-expanded={!collapsed} className="flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left outline-none hover:bg-gray-200/60 focus-visible:bg-gray-200/60" onClick={() => setCollapsedConnections(previous => { const next = new Set(previous); if (next.has(config.id)) next.delete(config.id); else next.add(config.id); return next; })}>
                                            {collapsed ? <CaretRight className="size-3.5 shrink-0" /> : <CaretDown className="size-3.5 shrink-0" />}<Server className="size-4 shrink-0" />
                                            <span className="min-w-0 truncate">{config.name}</span>
                                            {config.type === 'proxy' && instanceNames[config.id] && <>
                                                <span aria-hidden="true" className="mx-1 h-3.5 w-px shrink-0 bg-gray-400" />
                                                <span className="min-w-0 truncate" title={instanceNames[config.id]}>{instanceNames[config.id]}</span>
                                            </>}
                                        </button>
                                    </ContextMenu>
                                    {!collapsed && <div className="ml-4 border-l border-dashed border-gray-300 pl-3">{ids.map(id => {
                                        const database = resolveDatabaseConnection(id)?.database || '';
                                        const allTables = [...(treeTables[id] || [])].sort((a, b) => compareNames(a.schema, b.schema) || compareNames(a.name, b.name));
                                        const tables = allTables.filter(t => !invalidSearch && (!searchPattern || searchPattern.test(t.name)) && (!onlyFavorites || favorites.has(tableKey(id, t))));
                                        const dbCollapsed = collapsedDatabases.has(id);
                                        return <section key={id}>
                                            <ContextMenu items={[{ label: '查看统计信息', onSelect: () => setStatisticsTarget({ connection: id, database }) }]}>
                                            <div className="group relative flex items-center rounded-md hover:bg-gray-200/60 before:absolute before:-left-3 before:top-1/2 before:w-3 before:border-t before:border-dashed before:border-gray-300">
                                                <button type="button" aria-expanded={!dbCollapsed} onClick={() => setCollapsedDatabases(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; })} className="flex min-w-0 flex-1 items-center gap-1 px-2 py-1.5 text-left">{dbCollapsed ? <CaretRight className="size-3.5 shrink-0" /> : <CaretDown className="size-3.5 shrink-0" />}<Database className="size-4 shrink-0" /><span className="truncate">{database}</span></button>
                                                <button type="button" aria-label={`断开 ${config.name} / ${database}`} title="断开数据库" onClick={() => disconnectConnection(id)} className="mr-2 rounded p-1 opacity-0 hover:bg-gray-200 group-hover:opacity-100 focus:opacity-100"><Plug className="size-4" /></button>
                                            </div>
                                            </ContextMenu>
                                            {!dbCollapsed && <div className="ml-4 border-l border-dashed border-gray-300 pl-3">
                                                {treeLoading.has(id) ? <p className="p-2 text-muted">正在连接…</p> : treeErrors[id] ? <div className="p-2 text-red-600"><span>{treeErrors[id]}</span><button className="ml-2 underline" onClick={() => setProxyVersion(value => value + 1)}>重试</button></div> : <>
                                                    {[...new Set(tables.map(t => t.schema))].map(schema => {
                                                        const key = JSON.stringify([id, schema]);
                                                        return <section key={key}><button type="button" aria-expanded={!collapsedSchemas.has(key)} onClick={() => setCollapsedSchemas(previous => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next; })} className="relative flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left hover:bg-gray-200/60 before:absolute before:-left-3 before:top-1/2 before:w-3 before:border-t before:border-dashed before:border-gray-300">{collapsedSchemas.has(key) ? <CaretRight className="size-3.5 shrink-0" /> : <CaretDown className="size-3.5 shrink-0" />}<Folder className="size-4 shrink-0" /><span className="truncate">{schema}</span></button>
                                                            {!collapsedSchemas.has(key) && <div className="ml-4 border-l border-dashed border-gray-300 pl-3">
                                                                {tables.filter(t => t.schema === schema).map(t => <ContextMenu key={t.name} renderTrigger items={[
                                                                    { label: favorites.has(tableKey(id, t)) ? '取消收藏' : '收藏',
                                                                        onSelect: () => toggleFavorite(tableKey(id, t)) },
                                                                    { label: '查看统计信息', onSelect: () => setStatisticsTarget({
                                                                        connection: id, database, table: { schema: t.schema, name: t.name },
                                                                    }) },
                                                                ]}>
                                                                    <button onClick={() => openTable(t, id)} aria-label={t.name}
                                                                        title={`${t.schema}.${t.name} · ${t.kind}`} className={cn(
                                                                            'relative flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left',
                                                                            'before:absolute before:-left-3 before:top-1/2 before:w-3',
                                                                            'before:border-t before:border-dashed before:border-gray-300',
                                                                            connection === id && builder.table === t.name && builder.schema === schema
                                                                                ? 'bg-blue-50 text-accent' : 'hover:bg-gray-200/60',
                                                                        )}>
                                                                        <Table2 className="size-4 shrink-0" />
                                                                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                                                                        {favorites.has(tableKey(id, t)) && <Star aria-label="已收藏"
                                                                            className="size-4 shrink-0 fill-amber-400 text-amber-500" />}
                                                                        <span className="shrink-0 rounded-full bg-gray-200/70 px-1.5 text-2xs tabular-nums text-muted"
                                                                            title={t.estimatedRows == null ? '暂无行数统计' : '估算行数'}>
                                                                            {(t.estimatedRows ?? 0).toLocaleString()}
                                                                        </span>
                                                                    </button>
                                                                </ContextMenu>)}
                                                            </div>}
                                                        </section>;
                                                    })}
                                                    {!tables.length && <p className="p-2 text-muted">{filtering ? '没有匹配的数据表' : '没有可浏览的数据表'}</p>}
                                                </>}
                                            </div>}
                                        </section>;
                                    })}</div>}
                                </section>;
                            })}
                        </nav>
                    </ScrollArea>
                    {!savedCollapsed && <div {...sidebarLayout.separatorProps} className={cn('group relative z-10 h-px shrink-0 touch-none cursor-row-resize bg-line outline-none before:absolute before:-top-1 before:left-0 before:h-2 before:w-full before:content-[""] hover:bg-accent focus-visible:bg-accent', sidebarLayout.dragging && 'bg-accent')} />}
                    <section id="sidebar-saved" aria-label="已保存查询" className={cn('flex min-h-0 shrink-0 flex-col', savedCollapsed && 'border-t border-line')} style={savedCollapsed ? undefined : { height: `${sidebarLayout.ratio * 100}%` }}>
                        <button type="button" aria-expanded={!savedCollapsed} aria-controls="saved-query-list" onClick={() => setSavedCollapsed(!savedCollapsed)} className="flex h-8 shrink-0 items-center gap-1 px-3 text-left text-xs font-medium text-muted hover:bg-gray-200/60 focus-visible:bg-gray-200/60 focus-visible:outline-none">
                            {savedCollapsed ? <CaretRight aria-hidden="true" className="size-3.5" /> : <CaretDown aria-hidden="true" className="size-3.5" />}<span>已保存查询</span>
                        </button>
                        {!savedCollapsed && <ScrollArea id="saved-query-list" className="min-h-0 flex-1" contentClassName="px-2 pb-2" aria-label="已保存查询列表">
                            {saved.length === 0 ? <p className="px-2 py-2 text-xs text-gray-400">暂无已保存查询</p> : saved.map((s) => (
                                <div key={s.id} className="group flex min-w-0 items-center rounded-md hover:bg-gray-200/60 focus-within:bg-gray-200/60">
                                    <button className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-sm text-gray-600" title={s.name} onClick={() => openSaved(s)}>
                                        <FileCode2 aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{s.name}</span>
                                    </button>
                                    <Button appearance="ghost" size="xs" isIconOnly className="mr-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" aria-label={`删除 ${s.name}`} onPress={() => {
                                        const next = saved.filter((q) => q.id !== s.id);
                                        try { localStorage.setItem('tuskbase.queries.v1', JSON.stringify(next)); setSaved(next); }
                                        catch { setError('查询删除失败'); }
                                    }}><Trash2 aria-hidden="true" className="size-4" /></Button>
                                </div>
                            ))}
                        </ScrollArea>}
                    </section>
                    </div>
                </aside>
                <PanelSeparator {...layout.separatorProps(0)} active={layout.dragging === 0} />
                <main className="flex min-w-0 flex-1 flex-col overflow-auto bg-white lg:contents">
                    <section id="result-panel" data-workbench-panel aria-label="查询结果" className="flex min-h-96 min-w-0 flex-1 flex-col bg-white lg:min-h-0">
                        <ScrollArea horizontal className="h-14 shrink-0 border-b border-line [&_.scroll-area-horizontal-scrollbar]:hidden" viewportClassName="overflow-y-hidden" contentClassName="flex h-full w-max min-w-full items-end gap-1 px-2 pb-1" aria-label="打开的表">
                            <div className="flex w-max items-center gap-1" role="tablist" aria-label="打开的表">
                                {tabs.map((tab, index) => (
                                    <ContextMenu key={tab.id} items={[
                                        {
                                            label: favorites.has(tableKey(tab.connection, { schema: tab.builder.schema, name: tab.builder.table })) ? '取消收藏' : '收藏',
                                            onSelect: () => toggleFavorite(tableKey(tab.connection, { schema: tab.builder.schema, name: tab.builder.table })),
                                        },
                                        { label: '关闭', separatorBefore: true, onSelect: () => closeTab(tab.id) },
                                        { label: '关闭其他', disabled: tabs.length < 2, onSelect: () => closeTabs([tab]) },
                                        { label: '关闭左侧', disabled: index === 0, onSelect: () => closeTabs(tabs.slice(index)) },
                                        { label: '关闭右侧', disabled: index === tabs.length - 1, onSelect: () => closeTabs(tabs.slice(0, index + 1)) },
                                        { label: '关闭全部', onSelect: () => closeTabs([]) },
                                    ]}>
                                        <div className={cn('group flex h-9 shrink-0 items-center gap-1 rounded-md px-2 text-base', activeTab === tab.id ? 'bg-blue-50 text-accent' : 'text-gray-600 hover:bg-gray-100 focus-within:bg-gray-100')}>
                                            <button role="tab" aria-selected={activeTab === tab.id} onClick={() => selectTab(tab)} title={tab.builder.schema + '.' + tab.builder.table} className="flex h-full items-center gap-1.5 outline-none focus-visible:bg-blue-100">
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
                        {busy ? (
                            <Empty title="正在执行查询…" text="查询超时上限 15 秒。" />
                        ) : isLoaded && result ? (
                            <ResultTable result={result} offset={mode === 'builder' ? builder.offset : 0} />
                        ) : loadStatus === 'error' ? (
                            <Empty title="查询失败" text="请检查错误信息后重新运行。" />
                        ) : (
                            <Empty
                                title={activeTab ? '等待加载表格' : connection ? '从一张表开始' : '连接你的 PostgreSQL'}
                                text={connection ? '在左侧选择数据表，或在右侧编写 SQL。' : '配置 Proxy 后即可浏览数据库。'}
                            />
                        )}
                        <footer className="flex h-9 shrink-0 items-center justify-between border-t border-line px-4 text-xs text-muted">
                            <span role="status" className="flex items-center gap-1.5 tabular-nums">
                                {busy ? '执行中' : result ? <><Timer aria-hidden="true" className="size-4" /><span>{result.elapsedMs} ms</span></> : '准备就绪'}
                            </span>
                            <div className="flex items-center gap-2">
                                {result?.truncated && <span>已截断至 500 行</span>}
                                {countTarget && <>
                                    {countBusy ? <span role="status" aria-label="正在统计"><CircleNotch className="size-4 animate-spin motion-reduce:animate-none" /></span> : <Button size="xs" appearance="ghost" onPress={() => void countRows()}>{totalCount !== null ? `${BigInt(totalCount).toLocaleString()} rows` : 'count'}</Button>}
                                    {countError && <span role="alert" className="text-red-600">{countError}</span>}
                                </>}
                                {mode === 'builder' && builder.table && <>
                                    {countTarget && <span aria-hidden="true" className="h-4 w-px bg-line" />}
                                    <Button size="sm" appearance="ghost" isIconOnly aria-label="上一页" isDisabled={busy || builder.offset === 0} onPress={() => {
                                        const q = { ...builder, offset: Math.max(0, builder.offset - builder.limit) };
                                        setBuilder(q);
                                        void run(q);
                                    }}><CaretLeft aria-hidden="true" className="size-4" /></Button>
                                    <span className="tabular-nums">{Math.floor(builder.offset / builder.limit) + 1}</span>
                                    <Button size="sm" appearance="ghost" isIconOnly aria-label="下一页" isDisabled={busy || !result || result.rows.length < builder.limit} onPress={() => {
                                        const q = { ...builder, offset: builder.offset + builder.limit };
                                        setBuilder(q);
                                        void run(q);
                                    }}><CaretRight aria-hidden="true" className="size-4" /></Button>
                                </>}
                            </div>
                        </footer>
                    </section>
                    <PanelSeparator {...layout.separatorProps(1)} active={layout.dragging === 1} />
                    <aside id="query-panel" data-workbench-panel aria-label="查询设置" className="flex min-w-0 w-full shrink-0 flex-col border-t border-line bg-panel lg:w-auto lg:border-t-0">
                        <div className="flex h-14 shrink-0 items-center border-b border-line px-2">
                            <div className="flex min-w-0 shrink gap-0">
                                <Button appearance={rightPage === 'query' && mode === 'builder' ? 'soft' : 'ghost'} onPress={() => { setRightPage('query'); setMode('builder'); }}>
                                    Query Builder
                                </Button>
                                <Button appearance={rightPage === 'query' && mode === 'raw' ? 'soft' : 'ghost'} onPress={() => { setRightPage('query'); setMode('raw'); }}>
                                    Raw SQL
                                </Button>
                                <Button appearance={rightPage === 'structure' ? 'soft' : 'ghost'} onPress={() => setRightPage('structure')}>结构</Button>
                            </div>
                            <label className="ml-auto flex shrink-0 items-center gap-2 pl-2 text-sm text-muted">
                                <span>写保护</span>
                                <Switch size="sm" aria-label="写保护" checked={writeProtected} onCheckedChange={setWriteProtected} />
                            </label>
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
                            <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-5 px-4 py-3" aria-label="查询设置内容">
                                {mode === 'builder' ? (
                                    <>
                                        <div>
                                            <h2 className="text-base font-medium">可视化查询</h2>

                                        </div>
                                        {!builder.table ? (
                                            <p className="rounded-md border border-dashed border-line p-4 text-sm text-muted">请先从左侧选择数据表。</p>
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
                                                        <CodeEditor value={compiled?.text ?? ''} language="sql" label="SQL预览" readOnly />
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
                                        <div className="h-64 min-h-32 resize-y overflow-hidden rounded-md border border-line bg-white">
                                            <CodeEditor value={sql} language="sql" label="SQL 编辑器" onChange={setSql} />
                                        </div>
                                        <p className="text-xs leading-5 text-muted">SQL 可产生实际数据变更，请确认后运行。</p>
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
                            <div className="shrink-0 border-t border-line px-4 py-3">
                                <Button className="w-full" tone="accent" appearance="solid" isDisabled={!canRun || busy} onPress={() => void run()}>
                                    {busy ? '执行中…' : <><Play aria-hidden="true" className="size-4" />运行 <span className="text-xs opacity-70">⌘ R</span></>}
                                </Button>
                            </div>
                        </>}
                    </aside>
                </main>
            </div>
            {statisticsTarget && <StatisticsDialog key={JSON.stringify(statisticsTarget)} target={statisticsTarget} onClose={() => setStatisticsTarget(null)} />}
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
