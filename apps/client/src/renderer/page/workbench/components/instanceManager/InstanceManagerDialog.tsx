import { useEffect, useRef, useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';
import { Menu } from '@base-ui/react/menu';
import { Check, Database, Ellipsis, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';

import { databaseConnectionId } from '@/api/connections';
import type { InstanceInfo } from '@/api/instances';
import { createInstanceDatabase, databaseNameError, deleteInstanceDatabase, inspectInstance } from '@/api/instances';
import { Button, Field, Input, ScrollArea, Switch } from '@/components/base';
import { popupBaseClassName, popupItemBaseClassName } from '@/components/base/popupStyles';
import { DeleteDatabaseDialog } from '@/page/workbench/components/instanceManager/DeleteDatabaseDialog';
import type { ConnectionConfig } from '@/types/connection';
import { cn } from '@/utils/cn';

interface InstanceManagerDialogProps {
    connection: ConnectionConfig;
    instanceName?: string;
    preferredDatabase?: string;
    active: string[];
    writeProtected: boolean;
    onWriteProtectedChange: (checked: boolean) => void;
    onClose: () => void;
    onConnect: (id: string) => Promise<void>;
    onDeleted: (database: string) => void;
}

export function InstanceManagerDialog({ connection, instanceName, preferredDatabase, active, writeProtected,
    onWriteProtectedChange, onClose, onConnect, onDeleted }: InstanceManagerDialogProps) {
    const [info, setInfo] = useState<InstanceInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [revision, setRevision] = useState(0);
    const [search, setSearch] = useState('');
    const [showCreate, setShowCreate] = useState(false);
    const [name, setName] = useState('');
    const [creating, setCreating] = useState(false);
    const [connecting, setConnecting] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [created, setCreated] = useState('');
    const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);
    const busy = creating || deleting || Boolean(connecting);
    const actionPending = useRef(false);
    const alive = useRef(false);
    const createdRow = useRef<HTMLTableRowElement>(null);
    useEffect(() => { createdRow.current?.scrollIntoView({ block: 'nearest' }); }, [info, created]);
    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; };
    }, []);
    useEffect(() => {
        let current = true;
        inspectInstance(connection, preferredDatabase).then(result => {
            if (current) setInfo(result);
        }).catch(cause => {
            if (current) setLoadError(cause instanceof Error ? cause.message : '获取数据库列表失败');
        }).finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [connection, preferredDatabase, revision]);

    function refresh() { setLoading(true); setLoadError(''); setRevision(value => value + 1); }
    const trimmedName = name.trim();
    const validation = info && name ? databaseNameError(trimmedName, info.maxIdentifierLength)
        || (info.databases.some(item => item.name === trimmedName) ? '已存在同名数据库' : '') : '';
    async function create() {
        if (!info || writeProtected || actionPending.current) return;
        actionPending.current = true;
        setCreating(true); setError(''); setNotice('');
        try {
            const database = await createInstanceDatabase(connection, info, name);
            if (!alive.current) return;
            setCreated(database); setSearch(''); setName(''); setShowCreate(false);
            setNotice(`已创建数据库“${database}”`);
            refresh();
        } catch (cause) {
            if (alive.current) setError(cause instanceof Error ? cause.message : '创建数据库失败');
        } finally {
            actionPending.current = false;
            if (alive.current) setCreating(false);
        }
    }
    async function remove() {
        if (!info || deleteTarget === null || writeProtected || actionPending.current) return;
        actionPending.current = true;
        setDeleting(true); setError(''); setNotice('');
        try {
            const database = await deleteInstanceDatabase(connection, info, deleteTarget);
            onDeleted(database);
            if (!alive.current) return;
            setCreated(''); setNotice(`已删除数据库“${database}”`);
            refresh();
        } catch (cause) {
            if (alive.current) setError(cause instanceof Error ? cause.message : '删除数据库失败');
        } finally {
            actionPending.current = false;
            if (alive.current) { setDeleting(false); setDeleteTarget(null); }
        }
    }
    async function connect(database: string) {
        if (actionPending.current) return;
        actionPending.current = true;
        setConnecting(database); setError(''); setNotice('');
        try {
            await onConnect(databaseConnectionId(connection.id, database));
            if (alive.current) setNotice(`已连接数据库“${database}”`);
        } catch (cause) {
            if (alive.current) setError(cause instanceof Error ? cause.message : '连接数据库失败');
        } finally {
            actionPending.current = false;
            if (alive.current) setConnecting('');
        }
    }
    const databases = info?.databases.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase())) || [];
    const footerError = loadError || error || (showCreate ? validation : '');
    const unsupportedProxy = connection.type === 'proxy' && info && !info.supportsDatabaseCreation;
    return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
        <Dialog.Portal>
            <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                <Dialog.Popup className="flex h-[min(40rem,85vh)] w-full max-w-[76rem] flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xl outline-none">
                    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-5">
                        <Dialog.Title className="sr-only">管理实例</Dialog.Title>
                        <Dialog.Description className="sr-only">查看和管理实例数据库</Dialog.Description>
                        <div className="flex min-w-0 items-center gap-3" aria-label="实例信息">
                            <span className="truncate font-medium" title={connection.name}>{connection.name}</span>
                            {connection.type === 'proxy' && instanceName && <>
                                <span aria-hidden="true" className="h-4 w-px shrink-0 bg-gray-400" />
                                <span className="truncate font-medium" title={instanceName}>{instanceName}</span>
                            </>}
                        </div>
                        <label className="flex shrink-0 items-center gap-2 text-sm text-muted">
                            <span>写保护</span>
                            <Switch size="sm" aria-label="写保护" checked={writeProtected} disabled={busy} onCheckedChange={onWriteProtectedChange} />
                        </label>
                        <Dialog.Close render={<Button className="ml-auto shrink-0" appearance="ghost" isIconOnly isDisabled={busy} aria-label="关闭实例管理">
                            <X className="size-4" />
                        </Button>} />
                    </header>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-5 py-3">
                        <div className="mr-auto flex min-w-0 items-center gap-2">
                            <h2 className="font-medium">数据库</h2>
                            {info && <span className="text-xs tabular-nums text-muted">{info.databases.length}</span>}
                        </div>
                        <div className="relative w-52 max-w-full">
                            <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" />
                            <Input size="sm" aria-label="搜索数据库" placeholder="搜索数据库" value={search} onValueChange={setSearch} className="pl-8" />
                        </div>
                        <Button size="sm" appearance="ghost" isIconOnly aria-label="刷新数据库列表" title="刷新数据库列表" isDisabled={loading || busy} onPress={refresh}>
                            <RefreshCw className={cn('size-4', loading && 'animate-spin motion-reduce:animate-none')} />
                        </Button>
                        <Button size="sm" tone="accent" appearance="soft"
                            isDisabled={Boolean(unsupportedProxy) || writeProtected || loading || busy || !info?.canCreateDatabase || showCreate}
                            title={unsupportedProxy ? '当前 Proxy 不支持创建数据库'
                                : info && !info.canCreateDatabase ? '当前数据库用户没有创建数据库的权限' : undefined}
                            onPress={() => { setShowCreate(true); setError(''); setNotice(''); }}><Plus className="size-4" />新建数据库</Button>
                    </div>
                    {showCreate && <form className="shrink-0 space-y-2 border-b border-line bg-panel px-5 py-3" onSubmit={event => {
                        event.preventDefault();
                        if (!writeProtected && !validation && trimmedName && !busy) void create();
                    }}>
                        <div className="flex flex-wrap items-end gap-2">
                            <div className="min-w-48 max-w-[36rem] flex-1"><Field label="数据库名称"><Input size="sm" autoFocus aria-label="数据库名称" aria-invalid={Boolean(validation)}
                                value={name} onValueChange={value => { setName(value); setError(''); }}
                                disabled={busy || writeProtected} placeholder="例如 analytics" /></Field></div>
                            <Button size="sm" appearance="ghost" isDisabled={busy} onPress={() => { setShowCreate(false); setName(''); setError(''); }}>取消</Button>
                            <Button type="submit" size="sm" tone="accent" appearance="solid" isPending={creating}
                                isDisabled={writeProtected || busy || !trimmedName || Boolean(validation) || !info?.canCreateDatabase}>创建数据库</Button>
                        </div>
                        <p className="text-xs text-muted">所有者为 {info?.currentUser}，编码和排序规则沿用默认模板。</p>
                    </form>}
                    <ScrollArea horizontal className="min-h-0 flex-1" aria-label="实例数据库列表">
                        <table className="w-full min-w-[40rem] table-fixed border-collapse text-left text-sm">
                            <thead className="sticky top-0 z-10 bg-panel text-muted"><tr>
                                <th className="border-b border-line px-5 py-2 font-medium">名称</th>
                                <th className="w-40 border-b border-line px-3 py-2 font-medium">所有者</th>
                                <th className="w-24 border-b border-line px-3 py-2 font-medium">编码</th>
                                <th className="w-28 border-b border-line px-3 py-2 text-right font-medium">连接</th>
                                <th className="w-14 border-b border-line pr-3 py-2"><span className="sr-only">操作</span></th>
                            </tr></thead>
                            <tbody>{databases.map(database => {
                                const connected = active.includes(databaseConnectionId(connection.id, database.name));
                                const deleteDisabledReason = writeProtected ? '请先关闭写保护'
                                    : !info?.supportsDatabaseDeletion ? '当前 Proxy 不支持删除数据库'
                                        : database.name === info.maintenanceDatabase ? '不能删除当前维护数据库'
                                            : !database.canDelete ? '当前数据库用户没有删除该数据库的权限' : '';
                                return <tr key={database.name} ref={database.name === created ? createdRow : undefined}
                                    className={cn('border-b border-line', database.name === created ? 'bg-blue-50' : 'hover:bg-panel')}>
                                    <td className="px-5 py-2"><div className="flex min-w-0 items-center gap-2"><Database className="size-4 shrink-0 text-muted" />
                                        <span className="truncate" title={database.name}>{database.name}</span></div></td>
                                    <td className="truncate px-3 py-2" title={database.owner}>{database.owner}</td>
                                    <td className="px-3 py-2 text-muted">{database.encoding || '—'}</td>
                                    <td className="px-3 py-1 text-right"><Button size="sm" appearance="ghost" aria-label={`连接数据库 ${database.name}`}
                                        isDisabled={busy || loading || connected || !database.canConnect} isPending={connecting === database.name}
                                        className={connected ? 'disabled:opacity-100' : undefined} onPress={() => void connect(database.name)}>
                                        {connected ? <><Check className="size-3.5" />已连接</> : database.canConnect ? '连接' : '不可连接'}
                                    </Button></td>
                                    <td className="pr-3 py-1 text-right"><Menu.Root>
                                        <Menu.Trigger render={<Button size="sm" appearance="ghost" isIconOnly isDisabled={busy || loading}
                                            aria-label={`数据库操作 ${database.name}`}><Ellipsis className="size-4" /></Button>} />
                                        <Menu.Portal><Menu.Positioner sideOffset={6} align="end" className="z-[80] outline-none">
                                            <Menu.Popup className={cn(popupBaseClassName, 'min-w-36 text-sm')}>
                                                <Menu.Item disabled={Boolean(deleteDisabledReason)} title={deleteDisabledReason || undefined}
                                                    className={cn(popupItemBaseClassName, 'h-9 justify-start gap-2 px-2.5 text-red-700 data-highlighted:bg-red-50')}
                                                    onClick={() => { setDeleteTarget(database.name); setError(''); setNotice(''); }}>
                                                    <Trash2 className="size-4" />删除数据库
                                                </Menu.Item>
                                            </Menu.Popup>
                                        </Menu.Positioner></Menu.Portal>
                                    </Menu.Root></td>
                                </tr>;
                            })}</tbody>
                        </table>
                        {databases.length === 0 && <div role="status" className="px-5 py-12 text-center text-muted">
                            {loading ? '正在加载数据库…' : loadError ? '数据库列表暂不可用' : search ? '没有匹配的数据库' : '没有可显示的数据库'}
                        </div>}
                    </ScrollArea>
                    <footer className={cn('flex min-h-11 shrink-0 items-center gap-3 border-t px-5 py-2 text-xs',
                        footerError ? 'border-red-100 bg-red-50 text-red-700' : 'border-line bg-panel text-muted')}>
                        <div role={footerError ? 'alert' : 'status'} className="max-h-20 min-w-0 flex-1 overflow-auto break-words">
                            {footerError || notice || (info && <span>当前用户 {info.currentUser}</span>)}
                        </div>
                        {!footerError && (unsupportedProxy ? <span className="shrink-0">请升级 Proxy 以支持建库</span>
                            : info && !info.canCreateDatabase && <span className="shrink-0">无创建数据库权限</span>)}
                    </footer>
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
        {deleteTarget !== null && <DeleteDatabaseDialog key={deleteTarget} database={deleteTarget} pending={deleting} writeProtected={writeProtected}
            onCancel={() => { if (!actionPending.current) setDeleteTarget(null); }} onConfirm={() => void remove()} />}
    </Dialog.Root>;
}
