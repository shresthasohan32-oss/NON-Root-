import { useEffect, useRef, useState } from 'react';
import { Download, Terminal as TerminalIcon, Trash2 } from 'lucide-react';
import type { LogEntry } from '../../../shared/types';
import { getMemoryToken } from '../../lib/api';

interface TerminalViewProps {
  logs: LogEntry[];
  onClearLogs: () => Promise<void>;
  compact?: boolean;
  onNotify?: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function TerminalView({ logs, onClearLogs, compact, onNotify }: TerminalViewProps) {
  const [autoScroll, setAutoScroll] = useState(true);
  const [filterLevel, setFilterLevel] = useState<'all' | LogEntry['level']>('all');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const visibleLogs =
    filterLevel === 'all' ? logs : logs.filter((l) => l.level === filterLevel);

  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [visibleLogs.length, autoScroll]);

  const handleExportTxt = async () => {
    try {
      const token = getMemoryToken();
      const res = await fetch('/api/logs/export', {
        credentials: 'include',
        headers: {
          'X-Requested-With': 'KxnLy-Client',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        onNotify?.('error', 'Export Failed', `Server returned status ${res.status}.`);
        return;
      }
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kxnly-logs-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('success', 'Logs Exported', 'Saved terminal logs as TXT.');
    } catch (err) {
      onNotify?.('error', 'Export Failed', (err as Error).message);
    }
  };

  const levelColor = (level: LogEntry['level']) => {
    switch (level) {
      case 'success':
        return 'text-emerald-400';
      case 'warning':
        return 'text-amber-300';
      case 'error':
        return 'text-rose-400';
      case 'command':
        return 'text-purple-300';
      default:
        return 'text-cyan-300';
    }
  };

  return (
    <div className={`flex flex-col ${compact ? 'h-56' : 'h-[calc(100vh-11rem)]'} rounded-2xl bg-[#06040d] border border-purple-500/25 overflow-hidden`}>
      {/* Terminal Toolbar */}
      <div className="px-4 py-2.5 bg-[#0c0819] border-b border-purple-500/20 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <TerminalIcon className="w-4 h-4 text-cyan-400" />
          <span className="font-display text-sm font-semibold text-white">
            Live Operations Terminal
          </span>
          <span className="text-xs text-slate-400 tabular-nums">({visibleLogs.length})</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterLevel}
            onChange={(e) => setFilterLevel(e.target.value as 'all' | LogEntry['level'])}
            className="px-2.5 py-1 rounded-lg bg-[#06040d] border border-purple-500/25 text-xs text-slate-200"
          >
            <option value="all">All Levels</option>
            <option value="info">Info</option>
            <option value="command">Commands</option>
            <option value="success">Success</option>
            <option value="warning">Warnings</option>
            <option value="error">Errors</option>
          </select>

          <button
            type="button"
            onClick={() => setAutoScroll((prev) => !prev)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
              autoScroll
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                : 'bg-[#06040d] border-purple-500/20 text-slate-400'
            }`}
          >
            Auto-Scroll: {autoScroll ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={handleExportTxt}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/30 text-xs font-medium text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export Logs</span>
          </button>

          <button
            type="button"
            onClick={() => onClearLogs()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-medium text-rose-200 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* Log Output */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-1.5 bg-gradient-to-b from-[#06040d] to-[#0b0617]"
      >
        {visibleLogs.length === 0 ? (
          <div className="text-slate-500 py-8 text-center">
            No operational logs captured yet.
          </div>
        ) : (
          visibleLogs.map((entry) => (
            <div key={entry.id} className="flex items-start gap-2.5 leading-relaxed">
              <span className="text-slate-500 shrink-0 tabular-nums">
                {new Date(entry.createdAt).toLocaleTimeString()}
              </span>
              <span className="text-purple-400 shrink-0 w-20 truncate">[{entry.source}]</span>
              <span className={`${levelColor(entry.level)} break-all`}>{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
