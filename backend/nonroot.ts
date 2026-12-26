import type {
  InstalledPackageInfo,
  NonRootNetworkInfo,
  NonRootPingResult,
  NonRootTweaksSnapshot,
} from '../shared/types.js';
import { validateDeviceSerial } from './adb.js';
import { recordOperation } from './db.js';
import { emitLog } from './logger.js';
import { resolveToolPath, runBinary } from './tools.js';

const PACKAGE_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const HOSTNAME_RE = /^[a-zA-Z0-9.-]{1,128}$/;

export const ALLOWED_NON_ROOT_PERMISSIONS = [
  'android.permission.WRITE_SECURE_SETTINGS',
  'android.permission.DUMP',
  'android.permission.READ_LOGS',
  'android.permission.PACKAGE_USAGE_STATS',
] as const;

export type AllowedNonRootPermission = (typeof ALLOWED_NON_ROOT_PERMISSIONS)[number];

async function requireAdb(): Promise<string> {
  const info = await resolveToolPath('adb');
  if (!info.available || !info.resolvedPath) {
    throw new Error(info.error || 'ADB executable is not available on this host.');
  }
  return info.resolvedPath;
}

function validatePackageName(pkg: string): string {
  const clean = pkg.trim();
  if (!PACKAGE_NAME_RE.test(clean) || clean.length > 160) {
    throw new Error('Invalid Android package name format.');
  }
  return clean;
}

function validateHost(host: string): string {
  const clean = host.trim();
  if (!HOSTNAME_RE.test(clean)) {
    throw new Error('Invalid hostname or IP address.');
  }
  return clean;
}

function cleanSettingValue(raw: string): string {
  const v = raw.trim();
  if (!v || v === 'null' || v === 'undefined') return '';
  return v;
}

function hasAndroidCommandFailure(stdout: string, stderr: string): boolean {
  return /\b(SecurityException|Permission Denial|Exception occurred|Failure\s*\[|Error:|not found|Unknown package|Cannot find)\b/i.test(
    `${stdout}\n${stderr}`
  );
}

export async function getNonRootNetworkInfo(serialInput: string): Promise<NonRootNetworkInfo> {
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  const [wifiOnRes, dataOnRes, airplaneRes, dnsModeRes, dnsHostRes, proxyRes, ipRes, wifiDumpRes] =
    await Promise.all([
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'wifi_on'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'mobile_data'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'airplane_mode_on'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'private_dns_mode'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'private_dns_specifier'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'http_proxy'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'ip', '-4', 'addr', 'show'], 6000),
      runBinary(adb, ['-s', serial, 'shell', 'dumpsys', 'wifi'], 6000),
    ]);

  const interfaces: Array<{ name: string; ipv4: string }> = [];
  if (ipRes.exitCode === 0) {
    let currentIface = '';
    for (const rawLine of ipRes.stdout.split(/\r?\n/)) {
      const ifaceMatch = rawLine.match(/^\d+:\s+([^:@]+)[@:]/);
      if (ifaceMatch) {
        currentIface = ifaceMatch[1].trim();
      }
      const inetMatch = rawLine.match(/inet\s+([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+\/\d+)/);
      if (inetMatch && currentIface && currentIface !== 'lo') {
        interfaces.push({ name: currentIface, ipv4: inetMatch[1] });
      }
    }
  }

  let wifiSsid: string | null = null;
  let linkSpeedMbps: string | null = null;
  if (wifiDumpRes.exitCode === 0) {
    const ssidMatch = wifiDumpRes.stdout.match(/mWifiInfo\s+SSID:\s*"?([^",\n]+)"?/);
    if (ssidMatch && ssidMatch[1] && ssidMatch[1] !== '<unknown ssid>') {
      wifiSsid = ssidMatch[1].trim();
    }
    const speedMatch = wifiDumpRes.stdout.match(/Link speed:\s*(\d+\s*Mbps)/i);
    if (speedMatch) linkSpeedMbps = speedMatch[1];
  }

  const rawDnsMode = cleanSettingValue(dnsModeRes.stdout);
  const privateDnsMode =
    rawDnsMode === 'off' || rawDnsMode === 'opportunistic' || rawDnsMode === 'hostname'
      ? rawDnsMode
      : 'opportunistic';

  const rawProxy = cleanSettingValue(proxyRes.stdout);

  if (
    wifiOnRes.exitCode !== 0 &&
    dataOnRes.exitCode !== 0 &&
    ipRes.exitCode !== 0
  ) {
    throw new Error(
      (wifiOnRes.stderr || ipRes.stderr || 'Failed to read device network state via ADB.').trim()
    );
  }

  return {
    serial,
    wifiEnabled: wifiOnRes.exitCode === 0 && cleanSettingValue(wifiOnRes.stdout) === '1',
    mobileDataEnabled: dataOnRes.exitCode === 0 && cleanSettingValue(dataOnRes.stdout) === '1',
    airplaneMode: airplaneRes.exitCode === 0 && cleanSettingValue(airplaneRes.stdout) === '1',
    wifiSsid,
    linkSpeedMbps,
    privateDnsMode,
    privateDnsHostname: cleanSettingValue(dnsHostRes.stdout),
    httpProxy: rawProxy === ':0' ? '' : rawProxy,
    interfaces,
    retrievedAt: new Date().toISOString(),
  };
}

