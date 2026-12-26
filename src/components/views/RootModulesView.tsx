import { type ChangeEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type { ModuleZipInspection, RootDetectionResult } from '../../../shared/types';
import { api } from '../../lib/api';

interface RootModulesViewProps {
  selectedSerial: string | null;
  defaultDestination?: string;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function RootModulesView({
  selectedSerial,
  defaultDestination = '/sdcard/Download/',
  onNotify,
}: RootModulesViewProps) {
  const [detecting, setDetecting] = useState(false);
  const [rootResult, setRootResult] = useState<RootDetectionResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [moduleInfo, setModuleInfo] = useState<ModuleZipInspection | null>(null);
  const [transferring, setTransferring] = useState(false);
  const [transferDest, setTransferDest] = useState(defaultDestination);

  useEffect(() => {
    if (defaultDestination) {
      setTransferDest(defaultDestination);
    }
  }, [defaultDestination]);

  const handleDetectRoot = async () => {
    if (!selectedSerial) {
      onNotify('warning', 'No Device Selected', 'Connect an authorized ADB device first.');
      return;
    }
    setDetecting(true);
    try {
      const res = await api.detectRoot(selectedSerial);
      setRootResult(res);
      onNotify('info', 'Root Inspection Complete', `Status: ${res.rootAccess.replace('_', ' ')}`);
    } catch (err) {
      onNotify('error', 'Detection Failed', (err as Error).message);
    } finally {
      setDetecting(false);
    }
  };

  const handlePickModuleZip = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInspecting(true);
    try {
      const info = await api.inspectModuleZip(file);
      setModuleInfo(info);
      onNotify(
        info.isValidModuleZip ? 'success' : 'warning',
        info.isValidModuleZip ? 'Valid Module Archive' : 'Incomplete Module ZIP',
        info.name || file.name
      );
    } catch (err) {
      onNotify('error', 'Inspection Failed', (err as Error).message);
    } finally {
      setInspecting(false);
      e.target.value = '';
    }
  };

  const handlePushModule = async () => {
    if (!selectedSerial || !moduleInfo?.stagedId) {
      onNotify('warning', 'Missing Device or Archive', 'Select both a connected device and a module ZIP.');
      return;
    }
    setTransferring(true);
    try {
      const res = await api.transferModuleZip(selectedSerial, moduleInfo.stagedId, transferDest);
      if (res.ok) {
        onNotify('success', 'Module Transferred', `Saved to ${res.remotePath}`);
      } else {
        onNotify('error', 'Transfer Failed', res.output);
      }
    } catch (err) {
      onNotify('error', 'Transfer Error', (err as Error).message);
    } finally {
      setTransferring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Root & Modules</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Verify Magisk, KernelSU, and APatch environments and stage verified module archives
          </p>
        </div>
        <button
          type="button"
          onClick={handleDetectRoot}
          disabled={detecting || !selectedSerial}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${detecting ? 'animate-spin' : ''}`} />
          <span>{detecting ? 'Inspecting...' : 'Scan Root Status'}</span>
        </button>
      </div>

      {/* Safety Notice */}
      <div className="rounded-xl bg-purple-500/10 border border-purple-400/30 px-4 py-3.5 flex items-start gap-3 text-xs text-slate-200">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-white">Official Device-Supported Workflow:</span>{' '}
          KxnLy Tool Ultimate never performs blind exploits or bootloader bypasses. Install modules through your device’s authorized Magisk, KernelSU, or APatch manager after verifying archive integrity.
        </div>
      </div>

      {/* Detection Results */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          { label: 'Root Access', value: rootResult ? rootResult.rootAccess.replace('_', ' ') : 'Not Scanned' },
          { label: 'Magisk', value: rootResult?.magiskVersion || 'Not Detected' },
          { label: 'KernelSU', value: rootResult?.kernelsuVersion || 'Not Detected' },
          { label: 'APatch', value: rootResult?.apatchVersion || 'Not Detected' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4"
          >
            <div className="text-xs text-slate-400">{card.label}</div>
            <div className="mt-1.5 font-display text-base font-semibold text-white capitalize">
              {card.value}
            </div>
          </div>
        ))}
      </div>

      {rootResult?.notes && rootResult.notes.length > 0 ? (
        <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-4 text-xs text-slate-300 space-y-1">
          {rootResult.notes.map((n) => (
            <div key={n}>{n}</div>
          ))}
        </div>
      ) : null}

      {/* Installed Modules Table */}
      {rootResult && rootResult.modules.length > 0 ? (
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 overflow-hidden">
          <div className="p-4 border-b border-purple-500/15">
            <h2 className="font-display text-base font-semibold text-white">
              Installed Modules ({rootResult.modules.length})
            </h2>
          </div>
          <div className="divide-y divide-purple-500/10">
            {rootResult.modules.map((mod) => (
              <div key={mod.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white">
                    {mod.name}{' '}
                    <span className="text-xs font-mono text-cyan-300">{mod.version}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {mod.id} · Author: {mod.author}
                  </div>
                  {mod.description ? (
                    <div className="text-xs text-slate-300 mt-1">{mod.description}</div>
                  ) : null}
                </div>
                <span
                  className={`text-xs font-semibold ${
                    mod.enabled ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {mod.enabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Module ZIP Inspector & Transfer */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Module ZIP Verification & Transfer
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Inspect module.prop metadata and push verified module ZIPs to device storage
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer">
            <FileArchive className="w-4 h-4 text-cyan-400" />
            <span>{inspecting ? 'Inspecting...' : 'Select Module ZIP'}</span>
            <input
              type="file"
              accept=".zip"
              onChange={handlePickModuleZip}
              className="hidden"
            />
          </label>
        </div>

        {moduleInfo ? (
          <div className="rounded-xl bg-[#07050f]/90 border border-purple-500/20 p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  {moduleInfo.isValidModuleZip ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                  )}
                  <span>{moduleInfo.name || moduleInfo.fileName}</span>
                </div>
                <div className="text-xs text-slate-400 mt-1 font-mono">
                  ID: {moduleInfo.id || 'Missing'} · Version: {moduleInfo.version || '—'} ·{' '}
                  {(moduleInfo.fileSize / 1024).toFixed(1)} KB
                </div>
              </div>
              <ShieldCheck className="w-5 h-5 text-cyan-400" />
            </div>

            <div className="text-xs text-slate-300 font-mono break-all">
              SHA-256: {moduleInfo.sha256}
            </div>

            {moduleInfo.warnings.length > 0 ? (
              <div className="text-xs text-amber-300 space-y-1">
                {moduleInfo.warnings.map((w) => (
                  <div key={w}>Warning: {w}</div>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-purple-500/15">
              <input
                type="text"
                value={transferDest}
                onChange={(e) => setTransferDest(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#0e091d] border border-purple-500/25 text-xs font-mono text-white"
              />
              <button
                type="button"
                onClick={handlePushModule}
                disabled={transferring || !selectedSerial}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{transferring ? 'Pushing via ADB...' : 'Push Module to Device'}</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
