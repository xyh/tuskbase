const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('node:path');
const { mkdirSync } = require('node:fs');
const { runDirect } = require('./database/direct.cjs');
const { productName } = require('../../package.json');

// 应用名称和数据目录使用同一命名，开发版与正式版隔离
const applicationName = app.isPackaged ? productName : `${productName} Dev`;
app.setName(applicationName);
const userData = path.join(app.getPath('appData'), applicationName);
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
if (!app.isPackaged) console.log(`[${applicationName}] 开发模式，数据目录：${userData}`);

// 创建窗口，保留 macOS 原生窗口控制按钮
function createWindow() {
    const win = new BrowserWindow({
        width: 1440,
        height: 900,
        title: applicationName,
        titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, '../preload/index.cjs') },
    });

    win.on('page-title-updated', event => event.preventDefault());
    if (process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
    else win.loadFile(path.join(__dirname, '../../dist/index.html'));
}

// 仅注册预先定义的数据库操作
for (const operation of ['test', 'databases', 'tables', 'columns', 'query']) {
    ipcMain.handle(`database:${operation}`, (event, config, args) => runDirect(config, operation, args, record => {
        try { if (!event.sender.isDestroyed()) event.sender.send('sql-history:record', record); }
        catch { /* 窗口退出时不让记录通知影响数据库操作 */ }
    }));
}

// 启动窗口并处理 macOS 重新激活
app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
        { label: '文件', submenu: [{ role: 'close', label: '关闭窗口', accelerator: 'CommandOrControl+Shift+W' }] },
        { role: 'editMenu' },
        {
            label: '查看',
            submenu: [
                { label: 'SQL 执行记录…', click: () => BrowserWindow.getFocusedWindow()?.webContents.send('navigation:sql-history') },
                { type: 'separator' },
                { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' },
                { type: 'separator' },
                { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
                { type: 'separator' }, { role: 'togglefullscreen' },
            ],
        },
        { role: 'windowMenu' },
    ]));
    createWindow();
    app.on('activate', () => {
        if (!BrowserWindow.getAllWindows().length) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
