import { useEffect, useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';
import { RefreshCw, X } from 'lucide-react';

import type { ObjectStatistics, StatisticsTarget } from '@/api/statistics';
import { cachedStatistics, formatBytes, loadStatistics } from '@/api/statistics';
import { Button, ScrollArea } from '@/components/base';

export function StatisticsDialog({ target, onClose }: { target: StatisticsTarget; onClose: () => void }) {
    const [stats, setStats] = useState<ObjectStatistics | null>(() => cachedStatistics(target));
    const [loading, setLoading] = useState(() => !cachedStatistics(target));
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let current = true;
        loadStatistics(target, revision > 0).then(result => {
            if (current) setStats(result);
        }).catch(cause => {
            if (current) setError(cause instanceof Error ? cause.message : '统计信息加载失败');
        }).finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [target, revision]);
    const isTable = Boolean(target.table);
    const size = (value: string | null | undefined) => <span title={(value === null || value === undefined) ? undefined : `${BigInt(value).toLocaleString()} 字节`}>
        {formatBytes(value)}
    </span>;
    const count = (value: string | null | undefined) => (value === null || value === undefined) ? '未知' : BigInt(value).toLocaleString();
    const rows = stats ? [
        ...(!isTable ? [{ label: '用户表数量', value: count(stats.tableCount) }] : []),
        { label: isTable ? '估算行数' : '估算总行数', value: stats.kind === 'v' ? '不适用' : count(stats.estimatedRows) },
        { label: isTable ? '表存储（不含索引）' : '用户表存储（不含索引）', value: size(stats.tableBytes) },
        { label: '索引数量', value: stats.kind === 'v' ? '不适用' : count(stats.indexCount) },
        { label: '索引总大小', value: size(stats.indexBytes) },
        { label: isTable ? '表总占用（含索引）' : '用户表总占用（含索引）', value: size(stats.totalBytes) },
        ...(!isTable ? [{ label: '整个数据库占用', value: size(stats.databaseBytes) }] : []),
    ] : [];
    return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
        <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                <Dialog.Popup className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-white outline-none">
                    <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-4">
                        <div className="min-w-0 flex-1">
                            <Dialog.Title className="font-medium">{isTable ? '表统计' : '数据库统计'}</Dialog.Title>
                            <Dialog.Description className="mt-1 break-all text-sm text-muted">
                                {target.database}{target.table && ` / ${target.table.schema}.${target.table.name}`}
                            </Dialog.Description>
                        </div>
                        <Dialog.Close render={<Button appearance="ghost" isIconOnly aria-label="关闭统计信息"><X className="size-4" /></Button>} />
                    </header>
                    <ScrollArea className="min-h-0 flex-1" contentClassName="px-5 py-4" aria-busy={loading}>
                        {loading && <p role="status" className="mb-3 text-sm text-muted">{stats ? '正在刷新统计…' : '正在加载统计…'}</p>}
                        {error && <p role="alert" className="mb-3 break-words text-sm text-red-700">无法获取统计信息：{error}</p>}
                        {stats && <>
                            <dl className="divide-y divide-line text-sm">{rows.map(row => <div key={row.label} className="flex justify-between gap-4 py-2.5">
                                <dt className="text-muted">{row.label}</dt><dd className="text-right tabular-nums">{row.value}</dd>
                            </div>)}</dl>
                            {isTable && stats.kind !== 'v' && <details className="mt-4 text-sm">
                                <summary className="cursor-pointer rounded py-1 focus-visible:outline-accent">索引明细（{count(stats.indexCount)}）</summary>
                                {stats.indexes?.length ? <table className="mt-2 w-full text-left">
                                    <thead><tr><th className="py-2 font-medium">索引名称</th><th className="py-2 text-right font-medium">大小</th></tr></thead>
                                    <tbody>{stats.indexes.map(index => <tr key={index.name} className="border-t border-line">
                                        <td className="break-all py-2 pr-4 font-mono text-xs">{index.name}</td>
                                        <td className="whitespace-nowrap py-2 text-right tabular-nums">{size(index.bytes)}</td>
                                    </tr>)}</tbody>
                                </table> : <p className="py-2 text-muted">没有索引</p>}
                            </details>}
                            <p className="mt-4 text-xs leading-5 text-muted">
                                {stats.kind === 'v' ? '普通视图不存储数据，不提供行数与存储统计。'
                                    : '行数来自 PostgreSQL 统计信息，可能滞后；尚未收集时显示未知。表存储包含 TOAST 与辅助空间。'}
                                {stats.kind === 'p' && '分区表汇总所有实际分区，索引明细列出各分区的物理索引。'}
                                {!isTable && '用户表统计不含系统表、物化视图；分区表按父表计数，存储和行数按实际分区汇总。索引数量按物理索引计算。整个数据库占用包含系统对象等其他空间。'}
                            </p>
                        </>}
                    </ScrollArea>
                    <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-5 py-3">
                        <span className="mr-auto text-xs text-muted">{stats ? `获取时间 ${new Date(stats.fetchedAt).toLocaleString('zh-CN', { hour12: false })}` : '尚未获取统计'}</span>
                        <Button size="sm" appearance="ghost" isDisabled={loading} onPress={() => {
                            setLoading(true); setError(''); setRevision(value => value + 1);
                        }}><RefreshCw className="size-4" />刷新</Button>
                        <Dialog.Close render={<Button size="sm">关闭</Button>} />
                    </footer>
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
    </Dialog.Root>;
}
