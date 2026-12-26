import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('kxnlyDesktop', {
  isDesktop: true,
  platform: process.platform,
  windowControls: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
  },
  pickFile: (options: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    multi?: boolean;
  }) => ipcRenderer.invoke('dialog:pickFile', options),
  onLog: (callback: (entry: unknown) => void) => {
    const listener = (_event: unknown, entry: unknown) => callback(entry);
    ipcRenderer.on('kxnly:log', listener);
    return () => ipcRenderer.removeListener('kxnly:log', listener);
  },
});
