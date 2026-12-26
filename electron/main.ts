import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import express from 'express';
import {
  connectWirelessAdb,
  detectRootAndModules,
  disconnectWirelessAdb,
  executeAdbShellCommand,
  getDeviceDetails,
  installApkOnDevice,
  listAdbDevices,
  pushFileToDevice,
  rebootAdbDevice,
} from '../backend/adb.js';
import { createApiApp } from '../backend/apiApp.js';
import {
  authenticateOperator,
  ensureInitialOperator,
  getPublicSessionBootstrap,
  revokeSessionToken,
  updateOperatorPassword,
  validateSessionToken,
} from '../backend/auth.js';
import {
  clearApplicationCache,
  clearOperationHistory,
  configureDataRoot,
  getAppSettings,
  listOperationHistory,
  saveAppSettings,
} from '../backend/db.js';
import {
  getFastbootVariables,
  listFastbootDevices,
  rebootFastbootDevice,
} from '../backend/fastboot.js';
import { inspectApkFile, inspectModuleZip, inspectPartitionImage } from '../backend/inspectors.js';
import { clearLogs, emitLog, exportLogsAsText, getLogs, subscribeLogs } from '../backend/logger.js';
import {
  applyAnimationScales,
  applyDisplayTweak,
  getNonRootNetworkInfo,
  getNonRootTweaksSnapshot,
  grantNonRootPermission,
  listInstalledPackages,
  manageNonRootPackage,
  pingHostFromDevice,
  runNonRootMaintenance,
  setHttpProxy,
  setPrivateDns,
  toggleNetworkRadio,
} from '../backend/nonroot.js';
import { getScrcpyStatus, startScrcpyMirroring, stopScrcpyMirroring } from '../backend/scrcpy.js';
import { getToolsDiagnostics } from '../backend/tools.js';
import type { AppSettings, PartitionCategory } from '../shared/types.js';

let mainWindow: BrowserWindow | null = null;
let embeddedServer: Server | null = null;
let activeDesktopSessionToken: string | null = null;

function requireDesktopAuth(token?: string | null): string {
  const validation = validateSessionToken(token || activeDesktopSessionToken);
  if (!validation.valid || !validation.username) {
    throw new Error('Authentication required.');
  }
  return validation.username;
}

async function startEmbeddedLoopbackServer(distDir: string): Promise<string> {
  const apiApp = createApiApp();
  apiApp.use(express.static(distDir));
  apiApp.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API endpoint not found.' });
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });

  return new Promise((resolve, reject) => {
    const server = apiApp.listen(0, '127.0.0.1', () => {
      server.requestTimeout = 0;
      embeddedServer = server;
      const addr = server.address() as AddressInfo | null;
      if (!addr) {
        reject(new Error('Failed to bind embedded loopback server.'));
        return;
      }
      resolve(`http://127.0.0.1:${addr.port}`);
    });
    server.on('error', reject);
  });
}

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    frame: false,
    backgroundColor: '#07050f',
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  if (!app.isPackaged) {
    const devUrl = process.env.KXNLY_DEV_URL || 'http://localhost:3000';
    await mainWindow.loadURL(devUrl);
  } else {
    const distDir = path.join(app.getAppPath(), 'dist');
    const localUrl = await startEmbeddedLoopbackServer(distDir);
    emitLog('info', 'Desktop', `Embedded API & UI server bound on ${localUrl}`);
    await mainWindow.loadURL(localUrl);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  configureDataRoot(path.join(app.getPath('userData'), 'kxnly-data'));
  ensureInitialOperator();
  emitLog('info', 'Desktop', 'KxnLy Tool Ultimate Windows x64 shell started.');

  subscribeLogs((entry) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('kxnly:log', entry);
    }
  });

  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('before-quit', () => {
  if (embeddedServer) {
    embeddedServer.close();
    embeddedServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Window Controls
ipcMain.handle('window:minimize', () => mainWindow?.minimize());
ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
  return mainWindow.isMaximized();
});
ipcMain.handle('window:close', () => mainWindow?.close());

// Authentication
ipcMain.handle('auth:session', () => getPublicSessionBootstrap(activeDesktopSessionToken));
ipcMain.handle(
  'auth:login',
  (_e: IpcMainInvokeEvent, payload: { username: string; password: string; rememberLogin: boolean }) => {
    const res = authenticateOperator(
      payload.username,
      payload.password,
      Boolean(payload.rememberLogin)
    );
    if (res.ok) {
      activeDesktopSessionToken = res.token;
    }
    return res;
  }
);
ipcMain.handle('auth:logout', () => {
  revokeSessionToken(activeDesktopSessionToken);
  activeDesktopSessionToken = null;
  return { ok: true };
});
ipcMain.handle(
  'auth:changePassword',
  (_e: IpcMainInvokeEvent, payload: { currentPassword: string; newPassword: string }) => {
    const username = requireDesktopAuth();
    return updateOperatorPassword(username, payload.currentPassword, payload.newPassword);
  }
);

// Native File Picker (Desktop)
ipcMain.handle(
  'dialog:pickFile',
  async (
    _e: IpcMainInvokeEvent,
    options: {
      title?: string;
      filters?: Array<{ name: string; extensions: string[] }>;
      multi?: boolean;
      token?: string | null;
    }
  ) => {
    requireDesktopAuth(options.token);
    if (!mainWindow) return [];
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options.title || 'Select File',
      filters: options.filters,
      properties: options.multi ? ['openFile', 'multiSelections'] : ['openFile'],
    });
    if (result.canceled) return [];
    return result.filePaths.map((p: string) => ({
      path: p,
      name: path.basename(p),
      size: fs.statSync(p).size,
    }));
  }
);

