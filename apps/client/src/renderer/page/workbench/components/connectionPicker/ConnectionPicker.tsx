import { Dialog } from '@base-ui/react/dialog';
import { useEffect, useState } from 'react';

import { databaseConnectionId, discoverDatabases } from '@/api/connections';
import { Button, Select } from '@/components/base';
import type { ConnectionConfig } from '@/types/connection';

export function ConnectionPicker({ connection, active, onClose, onConnect }: { connection: ConnectionConfig | null; active: string[]; onClose: () => void; onConnect: (id: string) => Promise<void> }) {
    const [databases, setDatabases] = useState<string[]>([]);
    const [database, setDatabase] = useState('');
    const [message, setMessage] = useState('');
    const [loading, setLoading] = useState(false);
    useEffect(() => {
        if (!connection) return;
        let current = true;
        setDatabases([]); setDatabase(''); setMessage(''); setLoading(true);
        discoverDatabases(connection).then(items => { if (current) setDatabases(items.map(item => item.name)); }).catch(error => { if (current) setMessage(error instanceof Error ? error.message : '获取数据库失败'); }).finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [connection]);
    return <Dialog.Root open={Boolean(connection)} onOpenChange={open => { if (!open) onClose(); }}>
        <Dialog.Portal><Dialog.Backdrop forceRender className="fixed inset-0 z-[70] bg-black/30" /><Dialog.Viewport className="fixed inset-0 z-[70] flex items-center justify-center p-5"><Dialog.Popup className="w-full max-w-md rounded-lg border border-line bg-white p-5 shadow-xl outline-none">
            <Dialog.Title className="text-lg font-medium">连接数据库</Dialog.Title>
            <p className="mt-3 mb-2 text-sm text-muted">{connection?.name}</p>
            <Select aria-label="选择数据库" value={database} placeholder={loading ? '正在获取数据库…' : '选择数据库'} disabled={loading} options={databases.map(name => ({ value: name, label: name, disabled: connection ? active.includes(databaseConnectionId(connection.id, name)) : false }))} onValueChange={setDatabase} />
            {message && <p role="alert" className="mt-3 text-sm text-red-600">{message}</p>}
            <div className="mt-5 flex justify-end gap-2"><Button appearance="ghost" onPress={onClose}>取消</Button><Button tone="accent" appearance="solid" isDisabled={!database || loading} onPress={() => { if (!connection) return; setLoading(true); setMessage(''); void onConnect(databaseConnectionId(connection.id, database)).then(onClose).catch(error => setMessage(error instanceof Error ? error.message : '连接失败')).finally(() => setLoading(false)); }}>连接</Button></div>
        </Dialog.Popup></Dialog.Viewport></Dialog.Portal>
    </Dialog.Root>;
}
