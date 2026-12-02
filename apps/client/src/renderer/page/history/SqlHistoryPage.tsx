import { Fragment, useEffect, useState, useSyncExternalStore } from 'react';

import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';

import { Button, Input, ScrollArea, Select } from '@/components/base';
import { PreviewCopyButton } from '@/page/workbench/components/resultTable/PreviewCopyButton';
import type { SqlHistoryRecord } from '@/service/sqlHistory';
import { listSqlHistory, sqlHistoryRevision, sqlHistoryStorageError, subscribeSqlHistory } from '@/service/sqlHistory';
import { cn } from '@/utils/cn';

const statuses = { running: '执行中', success: '成功', error: '失败', unknown: '结果未知' };
const sources = { builder: 'Query Builder', raw: 'Raw SQL', count: 'Count', system: '系统查询', transaction: '事务', management: '实例管理' };
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
});

export default function SqlHistoryPage({ onBack }: { onBack: () => void }) {
    const revision = useSyncExternalStore(subscribeSqlHistory, sqlHistoryRevision);
    const [databaseKey, setDatabaseKey] = useState('');
    const [period, setPeriod] = useState('all');
    const [since, setSince] = useState(0);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [data, setData] = useState<Awaited<ReturnType<typeof listSqlHistory>>>({ rows: [], databases: [], hasMore: false });
    const [loadStatus, setLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
    useEffect(() => {
        let active = true;
        listSqlHistory({ databaseKey, since, search, page }).then(result => {
            if (!active) return;
            setData(result);
            setLoadStatus('loaded');
        }).catch(() => { if (active) setLoadStatus('error'); });
        return () => { active = false; };
    }, [databaseKey, since, search, page, revision]);
    function resetPage() { setPage(0); setExpanded(null); setLoadStatus('loading'); }
    function changePage(next: number) { setPage(next); setExpanded(null); setLoadStatus('loading'); }
    const storageError = sqlHistoryStorageError();

    return (
        <div className="flex h-dvh min-h-0 flex-col bg-white">
            <nav aria-label="页面导航" className="flex h-[36px] shrink-0 items-center gap-4 bg-panel pl-[6.5rem] pr-4 shadow-[inset_0_-1px_0_var(--color-line)] [-webkit-app-region:drag]">
                <div className="flex items-center [-webkit-app-region:no-drag]">
                    <Button appearance="ghost" size="sm" onPress={onBack}><ArrowLeft className="size-4" />返回工作台</Button>
                </div>
                <span aria-hidden="true" className="h-4 w-px bg-line" />
                <h1 className="text-lg font-medium">SQL 执行记录</h1>
            </nav>
            <main className="flex min-h-0 flex-1 flex-col">
                <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line px-5 py-3">
                    <div className="w-72 max-w-full">
                        <Select size="sm" aria-label="筛选数据库" value={databaseKey}
                            options={[{ value: '', label: '全部数据库' }, ...data.databases]}
                            onValueChange={value => { setDatabaseKey(value); resetPage(); }} />
                    </div>
                    <div className="w-36">
                        <Select size="sm" aria-label="筛选时间" value={period} options={[
                            { value: 'all', label: '全部时间' }, { value: 'today', label: '今天' },
                            { value: '7', label: '最近 7 天' }, { value: '30', label: '最近 30 天' },
                        ]} onValueChange={value => {
                            setPeriod(value);
                            setSince(value === 'all' ? 0 : value === 'today' ? new Date().setHours(0, 0, 0, 0) : Date.now() - Number(value) * 86400000);
                            resetPage();
                        }} />
                    </div>
                    <div className="min-w-48 max-w-96 flex-1">
                        <Input size="sm" aria-label="搜索 SQL" placeholder="搜索 SQL" value={search}
                            onChange={event => { setSearch(event.target.value); resetPage(); }} />
                    </div>
                </div>
                {(storageError || loadStatus === 'error') && <div role="alert" className="border-b border-line px-5 py-3 text-red-700">
                    {storageError || '读取执行记录失败'}
                </div>}
                <ScrollArea horizontal className="min-h-0 flex-1" aria-label="SQL 执行记录列表">
                    <table className="w-full min-w-[72rem] table-fixed border-collapse text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-panel text-muted"><tr>
                            <th className="w-44 border-b border-line px-5 py-2 font-medium">时间</th>
                            <th className="w-52 border-b border-line px-3 py-2 font-medium">数据库</th>
                            <th className="border-b border-line px-3 py-2 font-medium">SQL</th>
                            <th className="w-28 border-b border-line px-3 py-2 font-medium">状态</th>
                            <th className="w-24 border-b border-line px-3 py-2 text-right font-medium">耗时</th>
                            <th className="w-24 border-b border-line px-3 py-2 text-right font-medium">行数</th>
                            <th className="w-12 border-b border-line px-2 py-2"><span className="sr-only">复制</span></th>
                        </tr></thead>
                        <tbody>
                            {data.rows.map(record => <Fragment key={record.id}>
                                <tr className="border-b border-line align-top hover:bg-panel">
                                    <td className="whitespace-nowrap px-5 py-3 tabular-nums">{dateFormat.format(record.startedAt)}</td>
                                    <td className="px-3 py-3">
                                        <div className="truncate" title={record.database}>{record.database}</div>
                                        <div className="truncate text-xs text-muted" title={record.connectionName}>{record.connectionName}</div>
                                    </td>
                                    <td className="px-3 py-3">
                                        <button className="flex w-full items-start gap-1 text-left outline-none focus-visible:bg-blue-50"
                                            aria-expanded={expanded === record.id} aria-label={`查看 SQL ${record.id}`}
                                            onClick={() => setExpanded(expanded === record.id ? null : record.id)}>
                                            <ChevronRight className={cn('mt-0.5 size-4 shrink-0', expanded === record.id && 'rotate-90')} />
                                            <code className="line-clamp-2 break-all font-mono">{record.sql.replace(/\s+/g, ' ').trim()}</code>
                                        </button>
                                    </td>
                                    <td className={cn('px-3 py-3', record.status === 'error' ? 'text-red-700' : 'text-muted')}>{statuses[record.status]}</td>
                                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{record.elapsedMs === undefined ? '—' : `${record.elapsedMs} ms`}</td>
                                    <td className="px-3 py-3 text-right tabular-nums">{record.rowCount === undefined ? '—' : record.rowCount.toLocaleString()}</td>
                                    <td className="px-2 py-2"><PreviewCopyButton value={record.sql} label="复制 SQL" /></td>
                                </tr>
                                {expanded === record.id && <tr className="border-b border-line bg-panel"><td colSpan={7} className="px-5 py-4">
                                    <SqlDetails record={record} />
                                </td></tr>}
                            </Fragment>)}
                        </tbody>
                    </table>
                    {data.rows.length === 0 && <div role="status" className="px-5 py-16 text-center text-muted">
                        {loadStatus === 'loading' ? '正在加载…' : loadStatus === 'error' ? '记录暂不可用' : '没有匹配的执行记录'}
                    </div>}
                </ScrollArea>
                <footer className="flex h-12 shrink-0 items-center justify-end gap-2 border-t border-line px-4">
                    <Button size="sm" appearance="ghost" isIconOnly aria-label="上一页记录" isDisabled={page === 0 || loadStatus === 'loading'}
                        onPress={() => changePage(page - 1)}><ChevronLeft className="size-4" /></Button>
                    <span className="tabular-nums text-muted">{page + 1}</span>
                    <Button size="sm" appearance="ghost" isIconOnly aria-label="下一页记录" isDisabled={!data.hasMore || loadStatus === 'loading'}
                        onPress={() => changePage(page + 1)}><ChevronRight className="size-4" /></Button>
                </footer>
            </main>
        </div>
    );
}

function SqlDetails({ record }: { record: SqlHistoryRecord }) {
    return <div className="space-y-3">
        <div className="text-xs text-muted">{sources[record.source]}</div>
        <pre className="m-0 whitespace-pre-wrap break-words font-mono text-sm">{record.sql}</pre>
        {record.parameters.length > 0 && <div><span className="text-xs text-muted">参数</span>
            <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-sm">{JSON.stringify(record.parameters, null, 2)}</pre>
        </div>}
        {record.error && <div className="whitespace-pre-wrap break-words text-red-700">{record.error}</div>}
    </div>;
}
