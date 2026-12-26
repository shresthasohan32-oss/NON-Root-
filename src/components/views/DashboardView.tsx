import { useState } from 'react';
import {
  BatteryCharging,
  Cpu,
  Eye,
  EyeOff,
  FolderUp,
  HardDrive,
  Link2,
  MonitorSmartphone,
  Network,
  RefreshCw,
  Shield,
  Smartphone,
  Usb,
  Wifi,
} from 'lucide-react';
import type {
  AdbDeviceSummary,
  DeviceDetails,
  FastbootDeviceSummary,
  NavSectionId,
} from '../../../shared/types';
import { api } from '../../lib/api';

interface DashboardViewProps {
  adbAvailable: boolean;
  fastbootAvailable: boolean;
  adbError: string | null;
  adbDevices: AdbDeviceSummary[];
  fastbootDevices: FastbootDeviceSummary[];
  selectedSerial: string | null;
  deviceDetails: DeviceDetails | null;
  loadingDetails: boolean;
  onRefresh: (manual?: boolean) => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function DashboardView({
  adbAvailable,
  fastbootAvailable,
  adbError,
  adbDevices,
  fastbootDevices,
  selectedSerial,
  deviceDetails,
  loadingDetails,
  onRefresh,
  onNavigate,
  onNotify,
}: DashboardViewProps) {
  const [revealSerial, setRevealSerial] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [wirelessHost, setWirelessHost] = useState('');
  const [wirelessPort, setWirelessPort] = useState('5555');
  const [connecting, setConnecting] = useState(false);

  const maskSerial = (serial: string) => {
    if (revealSerial) return serial;
    if (serial.length <= 4) return '••••';
    return `${serial.slice(0, 2)}${'•'.repeat(Math.max(4, serial.length - 4))}${serial.slice(-2)}`;
  };

  const handleWirelessConnect = async () => {
    if (!wirelessHost.trim()) {
      onNotify('warning', 'Host Required', 'Enter the Android device IP address on your network.');
      return;
    }
    setConnecting(true);
    try {
      const res = await api.connectWireless(wirelessHost.trim(), Number(wirelessPort) || 5555);
      if (res.ok) {
        onNotify('success', 'Wireless ADB Connected', res.output);
        setConnectModalOpen(false);
        await onRefresh();
      } else {
        onNotify('error', 'Wireless ADB Failed', res.output);
      }
    } catch (err) {
      onNotify('error', 'Connection Error', (err as Error).message);
    } finally {
      setConnecting(false);
    }
  };

  const activeAdbEntry = adbDevices.find((d) => d.serial === selectedSerial);
  const isConnected = Boolean(activeAdbEntry && activeAdbEntry.state === 'device');
  const isFastbootConnected = fastbootDevices.length > 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            Servicing Dashboard
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Live USB, ADB, and Fastboot workstation overview
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('net-non-root')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-sm font-medium text-cyan-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Network className="w-4 h-4 text-cyan-400" />
            <span>Net & Non-Root</span>
          </button>
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-400/35 text-sm font-medium text-purple-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Wifi className="w-4 h-4 text-cyan-400" />
            <span>Wireless ADB</span>
          </button>
          <button
            type="button"
            onClick={() => void onRefresh(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-sm font-semibold text-white transition-all cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loadingDetails ? 'animate-spin' : ''}`} />
            <span>Refresh Devices</span>
          </button>
        </div>
      </div>

      {/* Live Binary / Connection Alert if ADB missing */}
      {!adbAvailable ? (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-amber-200">
              Android Platform Tools (ADB) Not Detected on Host
            </h2>
            <p className="text-xs text-amber-100/80 max-w-2xl">
              {adbError || 'Install Android SDK Platform Tools or set the ADB executable path in Settings.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('drivers-tools')}
            className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-semibold text-amber-100 cursor-pointer whitespace-nowrap"
          >
            Open Drivers & Tools
          </button>
        </div>
      ) : null}

      {/* Primary Device Telemetry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main Device Summary Card */}
        <div className="lg:col-span-2 rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center shrink-0">
                <Smartphone className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold text-white">
                  {deviceDetails
                    ? deviceDetails.name
                    : activeAdbEntry
                    ? `${activeAdbEntry.model || activeAdbEntry.serial} (${activeAdbEntry.state})`
                    : 'No Active Android Device'}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
                  <span>{deviceDetails ? deviceDetails.model : 'Awaiting USB or Wireless ADB'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {deviceDetails ? `Android ${deviceDetails.androidVersion}` : 'OS Unknown'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {deviceDetails ? deviceDetails.buildNumber : 'Build —'}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Connection Telemetry */}
            <div className="flex items-center gap-2 text-xs font-medium">
              {isConnected ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-emerald-300">ADB Authorized</span>
                </>
              ) : isFastbootConnected ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span className="text-cyan-300">Fastboot Mode</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-slate-500" />
                  <span className="text-slate-400">Disconnected</span>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-purple-500/15">
            <div>
              <div className="text-xs text-slate-400">Battery</div>
              <div className="mt-1 flex items-center gap-1.5 text-base font-semibold text-white tabular-nums">
                <BatteryCharging className="w-4 h-4 text-cyan-400" />
                <span>
                  {deviceDetails?.batteryLevel !== null && deviceDetails?.batteryLevel !== undefined
                    ? `${deviceDetails.batteryLevel}%`
                    : '—'}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {deviceDetails?.batteryStatus || 'Unavailable'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">USB / Transport</div>
              <div className="mt-1 flex items-center gap-1.5 text-base font-semibold text-white">
                <Usb className="w-4 h-4 text-purple-400" />
                <span>
                  {deviceDetails
                    ? deviceDetails.usbConnected
                      ? 'USB'
                      : 'TCP/IP'
                    : isFastbootConnected
                    ? 'USB Fastboot'
                    : 'Idle'}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                ADB: {activeAdbEntry ? activeAdbEntry.state : 'Offline'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Bootloader</div>
              <div className="mt-1 flex items-center gap-1.5 text-base font-semibold text-white">
                <Shield className="w-4 h-4 text-pink-400" />
                <span className="truncate">
                  {deviceDetails?.bootloaderStatus ||
                    (isFastbootConnected ? 'Fastboot Active' : 'Unavailable')}
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Slot: {deviceDetails?.activeSlot || '—'}
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400">Data Storage</div>
              <div className="mt-1 flex items-center gap-1.5 text-base font-semibold text-white tabular-nums">
                <HardDrive className="w-4 h-4 text-cyan-400" />
                <span>{deviceDetails?.storage?.available || '—'}</span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {deviceDetails?.storage
                  ? `${deviceDetails.storage.used} / ${deviceDetails.storage.size} (${deviceDetails.storage.usePercent})`
                  : 'Unavailable'}
              </div>
            </div>
          </div>
        </div>

        {/* Serial & Protocol Status Panel */}
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-white">
              Endpoint Identity
            </h3>

            <div className="space-y-1">
              <div className="text-xs text-slate-400">Device Serial</div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/20">
                <span className="font-mono text-xs text-cyan-300 truncate tabular-nums">
                  {deviceDetails
                    ? maskSerial(deviceDetails.serial)
                    : activeAdbEntry
                    ? maskSerial(activeAdbEntry.serial)
                    : 'Not Connected'}
                </span>
                {(deviceDetails || activeAdbEntry) ? (
                  <button
                    type="button"
                    onClick={() => setRevealSerial((prev) => !prev)}
                    aria-label={revealSerial ? 'Hide serial number' : 'Reveal serial number'}
                    className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                  >
                    {revealSerial ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-3 rounded-xl bg-[#07050f]/80 border border-purple-500/15">
                <div className="text-slate-400">ADB Daemon</div>
                <div className={`mt-1 font-semibold ${adbAvailable ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {adbAvailable ? 'Ready' : 'Missing'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#07050f]/80 border border-purple-500/15">
                <div className="text-slate-400">Fastboot</div>
                <div
                  className={`mt-1 font-semibold ${
                    isFastbootConnected
                      ? 'text-cyan-300'
                      : fastbootAvailable
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }`}
                >
                  {isFastbootConnected
                    ? `${fastbootDevices.length} Active`
                    : fastbootAvailable
                    ? 'Ready'
                    : 'Missing'}
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-400 pt-2 border-t border-purple-500/15">
            {deviceDetails
              ? `Last synced ${new Date(deviceDetails.retrievedAt).toLocaleTimeString()}`
              : 'Connect a device with USB Debugging enabled or use Wireless ADB.'}
          </div>
        </div>
      </div>

      {/* Four Primary Quick-Action Cards */}
      <div>
        <h2 className="font-display text-lg font-semibold text-white mb-3">Quick Actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="text-left rounded-2xl bg-[#0e091d]/90 hover:bg-[#150e2b] border border-purple-500/20 hover:border-cyan-400/40 p-5 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center mb-4">
              <Link2 className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="font-display text-base font-semibold text-white group-hover:text-cyan-300 transition-colors">
              Connect Device
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Scan USB ports or pair over Wireless ADB TCP/IP
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('device-info')}
            className="text-left rounded-2xl bg-[#0e091d]/90 hover:bg-[#150e2b] border border-purple-500/20 hover:border-purple-400/40 p-5 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center mb-4">
              <Cpu className="w-5 h-5 text-purple-400" />
            </div>
            <div className="font-display text-base font-semibold text-white group-hover:text-purple-300 transition-colors">
              Device Information
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Inspect hardware props, ABI, security patch, and storage
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('file-transfer')}
            className="text-left rounded-2xl bg-[#0e091d]/90 hover:bg-[#150e2b] border border-purple-500/20 hover:border-pink-400/40 p-5 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-pink-500/15 border border-pink-400/30 flex items-center justify-center mb-4">
              <FolderUp className="w-5 h-5 text-pink-400" />
            </div>
            <div className="font-display text-base font-semibold text-white group-hover:text-pink-300 transition-colors">
              File Transfer
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Push ZIP, APK, and IMG packages to device storage
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('screen-mirroring')}
            className="text-left rounded-2xl bg-[#0e091d]/90 hover:bg-[#150e2b] border border-purple-500/20 hover:border-cyan-400/40 p-5 transition-all group cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center mb-4">
              <MonitorSmartphone className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="font-display text-base font-semibold text-white group-hover:text-cyan-300 transition-colors">
              Screen Mirroring
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Launch Scrcpy low-latency display & input control
            </p>
          </button>
        </div>
      </div>

      {/* Wireless ADB Modal */}
      {connectModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#100a21] border border-purple-500/35 p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-semibold text-white">
              Connect Device via ADB
            </h3>
            <p className="text-xs text-slate-400">
              Plug in via USB with USB Debugging enabled, or connect to an active TCP/IP ADB endpoint below.
            </p>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs text-slate-300 mb-1">Device IP / Host</label>
                <input
                  type="text"
                  value={wirelessHost}
                  onChange={(e) => setWirelessHost(e.target.value)}
                  placeholder="192.168.1.50"
                  className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white focus:outline-none focus:border-cyan-400 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Port</label>
                <input
                  type="number"
                  value={wirelessPort}
                  onChange={(e) => setWirelessPort(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white focus:outline-none focus:border-cyan-400 font-mono tabular-nums"
                />
              </div>
            </div>

            {!adbAvailable ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200">
                ADB executable is not available on this host. Check <button type="button" onClick={() => { setConnectModalOpen(false); onNavigate('drivers-tools'); }} className="underline font-semibold text-white cursor-pointer">Drivers &amp; Tools</button> before connecting.
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void onRefresh(true);
                  setConnectModalOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600/25 border border-purple-400/35 text-xs font-medium text-purple-100 hover:bg-purple-600/35 cursor-pointer"
              >
                Scan USB
              </button>
              <button
                type="button"
                onClick={handleWirelessConnect}
                disabled={connecting || !adbAvailable}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {connecting ? 'Connecting...' : 'Connect TCP/IP'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