// Device & Tool Handlers
ipcMain.handle('tools:diagnostics', async () => {
  requireDesktopAuth();
  return getToolsDiagnostics();
});
ipcMain.handle('adb:devices', async () => {
  requireDesktopAuth();
  return listAdbDevices();
});
ipcMain.handle('adb:connect', async (_e: IpcMainInvokeEvent, host: string, port: number) => {
  requireDesktopAuth();
  return connectWirelessAdb(host, port);
});
ipcMain.handle('adb:disconnect', async (_e: IpcMainInvokeEvent, target: string) => {
  requireDesktopAuth();
  return disconnectWirelessAdb(target);
});
ipcMain.handle('adb:details', async (_e: IpcMainInvokeEvent, serial: string) => {
  requireDesktopAuth();
  return getDeviceDetails(serial);
});
ipcMain.handle('adb:root', async (_e: IpcMainInvokeEvent, serial: string) => {
  requireDesktopAuth();
  return detectRootAndModules(serial);
});
ipcMain.handle(
  'adb:reboot',
  async (
    _e: IpcMainInvokeEvent,
    serial: string,
    target: 'system' | 'recovery' | 'bootloader',
    confirmed: boolean
  ) => {
    requireDesktopAuth();
    return rebootAdbDevice(serial, target, confirmed);
  }
);
ipcMain.handle(
  'adb:shell',
  async (_e: IpcMainInvokeEvent, serial: string, command: string, confirmed: boolean) => {
    requireDesktopAuth();
    return executeAdbShellCommand(serial, command, confirmed);
  }
);

// Net & Non-Root Ultimate
ipcMain.handle('nonroot:network', async (_e: IpcMainInvokeEvent, serial: string) => {
  requireDesktopAuth();
  return getNonRootNetworkInfo(serial);
});
ipcMain.handle(
  'nonroot:dns',
  async (
    _e: IpcMainInvokeEvent,
    serial: string,
    mode: 'off' | 'opportunistic' | 'hostname',
    hostname?: string
  ) => {
    requireDesktopAuth();
    return setPrivateDns(serial, mode, hostname);
  }
);
ipcMain.handle(
  'nonroot:radio',
  async (_e: IpcMainInvokeEvent, serial: string, radio: 'wifi' | 'data', enabled: boolean) => {
    requireDesktopAuth();
    return toggleNetworkRadio(serial, radio, enabled);
  }
);
ipcMain.handle('nonroot:proxy', async (_e: IpcMainInvokeEvent, serial: string, proxy: string) => {
  requireDesktopAuth();
  return setHttpProxy(serial, proxy);
});
ipcMain.handle(
  'nonroot:ping',
  async (_e: IpcMainInvokeEvent, serial: string, host: string, count: number) => {
    requireDesktopAuth();
    return pingHostFromDevice(serial, host, count);
  }
);
ipcMain.handle('nonroot:tweaks', async (_e: IpcMainInvokeEvent, serial: string) => {
  requireDesktopAuth();
  return getNonRootTweaksSnapshot(serial);
});
ipcMain.handle(
  'nonroot:animations',
  async (_e: IpcMainInvokeEvent, serial: string, scale: string) => {
    requireDesktopAuth();
    return applyAnimationScales(serial, scale);
  }
);
ipcMain.handle(
  'nonroot:display',
  async (
    _e: IpcMainInvokeEvent,
    serial: string,
    action: 'set-density' | 'reset-density' | 'reset-size' | 'set-timeout' | 'set-refresh-rate',
    value?: string
  ) => {
    requireDesktopAuth();
    return applyDisplayTweak(serial, action, value);
  }
);
ipcMain.handle(
  'nonroot:maintenance',
  async (_e: IpcMainInvokeEvent, serial: string, task: 'trim-caches' | 'bg-dexopt') => {
    requireDesktopAuth();
    return runNonRootMaintenance(serial, task);
  }
);
ipcMain.handle(
  'nonroot:packages',
  async (_e: IpcMainInvokeEvent, serial: string, scope: 'user' | 'system' | 'disabled') => {
    requireDesktopAuth();
    return listInstalledPackages(serial, scope);
  }
);
ipcMain.handle(
  'nonroot:packageAction',
  async (
    _e: IpcMainInvokeEvent,
    serial: string,
    packageName: string,
    action: 'force-stop' | 'disable-user' | 'enable'
  ) => {
    requireDesktopAuth();
    return manageNonRootPackage(serial, packageName, action);
  }
);
ipcMain.handle(
  'nonroot:grantPermission',
  async (_e: IpcMainInvokeEvent, serial: string, packageName: string, permission: string) => {
    requireDesktopAuth();
    return grantNonRootPermission(serial, packageName, permission);
  }
);

