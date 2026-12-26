import fs from 'node:fs';
import path from 'node:path';
import type {
  AdbDeviceSummary,
  DeviceDetails,
  DeviceStorageInfo,
  RootDetectionResult,
  RootModuleInfo,
} from '../shared/types.js';
import { getStagingDir, recordOperation } from './db.js';
import { emitLog } from './logger.js';
import { resolveToolPath, runBinary, spawnBinary } from './tools.js';

export function validateDeviceSerial(serial: string): string {
  const cleaned = serial.trim();
  if (!cleaned || !/^[a-zA-Z0-9._:-]{2,128}$/.test(cleaned)) {
    throw new Error('Invalid device serial format.');
  }
  return cleaned;
}

export function validateRemoteDestination(dest: string): string {
  const cleaned = dest.trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  if (!cleaned || cleaned.includes('\0') || cleaned.includes('..')) {
    throw new Error('Invalid destination path.');
  }
  const allowed =
    cleaned.startsWith('/sdcard/') ||
    cleaned === '/sdcard' ||
    cleaned.startsWith('/storage/emulated/0/') ||
    cleaned === '/storage/emulated/0' ||
    cleaned.startsWith('/data/local/tmp/');
  if (!allowed) {
    throw new Error('Destination must be inside /sdcard/, /storage/emulated/0/, or /data/local/tmp/.');
  }
  if (/[;&|$`><'"]/.test(cleaned)) {
    throw new Error('Destination path contains disallowed characters.');
  }
  return cleaned;
}

export function ensureStagingFile(filePath: string): string {
  const staging = getStagingDir();
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(staging + path.sep) || !fs.existsSync(resolved)) {
    throw new Error('Staged file not found or outside staging boundary.');
  }
  return resolved;
}

function ensureLocalFile(filePath: string): string {
  if (!filePath || filePath.includes('\0')) {
    throw new Error('Invalid local file path.');
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error('Selected local file does not exist.');
  }
  return resolved;
}

async function requireAdb(): Promise<string> {
  const info = await resolveToolPath('adb');
  if (!info.available || !info.resolvedPath) {
    throw new Error(info.error || 'ADB executable is not available on this host.');
  }
  return info.resolvedPath;
}

export async function listAdbDevices(): Promise<{
  adbAvailable: boolean;
  adbPath: string | null;
  devices: AdbDeviceSummary[];
  error: string | null;
}> {
  const info = await resolveToolPath('adb');
  if (!info.available || !info.resolvedPath) {
    return {
      adbAvailable: false,
      adbPath: null,
      devices: [],
      error: info.error,
    };
  }

  const res = await runBinary(info.resolvedPath, ['devices', '-l'], 8000);
  if (res.exitCode !== 0) {
    return {
      adbAvailable: true,
      adbPath: info.resolvedPath,
      devices: [],
      error: res.stderr || 'Failed to query ADB devices.',
    };
  }

  const devices: AdbDeviceSummary[] = [];
  for (const rawLine of res.stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('List of devices')) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;

    const serial = parts[0];
    const state = parts[1];
    let product: string | null = null;
    let model: string | null = null;
    let device: string | null = null;
    let transportId: string | null = null;

    for (const token of parts.slice(2)) {
      if (token.startsWith('product:')) product = token.slice(8);
      else if (token.startsWith('model:')) model = token.slice(6).replace(/_/g, ' ');
      else if (token.startsWith('device:')) device = token.slice(7);
      else if (token.startsWith('transport_id:')) transportId = token.slice(13);
    }

    const connectionType = serial.includes(':') ? 'tcpip' : 'usb';
    devices.push({
      serial,
      state,
      product,
      model,
      device,
      transportId,
      connectionType,
    });
  }

  return {
    adbAvailable: true,
    adbPath: info.resolvedPath,
    devices,
    error: null,
  };
}

export async function connectWirelessAdb(host: string, port: number): Promise<{
  ok: boolean;
  output: string;
}> {
  const started = Date.now();
  const cleanHost = host.trim();
  if (!/^[a-zA-Z0-9.-]{1,128}$/.test(cleanHost)) {
    throw new Error('Invalid host or IP address.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Port must be between 1 and 65535.');
  }

  const adb = await requireAdb();
  const target = `${cleanHost}:${port}`;
  emitLog('command', 'ADB', `adb connect ${target}`);
  const res = await runBinary(adb, ['connect', target], 10000);
  const output = (res.stdout || res.stderr).trim();
  const ok = res.exitCode === 0 && /connected to/i.test(output);

  emitLog(ok ? 'success' : 'error', 'ADB', output || 'No response from adb connect.');
  recordOperation({
    operationName: `ADB Wireless Connect (${target})`,
    category: 'ADB',
    deviceSerial: target,
    deviceModel: 'TCP/IP',
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });

  return { ok, output };
}

export async function disconnectWirelessAdb(target: string): Promise<{ ok: boolean; output: string }> {
  const clean = validateDeviceSerial(target);
  const adb = await requireAdb();
  emitLog('command', 'ADB', `adb disconnect ${clean}`);
  const res = await runBinary(adb, ['disconnect', clean], 6000);
  const output = (res.stdout || res.stderr).trim();
  const ok = res.exitCode === 0;
  emitLog(ok ? 'info' : 'error', 'ADB', output || 'Disconnected.');
  return { ok, output };
}

export async function getDeviceDetails(serialInput: string): Promise<DeviceDetails> {
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  const [propsRes, batteryRes, dfRes] = await Promise.all([
    runBinary(adb, ['-s', serial, 'shell', 'getprop'], 8000),
    runBinary(adb, ['-s', serial, 'shell', 'dumpsys', 'battery'], 6000),
    runBinary(adb, ['-s', serial, 'shell', 'df', '-h', '/data'], 6000),
  ]);

  if (propsRes.exitCode !== 0 && propsRes.stderr.includes('not found')) {
    throw new Error(`Device ${serial} is no longer connected.`);
  }

  const properties: Record<string, string> = {};
  for (const line of propsRes.stdout.split(/\r?\n/)) {
    const match = line.match(/^\[([^\]]+)\]:\s*\[(.*)\]$/);
    if (match) {
      properties[match[1]] = match[2];
    }
  }

  let batteryLevel: number | null = null;
  let batteryStatus = 'Unavailable';
  let batteryTempC: number | null = null;
  if (batteryRes.exitCode === 0) {
    const lvl = batteryRes.stdout.match(/level:\s*(\d+)/i);
    if (lvl) batteryLevel = Number(lvl[1]);
    const st = batteryRes.stdout.match(/status:\s*(\d+)/i);
    if (st) {
      const map: Record<string, string> = {
        '1': 'Unknown',
        '2': 'Charging',
        '3': 'Discharging',
        '4': 'Not Charging',
        '5': 'Full',
      };
      batteryStatus = map[st[1]] || `Code ${st[1]}`;
    }
    const temp = batteryRes.stdout.match(/temperature:\s*(\d+)/i);
    if (temp) batteryTempC = Number(temp[1]) / 10;
  }

  let storage: DeviceStorageInfo | null = null;
  if (dfRes.exitCode === 0) {
    const lines = dfRes.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const dataLine = lines.find((l) => !l.startsWith('Filesystem'));
    if (dataLine) {
      const cols = dataLine.split(/\s+/);
      if (cols.length >= 6) {
        storage = {
          filesystem: cols[0],
          size: cols[1],
          used: cols[2],
          available: cols[3],
          usePercent: cols[4],
          mountedOn: cols[5],
        };
      }
    }
  }

  const flashLocked = properties['ro.boot.flash.locked'];
  const verifiedState = properties['ro.boot.verifiedbootstate'] || 'Unavailable';
  let bootloaderStatus = 'Unavailable';
  if (flashLocked === '1') bootloaderStatus = 'Locked';
  else if (flashLocked === '0') bootloaderStatus = 'Unlocked';
  else if (verifiedState !== 'Unavailable') bootloaderStatus = `Verified Boot: ${verifiedState}`;

  const model = properties['ro.product.model'] || properties['ro.product.vendor.model'] || 'Android Device';
  const manufacturer = properties['ro.product.manufacturer'] || 'Unknown';
  const brand = properties['ro.product.brand'] || manufacturer;

  return {
    serial,
    name: properties['ro.product.marketname'] || `${brand} ${model}`.trim(),
    brand,
    manufacturer,
    model,
    codename: properties['ro.product.device'] || 'Unavailable',
    androidVersion: properties['ro.build.version.release'] || 'Unavailable',
    sdkLevel: properties['ro.build.version.sdk'] || 'Unavailable',
    securityPatch: properties['ro.build.version.security_patch'] || 'Unavailable',
    buildNumber: properties['ro.build.display.id'] || properties['ro.build.id'] || 'Unavailable',
    fingerprint: properties['ro.build.fingerprint'] || 'Unavailable',
    abiList: properties['ro.product.cpu.abilist'] || properties['ro.product.cpu.abi'] || 'Unavailable',
    hardware: properties['ro.hardware'] || properties['ro.board.platform'] || 'Unavailable',
    batteryLevel,
    batteryStatus,
    batteryTempC,
    usbConnected: !serial.includes(':'),
    adbStatus: 'Connected',
    fastbootStatus: 'Not in Fastboot',
    bootloaderStatus,
    verifiedBootState: verifiedState,
    activeSlot: properties['ro.boot.slot_suffix'] || 'Non-A/B',
    storage,
    properties,
    retrievedAt: new Date().toISOString(),
  };
}

export async function detectRootAndModules(serialInput: string): Promise<RootDetectionResult> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  emitLog('info', 'Root', `Inspecting root frameworks on ${serial}...`);

  const [whichSu, magiskV, ksudV, apdV, modList] = await Promise.all([
    runBinary(adb, ['-s', serial, 'shell', 'which', 'su'], 5000),
    runBinary(adb, ['-s', serial, 'shell', 'magisk', '-v'], 5000),
    runBinary(adb, ['-s', serial, 'shell', '/data/adb/ksud', '-V'], 5000),
    runBinary(adb, ['-s', serial, 'shell', '/data/adb/apd', '-V'], 5000),
    runBinary(adb, ['-s', serial, 'shell', "su -c 'ls /data/adb/modules'"], 5000),
  ]);

  const suPath = whichSu.exitCode === 0 && whichSu.stdout.trim() ? whichSu.stdout.trim() : null;
  const magiskVersion =
    magiskV.exitCode === 0 && magiskV.stdout.trim() ? magiskV.stdout.trim() : null;
  const kernelsuVersion =
    ksudV.exitCode === 0 && ksudV.stdout.trim() && !/not found|denied/i.test(ksudV.stdout)
      ? ksudV.stdout.trim()
      : null;
  const apatchVersion =
    apdV.exitCode === 0 && apdV.stdout.trim() && !/not found|denied/i.test(apdV.stdout)
      ? apdV.stdout.trim()
      : null;

  const modules: RootModuleInfo[] = [];
  const notes: string[] = [];

  if (modList.exitCode === 0 && modList.stdout.trim() && !/denied|not found/i.test(modList.stdout)) {
    const dirs = modList.stdout
      .split(/\r?\n/)
      .map((d) => d.trim())
      .filter((d) => d.length > 0 && /^[a-zA-Z0-9._-]+$/.test(d));

    for (const dir of dirs.slice(0, 32)) {
      const [propRes, disableRes] = await Promise.all([
        runBinary(adb, ['-s', serial, 'shell', `su -c 'cat /data/adb/modules/${dir}/module.prop'`], 4000),
        runBinary(adb, ['-s', serial, 'shell', `su -c 'test -f /data/adb/modules/${dir}/disable && echo 1 || echo 0'`], 4000),
      ]);
      const kv: Record<string, string> = {};
      for (const line of propRes.stdout.split(/\r?\n/)) {
        const idx = line.indexOf('=');
        if (idx > 0) kv[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
      modules.push({
        id: kv.id || dir,
        name: kv.name || dir,
        version: kv.version || 'Unknown',
        versionCode: kv.versionCode || '',
        author: kv.author || 'Unknown',
        description: kv.description || '',
        enabled: disableRes.stdout.trim() !== '1',
      });
    }
  } else {
    notes.push(
      'Module directory /data/adb/modules is protected and requires granted root shell permission on the device.'
    );
  }

  const rootAccess: RootDetectionResult['rootAccess'] =
    suPath || magiskVersion || kernelsuVersion || apatchVersion
      ? 'detected'
      : /denied/i.test(modList.stderr + modList.stdout)
      ? 'restricted'
      : 'not_detected';

  recordOperation({
    operationName: 'Root & Module Detection',
    category: 'Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: 'success',
    durationMs: Date.now() - started,
    details: `Root=${rootAccess}, Modules=${modules.length}`,
  });

  emitLog(
    'info',
    'Root',
    `Root check complete on ${serial}: ${rootAccess} (${modules.length} modules read).`
  );

  return {
    serial,
    checkedAt: new Date().toISOString(),
    rootAccess,
    suPath,
    magiskVersion,
    kernelsuVersion,
    apatchVersion,
    modules,
    notes,
  };
}

export async function pushFileToDevice(
  serialInput: string,
  stagedPath: string,
  originalFileName: string,
  remoteDestDir: string,
  onProgress?: (pct: number, speedText: string) => void,
  enforceStaging = true
): Promise<{ ok: boolean; remotePath: string; output: string; durationMs: number }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const localFile = enforceStaging ? ensureStagingFile(stagedPath) : ensureLocalFile(stagedPath);
  const destDir = validateRemoteDestination(remoteDestDir);
  const safeBaseName = path.basename(originalFileName).replace(/[;&|$`><\0]/g, '_');
  const remoteTarget = destDir.endsWith('/') ? `${destDir}${safeBaseName}` : `${destDir}/${safeBaseName}`;

  const adb = await requireAdb();
  const standardDirs = new Set([
    '/sdcard',
    '/sdcard/',
    '/sdcard/Download',
    '/sdcard/Download/',
    '/sdcard/Documents',
    '/sdcard/Documents/',
    '/storage/emulated/0',
    '/storage/emulated/0/',
    '/storage/emulated/0/Download',
    '/storage/emulated/0/Download/',
    '/data/local/tmp',
    '/data/local/tmp/',
  ]);
  // Ensure nested custom destination directories exist on the device before pushing
  if (!standardDirs.has(destDir)) {
    await runBinary(adb, ['-s', serial, 'shell', `mkdir -p '${destDir}'`], 6000);
  }

  const runPushAttempt = (disableCompression: boolean) =>
    new Promise<{ ok: boolean; output: string; unknownFlag: boolean }>((resolve) => {
      let settled = false;
      const pushArgs = disableCompression
        ? ['-s', serial, 'push', '-Z', localFile, remoteTarget]
        : ['-s', serial, 'push', localFile, remoteTarget];
      emitLog('command', 'Transfer', `adb ${pushArgs.slice(0, 4).join(' ')} "${safeBaseName}" "${remoteTarget}"`);
      const child = spawnBinary(adb, pushArgs);
      let combined = '';

      const finishAttempt = (ok: boolean, output: string, unknownFlag: boolean) => {
        if (settled) return;
        settled = true;
        resolve({ ok, output, unknownFlag });
      };

      const handleChunk = (chunk: Buffer) => {
        const text = chunk.toString();
        combined += text;
        const pctMatch = text.match(/(\d{1,3})%/);
        const speedMatch = text.match(/(\d+(?:\.\d+)?\s*[KMG]?B\/s)/i);
        if (pctMatch && onProgress) {
          onProgress(Math.min(100, Number(pctMatch[1])), speedMatch ? speedMatch[1] : '');
        }
      };

      child.stdout.on('data', handleChunk);
      child.stderr.on('data', handleChunk);
      child.on('error', (err) => {
        finishAttempt(false, err.message || 'Failed to launch adb push.', false);
      });

      child.on('close', (code) => {
        const output = combined.trim() || (code === 0 ? 'Transfer completed.' : 'Transfer failed.');
        const unknownFlag = disableCompression && /unknown option|invalid option/i.test(output);
        const hasAdbError =
          /\b(adb:\s*error:|failed to copy|unknown option|no devices\/emulators found|device unauthorized|device offline|read-only file system|permission denied)\b/i.test(
            output
          );
        const pushedZero = /\b0\s+files?\s+pushed\b/i.test(output);
        const ok = code === 0 && !hasAdbError && !pushedZero;
        finishAttempt(ok, output, unknownFlag);
      });
    });

  // Use -Z (no compression) by default so large ZIP/APK/IMG files stream at full USB speed
  let result = await runPushAttempt(true);
  if (result.unknownFlag) {
    result = await runPushAttempt(false);
  }

  const durationMs = Date.now() - started;
  emitLog(
    result.ok ? 'success' : 'error',
    'Transfer',
    `${safeBaseName} -> ${remoteTarget}: ${result.output}`
  );
  recordOperation({
    operationName: `Push ${safeBaseName}`,
    category: 'File Transfer',
    deviceSerial: serial,
    deviceModel: serial,
    status: result.ok ? 'success' : 'error',
    errorMessage: result.ok ? null : result.output,
    durationMs,
    details: remoteTarget,
  });
  return { ok: result.ok, remotePath: remoteTarget, output: result.output, durationMs };
}

