import { type DragEvent, useEffect, useState } from 'react';
import { CheckCircle2, FileUp, FolderUp, Trash2, XCircle } from 'lucide-react';
import { api } from '../../lib/api';

interface QueuedTransfer {
  id: string;
  file: File;
  status: 'queued' | 'transferring' | 'completed' | 'failed';
  progress: number;
  speedBps: number;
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

  useEffect(() => {
    if (defaultDestination) {
      setDestination(defaultDestination);
    }
  }, [defaultDestination]);

  const enqueueFiles = (files: FileList | File[]) => {
    const additions: QueuedTransfer[] = Array.from(files).map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      status: 'queued',
      progress: 0,
      speedBps: 0,
    }));
    setQueue((prev) => [...prev, ...additions]);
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
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'transferring', progress: 0, resultMessage: undefined } : q
        )
      );

      try {
        const res = await api.pushFile(
          selectedSerial,
          item.file,
          destination,
          (pct, _loaded, _total, speedBps) => {
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, progress: pct, speedBps } : q))
            );
          }
        );

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: res.ok ? 'completed' : 'failed',
                  progress: res.ok ? 100 : q.progress,
                  resultMessage: res.output,
                }
              : q
          )
        );
        onNotify(
          res.ok ? 'success' : 'error',
          res.ok ? `Transferred ${item.file.name}` : `Failed ${item.file.name}`,
          res.output
        );
      } catch (err) {
        const msg = (err as Error).message;
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'failed', resultMessage: msg } : q
          )
        );
        onNotify('error', `Failed ${item.file.name}`, msg);
      }
    }
    setTransferringAll(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">File Transfer</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Push ZIP, APK, IMG, and general packages via real ADB push
          </p>
        </div>
        <button
          type="button"
          onClick={startTransfers}
          disabled={transferringAll || queue.length === 0 || !selectedSerial}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
        >
          <FolderUp className="w-4 h-4" />
          <span>{transferringAll ? 'Transferring...' : 'Start Transfer'}</span>
        </button>
      </div>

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
        <div className="flex items-center gap-2">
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
          Supports multiple simultaneous file selection with live transfer telemetry
        </p>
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
                    <div className="text-sm font-medium text-white truncate">{item.file.name}</div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      {formatBytes(item.file.size)}
                      {item.speedBps > 0 ? ` · ${formatBytes(item.speedBps)}/s` : ''}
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
                        : 'bg-gradient-to-r from-purple-500 to-cyan-400'
                    }`}
                    style={{ width: `${item.progress}%` }}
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
