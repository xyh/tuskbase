import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { productName } = JSON.parse(fs.readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default {
    packagerConfig: {
        name: productName,
        executableName: productName,
        appBundleId: 'com.tuskbase.client',
        appCategoryType: 'public.app-category.productivity',
        asar: true,
        icon: path.resolve('resources/tuskbase.icns'),
        ignore: [
            /^\/(?:config|out|scripts)(?:\/|$)/,
            /^\/src\/renderer(?:\/|$)/,
            /^\/(?:eslint\.config\.js|tsconfig\.json|vite\.config\.ts|forge\.config\.mjs)$/,
        ],
    },
    makers: [{
        name: '@electron-forge/maker-dmg',
        platforms: ['darwin'],
        config: {
            format: 'ULFO',
            contents(options) {
                const arch = path.basename(path.dirname(options.appPath)).match(/-(arm64|x64)$/)?.[1];
                if (!arch) throw new Error('无法确定安装包架构');
                const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
                const helpFile = path.join(os.tmpdir(), `tuskbase-dmg-help-${version}-${arch}.txt`);
                fs.writeFileSync(helpFile, `${productName} 应用打不开时\n\n本安装包尚未经过 Apple 签名和公证。请先确认安装包来自可信来源。\n\n如果 macOS 提示“无法验证开发者”，请在系统设置 → 隐私与安全性中找到相关提示，选择“仍要打开”。\n\n如果提示“已损坏，无法打开”，请先退出当前磁盘映像，然后打开终端，执行：\n\nxattr -d com.apple.quarantine ~/Downloads/tuskbase-${version}-${arch}.dmg\n\n然后重新打开 DMG，将 ${productName} 拖到 Applications 文件夹。\n`);
                return [
                    { x: 448, y: 344, type: 'link', path: '/Applications' },
                    { x: 192, y: 344, type: 'file', path: options.appPath },
                    { x: 320, y: 160, type: 'file', path: helpFile, name: '应用打不开看这里.txt' },
                ];
            },
        },
    }],
};
