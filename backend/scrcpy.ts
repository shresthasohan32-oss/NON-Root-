import type { ChildProcess } from 'node:child_process';
import type { ScrcpyStatus } from '../shared/types.js';
import { validateDeviceSerial } from './adb.js';
import { recordOperation } from './db.js';
import { emitLog } from './logger.js';
import { resolveToolPath, spawnBinary } from './tools.js';

let activeProcess: ChildProcess | null = null;
let activeSerial: string | null = null;
let startedAt: string | null = null;
let lastError: string | null = null;

export async function getScrcpyStatus(): Promise<ScrcpyStatus> {
  const info = await resolveToolPath('scrcpy');
  return {
    available: info.available,
    resolvedPath: info.resolvedPath,
    version: info.version,
    running: Boolean(activeProcess && activeProcess.exitCode === null),
    serial: activeSerial,
    pid: activeProcess?.pid ?? null,
    startedAt,
    lastError,
  };
}

export async function startScrcpyMirroring(
  serialInput: string,
  options: {
    maxSize?: number;
    maxFps?: number;
    bitRate?: string;
    windowWidth?: number;
    windowHeight?: number;
    alwaysOnTop?: boolean;
    stayAwake?: boolean;
  }
): Promise<ScrcpyStatus> {
  const serial = validateDeviceSerial(serialInput);
  const info = await resolveToolPath('scrcpy');
  if (!info.available || !info.resolvedPath) {
    lastError = info.error || 'Scrcpy executable was not found.';
    emitLog('error', 'Scrcpy', lastError);
    throw new Error(lastError);
  }

  if (activeProcess && activeProcess.exitCode === null) {
    throw new Error('Scrcpy session is already running. Stop the active session first.');
  }

  const args: string[] = ['-s', serial, '--window-title', `KxnLy Mirror — ${serial}`];
  if (options.maxSize && options.maxSize > 0) {
    args.push('--max-size', String(Math.min(4096, Math.max(240, Math.floor(options.maxSize)))));
  }
  if (options.maxFps && options.maxFps > 0) {
    args.push('--max-fps', String(Math.min(240, Math.max(15, Math.floor(options.maxFps)))));
  }
  if (options.bitRate && /^[0-9]+[MK]?$/i.test(options.bitRate)) {
    args.push('--video-bit-rate', options.bitRate);
  }
  if (options.windowWidth && options.windowWidth >= 200) {
    args.push('--window-width', String(Math.floor(options.windowWidth)));
  }
  if (options.windowHeight && options.windowHeight >= 300) {
    args.push('--window-height', String(Math.floor(options.windowHeight)));
  }
  if (options.alwaysOnTop) args.push('--always-on-top');
  if (options.stayAwake) args.push('--stay-awake');

  const startMs = Date.now();
  lastError = null;
  emitLog('command', 'Scrcpy', `scrcpy ${args.join(' ')}`);

  const child = spawnBinary(info.resolvedPath, args);
  activeProcess = child;
  activeSerial = serial;
  startedAt = new Date().toISOString();

  child.stdout?.on('data', (chunk: Buffer) => {
    const msg = chunk.toString().trim();
    if (msg) emitLog('info', 'Scrcpy', msg);
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    const msg = chunk.toString().trim();
    if (msg) {
      lastError = msg;
      emitLog('warning', 'Scrcpy', msg);
    }
  });

  child.on('error', (err) => {
    lastError = err.message || 'Failed to launch Scrcpy executable.';
    emitLog('error', 'Scrcpy', lastError);
    if (activeProcess === child) {
      activeProcess = null;
      activeSerial = null;
      startedAt = null;
    }
  });

  child.on('close', (code) => {
    const dur = Date.now() - startMs;
    emitLog(
      code === 0 ? 'info' : 'warning',
      'Scrcpy',
      `Mirroring session ended (exit code ${code ?? 'unknown'}).`
    );
    recordOperation({
      operationName: 'Scrcpy Screen Mirroring',
      category: 'Screen Mirroring',
      deviceSerial: serial,
      deviceModel: serial,
      status: code === 0 ? 'success' : 'warning',
      errorMessage: code === 0 ? null : lastError,
      durationMs: dur,
    });
    if (activeProcess === child) {
      activeProcess = null;
      activeSerial = null;
      startedAt = null;
    }
  });

  return getScrcpyStatus();
}

export async function stopScrcpyMirroring(): Promise<ScrcpyStatus> {
  if (activeProcess && activeProcess.exitCode === null) {
    try {
      activeProcess.kill();
    } catch {
      // process already exiting
    }
    emitLog('info', 'Scrcpy', 'Termination signal sent to Scrcpy process.');
  }
  activeProcess = null;
  activeSerial = null;
  startedAt = null;
  return getScrcpyStatus();
}