export async function installApkOnDevice(
  serialInput: string,
  stagedPath: string,
  originalFileName: string,
  reinstall = true,
  enforceStaging = true
): Promise<{ ok: boolean; output: string; durationMs: number }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const localApk = enforceStaging ? ensureStagingFile(stagedPath) : ensureLocalFile(stagedPath);
  const adb = await requireAdb();

  const args = ['-s', serial, 'install'];
  if (reinstall) args.push('-r');
  args.push(localApk);

  emitLog('command', 'APK', `adb -s ${serial} install ${reinstall ? '-r ' : ''}${originalFileName}`);
  const res = await runBinary(adb, args, 90000);
  const durationMs = Date.now() - started;
  const output = (res.stdout + '\n' + res.stderr).trim();
  const ok = res.exitCode === 0 && /\bSuccess\b/i.test(output);

  emitLog(ok ? 'success' : 'error', 'APK', `Install ${originalFileName}: ${output}`);
  recordOperation({
    operationName: `Install APK (${originalFileName})`,
    category: 'APK Installer',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs,
    details: output,
  });

  return { ok, output, durationMs };
}

export async function rebootAdbDevice(
  serialInput: string,
  target: 'system' | 'recovery' | 'bootloader',
  confirmed: boolean
): Promise<{ ok: boolean; output: string }> {
  if (!confirmed) {
    throw new Error('Explicit user confirmation is required before rebooting the device.');
  }
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  const args = target === 'system' ? ['-s', serial, 'reboot'] : ['-s', serial, 'reboot', target];
  emitLog('command', 'ADB', `adb ${args.join(' ')}`);
  const res = await runBinary(adb, args, 10000);
  const output = (res.stdout || res.stderr).trim() || `Reboot command (${target}) dispatched.`;
  const ok = res.exitCode === 0;

  emitLog(ok ? 'success' : 'error', 'ADB', output);
  recordOperation({
    operationName: `Reboot to ${target}`,
    category: 'ADB & Fastboot',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });
  return { ok, output };
}

