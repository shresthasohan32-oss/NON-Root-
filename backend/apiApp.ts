import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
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
} from './adb.js';
import {
  authenticateOperator,
  ensureInitialOperator,
  getPublicSessionBootstrap,
  revokeSessionToken,
  updateOperatorPassword,
  validateSessionToken,
} from './auth.js';
import {
  clearApplicationCache,
  clearOperationHistory,
  getAppSettings,
  getStagingDir,
  listOperationHistory,
  recordOperation,
  saveAppSettings,
} from './db.js';
import {
  getFastbootVariables,
  listFastbootDevices,
  rebootFastbootDevice,
} from './fastboot.js';
import { inspectApkFile, inspectModuleZip, inspectPartitionImage } from './inspectors.js';
import { clearLogs, emitLog, exportLogsAsText, getLogs, subscribeLogs } from './logger.js';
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
} from './nonroot.js';
import { getScrcpyStatus, startScrcpyMirroring, stopScrcpyMirroring } from './scrcpy.js';
import { getToolsDiagnostics } from './tools.js';
import type { PartitionCategory } from '../shared/types.js';

const SESSION_COOKIE = 'kxnly_session';

interface AuthedRequest extends Request {
  operatorUsername?: string;
  sessionToken?: string;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const rawVal = part.slice(idx + 1).trim();
      try {
        out[key] = decodeURIComponent(rawVal);
      } catch {
        out[key] = rawVal;
      }
    }
  }
  return out;
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE]) {
    return cookies[SESSION_COOKIE];
  }
  return null;
}

