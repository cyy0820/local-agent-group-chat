// 主进程入口：创建群聊窗口、系统托盘、应用生命周期
const { app, BrowserWindow, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const ipc = require('./ipc');

const appDir = path.resolve(__dirname, '../..');
const smoke = process.argv.includes('--smoke');
let win = null;
let tray = null;
let isQuitting = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 960, minHeight: 600,
    title: 'Agent 群聊', backgroundColor: '#1b1d23',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.on('close', (e) => {
    if (!isQuitting && !smoke) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; });
}

function createTray() {
  const iconPath = path.join(appDir, 'avatars/hermes.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon.isEmpty() ? icon : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('Agent 群聊');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示窗口', click: () => { if (win) { win.show(); win.focus(); } } },
    { type: 'separator' },
    { label: '退出', click: () => { isQuitting = true; app.quit(); } },
  ]));
  tray.on('double-click', () => { if (win) win.show(); });
}

app.whenReady().then(() => {
  let config;
  try {
    config = JSON.parse(fs.readFileSync(path.join(appDir, 'config.json'), 'utf8'));
  } catch (e) {
    config = JSON.parse(fs.readFileSync(path.join(appDir, 'config.example.json'), 'utf8'));
  }
  ipc.register({ appDir, getWindow: () => win, config });
  createWindow();
  createTray();

  if (smoke) {
    win.webContents.on('console-message', (...args) => {
      console.log('SMOKE_CONSOLE ' + JSON.stringify(args.slice(1).map((a) => (typeof a === 'object' ? a.message || a : a))));
    });
    win.webContents.once('did-finish-load', async () => {
      try {
        const res = await win.webContents.executeJavaScript('window.__smoke()', true);
        console.log('SMOKE_RESULT ' + JSON.stringify(res));
      } catch (e) {
        console.log('SMOKE_FAIL ' + ((e && e.stack) || e));
      }
      isQuitting = true;
      app.exit(0);
    });
  }
});

app.on('before-quit', () => { isQuitting = true; });
app.on('window-all-closed', () => { if (isQuitting) app.quit(); });
