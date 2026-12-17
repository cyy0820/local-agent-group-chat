// 预加载脚本：给渲染进程暴露受限的 IPC 接口（contextIsolation 打开）
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),
  send: (text) => ipcRenderer.invoke('chat:send', text),
  cancel: (taskId) => ipcRenderer.invoke('chat:cancel', taskId),
  onEvent: (cb) => ipcRenderer.on('event', (_e, ev) => cb(ev)),
});
