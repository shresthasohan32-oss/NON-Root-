import { useMemo, useState } from 'react';
import { Copy, RefreshCw, Search, Smartphone } from 'lucide-react';
import type { DeviceDetails } from '../../../shared/types';

interface DeviceInfoViewProps {
  deviceDetails: DeviceDetails | null;
  loading: boolean;
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function DeviceInfoView({
  deviceDetails,
  loading,
  onRefresh,
  onNotify,
}: DeviceInfoViewProps) {
  const [search, setSearch] = useState('');

  const filteredProps = useMemo(() => {
    if (!deviceDetails) return [];
    const entries = Object.entries(deviceDetails.properties);
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      ([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q)
    );
  }, [deviceDetails, search]);

  const copySummary = async () => {
    if (!deviceDetails) return;
    try {
      const text = JSON.stringify(deviceDetails, null, 2);
      await navigator.clipboard.writeText(text);
      onNotify('success', 'Copied Device Profile', 'Full device telemetry copied to clipboard.');
    } catch {
      onNotify('error', 'Clipboard Blocked', 'Browser blocked clipboard access in this context.');
    }
  };

  if (!deviceDetails) {
    return (
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center mx-auto">
          <Smartphone className="w-6 h-6 text-cyan-400" />
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-white">
            No Authorized ADB Device Connected
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Connect an Android device with USB Debugging authorized or pair via Wireless ADB to retrieve live hardware and build properties.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Scan Connected Devices</span>
        </button>
      </div>
    );
  }

  const specRows = [
    ['Market Name', deviceDetails.name],
    ['Manufacturer / Brand', `${deviceDetails.manufacturer} / ${deviceDetails.brand}`],
    ['Model / Codename', `${deviceDetails.model} (${deviceDetails.codename})`],
    ['Android / SDK', `Android ${deviceDetails.androidVersion} (API ${deviceDetails.sdkLevel})`],
    ['Security Patch', deviceDetails.securityPatch],
    ['Build Number', deviceDetails.buildNumber],
    ['CPU ABI List', deviceDetails.abiList],
    ['Hardware Platform', deviceDetails.hardware],
    ['Bootloader / AVB', `${deviceDetails.bootloaderStatus} · ${deviceDetails.verifiedBootState}`],
    ['Active A/B Slot', deviceDetails.activeSlot],
    [
      'Battery',
      deviceDetails.batteryLevel !== null
        ? `${deviceDetails.batteryLevel}% (${deviceDetails.batteryStatus}${
            deviceDetails.batteryTempC !== null ? ` · ${deviceDetails.batteryTempC}°C` : ''
          })`
        : 'Unavailable',
    ],
    [
      'Data Partition',
      deviceDetails.storage
        ? `${deviceDetails.storage.available} free of ${deviceDetails.storage.size} (${deviceDetails.storage.usePercent} used)`
        : 'Unavailable',
    ],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Device Information</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Live properties read directly from {deviceDetails.serial}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={copySummary}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/20 border border-purple-400/30 text-sm font-medium text-purple-100 hover:bg-purple-600/30 cursor-pointer"
          >
            <Copy className="w-4 h-4 text-cyan-400" />
            <span>Copy JSON</span>
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Hardware & OS Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {specRows.map(([label, value]) => (
          <div
            key={label}
            className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 px-4 py-3.5"
          >
            <div className="text-xs text-slate-400">{label}</div>
            <div className="mt-1 text-sm font-medium text-white break-all tabular-nums">
              {value}
            </div>
          </div>
        ))}
      </div>

      {/* Build Fingerprint */}
      <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4">
        <div className="text-xs text-slate-400">Build Fingerprint</div>
        <div className="mt-1 font-mono text-xs text-cyan-300 break-all">
          {deviceDetails.fingerprint}
        </div>
      </div>

      {/* Full getprop Explorer */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 overflow-hidden">
        <div className="p-4 border-b border-purple-500/15 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-white">
            System Properties ({filteredProps.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter getprop keys or values..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#07050f] border border-purple-500/25 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-purple-500/10">
          {filteredProps.slice(0, 200).map(([key, val]) => (
            <div
              key={key}
              className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:bg-purple-500/5"
            >
              <span className="font-mono text-purple-300 break-all">{key}</span>
              <span className="font-mono text-slate-200 break-all sm:text-right">{val || '—'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
