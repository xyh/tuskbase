const { contextBridge, ipcRenderer } = require('electron');

// 仅暴露预定义数据库操作及执行记录、导航通知，不开放通用IPC
contextBridge.exposeInMainWorld('tuskbase', {
    database: {
        test: (config) => ipcRenderer.invoke('database:test', config),
        databases: (config, history) => ipcRenderer.invoke('database:databases', config, { history }),
        tables: (config, history) => ipcRenderer.invoke('database:tables', config, { history }),
        columns: (config, schema, table, history) => ipcRenderer.invoke('database:columns', config, { schema, table, history }),
        query: (config, sql, values, readOnly, history) => ipcRenderer.invoke('database:query', config, { sql, values, readOnly, history }),
    },
    navigation: {
        onSqlHistory: (listener) => {
            const handler = () => listener();
            ipcRenderer.on('navigation:sql-history', handler);
            return () => ipcRenderer.removeListener('navigation:sql-history', handler);
        },
    },
    history: {
        onRecord: (listener) => {
            const handler = (_event, record) => listener(record);
            ipcRenderer.on('sql-history:record', handler);
            return () => ipcRenderer.removeListener('sql-history:record', handler);
        },
    },
});
