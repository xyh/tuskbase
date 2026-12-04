import { Dialog } from '@base-ui/react/dialog';
import { Database, Gear, HardDrives, PencilSimple, Plug, Plus, Trash, X } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';

import { loadConnections, proxyRequest, saveConnections } from '@/api/connections';
import { Button, Field, Input, ScrollArea, Select, Tag } from '@/components/base';
import type { ConnectionConfig, DirectConfig } from '@/types/connection';
import { ConnectionPicker } from '@/page/workbench/components/connectionPicker/ConnectionPicker';

const emptyDirect: DirectConfig = { host: 'localhost', port: 5432, database: 'postgres', username: '', password: '', ssl: 'disable' };
const empty = (): ConnectionConfig => ({ id: crypto.randomUUID(), name: '', type: 'direct', direct: { ...emptyDirect } });

export function SettingsDialog({ onChange, activeConnections, onConnect, instanceNames }: {
    onChange: () => void; activeConnections: string[]; onConnect: (id: string) => Promise<void>; instanceNames: Record<string, string>;
}) {
    const [open, setOpen] = useState(false);
    const [connections, setConnections] = useState<ConnectionConfig[]>(loadConnections);
    const [pickerConnection, setPickerConnection] = useState<ConnectionConfig | null>(null);
    const [editing, setEditing] = useState<ConnectionConfig | null>(null);
    const [message, setMessage] = useState('');
    const [testing, setTesting] = useState(false);
    const [instances, setInstances] = useState<{ id: string; name: string }[]>([]);

    useEffect(() => {
        const leave = () => { setOpen(false); setPickerConnection(null); setEditing(null); };
        window.addEventListener('tuskbase:leave-workbench', leave);
        return () => window.removeEventListener('tuskbase:leave-workbench', leave);
    }, []);
    const testVersion = useRef(0);
    function invalidateInstances() {
        testVersion.current++;
        setTesting(false);
        setInstances([]);
        setMessage('');
    }

    function update(items: ConnectionConfig[]) {
        saveConnections(items);
        setConnections(items);
        onChange();
    }
    async function test() {
        if (!editing) return;
        const version = ++testVersion.current;
        setTesting(true);
        setMessage('');
        if (editing.type === 'proxy') setInstances([]);
        try {
            if (editing.type === 'direct') {
                if (!window.tuskbase) throw new Error('数据库直连需要在 Client 中使用');
                await window.tuskbase.database.test(editing.direct);
            } else {
                const info = await proxyRequest<{ protocolVersion: string }>(editing, '/v2/info');
                if (info.protocolVersion.split('.')[0] !== '2') throw new Error('Proxy 协议版本不兼容');
                const result = await proxyRequest<{ instances: { id: string; name: string }[] }>(editing, '/v2/instances/list');
                if (version !== testVersion.current) return;
                if (!result.instances.length) throw new Error('Proxy 没有可访问的实例');
                setInstances(result.instances);
                const instanceId = result.instances.some(item => item.id === editing.instanceId) ? editing.instanceId : '';
                setEditing(previous => previous?.id === editing.id && previous.type === 'proxy' ? { ...previous, instanceId } : previous);
            }
            if (version === testVersion.current) setMessage('连接成功');
        } catch (error) { if (version === testVersion.current) setMessage(error instanceof Error ? error.message : '连接失败'); }
        finally { if (version === testVersion.current) setTesting(false); }
    }
    function save() {
        if (!editing) return;
        if (!editing.name.trim()) { setMessage('请填写连接名称'); return; }
        if (editing.type === 'direct' && (!editing.direct.host || !editing.direct.database || !editing.direct.username || !Number.isInteger(editing.direct.port) || editing.direct.port < 1 || editing.direct.port > 65535)) {
            setMessage('请填写完整的数据库连接信息'); return;
        }
        if (editing.type === 'proxy' && (!editing.url || !editing.token || !editing.instanceId)) { setMessage('请填写 Proxy 信息并选择实例'); return; }
        update(connections.some(item => item.id === editing.id)
            ? connections.map(item => item.id === editing.id ? editing : item)
            : [...connections, editing]);
        setEditing(null);
        setMessage('');
    }
    return (
        <Dialog.Root open={open} onOpenChange={(value) => { setOpen(value); if (value) setConnections(loadConnections()); else { setEditing(null); setMessage(''); } }}>
            <Dialog.Trigger render={<Button appearance="ghost" isIconOnly aria-label="设置"><Gear className="size-6" /></Button>} />
            <Dialog.Portal>
                <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none" />
                <Dialog.Viewport className="fixed inset-0 z-50 flex items-center justify-center p-5">
                    <Dialog.Popup className="flex h-[min(46rem,85vh)] w-full max-w-[68rem] overflow-hidden rounded-lg border border-line bg-white shadow-xl outline-none transition-[opacity,transform] duration-150 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 motion-reduce:transition-none">
                        <aside className="w-48 shrink-0 border-r border-line bg-panel p-4">
                            <Dialog.Title className="mb-5 text-lg font-medium">Settings</Dialog.Title>
                            <div className="flex items-center gap-2 rounded-md bg-gray-200/70 px-3 py-2 text-base"><Database className="size-4" />连接管理</div>
                        </aside>
                        <div className="flex min-w-0 flex-1 flex-col">
                            <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
                                <h2 className="text-lg font-medium">连接管理</h2>
                                <Dialog.Close render={<Button appearance="ghost" isIconOnly aria-label="关闭设置"><X className="size-4" /></Button>} />
                            </div>
                            <ScrollArea className="min-h-0 flex-1" contentClassName="p-5">
                                <div className="mb-4 flex justify-end"><Button tone="accent" appearance="solid" onPress={() => { invalidateInstances(); setEditing(empty()); }}><Plus className="size-4" />新建连接</Button></div>
                                {!connections.length && <p className="py-12 text-center text-sm text-muted">还没有连接，添加一个数据库或 Proxy 连接。</p>}
                                {connections.length > 0 && <div className="divide-y divide-line border-y border-line">{connections.map(item => <div key={item.id} className="group flex items-center gap-3 px-2 py-3">
                                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-gray-100 text-muted">{item.type === 'direct' ? <Database className="size-5" /> : <HardDrives className="size-5" />}</span>
                                    <div className="min-w-0 flex-1"><div aria-label="连接名称" className="flex min-w-0 items-center gap-2 text-base font-medium">
                                        <span className="min-w-0 truncate" title={item.name}>{item.name}</span>
                                        {item.type === 'proxy' && instanceNames[item.id] && <>
                                            <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-gray-400" />
                                            <span className="min-w-0 truncate" title={instanceNames[item.id]}>{instanceNames[item.id]}</span>
                                        </>}
                                    </div><div className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-muted"><Tag className="shrink-0">{item.type === 'direct' ? 'postgresql' : 'proxy'}</Tag><Tag className="min-w-0" title={item.type === 'direct' ? item.direct.host + ':' + item.direct.port : item.url}>{item.type === 'direct' ? item.direct.host + ':' + item.direct.port : item.url}</Tag></div></div>
                                    <Button appearance="ghost" aria-label={'连接 ' + item.name} onPress={() => setPickerConnection(item)}><Plug className="size-4" />连接</Button>
                                    <Button appearance="ghost" aria-label={'编辑 ' + item.name} onPress={() => { invalidateInstances(); setEditing(item); }}><PencilSimple className="size-4" />编辑</Button>
                                    <Button appearance="ghost" aria-label={'删除 ' + item.name} onPress={() => { if (window.confirm('确定删除连接“' + item.name + '”？')) update(connections.filter(c => c.id !== item.id)); }}><Trash className="size-4" />删除</Button>
                                </div>)}</div>}
                            </ScrollArea>
                        </div>
                    </Dialog.Popup>
                </Dialog.Viewport>
            </Dialog.Portal>
            <ConnectionPicker connection={pickerConnection} active={activeConnections} onClose={() => setPickerConnection(null)} onConnect={async id => { await onConnect(id); setOpen(false); }} />
            <Dialog.Root open={Boolean(editing)} onOpenChange={value => { if (!value) { invalidateInstances(); setEditing(null); } }}>
                <Dialog.Portal>
                    <Dialog.Backdrop forceRender className="fixed inset-0 z-[70] bg-black/25 transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none" />
                    <Dialog.Viewport className="fixed inset-0 z-[70] flex items-center justify-center p-5">
                        <Dialog.Popup className="flex max-h-[85vh] w-full max-w-[46rem] flex-col overflow-hidden rounded-lg border border-line bg-white shadow-xl outline-none transition-[opacity,transform] duration-150 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 motion-reduce:transition-none">
                            <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5"><Dialog.Title className="text-lg font-medium">{editing && connections.some(c => c.id === editing.id) ? '编辑连接' : '新建连接'}</Dialog.Title><Dialog.Close render={<Button appearance="ghost" isIconOnly aria-label="关闭连接编辑"><X className="size-4" /></Button>} /></div>
                            <ScrollArea className="min-h-0 flex-1" contentClassName="p-5">{editing && <div className="space-y-4">
                                    <Field label="连接类型"><Select aria-label="连接类型" value={editing.type} options={[{ value: 'direct', label: 'PostgreSQL 直连' }, { value: 'proxy', label: 'Proxy' }]} onValueChange={(value) => { invalidateInstances(); setEditing(value === 'direct' ? { id: editing.id, name: editing.name, type: 'direct', direct: { ...emptyDirect } } : { id: editing.id, name: editing.name, type: 'proxy', url: '', token: '', instanceId: '', database: '' }); setMessage(''); }} /></Field>
                                    <Field label="连接名称"><Input aria-label="连接名称" value={editing.name} onValueChange={name => setEditing({ ...editing, name })} /></Field>
                                    {editing.type === 'direct' ? <>
                                        <div className="grid grid-cols-[1fr_8rem] gap-3"><Field label="主机"><Input aria-label="主机" value={editing.direct.host} onValueChange={host => setEditing({ ...editing, direct: { ...editing.direct, host } })} /></Field><Field label="端口"><Input aria-label="端口" type="number" value={String(editing.direct.port)} onValueChange={port => setEditing({ ...editing, direct: { ...editing.direct, port: Number(port) } })} /></Field></div>
                                        <Field label="初始数据库"><Input aria-label="初始数据库" value={editing.direct.database} onValueChange={database => setEditing({ ...editing, direct: { ...editing.direct, database } })} /></Field>
                                        <Field label="用户名"><Input aria-label="用户名" value={editing.direct.username} onValueChange={username => setEditing({ ...editing, direct: { ...editing.direct, username } })} /></Field>
                                        <Field label="密码"><Input aria-label="密码" type="password" value={editing.direct.password} onValueChange={password => setEditing({ ...editing, direct: { ...editing.direct, password } })} /></Field>
                                        <Field label="SSL"><Select aria-label="SSL" value={editing.direct.ssl} options={[{ value: 'disable', label: '关闭' }, { value: 'require', label: '启用并验证证书' }]} onValueChange={ssl => setEditing({ ...editing, direct: { ...editing.direct, ssl: ssl as DirectConfig['ssl'] } })} /></Field>
                                    </> : <>
                                        <Field label="Proxy 地址"><Input aria-label="Proxy 地址" value={editing.url} onValueChange={url => { invalidateInstances(); setEditing({ ...editing, url, instanceId: '', database: '' }); }} placeholder="https://proxy.example.com" /></Field>
                                        <Field label="Token"><Input aria-label="Token" type="password" placeholder="username:access_token" value={editing.token} onValueChange={token => { invalidateInstances(); setEditing({ ...editing, token, instanceId: '', database: '' }); }} /></Field>
                                        <Field label="实例"><Select aria-label="Proxy 实例" value={editing.instanceId} placeholder="测试连接后选择" disabled={testing || instances.length === 0} options={instances.map(x => ({ value: x.id, label: x.name }))} onValueChange={instanceId => setEditing({ ...editing, instanceId })} /></Field>
                                    </>}
                                    <p className="text-sm text-muted">连接凭据以明文保存在本机。</p>
                                    <div className="flex items-center gap-2 border-t border-line pt-4"><Button onPress={() => void test()} isDisabled={testing}>{testing ? '测试中…' : '测试连接'}</Button><span role="status" className="min-w-0 flex-1 break-all text-sm text-muted">{message}</span><Button appearance="ghost" onPress={() => { invalidateInstances(); setEditing(null); }}>取消</Button><Button tone="accent" appearance="solid" onPress={save}>保存</Button></div>
                                </div>}</ScrollArea>
                        </Dialog.Popup>
                    </Dialog.Viewport>
                </Dialog.Portal>
            </Dialog.Root>
        </Dialog.Root>
    );
}
