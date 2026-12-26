import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AppSettings, LogEntry, LogLevel, OperationRecord } from '../shared/types.js';

let dbInstance: DatabaseSync | null = null;
let dataRootDir = path.resolve(process.cwd(), 'data');

export function configureDataRoot(customRoot: string): void {
  dataRootDir = path.resolve(customRoot);
}

export function getDataRoot(): string {
  fs.mkdirSync(dataRootDir, { recursive: true });
  return dataRootDir;
}

export function getStagingDir(): string {
  const dir = path.join(getDataRoot(), 'staging');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'obsidian-violet',
  accentColor: 'cyan-violet',
  animationsEnabled: true,
  adbPath: '',
  fastbootPath: '',
  scrcpyPath: '',
  launchOnStartup: false,
  requireAuthOnStartup: true,
  rememberLogin: true,
  defaultTransferDest: '/sdcard/Download/',
  scrcpyMaxSize: 1280,
  scrcpyMaxFps: 60,
  scrcpyBitRate: '8M',
  scrcpyWindowWidth: 420,
  scrcpyWindowHeight: 860,
};

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const root = getDataRoot();
  const dbPath = path.join(root, 'kxnly.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operator',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      remember INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS operation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operation_name TEXT NOT NULL,
      category TEXT NOT NULL,
      device_serial TEXT NOT NULL,
      device_model TEXT NOT NULL,
      status TEXT NOT NULL,
      error_message TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS terminal_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level TEXT NOT NULL,
      source TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const upsertDefault = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    upsertDefault.run(k, JSON.stringify(v));
  }

  dbInstance = db;
  return db;
}

export function getAppSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const result: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (row.key in DEFAULT_SETTINGS) {
      try {
        result[row.key] = JSON.parse(row.value);
      } catch {
        // fallback to default
      }
    }
  }
  return result as unknown as AppSettings;
}

export function saveAppSettings(partial: Partial<AppSettings>): AppSettings {
  const db = getDb();
  const current = getAppSettings();
  const next: AppSettings = {
    theme:
      partial.theme && ['obsidian-violet', 'midnight-indigo', 'carbon-slate'].includes(partial.theme)
        ? partial.theme
        : current.theme,
    accentColor:
      partial.accentColor && ['cyan-violet', 'neon-pink', 'emerald-cyan'].includes(partial.accentColor)
        ? partial.accentColor
        : current.accentColor,
    animationsEnabled:
      typeof partial.animationsEnabled === 'boolean'
        ? partial.animationsEnabled
        : current.animationsEnabled,
    adbPath: typeof partial.adbPath === 'string' ? partial.adbPath.trim() : current.adbPath,
    fastbootPath:
      typeof partial.fastbootPath === 'string' ? partial.fastbootPath.trim() : current.fastbootPath,
    scrcpyPath:
      typeof partial.scrcpyPath === 'string' ? partial.scrcpyPath.trim() : current.scrcpyPath,
    launchOnStartup:
      typeof partial.launchOnStartup === 'boolean'
        ? partial.launchOnStartup
        : current.launchOnStartup,
    requireAuthOnStartup:
      typeof partial.requireAuthOnStartup === 'boolean'
        ? partial.requireAuthOnStartup
        : current.requireAuthOnStartup,
    rememberLogin:
      typeof partial.rememberLogin === 'boolean' ? partial.rememberLogin : current.rememberLogin,
    defaultTransferDest:
      typeof partial.defaultTransferDest === 'string' && partial.defaultTransferDest.startsWith('/')
        ? partial.defaultTransferDest.trim()
        : current.defaultTransferDest,
    scrcpyMaxSize:
      typeof partial.scrcpyMaxSize === 'number' && partial.scrcpyMaxSize >= 0 && partial.scrcpyMaxSize <= 4096
        ? Math.floor(partial.scrcpyMaxSize)
        : current.scrcpyMaxSize,
    scrcpyMaxFps:
      typeof partial.scrcpyMaxFps === 'number' && partial.scrcpyMaxFps >= 15 && partial.scrcpyMaxFps <= 240
        ? Math.floor(partial.scrcpyMaxFps)
        : current.scrcpyMaxFps,
    scrcpyBitRate:
      typeof partial.scrcpyBitRate === 'string' && /^[0-9]+[MK]?$/i.test(partial.scrcpyBitRate.trim())
        ? partial.scrcpyBitRate.trim()
        : current.scrcpyBitRate,
    scrcpyWindowWidth:
      typeof partial.scrcpyWindowWidth === 'number' && partial.scrcpyWindowWidth >= 200 && partial.scrcpyWindowWidth <= 2560
        ? Math.floor(partial.scrcpyWindowWidth)
        : current.scrcpyWindowWidth,
    scrcpyWindowHeight:
      typeof partial.scrcpyWindowHeight === 'number' && partial.scrcpyWindowHeight >= 300 && partial.scrcpyWindowHeight <= 2560
        ? Math.floor(partial.scrcpyWindowHeight)
        : current.scrcpyWindowHeight,
  };

  const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(next)) {
    stmt.run(k, JSON.stringify(v));
  }
  return next;
}