ipcMain.handle('fastboot:devices', async () => {
  requireDesktopAuth();
  return listFastbootDevices();
});
ipcMain.handle('fastboot:vars', async (_e: IpcMainInvokeEvent, serial: string) => {
  requireDesktopAuth();
  return getFastbootVariables(serial);
});
ipcMain.handle(
  'fastboot:reboot',
  async (
    _e: IpcMainInvokeEvent,
    serial: string,
    target: 'system' | 'bootloader' | 'recovery',
    confirmed: boolean
  ) => {
    requireDesktopAuth();
    return rebootFastbootDevice(serial, target, confirmed);
  }
);

ipcMain.handle('scrcpy:status', async () => {
  requireDesktopAuth();
  return getScrcpyStatus();
});
ipcMain.handle(
  'scrcpy:start',
  async (_e: IpcMainInvokeEvent, serial: string, options: Record<string, unknown>) => {
    requireDesktopAuth();
    return startScrcpyMirroring(serial, options);
  }
);
ipcMain.handle('scrcpy:stop', async () => {
  requireDesktopAuth();
  return stopScrcpyMirroring();
});

ipcMain.handle(
  'files:pushLocal',
  async (
    _e: IpcMainInvokeEvent,
    payload: { serial: string; localPath: string; destination: string; token?: string | null }
  ) => {
    requireDesktopAuth(payload.token);
    return pushFileToDevice(
      payload.serial,
      payload.localPath,
      path.basename(payload.localPath),
      payload.destination,
      (pct, speedText) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('kxnly:transferProgress', {
            localPath: payload.localPath,
            pct,
            speedText,
          });
        }
      },
      false
    );
  }
);

ipcMain.handle('apk:inspectLocal', (_e: IpcMainInvokeEvent, localPath: string) => {
  requireDesktopAuth();
  return inspectApkFile(localPath);
});
ipcMain.handle(
  'apk:installLocal',
  async (_e: IpcMainInvokeEvent, serial: string, localPath: string, reinstall: boolean) => {
    requireDesktopAuth();
    return installApkOnDevice(serial, localPath, path.basename(localPath), reinstall, false);
  }
);

ipcMain.handle('modules:inspectLocal', (_e: IpcMainInvokeEvent, localPath: string) => {
  requireDesktopAuth();
  return inspectModuleZip(localPath);
});

ipcMain.handle(
  'partitions:inspectLocal',
  (_e: IpcMainInvokeEvent, localPath: string, category: PartitionCategory) => {
    requireDesktopAuth();
    return inspectPartitionImage(localPath, category);
  }
);

ipcMain.handle('logs:list', () => {
  requireDesktopAuth();
  return getLogs(400);
});
ipcMain.handle('logs:clear', () => {
  requireDesktopAuth();
  clearLogs();
  return { ok: true };
});
ipcMain.handle('logs:export', () => {
  requireDesktopAuth();
  return exportLogsAsText();
});

ipcMain.handle('history:list', () => {
  requireDesktopAuth();
  return listOperationHistory(250);
});
ipcMain.handle('history:clear', () => {
  requireDesktopAuth();
  clearOperationHistory();
  return { ok: true };
});

ipcMain.handle('settings:get', () => {
  requireDesktopAuth();
  return getAppSettings();
});
ipcMain.handle('settings:save', (_e: IpcMainInvokeEvent, next: Partial<AppSettings>) => {
  requireDesktopAuth();
  const saved = saveAppSettings(next);
  if (app.isPackaged) {
    app.setLoginItemSettings({ openAtLogin: Boolean(saved.launchOnStartup) });
  }
  return saved;
});
ipcMain.handle('cache:clear', () => {
  requireDesktopAuth();
  return clearApplicationCache();
});
