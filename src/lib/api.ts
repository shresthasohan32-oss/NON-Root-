import type {
  AdbDeviceSummary,
  ApkMetadata,
  AppSettings,
  AuthSessionState,
  DeviceDetails,
  FastbootDeviceSummary,
  ImageInspectionResult,
  InstalledPackageInfo,
  LogEntry,
  ModuleZipInspection,
  NonRootNetworkInfo,
  NonRootPingResult,
  NonRootTweaksSnapshot,
  OperationRecord,
  PartitionCategory,
  RootDetectionResult,
  ScrcpyStatus,
  ToolsDiagnostics,
} from '../../shared/types';

// Session token held strictly in JS memory (never localStorage or sessionStorage)
let inMemoryToken: string | null = null;

export function setMemoryToken(token: string | null): void {
  inMemoryToken = token;
}

export function getMemoryToken(): string | null {
  return inMemoryToken;
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'KxnLy-Client',
    ...extra,
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: buildHeaders({
      ...(init?.body && !(init.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(init?.headers as Record<string, string> | undefined),
    }),
  });

  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function uploadWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number, speedBps: number) => void
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'KxnLy-Client');
    if (inMemoryToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${inMemoryToken}`);
    }

    const startTime = Date.now();
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        const elapsedSec = Math.max(0.05, (Date.now() - startTime) / 1000);
        const speedBps = ev.loaded / elapsedSec;
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        onProgress(pct, ev.loaded, ev.total, speedBps);
      }
    };

    xhr.onload = () => {
      try {
        const parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(parsed as T);
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Invalid server response (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during file transfer.'));
    xhr.send(formData);
  });
}

export const api = {
  getSession: () => apiJson<AuthSessionState>('/api/auth/session'),
  login: async (username: string, password: string, rememberLogin: boolean) => {
    const res = await apiJson<AuthSessionState>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, rememberLogin }),
    });
    if (res.token) setMemoryToken(res.token);
    return res;
  },
  logout: async () => {
    await apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setMemoryToken(null);
  },
  changePassword: (currentPassword: string, newPassword: string) =>
    apiJson<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  getToolsDiagnostics: () => apiJson<ToolsDiagnostics>('/api/tools/diagnostics'),

  listAdbDevices: () =>
    apiJson<{
      adbAvailable: boolean;
      adbPath: string | null;
      devices: AdbDeviceSummary[];
      error: string | null;
    }>('/api/devices'),

  connectWireless: (host: string, port: number) =>
    apiJson<{ ok: boolean; output: string }>('/api/devices/connect', {
      method: 'POST',
      body: JSON.stringify({ host, port }),
    }),

  disconnectWireless: (target: string) =>
    apiJson<{ ok: boolean; output: string }>('/api/devices/disconnect', {
      method: 'POST',
      body: JSON.stringify({ target }),
    }),

  getDeviceDetails: (serial: string) =>
    apiJson<DeviceDetails>(`/api/devices/${encodeURIComponent(serial)}`),

  detectRoot: (serial: string) =>
    apiJson<RootDetectionResult>(`/api/devices/${encodeURIComponent(serial)}/root`),

  rebootAdb: (serial: string, target: 'system' | 'recovery' | 'bootloader', confirmed: boolean) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/reboot`,
      {
        method: 'POST',
        body: JSON.stringify({ target, confirmed }),
      }
    ),

  runAdbShell: (serial: string, command: string, confirmed: boolean) =>
    apiJson<{ ok: boolean; output: string; exitCode: number; durationMs: number }>(
      `/api/devices/${encodeURIComponent(serial)}/shell`,
      {
        method: 'POST',
        body: JSON.stringify({ command, confirmed }),
      }
    ),

  listFastbootDevices: () =>
    apiJson<{
      fastbootAvailable: boolean;
      fastbootPath: string | null;
      devices: FastbootDeviceSummary[];
      error: string | null;
    }>('/api/fastboot/devices'),

  getFastbootVars: (serial: string) =>
    apiJson<{ vars: Record<string, string> }>(`/api/fastboot/${encodeURIComponent(serial)}/vars`),

  rebootFastboot: (
    serial: string,
    target: 'system' | 'bootloader' | 'recovery',
    confirmed: boolean
  ) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/fastboot/${encodeURIComponent(serial)}/reboot`,
      {
        method: 'POST',
        body: JSON.stringify({ target, confirmed }),
      }
    ),

  pushFile: (
    serial: string,
    file: File,
    destination: string,
    onProgress?: (pct: number, loaded: number, total: number, speedBps: number) => void
  ) => {
    const fd = new FormData();
    fd.append('serial', serial);
    fd.append('destination', destination);
    fd.append('file', file);
    return uploadWithProgress<{
      ok: boolean;
      remotePath: string;
      output: string;
      durationMs: number;
    }>('/api/files/push', fd, onProgress);
  },

  inspectApk: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadWithProgress<ApkMetadata>('/api/apk/inspect', fd);
  },

  installApk: (serial: string, stagedId: string, reinstall = true) =>
    apiJson<{ ok: boolean; output: string; durationMs: number }>('/api/apk/install', {
      method: 'POST',
      body: JSON.stringify({ serial, stagedId, reinstall }),
    }),

  inspectModuleZip: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return uploadWithProgress<ModuleZipInspection>('/api/modules/inspect', fd);
  },

  transferModuleZip: (serial: string, stagedId: string, destination: string) =>
    apiJson<{ ok: boolean; remotePath: string; output: string; durationMs: number }>(
      '/api/modules/transfer',
      {
        method: 'POST',
        body: JSON.stringify({ serial, stagedId, destination }),
      }
    ),

  inspectPartitionImage: (file: File, category: PartitionCategory) => {
    const fd = new FormData();
    fd.append('category', category);
    fd.append('file', file);
    return uploadWithProgress<ImageInspectionResult>('/api/partitions/inspect', fd);
  },

  getScrcpyStatus: () => apiJson<ScrcpyStatus>('/api/scrcpy/status'),

  startScrcpy: (payload: {
    serial: string;
    maxSize?: number;
    maxFps?: number;
    bitRate?: string;
    windowWidth?: number;
    windowHeight?: number;
    alwaysOnTop?: boolean;
    stayAwake?: boolean;
  }) =>
    apiJson<ScrcpyStatus>('/api/scrcpy/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  stopScrcpy: () => apiJson<ScrcpyStatus>('/api/scrcpy/stop', { method: 'POST' }),

  getLogs: () => apiJson<{ logs: LogEntry[] }>('/api/logs'),
  clearLogs: () => apiJson<{ ok: boolean }>('/api/logs/clear', { method: 'POST' }),

  getHistory: () => apiJson<{ history: OperationRecord[] }>('/api/history'),
  clearHistory: () => apiJson<{ ok: boolean }>('/api/history/clear', { method: 'POST' }),

  getSettings: () => apiJson<AppSettings>('/api/settings'),
  saveSettings: (next: Partial<AppSettings>) =>
    apiJson<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(next),
    }),
  clearCache: () =>
    apiJson<{ removedFiles: number; freedBytes: number }>('/api/cache/clear', {
      method: 'POST',
    }),

  // Net & Non-Root Ultimate
  getNonRootNetwork: (serial: string) =>
    apiJson<NonRootNetworkInfo>(`/api/devices/${encodeURIComponent(serial)}/nonroot/network`),

  setPrivateDns: (serial: string, mode: 'off' | 'opportunistic' | 'hostname', hostname?: string) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/dns`,
      {
        method: 'POST',
        body: JSON.stringify({ mode, hostname }),
      }
    ),

  toggleNetworkRadio: (serial: string, radio: 'wifi' | 'data', enabled: boolean) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/radio`,
      {
        method: 'POST',
        body: JSON.stringify({ radio, enabled }),
      }
    ),

  setHttpProxy: (serial: string, proxy: string) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/proxy`,
      {
        method: 'POST',
        body: JSON.stringify({ proxy }),
      }
    ),

  pingFromDevice: (serial: string, host: string, count = 4) =>
    apiJson<NonRootPingResult>(`/api/devices/${encodeURIComponent(serial)}/nonroot/ping`, {
      method: 'POST',
      body: JSON.stringify({ host, count }),
    }),

  getNonRootTweaks: (serial: string) =>
    apiJson<NonRootTweaksSnapshot>(`/api/devices/${encodeURIComponent(serial)}/nonroot/tweaks`),

  setAnimationScales: (serial: string, scale: string) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/animations`,
      {
        method: 'POST',
        body: JSON.stringify({ scale }),
      }
    ),

  applyDisplayTweak: (
    serial: string,
    action: 'set-density' | 'reset-density' | 'reset-size' | 'set-timeout' | 'set-refresh-rate',
    value?: string
  ) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/display`,
      {
        method: 'POST',
        body: JSON.stringify({ action, value }),
      }
    ),

  runNonRootMaintenance: (serial: string, task: 'trim-caches' | 'bg-dexopt') =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/maintenance`,
      {
        method: 'POST',
        body: JSON.stringify({ task }),
      }
    ),

  listPackages: (serial: string, scope: 'user' | 'system' | 'disabled') =>
    apiJson<{ packages: InstalledPackageInfo[] }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/packages?scope=${scope}`
    ),

  managePackage: (
    serial: string,
    packageName: string,
    action: 'force-stop' | 'disable-user' | 'enable'
  ) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/packages/action`,
      {
        method: 'POST',
        body: JSON.stringify({ packageName, action }),
      }
    ),

  grantPermission: (serial: string, packageName: string, permission: string) =>
    apiJson<{ ok: boolean; output: string }>(
      `/api/devices/${encodeURIComponent(serial)}/nonroot/packages/grant`,
      {
        method: 'POST',
        body: JSON.stringify({ packageName, permission }),
      }
    ),
};
