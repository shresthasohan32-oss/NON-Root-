import { type DragEvent, useEffect, useState } from 'react';
import { CheckCircle2, FileUp, FolderUp, Trash2, Wifi, XCircle, Zap } from 'lucide-react';
import { api, getMemoryToken } from '../../lib/api';

interface QueuedTransfer {
  id: string;
  name: string;
  size: number;
  file?: File;
  localPath?: string;
  status: 'queued' | 'transferring' | 'completed' | 'failed';
  progress: number;
  speedLabel: string;
  resultMessage?: string;
}

interface FileTransferViewProps {
  selectedSerial: string | null;
  defaultDestination: string;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function FileTransferView({
  selectedSerial,
  defaultDestination,
  onNotify,
}: FileTransferViewProps) {
  const [destination, setDestination] = useState(defaultDestination || '/sdcard/Download/');
  const [queue, setQueue] = useState<QueuedTransfer[]>([]);
  const [dragging, setDragging] = useState(false);
  const [transferringAll, setTransferringAll] = useState(false);
  const isDesktop = Boolean(window.kxnlyDesktop?.isDesktop);
  const isWireless = Boolean(selectedSerial && selectedSerial.includes(':'));

  useEffect(() => {
    if (defaultDestination) {
      setDestination(defaultDestination);
    }
  }, [defaultDestination]);

  useEffect(() => {
    if (!window.kxnlyDesktop?.onTransferProgress) return;
    return window.kxnlyDesktop.onTransferProgress(({ localPath, pct, speedText }) => {
      setQueue((prev) =>
        prev.map((q) =>
          q.localPath === localPath && q.status === 'transferring'
            ? { ...q, progress: pct, speedLabel: speedText || q.speedLabel }
            : q
        )
      );
    });
  }, []);

  const enqueueFiles = (files: FileList | File[]) => {
    const additions: QueuedTransfer[] = Array.from(files).map((file) => {
      const localPath = window.kxnlyDesktop?.getPathForFile?.(file) || undefined;
      return {
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        size: file.size,
        file,
        localPath,
        status: 'queued',
        progress: 0,
        speedLabel: '',
      };
    });
    setQueue((prev) => [...prev, ...additions]);
  };

  const handleDesktopBrowse = async () => {
    if (!window.kxnlyDesktop?.pickFile) return;
    try {
      const picked = await window.kxnlyDesktop.pickFile({
        title: 'Select Files to Push to Android',
        multi: true,
        token: getMemoryToken(),
      });
      if (picked.length > 0) {
        const additions: QueuedTransfer[] = picked.map((p) => ({
          id: `${p.name}-${p.size}-${Math.random().toString(36).slice(2, 8)}`,
          name: p.name,
          size: p.size,
          localPath: p.path,
          status: 'queued',
          progress: 0,
          speedLabel: '',
        }));
        setQueue((prev) => [...prev, ...additions]);
      }
    } catch (err) {
      onNotify('error', 'File Picker Error', (err as Error).message);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  const startTransfers = async () => {
    if (!selectedSerial) {
      onNotify('warning', 'No Device Selected', 'Connect an authorized ADB device before transferring files.');
      return;
    }
    const pending = queue.filter((q) => q.status === 'queued' || q.status === 'failed');
    if (pending.length === 0) return;

    setTransferringAll(true);
    for (const item of pending) {
      const startedAt = Date.now();
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, status: 'transferring', progress: 0, speedLabel: '', resultMessage: undefined }
            : q
        )
      );

      try {
        let res: { ok: boolean; remotePath: string; output: string; durationMs: number };

        if (item.localPath && window.kxnlyDesktop?.pushLocalFile) {
          // Direct zero-copy desktop ADB push (skips HTTP upload & temp staging disk copy)
          res = await window.kxnlyDesktop.pushLocalFile({
            serial: selectedSerial,
            localPath: item.localPath,
            destination,
            token: getMemoryToken(),
          });
        } else if (item.file) {
          res = await api.pushFile(
            selectedSerial,
            item.file,
            destination,
            (pct, _loaded, _total, speedBps) => {
              setQueue((prev) =>
                prev.map((q) =>
                  q.id === item.id
                    ? { ...q, progress: pct, speedLabel: speedBps > 0 ? `${formatBytes(speedBps)}/s` : '' }
                    : q
                )
              );
            }
          );
        } else {
          throw new Error('File source is no longer available. Please re-select the file.');
        }

        const elapsedSec = Math.max(0.05, (Date.now() - startedAt) / 1000);
        const avgSpeed = item.size > 0 ? `${formatBytes(item.size / elapsedSec)}/s avg` : '';

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: res.ok ? 'completed' : 'failed',
                  progress: res.ok ? 100 : q.progress,
                  speedLabel: res.ok ? avgSpeed : q.speedLabel,
                  resultMessage: res.output,
                }
              : q
          )
        );
        onNotify(
          res.ok ? 'success' : 'error',
          res.ok ? `Transferred ${item.name}` : `Failed ${item.name}`,
          res.output
        );
      } catch (err) {
        const msg = (err as Error).message;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'failed', resultMessage: msg } : q
          )
        );
        onNotify('error', `Failed ${item.name}`, msg);
      }
    }
    setTransferringAll(false);
  };

  const hasPending = queue.some((q) => q.status === 'queued' || q.status === 'failed');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">File Transfer</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Direct uncompressed ADB push (<span className="font-mono">-Z</span>) for maximum USB transfer speed
          </p>
        </div>
        <button
          type="button"
          onClick={startTransfers}
          disabled={transferringAll || !hasPending || !selectedSerial}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <FolderUp className="w-4 h-4" />
          <span>{transferringAll ? 'Transferring...' : 'Start Transfer'}</span>
        </button>
      </div>

      {isWireless ? (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-100">
          <Wifi className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Connected over <strong>Wireless ADB</strong> ({selectedSerial}). Wi-Fi ADB can be 5–15× slower than a USB cable — for 200+ MB files, plug in via USB for transfers in ~10–60 seconds.
          </span>
        </div>
      ) : isDesktop ? (
        <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-4 py-2.5 flex items-center gap-2 text-xs text-cyan-100">
          <Zap className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>Direct desktop zero-copy mode active — pushes straight from disk with compression disabled.</span>
        </div>
      ) : null}

      {/* Destination Path */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[260px]">
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Device Destination Directory
          </label>
          <input
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-sm text-cyan-300 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {['/sdcard/Download/', '/sdcard/Documents/', '/data/local/tmp/'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setDestination(preset)}
              className={`px-3 py-2 rounded-lg text-xs font-mono border cursor-pointer transition-colors ${
                destination === preset
                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                  : 'bg-[#07050f] border-purple-500/20 text-slate-400 hover:text-white'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
          dragging
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-purple-500/30 bg-[#0e091d]/70 hover:border-purple-400/50'
        }`}
      >
        <FileUp className="w-9 h-9 text-cyan-400 mx-auto mb-3" />
        <h2 className="font-display text-base font-semibold text-white">
          Drop ZIP, APK, IMG, or any files here
        </h2>
        <p className="text-xs text-slate-400 mt-1 mb-4">
          {isDesktop
            ? 'Streams directly from disk to Android via raw ADB push (no temp copy overhead)'
            : 'Supports multiple simultaneous file selection with live transfer telemetry'}
        </p>
        {isDesktop ? (
          <button
            type="button"
            onClick={() => void handleDesktopBrowse()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer"
          >
            <span>Browse Files</span>
          </button>
        ) : (
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/25 hover:bg-purple-600/35 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer">
            <span>Browse Files</span>
            <input
              type="file"
              multiple
              onChange={(e) => {
                if (e.target.files) enqueueFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
        )}
      </div>

      {/* Transfer Queue */}
      {queue.length > 0 ? (
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 overflow-hidden">
          <div className="p-4 border-b border-purple-500/15 flex items-center justify-between">
            <span className="font-display text-sm font-semibold text-white">
              Transfer Queue ({queue.length})
            </span>
            <button
              type="button"
              onClick={() => setQueue([])}
              disabled={transferringAll}
              className="text-xs text-slate-400 hover:text-rose-300 cursor-pointer"
            >
              Clear List
            </button>
          </div>
          <div className="divide-y divide-purple-500/10">
            {queue.map((item) => (
              <div key={item.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{item.name}</div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      {formatBytes(item.size)}
                      {item.speedLabel ? ` · ${item.speedLabel}` : ''}
                      {item.localPath ? ' · Direct Disk' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {item.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Done</span>
                      </span>
                    ) : item.status === 'failed' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400">
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Failed</span>
                      </span>
                    ) : item.status === 'transferring' && item.localPath && item.progress === 0 ? (
                      <span className="text-xs font-mono text-cyan-300 animate-pulse">
                        Streaming to Android...
                      </span>
                    ) : item.status === 'transferring' && item.progress >= 100 ? (
                      <span className="text-xs font-mono text-cyan-300 animate-pulse">
                        Pushing to Android...
                      </span>
                    ) : (
                      <span className="text-xs font-mono text-cyan-300 tabular-nums">
                        {item.progress}%
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={item.status === 'transferring'}
                      onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                      className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-[#07050f] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      item.status === 'failed'
                        ? 'bg-rose-500'
                        : item.status === 'completed'
                        ? 'bg-emerald-400'
                        : item.status === 'transferring' && item.localPath && item.progress === 0
                        ? 'w-2/3 bg-gradient-to-r from-purple-500 to-cyan-400 animate-pulse'
                        : 'bg-gradient-to-r from-purple-500 to-cyan-400'
                    }`}
                    style={
                      item.status === 'transferring' && item.localPath && item.progress === 0
                        ? undefined
                        : { width: `${item.progress}%` }
                    }
                  />
                </div>
                {item.resultMessage ? (
                  <div className="text-xs font-mono text-slate-400 break-all">
                    {item.resultMessage}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
