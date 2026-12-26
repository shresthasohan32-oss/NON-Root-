import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('kxnlyDesktop', {
  isDesktop: true,
  platform: process.platform,
  windowControls: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
  },
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file) || null;
    } catch {
      return null;
    }
  },
  pickFile: (options: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    multi?: boolean;
    token?: string | null;
  }) => ipcRenderer.invoke('dialog:pickFile', options),
  pushLocalFile: (payload: {
    serial: string;
    localPath: string;
    destination: string;
    token?: string | null;
  }) => ipcRenderer.invoke('files:pushLocal', payload),
  onTransferProgress: (
    callback: (ev: { localPath: string; pct: number; speedText: string }) => void
  ) => {
    const listener = (
      _event: unknown,
      data: { localPath: string; pct: number; speedText: string }
    ) => callback(data);
    ipcRenderer.on('kxnly:transferProgress', listener);
    return () => ipcRenderer.removeListener('kxnly:transferProgress', listener);
  },
  onLog: (callback: (entry: unknown) => void) => {
    const listener = (_event: unknown, entry: unknown) => callback(entry);
    ipcRenderer.on('kxnly:log', listener);
    return () => ipcRenderer.removeListener('kxnly:log', listener);
  },
});
