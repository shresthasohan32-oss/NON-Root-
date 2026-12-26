export type NavSectionId =
  | 'dashboard'
  | 'net-non-root'
  | 'device-info'
  | 'root-modules'
  | 'file-transfer'
  | 'drivers-tools'
  | 'partition-manager'
  | 'apk-installer'
  | 'adb-fastboot'
  | 'screen-mirroring'
  | 'terminal'
  | 'history'
  | 'settings'
  | 'about';

export type LogLevel = 'info' | 'success' | 'warning' | 'error' | 'command';

export interface LogEntry {
  id: number;
  level: LogLevel;
  source: string;
  message: string;
  createdAt: string;
}

export interface AdbDeviceSummary {
  serial: string;
  state: 'device' | 'unauthorized' | 'offline' | 'recovery' | 'sideload' | string;
  product: string | null;
  model: string | null;
  device: string | null;
  transportId: string | null;
  connectionType: 'usb' | 'tcpip';
}

export interface FastbootDeviceSummary {
  serial: string;
  mode: string;
}

export interface DeviceStorageInfo {
  filesystem: string;
  size: string;
  used: string;
  available: string;
  usePercent: string;
  mountedOn: string;
}

export interface DeviceDetails {
  serial: string;
  name: string;
  brand: string;
  manufacturer: string;
  model: string;
  codename: string;
  androidVersion: string;
  sdkLevel: string;
  securityPatch: string;
  buildNumber: string;
  fingerprint: string;
  abiList: string;
  hardware: string;
  batteryLevel: number | null;
  batteryStatus: string;
  batteryTempC: number | null;
  usbConnected: boolean;
  adbStatus: string;
  fastbootStatus: string;
  bootloaderStatus: string;
  verifiedBootState: string;
  activeSlot: string;
  storage: DeviceStorageInfo | null;
  properties: Record<string, string>;
  retrievedAt: string;
}

export interface RootModuleInfo {
  id: string;
  name: string;
  version: string;
  versionCode: string;
  author: string;
  description: string;
  enabled: boolean;
}

export interface RootDetectionResult {
  serial: string;
  checkedAt: string;
  rootAccess: 'detected' | 'not_detected' | 'restricted';
  suPath: string | null;
  magiskVersion: string | null;
  kernelsuVersion: string | null;
  apatchVersion: string | null;
  modules: RootModuleInfo[];
  notes: string[];
}

export interface ModuleZipInspection {
  fileName: string;
  fileSize: number;
  sha256: string;
  isValidModuleZip: boolean;
  id: string | null;
  name: string | null;
  version: string | null;
  versionCode: string | null;
  author: string | null;
  description: string | null;
  hasCustomizeSh: boolean;
  hasUpdateBinary: boolean;
  warnings: string[];
  stagedId?: string;
}

export interface ApkMetadata {
  fileName: string;
  fileSize: number;
  sha256: string;
  packageName: string | null;
  appName: string | null;
  versionName: string | null;
  versionCode: string | null;
  minSdk: string | null;
  targetSdk: string | null;
  permissions: string[];
  hasAndroidManifest: boolean;
  hasDex: boolean;
  hasSignature: boolean;
  stagedId?: string;
}

export type PartitionCategory =
  | 'boot.img'
  | 'init_boot.img'
  | 'vbmeta.img'
  | 'vendor_boot.img'
  | 'system.img'
  | 'super.img';

export interface ImageInspectionResult {
  fileName: string;
  fileSize: number;
  sha256: string;
  category: PartitionCategory;
  detectedFormat: string;
  magicSignature: string;
  compatible: boolean;
  integrityValid: boolean;
  pageAligned: boolean;
  warnings: string[];
  details: Record<string, string>;
}

export interface OperationRecord {
  id: number;
  operationName: string;
  category: string;
  deviceSerial: string;
  deviceModel: string;
  status: 'success' | 'error' | 'warning' | 'cancelled';
  errorMessage: string | null;
  durationMs: number;
  details: string | null;
  createdAt: string;
}

export interface BinaryToolInfo {
  name: 'adb' | 'fastboot' | 'scrcpy';
  configuredPath: string;
  resolvedPath: string | null;
  available: boolean;
  version: string | null;
  error: string | null;
}

export interface ToolsDiagnostics {
  platform: string;
  arch: string;
  isCloudSandbox: boolean;
  adb: BinaryToolInfo;
  fastboot: BinaryToolInfo;
  scrcpy: BinaryToolInfo;
  driverNotes: string[];
}

export interface ScrcpyStatus {
  available: boolean;
  resolvedPath: string | null;
  version: string | null;
  running: boolean;
  serial: string | null;
  pid: number | null;
  startedAt: string | null;
  lastError: string | null;
}

export interface AppSettings {
  theme: 'obsidian-violet' | 'midnight-indigo' | 'carbon-slate';
  accentColor: 'cyan-violet' | 'neon-pink' | 'emerald-cyan';
  animationsEnabled: boolean;
  adbPath: string;
  fastbootPath: string;
  scrcpyPath: string;
  launchOnStartup: boolean;
  requireAuthOnStartup: boolean;
  rememberLogin: boolean;
  defaultTransferDest: string;
  scrcpyMaxSize: number;
  scrcpyMaxFps: number;
  scrcpyBitRate: string;
  scrcpyWindowWidth: number;
  scrcpyWindowHeight: number;
}

export interface AuthSessionState {
  authenticated: boolean;
  username: string | null;
  rememberedUsername: string | null;
  rememberLogin: boolean;
  requireAuthOnStartup: boolean;
  expiresAt: string | null;
  token?: string;
}

export interface NonRootNetworkInfo {
  serial: string;
  wifiEnabled: boolean;
  mobileDataEnabled: boolean;
  airplaneMode: boolean;
  wifiSsid: string | null;
  linkSpeedMbps: string | null;
  privateDnsMode: 'off' | 'opportunistic' | 'hostname';
  privateDnsHostname: string;
  httpProxy: string;
  interfaces: Array<{ name: string; ipv4: string }>;
  retrievedAt: string;
}

export interface NonRootPingResult {
  host: string;
  ok: boolean;
  packetLossPercent: string | null;
  minMs: string | null;
  avgMs: string | null;
  maxMs: string | null;
  rawOutput: string;
}

export interface NonRootTweaksSnapshot {
  serial: string;
  windowAnimationScale: string;
  transitionAnimationScale: string;
  animatorDurationScale: string;
  wmSize: string;
  wmDensity: string;
  screenOffTimeoutMs: string;
  peakRefreshRate: string;
  stayOnWhilePluggedIn: boolean;
  retrievedAt: string;
}

export interface InstalledPackageInfo {
  packageName: string;
  scope: 'user' | 'system' | 'disabled';
  disabled: boolean;
}

