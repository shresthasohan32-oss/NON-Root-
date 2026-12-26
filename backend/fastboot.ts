import type { FastbootDeviceSummary } from '../shared/types.js';
import { validateDeviceSerial } from './adb.js';
import { recordOperation } from './db.js';
import { emitLog } from './logger.js';
import { resolveToolPath, runBinary } from './tools.js';

async function requireFastboot(): Promise<string> {
  const info = await resolveToolPath('fastboot');
  if (!info.available || !info.resolvedPath) {
    throw new Error(info.error || 'Fastboot executable is not available on this host.');
  }
  return info.resolvedPath;
}

export async function listFastbootDevices(): Promise<{
  fastbootAvailable: boolean;
  fastbootPath: string | null;
  devices: FastbootDeviceSummary[];
  error: string | null;
}> {
  const info = await resolveToolPath('fastboot');
  if (!info.available || !info.resolvedPath) {
    return {
      fastbootAvailable: false,
      fastbootPath: null,
      devices: [],
      error: info.error,
    };
  }

  const res = await runBinary(info.resolvedPath, ['devices', '-l'], 6000);
  if (res.exitCode !== 0) {
    return {
      fastbootAvailable: true,
      fastbootPath: info.resolvedPath,
      devices: [],
      error: res.stderr || 'Failed to query Fastboot devices.',
    };
  }

  const devices: FastbootDeviceSummary[] = [];
  for (const rawLine of res.stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 2) {
      devices.push({ serial: parts[0], mode: parts[1] });
    }
  }

  return {
    fastbootAvailable: true,
    fastbootPath: info.resolvedPath,
    devices,
    error: null,
  };
}

export async function getFastbootVariables(serialInput: string): Promise<Record<string, string>> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const fb = await requireFastboot();

  emitLog('command', 'Fastboot', `fastboot -s ${serial} getvar all`);
  const res = await runBinary(fb, ['-s', serial, 'getvar', 'all'], 10000);
  const combined = (res.stdout + '\n' + res.stderr).trim();
  const vars: Record<string, string> = {};

  for (const line of combined.split(/\r?\n/)) {
    const match = line.match(/^\(bootloader\)\s*([^:]+):\s*(.*)$/i);
    if (match) {
      vars[match[1].trim()] = match[2].trim();
    }
  }

  recordOperation({
    operationName: 'Fastboot Variable Read',
    category: 'Partition Manager',
    deviceSerial: serial,
    deviceModel: vars.product || 'Fastboot',
    status: res.exitCode === 0 ? 'success' : 'error',
    errorMessage: res.exitCode === 0 ? null : combined,
    durationMs: Date.now() - started,
  });

  return vars;
}

export async function rebootFastbootDevice(
  serialInput: string,
  target: 'system' | 'bootloader' | 'recovery',
  confirmed: boolean
): Promise<{ ok: boolean; output: string }> {
  if (!confirmed) {
    throw new Error('Explicit confirmation required before rebooting Fastboot device.');
  }
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const fb = await requireFastboot();
  const args = target === 'system' ? ['-s', serial, 'reboot'] : ['-s', serial, 'reboot', target];

  emitLog('command', 'Fastboot', `fastboot ${args.join(' ')}`);
  const res = await runBinary(fb, args, 10000);
  const output = (res.stdout || res.stderr).trim() || `Fastboot reboot (${target}) executed.`;
  const ok = res.exitCode === 0;

  emitLog(ok ? 'success' : 'error', 'Fastboot', output);
  recordOperation({
    operationName: `Fastboot Reboot (${target})`,
    category: 'ADB & Fastboot',
    deviceSerial: serial,
    deviceModel: 'Fastboot',
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });
  return { ok, output };
}