function verifyMutationOrigin(req: Request): boolean {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return true;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'KxnLy-Client') {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      const allowedHost = Array.isArray(host) ? host[0] : host;
      return parsed.host === allowedHost;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  const validation = validateSessionToken(token);
  if (!validation.valid || !validation.username) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verifyMutationOrigin(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  req.operatorUsername = validation.username;
  req.sessionToken = token ?? undefined;
  next();
}

function setSessionCookie(res: Response, req: Request, token: string, remember: boolean): void {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isSecure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isSecure) {
    parts.push('Secure', 'Partitioned');
  }
  if (remember) {
    parts.push(`Max-Age=${7 * 24 * 60 * 60}`);
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response, req: Request): void {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isSecure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isSecure) {
    parts.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  ensureInitialOperator();

  const stagedRegistry = new Map<string, { filePath: string; originalName: string; size: number }>();

  const upload = multer({
    defParamCharset: 'utf8',
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => {
        cb(null, getStagingDir());
      },
      filename: (_req, file, cb) => {
        const safeName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${crypto.randomUUID()}-${safeName}`);
      },
    }),
    limits: {
      fileSize: 512 * 1024 * 1024,
    },
  });

  // --- Auth Routes ---
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const token = extractToken(req);
    const state = getPublicSessionBootstrap(token);
    res.json(state);
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { username, password, rememberLogin } = req.body as {
      username?: string;
      password?: string;
      rememberLogin?: boolean;
    };
    const result = authenticateOperator(
      String(username ?? ''),
      String(password ?? ''),
      Boolean(rememberLogin)
    );
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    if (rememberLogin) {
      setSessionCookie(res, req, result.token, true);
    } else {
      clearSessionCookie(res, req);
    }
    res.json(result.session);
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractToken(req);
    revokeSessionToken(token);
    clearSessionCookie(res, req);
    emitLog('info', 'Auth', 'Operator session terminated.');
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    const result = updateOperatorPassword(
      req.operatorUsername!,
      String(currentPassword ?? ''),
      String(newPassword ?? '')
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // --- Tools & Diagnostics ---
  app.get('/api/tools/diagnostics', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      res.json(await getToolsDiagnostics());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // --- ADB Device Routes ---
  app.get('/api/devices', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      res.json(await listAdbDevices());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/connect', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { host, port } = req.body as { host?: string; port?: number };
      res.json(await connectWirelessAdb(String(host ?? ''), Number(port ?? 5555)));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/disconnect', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { target } = req.body as { target?: string };
      res.json(await disconnectWirelessAdb(String(target ?? '')));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/devices/:serial', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      res.json(await getDeviceDetails(String(req.params.serial)));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/devices/:serial/root', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      res.json(await detectRootAndModules(String(req.params.serial)));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/reboot', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { target, confirmed } = req.body as {
        target?: 'system' | 'recovery' | 'bootloader';
        confirmed?: boolean;
      };
      res.json(
        await rebootAdbDevice(
          String(req.params.serial),
          target || 'system',
          Boolean(confirmed)
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/shell', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { command, confirmed } = req.body as { command?: string; confirmed?: boolean };
      res.json(
        await executeAdbShellCommand(
          String(req.params.serial),
          String(command ?? ''),
          Boolean(confirmed)
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Net & Non-Root Ultimate Routes ---
  app.get('/api/devices/:serial/nonroot/network', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      res.json(await getNonRootNetworkInfo(String(req.params.serial)));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/dns', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { mode, hostname } = req.body as {
        mode?: 'off' | 'opportunistic' | 'hostname';
        hostname?: string;
      };
      res.json(await setPrivateDns(String(req.params.serial), mode || 'opportunistic', hostname));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/radio', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { radio, enabled } = req.body as { radio?: 'wifi' | 'data'; enabled?: boolean };
      res.json(await toggleNetworkRadio(String(req.params.serial), radio || 'wifi', Boolean(enabled)));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/proxy', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { proxy } = req.body as { proxy?: string };
      res.json(await setHttpProxy(String(req.params.serial), String(proxy ?? '')));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/ping', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { host, count } = req.body as { host?: string; count?: number };
      res.json(await pingHostFromDevice(String(req.params.serial), String(host ?? '1.1.1.1'), count ?? 4));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/devices/:serial/nonroot/tweaks', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      res.json(await getNonRootTweaksSnapshot(String(req.params.serial)));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/animations', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { scale } = req.body as { scale?: string };
      res.json(await applyAnimationScales(String(req.params.serial), String(scale ?? '1')));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/display', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { action, value } = req.body as {
        action?: 'set-density' | 'reset-density' | 'reset-size' | 'set-timeout' | 'set-refresh-rate';
        value?: string;
      };
      res.json(await applyDisplayTweak(String(req.params.serial), action || 'reset-density', value));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/maintenance', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { task } = req.body as { task?: 'trim-caches' | 'bg-dexopt' };
      res.json(await runNonRootMaintenance(String(req.params.serial), task || 'trim-caches'));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/devices/:serial/nonroot/packages', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const rawScope = String(req.query.scope ?? 'user');
      const scope = rawScope === 'system' || rawScope === 'disabled' ? rawScope : 'user';
      res.json({ packages: await listInstalledPackages(String(req.params.serial), scope) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/packages/action', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { packageName, action } = req.body as {
        packageName?: string;
        action?: 'force-stop' | 'disable-user' | 'enable';
      };
      res.json(
        await manageNonRootPackage(
          String(req.params.serial),
          String(packageName ?? ''),
          action || 'force-stop'
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/devices/:serial/nonroot/packages/grant', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { packageName, permission } = req.body as {
        packageName?: string;
        permission?: string;
      };
      res.json(
        await grantNonRootPermission(
          String(req.params.serial),
          String(packageName ?? ''),
          String(permission ?? '')
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Fastboot Routes ---
  app.get('/api/fastboot/devices', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      res.json(await listFastbootDevices());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/fastboot/:serial/vars', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      res.json({ vars: await getFastbootVariables(String(req.params.serial)) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/fastboot/:serial/reboot', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { target, confirmed } = req.body as {
        target?: 'system' | 'bootloader' | 'recovery';
        confirmed?: boolean;
      };
      res.json(
        await rebootFastbootDevice(
          String(req.params.serial),
          target || 'system',
          Boolean(confirmed)
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- File Transfer ---
  app.post(
    '/api/files/push',
    requireAuth,
    upload.single('file'),
    async (req: AuthedRequest, res: Response) => {
      const uploaded = req.file;
      if (!uploaded) {
        res.status(400).json({ error: 'No file provided.' });
        return;
      }
      try {
        const serial = String(req.body.serial ?? '');
        const destination = String(req.body.destination ?? '/sdcard/Download/');
        res.json(
          await pushFileToDevice(serial, uploaded.path, uploaded.originalname, destination)
        );
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      } finally {
        try {
          if (fs.existsSync(uploaded.path)) fs.unlinkSync(uploaded.path);
        } catch {
          // ignore cleanup error
        }
      }
    }
  );

  // --- APK Inspector & Installer ---
  app.post(
    '/api/apk/inspect',
    requireAuth,
    upload.single('file'),
    (req: AuthedRequest, res: Response) => {
      const uploaded = req.file;
      if (!uploaded) {
        res.status(400).json({ error: 'No APK file uploaded.' });
        return;
      }
      try {
        const meta = inspectApkFile(uploaded.path, uploaded.originalname);
        const stagedId = crypto.randomUUID();
        stagedRegistry.set(stagedId, {
          filePath: uploaded.path,
          originalName: uploaded.originalname,
          size: uploaded.size,
        });
        emitLog('info', 'APK', `Inspected ${uploaded.originalname} (${meta.packageName || 'unknown pkg'}).`);
        res.json({ ...meta, stagedId });
      } catch (err) {
        if (fs.existsSync(uploaded.path)) fs.unlinkSync(uploaded.path);
        res.status(400).json({ error: `Failed to parse APK: ${(err as Error).message}` });
      }
    }
  );

  app.post('/api/apk/install', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { serial, stagedId, reinstall } = req.body as {
        serial?: string;
        stagedId?: string;
        reinstall?: boolean;
      };
      const staged = stagedId ? stagedRegistry.get(stagedId) : undefined;
      if (!staged) {
        res.status(404).json({ error: 'Staged APK not found. Please select the APK file again.' });
        return;
      }
      res.json(
        await installApkOnDevice(
          String(serial ?? ''),
          staged.filePath,
          staged.originalName,
          reinstall !== false
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Module ZIP Inspector & Transfer ---
  app.post(
    '/api/modules/inspect',
    requireAuth,
    upload.single('file'),
    (req: AuthedRequest, res: Response) => {
      const uploaded = req.file;
      if (!uploaded) {
        res.status(400).json({ error: 'No ZIP file uploaded.' });
        return;
      }
      try {
        const info = inspectModuleZip(uploaded.path, uploaded.originalname);
        const stagedId = crypto.randomUUID();
        stagedRegistry.set(stagedId, {
          filePath: uploaded.path,
          originalName: uploaded.originalname,
          size: uploaded.size,
        });
        emitLog('info', 'Root', `Inspected module archive ${uploaded.originalname}.`);
        res.json({ ...info, stagedId });
      } catch (err) {
        if (fs.existsSync(uploaded.path)) fs.unlinkSync(uploaded.path);
        res.status(400).json({ error: `Failed to inspect module ZIP: ${(err as Error).message}` });
      }
    }
  );

  app.post('/api/modules/transfer', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { serial, stagedId, destination } = req.body as {
        serial?: string;
        stagedId?: string;
        destination?: string;
      };
      const staged = stagedId ? stagedRegistry.get(stagedId) : undefined;
      if (!staged) {
        res.status(404).json({ error: 'Staged module archive not found.' });
        return;
      }
      res.json(
        await pushFileToDevice(
          String(serial ?? ''),
          staged.filePath,
          staged.originalName,
          destination || '/sdcard/Download/'
        )
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Partition Image Inspector ---
  app.post(
    '/api/partitions/inspect',
    requireAuth,
    upload.single('file'),
    (req: AuthedRequest, res: Response) => {
      const uploaded = req.file;
      if (!uploaded) {
        res.status(400).json({ error: 'No image file uploaded.' });
        return;
      }
      const started = Date.now();
      try {
        const category = (req.body.category || 'boot.img') as PartitionCategory;
        const result = inspectPartitionImage(uploaded.path, category, uploaded.originalname);
        emitLog(
          result.compatible ? 'success' : 'warning',
          'Partition',
          `Inspected ${uploaded.originalname} against ${category}: ${result.detectedFormat}`
        );
        recordOperation({
          operationName: `Verify ${category} (${uploaded.originalname})`,
          category: 'Partition Manager',
          deviceSerial: 'Local Host',
          deviceModel: result.detectedFormat,
          status: result.integrityValid ? 'success' : 'warning',
          errorMessage: result.warnings.length > 0 ? result.warnings[0] : null,
          durationMs: Date.now() - started,
          details: `SHA256=${result.sha256.slice(0, 16)}...`,
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
      } finally {
        if (fs.existsSync(uploaded.path)) fs.unlinkSync(uploaded.path);
      }
    }
  );

  // --- Scrcpy Screen Mirroring ---
  app.get('/api/scrcpy/status', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      res.json(await getScrcpyStatus());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/scrcpy/start', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { serial, maxSize, maxFps, bitRate, windowWidth, windowHeight, alwaysOnTop, stayAwake } =
        req.body as {
          serial?: string;
          maxSize?: number;
          maxFps?: number;
          bitRate?: string;
          windowWidth?: number;
          windowHeight?: number;
          alwaysOnTop?: boolean;
          stayAwake?: boolean;
        };
      res.json(
        await startScrcpyMirroring(String(serial ?? ''), {
          maxSize,
          maxFps,
          bitRate,
          windowWidth,
          windowHeight,
          alwaysOnTop,
          stayAwake,
        })
      );
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/scrcpy/stop', requireAuth, async (_req: AuthedRequest, res: Response) => {
    try {
      res.json(await stopScrcpyMirroring());
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // --- Logs & SSE Stream ---
  app.get('/api/logs', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({ logs: getLogs(400) });
  });

  app.post('/api/logs/clear', requireAuth, (_req: AuthedRequest, res: Response) => {
    clearLogs();
    res.json({ ok: true });
  });

  app.get('/api/logs/export', requireAuth, (_req: AuthedRequest, res: Response) => {
    const txt = exportLogsAsText();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="kxnly-terminal-logs.txt"');
    res.send(txt);
  });

  app.get('/api/logs/stream', requireAuth, (req: AuthedRequest, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const unsubscribe = subscribeLogs((entry) => {
      res.write(`data: ${JSON.stringify(entry)}\n\n`);
    });

    req.on('close', () => {
      unsubscribe();
    });
  });

  // --- History & Settings ---
  app.get('/api/history', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({ history: listOperationHistory(250) });
  });

  app.post('/api/history/clear', requireAuth, (_req: AuthedRequest, res: Response) => {
    clearOperationHistory();
    emitLog('info', 'History', 'Operation history cleared by operator.');
    res.json({ ok: true });
  });

  app.get('/api/history/export', requireAuth, (_req: AuthedRequest, res: Response) => {
    const rows = listOperationHistory(1000);
    const lines = rows.map(
      (r) =>
        `[${r.createdAt}] ${r.operationName} | Category=${r.category} | Device=${r.deviceModel} (${r.deviceSerial}) | Status=${r.status.toUpperCase()} | Duration=${r.durationMs}ms${r.errorMessage ? ` | Error=${r.errorMessage}` : ''}`
    );
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="kxnly-operation-history.txt"');
    res.send(lines.join('\n'));
  });

  app.get('/api/settings', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json(getAppSettings());
  });

  app.put('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const updated = saveAppSettings(req.body || {});
    emitLog('info', 'Settings', 'Application preferences saved to local SQLite.');
    res.json(updated);
  });

  app.post('/api/cache/clear', requireAuth, (_req: AuthedRequest, res: Response) => {
    stagedRegistry.clear();
    const result = clearApplicationCache();
    emitLog(
      'info',
      'Settings',
      `Cleared staging cache (${result.removedFiles} files, ${result.freedBytes} bytes).`
    );
    res.json(result);
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof multer.MulterError
        ? err.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the 512 MB limit.'
          : err.message
        : err instanceof Error
        ? err.message
        : 'Internal server error.';
    const status =
      err instanceof multer.MulterError
        ? 400
        : (err as { status?: number })?.status && (err as { status?: number }).status! < 500
        ? (err as { status: number }).status
        : 500;
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  return app;
}