export async function setPrivateDns(
  serialInput: string,
  mode: 'off' | 'opportunistic' | 'hostname',
  hostname?: string
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  if (!['off', 'opportunistic', 'hostname'].includes(mode)) {
    throw new Error('Invalid Private DNS mode.');
  }
  const cleanHost = hostname ? validateHost(hostname) : '';
  if (mode === 'hostname' && !cleanHost) {
    throw new Error('A valid DNS hostname (e.g. 1dot1dot1dot1.cloudflare-dns.com) is required.');
  }

  const adb = await requireAdb();
  const modeRes = await runBinary(
    adb,
    ['-s', serial, 'shell', 'settings', 'put', 'global', 'private_dns_mode', mode],
    6000
  );

  let specOutput = '';
  let specOk = true;
  if (mode === 'hostname') {
    const specRes = await runBinary(
      adb,
      ['-s', serial, 'shell', 'settings', 'put', 'global', 'private_dns_specifier', cleanHost],
      6000
    );
    specOk = specRes.exitCode === 0;
    specOutput = (specRes.stdout || specRes.stderr).trim();
  }

  const modeFailed = modeRes.exitCode !== 0 || hasAndroidCommandFailure(modeRes.stdout, modeRes.stderr);
  const ok = !modeFailed && specOk;
  const output =
    (modeRes.stdout || modeRes.stderr || specOutput).trim() ||
    (mode === 'hostname'
      ? `Private DNS set to ${cleanHost}`
      : `Private DNS mode set to ${mode}`);

  emitLog(ok ? 'success' : 'error', 'NonRoot-Net', output);
  recordOperation({
    operationName: `Set Private DNS (${mode})`,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: cleanHost || mode,
  });

  return { ok, output };
}

export async function toggleNetworkRadio(
  serialInput: string,
  radio: 'wifi' | 'data',
  enabled: boolean
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  if (radio !== 'wifi' && radio !== 'data') {
    throw new Error('Invalid network radio target.');
  }
  const adb = await requireAdb();
  const action = enabled ? 'enable' : 'disable';
  emitLog('command', 'NonRoot-Net', `adb -s ${serial} shell svc ${radio} ${action}`);
  const res = await runBinary(adb, ['-s', serial, 'shell', 'svc', radio, action], 8000);
  const ok = res.exitCode === 0 && !hasAndroidCommandFailure(res.stdout, res.stderr);
  const output = (res.stdout || res.stderr).trim() || `${radio.toUpperCase()} ${action}d.`;

  emitLog(ok ? 'success' : 'error', 'NonRoot-Net', output);
  recordOperation({
    operationName: `${radio.toUpperCase()} ${enabled ? 'Enable' : 'Disable'}`,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });

  return { ok, output };
}