export async function executeAdbShellCommand(
  serialInput: string,
  rawCommand: string,
  confirmed: boolean
): Promise<{ ok: boolean; output: string; exitCode: number; durationMs: number }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    throw new Error('Command cannot be empty.');
  }
  if (/[;&|`$<>()\n\r]/.test(trimmed)) {
    throw new Error('Shell chaining, pipes, and redirection operators are disabled for safety.');
  }

  const dangerousPatterns = /\b(rm|mkfs|dd|format|wipe|flash|fastboot|reboot|pm\s+uninstall)\b/i;
  if (dangerousPatterns.test(trimmed) && !confirmed) {
    throw new Error('Potentially state-changing shell command requires explicit confirmation.');
  }

  const tokens = trimmed.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((t) => t.replace(/^"|"$/g, '')) || [];
  if (tokens.length === 0) {
    throw new Error('No executable command tokens provided.');
  }

  const adb = await requireAdb();
  emitLog('command', 'Shell', `adb -s ${serial} shell ${tokens.join(' ')}`);
  const res = await runBinary(adb, ['-s', serial, 'shell', ...tokens], 15000);
  const durationMs = Date.now() - started;
  const output = (res.stdout || res.stderr).trim();
  const ok = res.exitCode === 0;

  emitLog(ok ? 'info' : 'error', 'Shell', output || `(exit code ${res.exitCode})`);
  recordOperation({
    operationName: `ADB Shell: ${tokens[0]}`,
    category: 'ADB & Fastboot',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs,
    details: trimmed,
  });

  return { ok, output, exitCode: res.exitCode, durationMs };
}
