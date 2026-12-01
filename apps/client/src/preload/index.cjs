const { contextBridge, ipcRenderer } = require('electron');

// 仅暴露数据库连接测试、元数据读取和 SQL 执行，不开放通用 IPC
contextBridge.exposeInMainWorld('tuskbase', {
    database: {
        test: (config) => ipcRenderer.invoke('database:test', config),
        databases: (config) => ipcRenderer.invoke('database:databases', config),
        tables: (config) => ipcRenderer.invoke('database:tables', config),
        columns: (config, schema, table) => ipcRenderer.invoke('database:columns', config, { schema, table }),
        query: (config, sql, values, readOnly) => ipcRenderer.invoke('database:query', config, { sql, values, readOnly }),
    },
});