export async function setHttpProxy(
  serialInput: string,
  proxyInput: string
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const clean = proxyInput.trim();
  const targetValue = clean === '' || clean === ':0' ? ':0' : clean;

  if (targetValue !== ':0') {
    const m = targetValue.match(/^([a-zA-Z0-9.-]{1,128}):(\d{1,5})$/);
    if (!m) {
      throw new Error('Proxy must be in host:port format (e.g. 192.168.1.10:8080) or empty to clear.');
    }
    const port = Number(m[2]);
    if (port < 1 || port > 65535) {
      throw new Error('Proxy port must be between 1 and 65535.');
    }
  }

  const adb = await requireAdb();
  const res = await runBinary(
    adb,
    ['-s', serial, 'shell', 'settings', 'put', 'global', 'http_proxy', targetValue],
    6000
  );
  const ok = res.exitCode === 0 && !hasAndroidCommandFailure(res.stdout, res.stderr);
  const output =
    (res.stdout || res.stderr).trim() ||
    (targetValue === ':0' ? 'Global HTTP proxy cleared.' : `Global HTTP proxy set to ${targetValue}.`);

  emitLog(ok ? 'success' : 'error', 'NonRoot-Net', output);
  recordOperation({
    operationName: targetValue === ':0' ? 'Clear HTTP Proxy' : `Set HTTP Proxy (${targetValue})`,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
  });

  return { ok, output };
}

export async function pingHostFromDevice(
  serialInput: string,
  hostInput: string,
  countInput = 4
): Promise<NonRootPingResult> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const host = validateHost(hostInput);
  const count = Math.min(10, Math.max(1, Math.floor(Number(countInput) || 4)));

  const adb = await requireAdb();
  emitLog('command', 'NonRoot-Net', `adb -s ${serial} shell ping -c ${count} -W 2 ${host}`);
  const res = await runBinary(
    adb,
    ['-s', serial, 'shell', 'ping', '-c', String(count), '-W', '2', host],
    Math.max(10000, count * 3000)
  );
  const rawOutput = (res.stdout + '\n' + res.stderr).trim();

  const lossMatch = rawOutput.match(/(\d+(?:\.\d+)?)%\s*packet loss/i);
  const rttMatch = rawOutput.match(/rtt\s+min\/avg\/max\/mdev\s*=\s*([0-9.]+)\/([0-9.]+)\/([0-9.]+)/i);

  const ok = res.exitCode === 0;
  const result: NonRootPingResult = {
    host,
    ok,
    packetLossPercent: lossMatch ? lossMatch[1] : null,
    minMs: rttMatch ? rttMatch[1] : null,
    avgMs: rttMatch ? rttMatch[2] : null,
    maxMs: rttMatch ? rttMatch[3] : null,
    rawOutput,
  };

  recordOperation({
    operationName: `Ping ${host}`,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'warning',
    errorMessage: ok ? null : `Loss=${result.packetLossPercent ?? 'unknown'}%`,
    durationMs: Date.now() - started,
    details: result.avgMs ? `avg ${result.avgMs} ms` : rawOutput.slice(0, 120),
  });

  return result;
}

export async function getNonRootTweaksSnapshot(
  serialInput: string
): Promise<NonRootTweaksSnapshot> {
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  const [winAnim, transAnim, animDur, wmSize, wmDensity, timeoutRes, refreshRes, stayOnRes] =
    await Promise.all([
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'window_animation_scale'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'transition_animation_scale'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'animator_duration_scale'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'wm', 'size'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'wm', 'density'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'system', 'screen_off_timeout'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'system', 'peak_refresh_rate'], 5000),
      runBinary(adb, ['-s', serial, 'shell', 'settings', 'get', 'global', 'stay_on_while_plugged_in'], 5000),
    ]);

  return {
    serial,
    windowAnimationScale: cleanSettingValue(winAnim.stdout) || '1.0',
    transitionAnimationScale: cleanSettingValue(transAnim.stdout) || '1.0',
    animatorDurationScale: cleanSettingValue(animDur.stdout) || '1.0',
    wmSize: cleanSettingValue(wmSize.stdout),
    wmDensity: cleanSettingValue(wmDensity.stdout),
    screenOffTimeoutMs: cleanSettingValue(timeoutRes.stdout) || '60000',
    peakRefreshRate: cleanSettingValue(refreshRes.stdout),
    stayOnWhilePluggedIn: cleanSettingValue(stayOnRes.stdout) !== '0',
    retrievedAt: new Date().toISOString(),
  };
}

