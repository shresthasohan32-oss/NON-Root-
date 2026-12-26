export interface KxnLyDesktopBridge {
  isDesktop: true;
  platform: string;
  windowControls: {
    minimize: () => Promise<void>;
    maximize: () => Promise<boolean>;
    close: () => Promise<void>;
  };
  getPathForFile: (file: File) => string | null;
  pickFile: (options: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    multi?: boolean;
    token?: string | null;
  }) => Promise<Array<{ path: string; name: string; size: number }>>;
  pushLocalFile: (payload: {
    serial: string;
    localPath: string;
    destination: string;
    token?: string | null;
  }) => Promise<{ ok: boolean; remotePath: string; output: string; durationMs: number }>;
  onTransferProgress: (
    callback: (ev: { localPath: string; pct: number; speedText: string }) => void
  ) => () => void;
  onLog: (callback: (entry: unknown) => void) => () => void;
}

declare global {
  interface Window {
    kxnlyDesktop?: KxnLyDesktopBridge;
  }
}

export {};