export function getMetaSetting(key: string): string | null {
  const db = getDb();
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setMetaSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
}

export function insertLog(level: LogLevel, source: string, message: string): LogEntry {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const info = db
    .prepare('INSERT INTO terminal_logs (level, source, message, created_at) VALUES (?, ?, ?, ?)')
    .run(level, source, message, createdAt);
  return {
    id: Number(info.lastInsertRowid),
    level,
    source,
    message,
    createdAt,
  };
}

export function listLogs(limit = 400): LogEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, level, source, message, created_at FROM terminal_logs ORDER BY id DESC LIMIT ?'
    )
    .all(limit) as Array<{
    id: number;
    level: LogLevel;
    source: string;
    message: string;
    created_at: string;
  }>;
  return rows.reverse().map((r) => ({
    id: r.id,
    level: r.level,
    source: r.source,
    message: r.message,
    createdAt: r.created_at,
  }));
}

export function deleteAllLogs(): void {
  const db = getDb();
  db.prepare('DELETE FROM terminal_logs').run();
}

export function recordOperation(input: {
  operationName: string;
  category: string;
  deviceSerial?: string | null;
  deviceModel?: string | null;
  status: 'success' | 'error' | 'warning' | 'cancelled';
  errorMessage?: string | null;
  durationMs: number;
  details?: string | null;
}): OperationRecord {
  const db = getDb();
  const createdAt = new Date().toISOString();
  const serial = input.deviceSerial || 'No Device';
  const model = input.deviceModel || 'Host';
  const err = input.errorMessage || null;
  const details = input.details || null;
  const info = db
    .prepare(
      `INSERT INTO operation_history
        (operation_name, category, device_serial, device_model, status, error_message, duration_ms, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.operationName,
      input.category,
      serial,
      model,
      input.status,
      err,
      Math.max(0, Math.round(input.durationMs)),
      details,
      createdAt
    );

  return {
    id: Number(info.lastInsertRowid),
    operationName: input.operationName,
    category: input.category,
    deviceSerial: serial,
    deviceModel: model,
    status: input.status,
    errorMessage: err,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    details,
    createdAt,
  };
}

export function listOperationHistory(limit = 250): OperationRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, operation_name, category, device_serial, device_model, status, error_message, duration_ms, details, created_at
       FROM operation_history ORDER BY id DESC LIMIT ?`
    )
    .all(limit) as Array<{
    id: number;
    operation_name: string;
    category: string;
    device_serial: string;
    device_model: string;
    status: 'success' | 'error' | 'warning' | 'cancelled';
    error_message: string | null;
    duration_ms: number;
    details: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    operationName: r.operation_name,
    category: r.category,
    deviceSerial: r.device_serial,
    deviceModel: r.device_model,
    status: r.status,
    errorMessage: r.error_message,
    durationMs: r.duration_ms,
    details: r.details,
    createdAt: r.created_at,
  }));
}

export function clearOperationHistory(): void {
  const db = getDb();
  db.prepare('DELETE FROM operation_history').run();
}

export function clearApplicationCache(): { removedFiles: number; freedBytes: number } {
  const staging = getStagingDir();
  let removedFiles = 0;
  let freedBytes = 0;

  if (fs.existsSync(staging)) {
    for (const entry of fs.readdirSync(staging)) {
      const full = path.join(staging, entry);
      try {
        const st = fs.statSync(full);
        if (st.isFile()) {
          freedBytes += st.size;
          fs.unlinkSync(full);
          removedFiles += 1;
        }
      } catch {
        // ignore busy file
      }
    }
  }
  return { removedFiles, freedBytes };
}