export async function applyAnimationScales(
  serialInput: string,
  scaleInput: string
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const allowed = ['0', '0.25', '0.5', '1', '1.0', '1.5', '2'];
  const scale = scaleInput.trim();
  if (!allowed.includes(scale)) {
    throw new Error('Unsupported animation scale value.');
  }
  const adb = await requireAdb();
  const results = await Promise.all([
    runBinary(adb, ['-s', serial, 'shell', 'settings', 'put', 'global', 'window_animation_scale', scale], 5000),
    runBinary(adb, ['-s', serial, 'shell', 'settings', 'put', 'global', 'transition_animation_scale', scale], 5000),
    runBinary(adb, ['-s', serial, 'shell', 'settings', 'put', 'global', 'animator_duration_scale', scale], 5000),
  ]);
  const ok = results.every((r) => r.exitCode === 0 && !hasAndroidCommandFailure(r.stdout, r.stderr));
  const output = ok
    ? `All animation scales set to ${scale}x (no root required).`
    : results.map((r) => r.stderr || r.stdout).filter(Boolean).join('; ') || 'Failed to update animation scales.';

  emitLog(ok ? 'success' : 'error', 'NonRoot-Tweak', output);
  recordOperation({
    operationName: `Animation Scale (${scale}x)`,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
  });

  return { ok, output };
}

export async function applyDisplayTweak(
  serialInput: string,
  action: 'set-density' | 'reset-density' | 'reset-size' | 'set-timeout' | 'set-refresh-rate',
  value?: string
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  let args: string[];
  let label: string;
  if (action === 'reset-density') {
    args = ['-s', serial, 'shell', 'wm', 'density', 'reset'];
    label = 'Reset Display Density';
  } else if (action === 'reset-size') {
    args = ['-s', serial, 'shell', 'wm', 'size', 'reset'];
    label = 'Reset Display Size';
  } else if (action === 'set-density') {
    const dpi = Math.floor(Number(value));
    if (!Number.isFinite(dpi) || dpi < 160 || dpi > 720) {
      throw new Error('Density DPI must be between 160 and 720.');
    }
    args = ['-s', serial, 'shell', 'wm', 'density', String(dpi)];
    label = `Set Display Density (${dpi} dpi)`;
  } else if (action === 'set-timeout') {
    const ms = Math.floor(Number(value));
    if (!Number.isFinite(ms) || ms < 15000 || ms > 1800000) {
      throw new Error('Screen timeout must be between 15000 ms and 1800000 ms.');
    }
    args = ['-s', serial, 'shell', 'settings', 'put', 'system', 'screen_off_timeout', String(ms)];
    label = `Set Screen Timeout (${Math.round(ms / 1000)}s)`;
  } else if (action === 'set-refresh-rate') {
    const hz = Number(value);
    if (![60, 90, 120, 144].includes(hz)) {
      throw new Error('Refresh rate must be 60, 90, 120, or 144 Hz.');
    }
    args = ['-s', serial, 'shell', 'settings', 'put', 'system', 'peak_refresh_rate', `${hz}.0`];
    label = `Set Peak Refresh Rate (${hz} Hz)`;
  } else {
    throw new Error('Unsupported display action.');
  }

  const res = await runBinary(adb, args, 8000);
  const ok = res.exitCode === 0 && !hasAndroidCommandFailure(res.stdout, res.stderr);
  const output = (res.stdout || res.stderr).trim() || `${label} applied.`;

  emitLog(ok ? 'success' : 'error', 'NonRoot-Tweak', output);
  recordOperation({
    operationName: label,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
  });

  return { ok, output };
}

export async function runNonRootMaintenance(
  serialInput: string,
  task: 'trim-caches' | 'bg-dexopt'
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  let args: string[];
  let label: string;
  let timeout = 60000;
  if (task === 'trim-caches') {
    args = ['-s', serial, 'shell', 'pm', 'trim-caches', '512M'];
    label = 'Trim App Caches (512 MB)';
  } else if (task === 'bg-dexopt') {
    args = ['-s', serial, 'shell', 'cmd', 'package', 'bg-dexopt-job'];
    label = 'ART Background Dexopt';
    timeout = 120000;
  } else {
    throw new Error('Unsupported maintenance task.');
  }

  emitLog('command', 'NonRoot-Maint', `adb ${args.join(' ')}`);
  const res = await runBinary(adb, args, timeout);
  const ok = res.exitCode === 0 && !hasAndroidCommandFailure(res.stdout, res.stderr);
  const output = (res.stdout || res.stderr).trim() || `${label} completed.`;

  emitLog(ok ? 'success' : 'warning', 'NonRoot-Maint', output);
  recordOperation({
    operationName: label,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });

  return { ok, output };
}

