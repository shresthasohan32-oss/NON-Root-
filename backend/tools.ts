import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { BinaryToolInfo, ToolsDiagnostics } from '../shared/types.js';
import { getAppSettings } from './db.js';

const execFileAsync = promisify(execFile);

function getCandidatePaths(tool: 'adb' | 'fastboot' | 'scrcpy', configuredPath: string): string[] {
  const isWin = process.platform === 'win32';
  const ext = isWin ? '.exe' : '';
  const binaryName = `${tool}${ext}`;
  const candidates: string[] = [];

  if (configuredPath && configuredPath.trim().length > 0) {
    candidates.push(configuredPath.trim());
  }

  // Also check bundled vendor folder relative to app root
  candidates.push(path.join(process.cwd(), 'resources', 'platform-tools', binaryName));
  candidates.push(path.join(process.cwd(), 'resources', 'scrcpy', binaryName));

  if (isWin) {
    const localAppData = process.env.LOCALAPPDATA || '';
    const userProfile = os.homedir();
    candidates.push(
      `C:\\platform-tools\\${binaryName}`,
      `C:\\adb\\${binaryName}`,
      `C:\\scrcpy\\${binaryName}`,
      path.join(localAppData, 'Android', 'Sdk', 'platform-tools', binaryName),
      path.join(userProfile, 'scoop', 'shims', binaryName),
      path.join(userProfile, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', binaryName)
    );
  } else {
    candidates.push(
      `/usr/bin/${binaryName}`,
      `/usr/local/bin/${binaryName}`,
      `/opt/homebrew/bin/${binaryName}`,
      path.join(os.homedir(), 'Android', 'Sdk', 'platform-tools', binaryName)
    );
  }

  // Fallback to PATH name
  candidates.push(binaryName);
  return candidates;
}

export async function runBinary(
  binaryPath: string,
  args: string[],
  timeoutMs = 15000
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(binaryPath, args, {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });
    return {
      stdout: stdout?.toString() ?? '',
      stderr: stderr?.toString() ?? '',
      exitCode: 0,
    };
  } catch (err: unknown) {
    const error = err as {
      stdout?: Buffer | string;
      stderr?: Buffer | string;
      code?: number | string;
      message?: string;
    };
    return {
      stdout: error.stdout?.toString() ?? '',
      stderr: error.stderr?.toString() || error.message || 'Execution failed',
      exitCode: typeof error.code === 'number' ? error.code : 1,
    };
  }
}

export function spawnBinary(binaryPath: string, args: string[]) {
  return spawn(binaryPath, args, {
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function probeTool(
  tool: 'adb' | 'fastboot' | 'scrcpy',
  configuredPath: string
): Promise<BinaryToolInfo> {
  const candidates = getCandidatePaths(tool, configuredPath);
  const versionFlag = tool === 'adb' ? 'version' : '--version';

  for (const candidate of candidates) {
    const isBareName = !candidate.includes('/') && !candidate.includes('\\');
    if (!isBareName && !fs.existsSync(candidate)) {
      continue;
    }

    const res = await runBinary(candidate, [versionFlag], 4000);
    if (res.exitCode === 0) {
      const firstLine = (res.stdout || res.stderr).split(/\r?\n/).find((l) => l.trim().length > 0) || 'Detected';
      return {
        name: tool,
        configuredPath,
        resolvedPath: candidate,
        available: true,
        version: firstLine.trim(),
        error: null,
      };
    }
  }

  return {
    name: tool,
    configuredPath,
    resolvedPath: null,
    available: false,
    version: null,
    error: `${tool} executable was not found in system PATH or configured path.`,
  };
}

export async function resolveToolPath(tool: 'adb' | 'fastboot' | 'scrcpy'): Promise<BinaryToolInfo> {
  const settings = getAppSettings();
  const configured =
    tool === 'adb'
      ? settings.adbPath
      : tool === 'fastboot'
      ? settings.fastbootPath
      : settings.scrcpyPath;
  return probeTool(tool, configured);
}

export async function getToolsDiagnostics(): Promise<ToolsDiagnostics> {
  const settings = getAppSettings();
  const [adb, fastboot, scrcpy] = await Promise.all([
    probeTool('adb', settings.adbPath),
    probeTool('fastboot', settings.fastbootPath),
    probeTool('scrcpy', settings.scrcpyPath),
  ]);

  const driverNotes =
    process.platform === 'win32'
      ? [
          'Ensure Google USB Driver or OEM USB Driver (Samsung, Xiaomi, Qualcomm, MediaTek) is installed in Windows Device Manager.',
          'Enable Developer Options -> USB Debugging on the Android handset and accept the RSA host key prompt.',
          'Fastboot mode requires the Android Bootloader Interface driver on Windows 10/11.',
        ]
      : [
          'On Linux hosts, ensure udev rules (51-android.rules) grant access to USB vendor IDs or connect over ADB TCP/IP.',
          'Install android-tools / android-sdk-platform-tools and scrcpy packages on the workstation or configure custom binary paths in Settings.',
          'USB Debugging authorization must be confirmed on the Android device screen.',
        ];

  return {
    platform: `${os.platform()} (${os.release()})`,
    arch: os.arch(),
    adb,
    fastboot,
    scrcpy,
    driverNotes,
  };
}
