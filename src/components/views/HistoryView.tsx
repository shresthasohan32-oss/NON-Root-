import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import type { OperationRecord } from '../../../shared/types';
import { getMemoryToken } from '../../lib/api';

interface HistoryViewProps {
  history: OperationRecord[];
  onClearHistory: () => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function HistoryView({ history, onClearHistory, onNotify }: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OperationRecord['status']>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.operationName.toLowerCase().includes(q) ||
        item.deviceSerial.toLowerCase().includes(q) ||
        item.deviceModel.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.errorMessage && item.errorMessage.toLowerCase().includes(q))
      );
    });
  }, [history, search, statusFilter]);

  const handleExportTxt = async () => {
    try {
      const token = getMemoryToken();
      const res = await fetch('/api/history/export', {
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
      a.download = `kxnly-history-${new Date().toISOString().slice(0, 10)}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.('success', 'History Exported', 'Saved operation history as TXT.');
    } catch (err) {
      onNotify?.('error', 'Export Failed', (err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Operation History</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            SQLite audit ledger of all servicing actions, durations, and error details
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportTxt}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/20 border border-purple-400/30 text-xs font-semibold text-white cursor-pointer"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>Export TXT</span>
          </button>
          <button
            type="button"
            onClick={() => onClearHistory()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-semibold text-rose-200 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Clear History</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search operation, device serial, category, or error..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#0e091d] border border-purple-500/25 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | OperationRecord['status'])}
          className="px-3.5 py-2 rounded-xl bg-[#0e091d] border border-purple-500/25 text-sm text-white"
        >
          <option value="all">All Statuses</option>
          <option value="success">Success</option>
          <option value="warning">Warning</option>
          <option value="error">Error</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No operation records match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-purple-500/20 text-xs text-slate-400 bg-[#0a0616]">
                  <th className="py-3 px-4 font-medium">Operation</th>
                  <th className="py-3 px-4 font-medium">Date & Time</th>
                  <th className="py-3 px-4 font-medium">Connected Device</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Error / Details</th>
                  <th className="py-3 px-4 font-medium text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-500/10 text-xs">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-purple-500/5">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{row.operationName}</div>
                      <div className="text-slate-400 mt-0.5">{row.category}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-300 tabular-nums whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-200">{row.deviceModel}</div>
                      <div className="font-mono text-slate-400">{row.deviceSerial}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          row.status === 'success'
                            ? 'text-emerald-400'
                            : row.status === 'warning'
                            ? 'text-amber-300'
                            : 'text-rose-400'
                        }`}
                      >
                        {row.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-300 max-w-xs break-words">
                      {row.errorMessage || row.details || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-cyan-300 tabular-nums whitespace-nowrap">
                      {row.durationMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