export async function listInstalledPackages(
  serialInput: string,
  scope: 'user' | 'system' | 'disabled'
): Promise<InstalledPackageInfo[]> {
  const serial = validateDeviceSerial(serialInput);
  const adb = await requireAdb();

  const flag = scope === 'user' ? '-3' : scope === 'system' ? '-s' : '-d';
  const [listRes, disabledRes] = await Promise.all([
    runBinary(adb, ['-s', serial, 'shell', 'pm', 'list', 'packages', flag], 10000),
    scope === 'disabled'
      ? Promise.resolve({ stdout: '', stderr: '', exitCode: 0 })
      : runBinary(adb, ['-s', serial, 'shell', 'pm', 'list', 'packages', '-d'], 8000),
  ]);

  if (listRes.exitCode !== 0) {
    throw new Error(listRes.stderr || 'Failed to read installed packages.');
  }

  const disabledSet = new Set(
    disabledRes.stdout
      .split(/\r?\n/)
      .map((l) => l.replace(/^package:/, '').trim())
      .filter(Boolean)
  );

  return listRes.stdout
    .split(/\r?\n/)
    .map((l) => l.replace(/^package:/, '').trim())
    .filter((pkg) => pkg.length > 0 && PACKAGE_NAME_RE.test(pkg))
    .sort((a, b) => a.localeCompare(b))
    .map((packageName) => ({
      packageName,
      scope,
      disabled: scope === 'disabled' || disabledSet.has(packageName),
    }));
}

export async function manageNonRootPackage(
  serialInput: string,
  pkgInput: string,
  action: 'force-stop' | 'disable-user' | 'enable'
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const pkg = validatePackageName(pkgInput);
  const adb = await requireAdb();

  let args: string[];
  let label: string;
  if (action === 'force-stop') {
    args = ['-s', serial, 'shell', 'am', 'force-stop', pkg];
    label = `Force Stop (${pkg})`;
  } else if (action === 'disable-user') {
    args = ['-s', serial, 'shell', 'pm', 'disable-user', '--user', '0', pkg];
    label = `Disable App (${pkg})`;
  } else if (action === 'enable') {
    args = ['-s', serial, 'shell', 'pm', 'enable', '--user', '0', pkg];
    label = `Enable App (${pkg})`;
  } else {
    throw new Error('Unsupported package action.');
  }

  emitLog('command', 'NonRoot-App', `adb ${args.join(' ')}`);
  const res = await runBinary(adb, args, 8000);
  const output = (res.stdout || res.stderr).trim() || `${label} executed.`;
  const ok = res.exitCode === 0 && !hasAndroidCommandFailure(res.stdout, res.stderr);

  emitLog(ok ? 'success' : 'error', 'NonRoot-App', output);
  recordOperation({
    operationName: label,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });

  return { ok, output };
}

export async function grantNonRootPermission(
  serialInput: string,
  pkgInput: string,
  permissionInput: string
): Promise<{ ok: boolean; output: string }> {
  const started = Date.now();
  const serial = validateDeviceSerial(serialInput);
  const pkg = validatePackageName(pkgInput);
  const perm = permissionInput.trim() as AllowedNonRootPermission;
  if (!ALLOWED_NON_ROOT_PERMISSIONS.includes(perm)) {
    throw new Error('Requested permission is not in the safe non-root allowlist.');
  }

  const adb = await requireAdb();
  const args = ['-s', serial, 'shell', 'pm', 'grant', pkg, perm];
  emitLog('command', 'NonRoot-Perm', `adb ${args.join(' ')}`);
  const res = await runBinary(adb, args, 8000);
  const output = (res.stdout || res.stderr).trim() || `Granted ${perm} to ${pkg}.`;
  const ok = res.exitCode === 0 && !hasAndroidCommandFailure(res.stdout, res.stderr);

  emitLog(ok ? 'success' : 'error', 'NonRoot-Perm', output);
  recordOperation({
    operationName: `Grant ${perm.split('.').pop()} (${pkg})`,
    category: 'Net & Non-Root',
    deviceSerial: serial,
    deviceModel: serial,
    status: ok ? 'success' : 'error',
    errorMessage: ok ? null : output,
    durationMs: Date.now() - started,
    details: output,
  });

  return { ok, output };
}
