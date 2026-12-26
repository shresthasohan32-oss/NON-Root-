import { type ChangeEvent, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  HardDrive,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { ImageInspectionResult, PartitionCategory } from '../../../shared/types';
import { api } from '../../lib/api';

const PARTITION_CATEGORIES: Array<{
  id: PartitionCategory;
  description: string;
}> = [
  { id: 'boot.img', description: 'Primary Android kernel and ramdisk image' },
  { id: 'init_boot.img', description: 'Generic ramdisk partition (Android 13+ GKI)' },
  { id: 'vbmeta.img', description: 'Android Verified Boot (AVB) root metadata' },
  { id: 'vendor_boot.img', description: 'Vendor kernel modules and bootconfig' },
  { id: 'system.img', description: 'Read-only Android framework & system filesystem' },
  { id: 'super.img', description: 'Dynamic partition container (system, vendor, product)' },
];

interface PartitionManagerViewProps {
  fastbootSerials: string[];
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function PartitionManagerView({ fastbootSerials, onNotify }: PartitionManagerViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<PartitionCategory>('boot.img');
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<ImageInspectionResult | null>(null);
  const [fastbootVars, setFastbootVars] = useState<Record<string, string> | null>(null);
  const [loadingVars, setLoadingVars] = useState(false);

  const handleImagePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setInspecting(true);
    try {
      const res = await api.inspectPartitionImage(file, selectedCategory);
      setInspection(res);
      onNotify(
        res.compatible ? 'success' : 'warning',
        `Verified ${selectedCategory}`,
        res.detectedFormat
      );
    } catch (err) {
      onNotify('error', 'Image Inspection Failed', (err as Error).message);
    } finally {
      setInspecting(false);
      e.target.value = '';
    }
  };

  const handleReadFastbootVars = async () => {
    const serial = fastbootSerials[0];
    if (!serial) {
      onNotify('warning', 'No Fastboot Device', 'Boot a device into Fastboot mode to inspect partition slots.');
      return;
    }
    setLoadingVars(true);
    try {
      const data = await api.getFastbootVars(serial);
      setFastbootVars(data.vars);
      onNotify('info', 'Fastboot Variables Loaded', `Read ${Object.keys(data.vars).length} variables.`);
    } catch (err) {
      onNotify('error', 'Fastboot Read Failed', (err as Error).message);
    } finally {
      setLoadingVars(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Partition Manager</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Verify partition image signatures, alignment, SHA-256 integrity, and slot metadata
          </p>
        </div>
        <button
          type="button"
          onClick={handleReadFastbootVars}
          disabled={loadingVars}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/25 border border-purple-400/35 text-sm font-medium text-white cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loadingVars ? 'animate-spin' : ''}`} />
          <span>Query Fastboot Partitions</span>
        </button>
      </div>

      {/* Safety Policy Banner */}
      <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-3 text-xs text-rose-100">
        <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">Destructive Protection Active:</span> Automatic partition flashing, bootloader unlocking, userdata wiping, and verified-boot tampering are permanently disabled to prevent bricking. Only non-destructive image header and checksum verification runs here.
        </div>
      </div>

      {/* 6 Partition Categories */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {PARTITION_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`text-left rounded-xl p-4 border transition-all cursor-pointer ${
                active
                  ? 'bg-purple-600/25 border-cyan-400/50 text-white'
                  : 'bg-[#0e091d]/90 border-purple-500/20 text-slate-300 hover:border-purple-400/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-cyan-300">{cat.id}</span>
                <HardDrive className="w-4 h-4 text-purple-400" />
              </div>
              <p className="text-xs text-slate-400 mt-1.5">{cat.description}</p>
            </button>
          );
        })}
      </div>

      {/* Image Selector & Verification Result */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Inspect <span className="font-mono text-cyan-300">{selectedCategory}</span> Image
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Computes SHA-256 hash and parses ANDROID!, VNDRBOOT, AVB0, or Sparse headers
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer">
            <FileSearch className="w-4 h-4" />
            <span>{inspecting ? 'Analyzing...' : `Select ${selectedCategory}`}</span>
            <input type="file" accept=".img,.bin" onChange={handleImagePick} className="hidden" />
          </label>
        </div>

        {inspection ? (
          <div className="rounded-xl bg-[#07050f] border border-purple-500/20 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white">{inspection.fileName}</div>
                <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  {(inspection.fileSize / (1024 * 1024)).toFixed(2)} MB · Magic:{' '}
                  <span className="font-mono text-cyan-300">{inspection.magicSignature}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold">
                {inspection.compatible ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Header Matches {inspection.category}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Header Mismatch</span>
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#0e091d] border border-purple-500/15">
                <div className="text-slate-400">Detected Format</div>
                <div className="text-white font-medium mt-0.5">{inspection.detectedFormat}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#0e091d] border border-purple-500/15">
                <div className="text-slate-400">4096-Byte Alignment</div>
                <div className="text-white font-medium mt-0.5">
                  {inspection.pageAligned ? 'Aligned' : 'Unaligned'}
                </div>
              </div>
            </div>

            <div className="text-xs font-mono text-slate-300 break-all">
              SHA-256: {inspection.sha256}
            </div>

            {inspection.warnings.length > 0 ? (
              <div className="text-xs text-amber-300 space-y-1">
                {inspection.warnings.map((w) => (
                  <div key={w}>• {w}</div>
                ))}
              </div>
            ) : null}

            <div className="pt-3 border-t border-purple-500/15 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Direct flashing remains locked for device safety.
              </span>
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-500 text-xs font-medium cursor-not-allowed"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Flash Locked</span>
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {fastbootVars ? (
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5">
          <h3 className="font-display text-sm font-semibold text-white mb-3">
            Fastboot Partition Variables
          </h3>
          <div className="max-h-64 overflow-y-auto divide-y divide-purple-500/10 text-xs font-mono">
            {Object.entries(fastbootVars).map(([k, v]) => (
              <div key={k} className="py-1.5 flex justify-between gap-4">
                <span className="text-purple-300">{k}</span>
                <span className="text-slate-200">{v}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
