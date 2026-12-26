import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Gauge,
  Globe,
  KeyRound,
  Network,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wifi,
} from 'lucide-react';
import type {
  InstalledPackageInfo,
  NonRootNetworkInfo,
  NonRootPingResult,
  NonRootTweaksSnapshot,
} from '../../../shared/types';
import { api } from '../../lib/api';

type NonRootTab = 'network' | 'performance' | 'apps';

const DNS_PRESETS = [
  { label: 'Cloudflare', host: '1dot1dot1dot1.cloudflare-dns.com' },
  { label: 'Google', host: 'dns.google' },
  { label: 'Quad9', host: 'dns.quad9.net' },
  { label: 'AdGuard', host: 'dns.adguard-dns.com' },
];

const PERMISSION_OPTIONS = [
  { id: 'android.permission.WRITE_SECURE_SETTINGS', label: 'Write Secure Settings' },
  { id: 'android.permission.DUMP', label: 'System Dump (Battery/Perf Apps)' },
  { id: 'android.permission.READ_LOGS', label: 'Read Logs (Logcat Tools)' },
  { id: 'android.permission.PACKAGE_USAGE_STATS', label: 'Usage Stats Access' },
];

interface NetNonRootViewProps {
  selectedSerial: string | null;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function NetNonRootView({ selectedSerial, onNotify }: NetNonRootViewProps) {
  const [activeTab, setActiveTab] = useState<NonRootTab>('network');

  // Network state
  const [netInfo, setNetInfo] = useState<NonRootNetworkInfo | null>(null);
  const [loadingNet, setLoadingNet] = useState(false);
  const [dnsMode, setDnsMode] = useState<'off' | 'opportunistic' | 'hostname'>('opportunistic');
  const [dnsHostname, setDnsHostname] = useState('');
  const [proxyInput, setProxyInput] = useState('');
  const [pingHost, setPingHost] = useState('1.1.1.1');
  const [pingCount, setPingCount] = useState(4);
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<NonRootPingResult | null>(null);

  // Performance / Display state
  const [tweaks, setTweaks] = useState<NonRootTweaksSnapshot | null>(null);
  const [loadingTweaks, setLoadingTweaks] = useState(false);
  const [dpiInput, setDpiInput] = useState('420');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Apps & Permissions state
  const [pkgScope, setPkgScope] = useState<'user' | 'system' | 'disabled'>('user');
  const [packages, setPackages] = useState<InstalledPackageInfo[]>([]);
  const [loadingPkgs, setLoadingPkgs] = useState(false);
  const [pkgSearch, setPkgSearch] = useState('');
  const [selectedPkgForPerm, setSelectedPkgForPerm] = useState('');
  const [selectedPerm, setSelectedPerm] = useState(PERMISSION_OPTIONS[0].id);
  const [confirmDisablePkg, setConfirmDisablePkg] = useState<string | null>(null);

  const loadNetwork = useCallback(async () => {
    if (!selectedSerial) return;
    setLoadingNet(true);
    try {
      const info = await api.getNonRootNetwork(selectedSerial);
      setNetInfo(info);
      setDnsMode(info.privateDnsMode);
      setDnsHostname(info.privateDnsHostname);
      setProxyInput(info.httpProxy);
    } catch (err) {
      onNotify('error', 'Network Read Failed', (err as Error).message);
    } finally {
      setLoadingNet(false);
    }
  }, [selectedSerial, onNotify]);

  const loadTweaks = useCallback(async () => {
    if (!selectedSerial) return;
    setLoadingTweaks(true);
    try {
      const snap = await api.getNonRootTweaks(selectedSerial);
      setTweaks(snap);
      const dpiMatch = snap.wmDensity.match(/(\d+)/);
      if (dpiMatch) setDpiInput(dpiMatch[1]);
    } catch (err) {
      onNotify('error', 'Settings Read Failed', (err as Error).message);
    } finally {
      setLoadingTweaks(false);
    }
  }, [selectedSerial, onNotify]);

  const loadPackages = useCallback(async () => {
    if (!selectedSerial) return;
    setLoadingPkgs(true);
    try {
      const res = await api.listPackages(selectedSerial, pkgScope);
      setPackages(res.packages);
    } catch (err) {
      onNotify('error', 'Package List Failed', (err as Error).message);
    } finally {
      setLoadingPkgs(false);
    }
  }, [selectedSerial, pkgScope, onNotify]);

  useEffect(() => {
    if (!selectedSerial) {
      setNetInfo(null);
      setTweaks(null);
      setPackages([]);
      return;
    }
    if (activeTab === 'network') loadNetwork();
    else if (activeTab === 'performance') loadTweaks();
    else if (activeTab === 'apps') loadPackages();
  }, [selectedSerial, activeTab, loadNetwork, loadTweaks, loadPackages]);

  const filteredPackages = useMemo(() => {
    const q = pkgSearch.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter((p) => p.packageName.toLowerCase().includes(q));
  }, [packages, pkgSearch]);

  const handleApplyDns = async (mode: 'off' | 'opportunistic' | 'hostname', host?: string) => {
    if (!selectedSerial) return;
    setBusyAction('dns');
    try {
      const res = await api.setPrivateDns(selectedSerial, mode, host ?? dnsHostname);
      onNotify(res.ok ? 'success' : 'error', 'Private DNS Updated', res.output);
      await loadNetwork();
    } catch (err) {
      onNotify('error', 'DNS Update Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleRadio = async (radio: 'wifi' | 'data', enabled: boolean) => {
    if (!selectedSerial) return;
    setBusyAction(`${radio}-${enabled}`);
    try {
      const res = await api.toggleNetworkRadio(selectedSerial, radio, enabled);
      onNotify(res.ok ? 'success' : 'error', `${radio.toUpperCase()} Updated`, res.output);
      await loadNetwork();
    } catch (err) {
      onNotify('error', 'Radio Toggle Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProxy = async (value: string) => {
    if (!selectedSerial) return;
    setBusyAction('proxy');
    try {
      const res = await api.setHttpProxy(selectedSerial, value);
      onNotify(res.ok ? 'success' : 'error', 'HTTP Proxy Updated', res.output);
      await loadNetwork();
    } catch (err) {
      onNotify('error', 'Proxy Update Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePing = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSerial || !pingHost.trim()) return;
    setPinging(true);
    setPingResult(null);
    try {
      const res = await api.pingFromDevice(selectedSerial, pingHost.trim(), pingCount);
      setPingResult(res);
      onNotify(
        res.ok ? 'success' : 'warning',
        `Ping ${res.host}`,
        res.avgMs ? `Average RTT: ${res.avgMs} ms · Loss: ${res.packetLossPercent ?? '0'}%` : 'Check raw output'
      );
    } catch (err) {
      onNotify('error', 'Ping Failed', (err as Error).message);
    } finally {
      setPinging(false);
    }
  };

  const handleAnimationScale = async (scale: string) => {
    if (!selectedSerial) return;
    setBusyAction(`anim-${scale}`);
    try {
      const res = await api.setAnimationScales(selectedSerial, scale);
      onNotify(res.ok ? 'success' : 'error', 'Animation Scale Updated', res.output);
      await loadTweaks();
    } catch (err) {
      onNotify('error', 'Update Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisplay = async (
    action: 'set-density' | 'reset-density' | 'reset-size' | 'set-timeout' | 'set-refresh-rate',
    value?: string
  ) => {
    if (!selectedSerial) return;
    setBusyAction(`disp-${action}`);
    try {
      const res = await api.applyDisplayTweak(selectedSerial, action, value);
      onNotify(res.ok ? 'success' : 'error', 'Display Setting Updated', res.output);
      await loadTweaks();
    } catch (err) {
      onNotify('error', 'Display Update Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleMaintenance = async (task: 'trim-caches' | 'bg-dexopt') => {
    if (!selectedSerial) return;
    setBusyAction(task);
    try {
      const res = await api.runNonRootMaintenance(selectedSerial, task);
      onNotify(res.ok ? 'success' : 'error', 'Maintenance Complete', res.output);
    } catch (err) {
      onNotify('error', 'Maintenance Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePackageAction = async (
    pkg: string,
    action: 'force-stop' | 'disable-user' | 'enable'
  ) => {
    if (!selectedSerial) return;
    setBusyAction(`${action}-${pkg}`);
    try {
      const res = await api.managePackage(selectedSerial, pkg, action);
      onNotify(res.ok ? 'success' : 'error', `Package ${action}`, res.output);
      await loadPackages();
    } catch (err) {
      onNotify('error', 'Package Action Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGrantPerm = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSerial || !selectedPkgForPerm.trim()) {
      onNotify('warning', 'Package Required', 'Select or enter a target package name first.');
      return;
    }
    setBusyAction('grant');
    try {
      const res = await api.grantPermission(selectedSerial, selectedPkgForPerm.trim(), selectedPerm);
      onNotify(res.ok ? 'success' : 'error', 'Permission Grant Result', res.output);
    } catch (err) {
      onNotify('error', 'Permission Grant Failed', (err as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            Net & Non-Root Ultimate
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Real network controls, DNS tuning, display tweaks, and app management via authorized ADB — zero root required
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (activeTab === 'network') loadNetwork();
            else if (activeTab === 'performance') loadTweaks();
            else loadPackages();
          }}
          disabled={!selectedSerial}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loadingNet || loadingTweaks || loadingPkgs ? 'animate-spin' : ''}`} />
          <span>Refresh Live State</span>
        </button>
      </div>

      {/* Mode Banner */}
      <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/30 px-4 py-3 flex items-start gap-3 text-xs text-cyan-100">
        <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">100% Non-Root Authorized Mode:</span>{' '}
          All actions below run standard Android ADB shell settings, service, package, and diagnostic commands. No root, unlocked bootloader, or system partition edits required.
        </div>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0e091d] border border-purple-500/20">
        {[
          { id: 'network' as NonRootTab, label: 'Network & DNS', icon: Network },
          { id: 'performance' as NonRootTab, label: 'Tweaks & Display', icon: Gauge },
          { id: 'apps' as NonRootTab, label: 'Apps & Permissions', icon: Package },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-purple-600/40 to-cyan-500/25 text-white border border-cyan-400/35'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {!selectedSerial ? (
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-purple-600/20 border border-purple-400/30 flex items-center justify-center mx-auto">
            <Smartphone className="w-6 h-6 text-cyan-400" />
          </div>
          <h2 className="font-display text-lg font-semibold text-white">
            Connect an Authorized Android Device
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Enable USB Debugging on your phone (no root needed) and select it from the sidebar to apply real network and non-root controls.
          </p>
        </div>
      ) : null}

      {/* TAB 1: Network & DNS */}
      {selectedSerial && activeTab === 'network' ? (
        <div className="space-y-5">
          {/* Radio & IP Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Wi-Fi Radio</span>
                <Wifi className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-base font-semibold text-white">
                {netInfo ? (netInfo.wifiEnabled ? netInfo.wifiSsid || 'Enabled' : 'Disabled') : '—'}
              </div>
              {netInfo?.linkSpeedMbps ? (
                <div className="text-xs text-slate-400 tabular-nums">{netInfo.linkSpeedMbps}</div>
              ) : null}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleToggleRadio('wifi', true)}
                  disabled={busyAction === 'wifi-true'}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 cursor-pointer"
                >
                  Enable
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleRadio('wifi', false)}
                  disabled={busyAction === 'wifi-false'}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-[11px] font-medium text-rose-300 cursor-pointer"
                >
                  Disable
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Mobile Data</span>
                <Activity className="w-4 h-4 text-purple-400" />
              </div>
              <div className="text-base font-semibold text-white">
                {netInfo ? (netInfo.mobileDataEnabled ? 'Enabled' : 'Disabled') : '—'}
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleToggleRadio('data', true)}
                  disabled={busyAction === 'data-true'}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 cursor-pointer"
                >
                  Enable
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleRadio('data', false)}
                  disabled={busyAction === 'data-false'}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-[11px] font-medium text-rose-300 cursor-pointer"
                >
                  Disable
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Private DNS</span>
                <Globe className="w-4 h-4 text-pink-400" />
              </div>
              <div className="text-base font-semibold text-white capitalize">
                {netInfo?.privateDnsMode || '—'}
              </div>
              <div className="text-xs font-mono text-cyan-300 truncate">
                {netInfo?.privateDnsHostname || 'Default resolver'}
              </div>
            </div>

            <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4 space-y-1">
              <div className="text-xs text-slate-400">Active IPv4 Interfaces</div>
              {netInfo && netInfo.interfaces.length > 0 ? (
                <div className="space-y-1 pt-0.5">
                  {netInfo.interfaces.slice(0, 3).map((iface) => (
                    <div key={iface.name} className="text-xs font-mono text-cyan-300 tabular-nums">
                      {iface.name}: {iface.ipv4}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-400 pt-1">No active IPv4 lease</div>
              )}
            </div>
          </div>

          {/* Private DNS Control */}
          <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Private DNS (DNS-over-TLS, No Root)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure Android’s native encrypted DNS resolver for lower latency or ad/tracker filtering
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {DNS_PRESETS.map((preset) => (
                <button
                  key={preset.host}
                  type="button"
                  onClick={() => {
                    setDnsMode('hostname');
                    setDnsHostname(preset.host);
                    handleApplyDns('hostname', preset.host);
                  }}
                  disabled={busyAction === 'dns'}
                  className="px-3.5 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-xs font-medium text-white cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleApplyDns('opportunistic', '')}
                disabled={busyAction === 'dns'}
                className="px-3.5 py-2 rounded-xl bg-[#07050f] hover:bg-white/5 border border-purple-500/25 text-xs font-medium text-slate-200 cursor-pointer"
              >
                Automatic
              </button>
              <button
                type="button"
                onClick={() => handleApplyDns('off', '')}
                disabled={busyAction === 'dns'}
                className="px-3.5 py-2 rounded-xl bg-[#07050f] hover:bg-white/5 border border-purple-500/25 text-xs font-medium text-slate-300 cursor-pointer"
              >
                Off
              </button>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <input
                type="text"
                value={dnsHostname}
                onChange={(e) => {
                  setDnsMode('hostname');
                  setDnsHostname(e.target.value);
                }}
                placeholder="Custom DoT hostname (e.g. dns.adguard-dns.com)"
                className="flex-1 min-w-[240px] px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-cyan-200 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={() => handleApplyDns(dnsMode, dnsHostname)}
                disabled={busyAction === 'dns'}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                Apply DNS
              </button>
            </div>
          </div>

          {/* Ping Diagnostics & Global HTTP Proxy */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form
              onSubmit={handlePing}
              className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4"
            >
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Device Ping Diagnostics
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Measure real packet loss and latency directly from the handset
                </p>
              </div>
              <div className="flex gap-2.5">
                <input
                  type="text"
                  value={pingHost}
                  onChange={(e) => setPingHost(e.target.value)}
                  placeholder="1.1.1.1"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={pingCount}
                  onChange={(e) => setPingCount(Number(e.target.value))}
                  className="w-20 px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white tabular-nums"
                />
                <button
                  type="submit"
                  disabled={pinging}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {pinging ? 'Pinging...' : 'Ping'}
                </button>
              </div>
              {pingResult ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-4 text-xs font-mono text-cyan-300 tabular-nums">
                    <span>Loss: {pingResult.packetLossPercent ?? '—'}%</span>
                    <span>Min: {pingResult.minMs ?? '—'} ms</span>
                    <span>Avg: {pingResult.avgMs ?? '—'} ms</span>
                    <span>Max: {pingResult.maxMs ?? '—'} ms</span>
                  </div>
                  <pre className="rounded-xl bg-[#06040c] border border-purple-500/20 p-3 font-mono text-[11px] text-slate-300 max-h-44 overflow-y-auto whitespace-pre-wrap break-all">
                    {pingResult.rawOutput}
                  </pre>
                </div>
              ) : null}
            </form>

            <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Global HTTP Proxy
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Set or clear Android’s global HTTP proxy for debugging or local network routing
                </p>
              </div>
              <input
                type="text"
                value={proxyInput}
                onChange={(e) => setProxyInput(e.target.value)}
                placeholder="192.168.1.10:8080"
                className="w-full px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-cyan-200"
              />
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSaveProxy(proxyInput)}
                  disabled={busyAction === 'proxy'}
                  className="px-4 py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/45 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer"
                >
                  Apply Proxy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProxyInput('');
                    handleSaveProxy(':0');
                  }}
                  disabled={busyAction === 'proxy'}
                  className="px-4 py-2 rounded-xl bg-[#07050f] hover:bg-white/5 border border-purple-500/25 text-xs font-medium text-slate-300 cursor-pointer"
                >
                  Clear Proxy
                </button>
              </div>
              <div className="text-xs text-slate-400">
                Active value: <span className="font-mono text-slate-200">{netInfo?.httpProxy || 'None'}</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 2: Non-Root Tweaks & Display */}
      {selectedSerial && activeTab === 'performance' ? (
        <div className="space-y-5">
          {/* Animation Speed Presets */}
          <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  System Animation Scales
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Instantly make UI transitions feel faster without rooting
                </p>
              </div>
              <div className="text-xs font-mono text-cyan-300 tabular-nums">
                Current: {tweaks ? `${tweaks.windowAnimationScale}x / ${tweaks.transitionAnimationScale}x / ${tweaks.animatorDurationScale}x` : '—'}
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {[
                { scale: '0', label: '0x Instant' },
                { scale: '0.5', label: '0.5x Snappy' },
                { scale: '1', label: '1x Stock' },
                { scale: '1.5', label: '1.5x Smooth' },
              ].map((preset) => (
                <button
                  key={preset.scale}
                  type="button"
                  onClick={() => handleAnimationScale(preset.scale)}
                  disabled={busyAction === `anim-${preset.scale}`}
                  className="px-4 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-xs font-semibold text-white cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Display DPI, Refresh Rate & Timeout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Display Density & Resolution
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  Size: {tweaks?.wmSize || '—'} · Density: {tweaks?.wmDensity || '—'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <input
                  type="number"
                  min={160}
                  max={720}
                  value={dpiInput}
                  onChange={(e) => setDpiInput(e.target.value)}
                  className="w-28 px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => handleDisplay('set-density', dpiInput)}
                  disabled={busyAction === 'disp-set-density'}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer"
                >
                  Apply DPI
                </button>
                <button
                  type="button"
                  onClick={() => handleDisplay('reset-density')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-xs text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset DPI</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDisplay('reset-size')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-xs text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Size</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Peak Refresh Rate & Screen Timeout
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  Refresh: {tweaks?.peakRefreshRate || 'Default'} · Timeout: {tweaks ? `${Math.round(Number(tweaks.screenOffTimeoutMs) / 1000)}s` : '—'}
                </p>
              </div>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {[60, 90, 120, 144].map((hz) => (
                    <button
                      key={hz}
                      type="button"
                      onClick={() => handleDisplay('set-refresh-rate', String(hz))}
                      className="px-3.5 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-xs font-mono text-white cursor-pointer"
                    >
                      {hz} Hz
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { ms: '30000', label: '30s' },
                    { ms: '60000', label: '1 min' },
                    { ms: '300000', label: '5 min' },
                    { ms: '600000', label: '10 min' },
                  ].map((t) => (
                    <button
                      key={t.ms}
                      type="button"
                      onClick={() => handleDisplay('set-timeout', t.ms)}
                      className="px-3 py-1.5 rounded-xl bg-[#07050f] hover:bg-white/5 border border-purple-500/25 text-xs text-slate-200 cursor-pointer"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Non-Root Maintenance */}
          <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-display font-semibold text-white">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>Safe Non-Root Optimization</span>
              </div>
              <p className="text-xs text-slate-400">
                Trim temporary app caches and run Android’s built-in ART background optimization job
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => handleMaintenance('trim-caches')}
                disabled={busyAction === 'trim-caches'}
                className="px-4 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'trim-caches' ? 'Trimming...' : 'Trim Caches (512 MB)'}
              </button>
              <button
                type="button"
                onClick={() => handleMaintenance('bg-dexopt')}
                disabled={busyAction === 'bg-dexopt'}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'bg-dexopt' ? 'Optimizing...' : 'Run ART Dexopt'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 3: Apps & Non-Root Permission Manager */}
      {selectedSerial && activeTab === 'apps' ? (
        <div className="space-y-5">
          {/* Permission Granter */}
          <form
            onSubmit={handleGrantPerm}
            className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="w-4 h-4 text-cyan-400" />
              <span>Grant Non-Root ADB Permission (Shizuku / Automation Apps)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                type="text"
                value={selectedPkgForPerm}
                onChange={(e) => setSelectedPkgForPerm(e.target.value)}
                placeholder="e.g. moe.shizuku.privileged.api"
                className="px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white"
              />
              <select
                value={selectedPerm}
                onChange={(e) => setSelectedPerm(e.target.value)}
                className="px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-xs text-white"
              >
                {PERMISSION_OPTIONS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busyAction === 'grant'}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'grant' ? 'Granting...' : 'Grant Permission'}
              </button>
            </div>
          </form>

          {/* Package List */}
          <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 overflow-hidden">
            <div className="p-4 border-b border-purple-500/15 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#07050f] border border-purple-500/20">
                {(['user', 'system', 'disabled'] as const).map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => setPkgScope(scope)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                      pkgScope === scope
                        ? 'bg-purple-600/35 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {scope}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pkgSearch}
                  onChange={(e) => setPkgSearch(e.target.value)}
                  placeholder="Filter package name..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#07050f] border border-purple-500/25 text-xs text-white"
                />
              </div>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-purple-500/10">
              {loadingPkgs ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading packages from device...</div>
              ) : filteredPackages.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">No matching packages found.</div>
              ) : (
                filteredPackages.map((pkg) => (
                  <div
                    key={pkg.packageName}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-purple-500/5"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedPkgForPerm(pkg.packageName)}
                      className="font-mono text-slate-200 hover:text-cyan-300 text-left break-all cursor-pointer"
                      title="Click to populate permission target"
                    >
                      {pkg.packageName}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePackageAction(pkg.packageName, 'force-stop')}
                        className="px-2.5 py-1 rounded-lg bg-[#07050f] border border-purple-500/25 text-slate-200 hover:text-white cursor-pointer"
                      >
                        Force Stop
                      </button>
                      {pkg.disabled ? (
                        <button
                          type="button"
                          onClick={() => handlePackageAction(pkg.packageName, 'enable')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 cursor-pointer"
                        >
                          Enable
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (pkg.scope === 'system') {
                              setConfirmDisablePkg(pkg.packageName);
                            } else {
                              handlePackageAction(pkg.packageName, 'disable-user');
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 cursor-pointer"
                        >
                          Disable
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirm Disable System Package Modal */}
      {confirmDisablePkg ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#100a21] border border-amber-500/40 p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-300">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-display text-base font-semibold">Disable System Package?</h3>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              Disabling <span className="font-mono text-cyan-300">{confirmDisablePkg}</span> for user 0 is reversible from the Disabled tab, but disabling core Android system services can cause crashes until re-enabled.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDisablePkg(null)}
                className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmDisablePkg;
                  setConfirmDisablePkg(null);
                  handlePackageAction(target, 'disable-user');
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 cursor-pointer"
              >
                Disable Package
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
