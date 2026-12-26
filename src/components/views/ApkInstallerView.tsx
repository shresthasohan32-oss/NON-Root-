import { type ChangeEvent, type DragEvent, useState } from 'react';
import { CheckCircle2, PackagePlus, Play, ShieldCheck, Upload, XCircle } from 'lucide-react';
import type { ApkMetadata, OperationRecord } from '../../../shared/types';
import { api } from '../../lib/api';

interface ApkInstallerViewProps {
  selectedSerial: string | null;
  apkHistory: OperationRecord[];
  onRefreshHistory: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function ApkInstallerView({
  selectedSerial,
  apkHistory,
  onRefreshHistory,
  onNotify,
}: ApkInstallerViewProps) {
  const [dragging, setDragging] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [reinstall, setReinstall] = useState(true);
  const [apkMeta, setApkMeta] = useState<ApkMetadata | null>(null);
  const [installResult, setInstallResult] = useState<{ ok: boolean; output: string } | null>(null);

  const inspectFile = async (file: File) => {
    setInspecting(true);
    setInstallResult(null);
    try {
      const meta = await api.inspectApk(file);
      setApkMeta(meta);
      onNotify(
        'info',
        'APK Parsed',
        meta.packageName ? `${meta.packageName} (${meta.versionName || 'v?'})` : file.name
      );
    } catch (err) {
      onNotify('error', 'APK Inspection Error', (err as Error).message);
    } finally {
      setInspecting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) inspectFile(file);
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) inspectFile(file);
    e.target.value = '';
  };

  const handleInstall = async () => {
    if (!selectedSerial || !apkMeta?.stagedId) {
      onNotify('warning', 'Missing Device or APK', 'Connect an authorized ADB device and load an APK first.');
      return;
    }
    setInstalling(true);
    setInstallResult(null);
    try {
      const res = await api.installApk(selectedSerial, apkMeta.stagedId, reinstall);
      setInstallResult({ ok: res.ok, output: res.output });
      onNotify(
        res.ok ? 'success' : 'error',
        res.ok ? 'APK Installed Successfully' : 'APK Installation Failed',
        res.output
      );
      onRefreshHistory();
    } catch (err) {
      const msg = (err as Error).message;
      setInstallResult({ ok: false, output: msg });
      onNotify('error', 'Install Error', msg);
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">APK Installer</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Inspect AndroidManifest metadata and deploy packages using real ADB install
          </p>
        </div>
        <button
          type="button"
          onClick={handleInstall}
          disabled={installing || !apkMeta?.stagedId || !selectedSerial}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <Play className="w-4 h-4" />
          <span>{installing ? 'Installing via ADB...' : 'Install Application'}</span>
        </button>
      </div>

      {/* Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed p-9 text-center transition-colors ${
          dragging
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-purple-500/30 bg-[#0e091d]/75 hover:border-purple-400/50'
        }`}
      >
        <PackagePlus className="w-9 h-9 text-cyan-400 mx-auto mb-3" />
        <h2 className="font-display text-base font-semibold text-white">
          Drop an APK file here or browse from disk
        </h2>
        <p className="text-xs text-slate-400 mt-1 mb-4">
          Extracts package identifier, version, SDK targets, signature status, and SHA-256
        </p>
        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          <span>{inspecting ? 'Parsing APK...' : 'Browse APK'}</span>
          <input type="file" accept=".apk" onChange={handleFileInput} className="hidden" />
        </label>
      </div>

      {/* Inspected APK Metadata */}
      {apkMeta ? (
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                {apkMeta.appName || apkMeta.fileName}
              </h3>
              <div className="text-xs font-mono text-cyan-300 mt-0.5">
                {apkMeta.packageName || 'Package name unavailable'}
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={reinstall}
                onChange={(e) => setReinstall(e.target.checked)}
                className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
              />
              <span>Allow replace / update (-r)</span>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
            <div className="p-3 rounded-xl bg-[#07050f] border border-purple-500/15">
              <div className="text-slate-400">File Size</div>
              <div className="mt-1 font-semibold text-white tabular-nums">
                {(apkMeta.fileSize / (1024 * 1024)).toFixed(2)} MB
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#07050f] border border-purple-500/15">
              <div className="text-slate-400">Version</div>
              <div className="mt-1 font-semibold text-white tabular-nums">
                {apkMeta.versionName || '—'} {apkMeta.versionCode ? `(${apkMeta.versionCode})` : ''}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#07050f] border border-purple-500/15">
              <div className="text-slate-400">SDK Target</div>
              <div className="mt-1 font-semibold text-white tabular-nums">
                Min {apkMeta.minSdk || '—'} / Target {apkMeta.targetSdk || '—'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#07050f] border border-purple-500/15">
              <div className="text-slate-400">Signature</div>
              <div className="mt-1 font-semibold text-white flex items-center gap-1">
                <ShieldCheck className={`w-3.5 h-3.5 ${apkMeta.hasSignature ? 'text-emerald-400' : 'text-amber-300'}`} />
                <span>{apkMeta.hasSignature ? 'Signed' : 'Unsigned / v2+'}</span>
              </div>
            </div>
          </div>

          <div className="text-xs font-mono text-slate-400 break-all">
            SHA-256: {apkMeta.sha256}
          </div>

          {installing ? (
            <div className="space-y-1.5">
              <div className="text-xs text-cyan-300">Deploying via adb install...</div>
              <div className="h-1.5 rounded-full bg-[#07050f] overflow-hidden">
                <div className="h-full w-2/3 bg-gradient-to-r from-purple-500 to-cyan-400 animate-pulse" />
              </div>
            </div>
          ) : null}

          {installResult ? (
            <div
              className={`rounded-xl p-4 border text-xs flex items-start gap-2.5 ${
                installResult.ok
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
              }`}
            >
              {installResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <pre className="font-mono whitespace-pre-wrap break-all">{installResult.output}</pre>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Installation History */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 overflow-hidden">
        <div className="p-4 border-b border-purple-500/15">
          <h3 className="font-display text-sm font-semibold text-white">
            Recent APK Installations ({apkHistory.length})
          </h3>
        </div>
        {apkHistory.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No APK installations recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-purple-500/10">
            {apkHistory.slice(0, 10).map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-medium text-white">{item.operationName}</div>
                  <div className="text-slate-400 mt-0.5">
                    {item.deviceSerial} · {new Date(item.createdAt).toLocaleString()}
                  </div>
                </div>
                <span
                  className={`font-semibold ${
                    item.status === 'success' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {item.status.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
