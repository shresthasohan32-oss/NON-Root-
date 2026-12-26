import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { BinaryToolInfo, ToolsDiagnostics } from '../shared/types.js';
import { getAppSettings } from './db.js';

const execFileAsync = promisify(execFile);

function findWindowsWinGetBinary(binaryName: string, folderHint: string): string[] {
  const results: string[] = [];
  const localAppData = process.env.LOCALAPPDATA || '';
  if (!localAppData) return results;

  const pkgRoot = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
  if (!fs.existsSync(pkgRoot)) return results;

  try {
    for (const pkgDir of fs.readdirSync(pkgRoot)) {
      if (!pkgDir.toLowerCase().includes(folderHint.toLowerCase())) continue;
      const fullPkg = path.join(pkgRoot, pkgDir);
      const direct = path.join(fullPkg, binaryName);
      if (fs.existsSync(direct)) results.push(direct);
      try {
        for (const sub of fs.readdirSync(fullPkg)) {
          const nested = path.join(fullPkg, sub, binaryName);
          if (fs.existsSync(nested)) results.push(nested);
        }
      } catch {
        // ignore unreadable nested dir
      }
    }
  } catch {
    // ignore unreadable WinGet root
  }
  return results;
}

function getCandidatePaths(tool: 'adb' | 'fastboot' | 'scrcpy', configuredPath: string): string[] {
  const isWin = process.platform === 'win32';
  const ext = isWin ? '.exe' : '';
  const binaryName = `${tool}${ext}`;
  const candidates: string[] = [];

  if (configuredPath && configuredPath.trim().length > 0) {
    candidates.push(configuredPath.trim());
  }

  // Packaged Electron extraResources path (Windows/macOS/Linux production builds)
  const electronResources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (electronResources) {
    candidates.push(path.join(electronResources, 'platform-tools', binaryName));
    candidates.push(path.join(electronResources, 'scrcpy', binaryName));
  }

  // Executable-adjacent resources folder (portable EXE fallback)
  const execDir = path.dirname(process.execPath);
  candidates.push(path.join(execDir, 'resources', 'platform-tools', binaryName));
  candidates.push(path.join(execDir, 'resources', 'scrcpy', binaryName));
  candidates.push(path.join(execDir, 'platform-tools', binaryName));
  candidates.push(path.join(execDir, 'scrcpy', binaryName));

  // Bundled vendor folder relative to workspace/dev root
  candidates.push(path.join(process.cwd(), 'resources', 'platform-tools', binaryName));
  candidates.push(path.join(process.cwd(), 'resources', 'scrcpy', binaryName));

  if (isWin) {
    const localAppData = process.env.LOCALAPPDATA || '';
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const userProfile = os.homedir();
    candidates.push(
      `C:\\platform-tools\\${binaryName}`,
      `C:\\adb\\${binaryName}`,
      `C:\\scrcpy\\${binaryName}`,
      path.join(programFiles, 'platform-tools', binaryName),
      path.join(programFiles, 'scrcpy', binaryName),
      path.join(programFilesX86, 'Android', 'android-sdk', 'platform-tools', binaryName),
      path.join(localAppData, 'Android', 'Sdk', 'platform-tools', binaryName),
      path.join(userProfile, 'scoop', 'shims', binaryName),
      path.join(userProfile, 'AppData', 'Local', 'Microsoft', 'WinGet', 'Links', binaryName),
      ...findWindowsWinGetBinary(
        binaryName,
        tool === 'scrcpy' ? 'Genymobile.scrcpy' : 'Google.PlatformTools'
      )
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
  return Array.from(new Set(candidates));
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
    error: `${tool} executable was not found in bundled resources, system PATH, or configured path.`,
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

  const releaseLower = os.release().toLowerCase();
  const isCloudSandbox = process.platform === 'linux' && releaseLower.includes('gvisor');

  const driverNotes = isCloudSandbox
    ? [
        'This browser preview is running inside an isolated cloud Linux container (gVisor) without USB hardware access.',
        'Phones plugged into your Windows PC cannot be detected by this cloud preview, and adb / fastboot / scrcpy are not installed in the sandbox.',
        'To detect phones and use every feature for real, build and run the Windows x64 desktop app (which bundles adb.exe, fastboot.exe, and scrcpy.exe automatically).',
      ]
    : process.platform === 'win32'
    ? [
        'Bundled Platform Tools (adb.exe, fastboot.exe) and Scrcpy are checked automatically inside the app resources folder.',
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
    isCloudSandbox,
    adb,
    fastboot,
    scrcpy,
    driverNotes,
  };
}
