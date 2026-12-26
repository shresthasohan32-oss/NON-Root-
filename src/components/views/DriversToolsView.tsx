import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Settings2, Wrench, XCircle } from 'lucide-react';
import type { NavSectionId, ToolsDiagnostics } from '../../../shared/types';
import { api } from '../../lib/api';

interface DriversToolsViewProps {
  onNavigate: (section: NavSectionId) => void;
}

export function DriversToolsView({ onNavigate }: DriversToolsViewProps) {
  const [diag, setDiag] = useState<ToolsDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.getToolsDiagnostics();
      setDiag(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Drivers & Tools</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Host platform binary probes, USB interface readiness, and driver checklist
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600/20 border border-purple-400/30 text-sm font-medium text-purple-100 cursor-pointer"
          >
            <Settings2 className="w-4 h-4 text-cyan-400" />
            <span>Configure Paths</span>
          </button>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Re-Scan Host</span>
          </button>
        </div>
      </div>

      {diag ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[diag.adb, diag.fastboot, diag.scrcpy].map((tool) => (
              <div
                key={tool.name}
                className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-lg font-semibold text-white uppercase">
                    {tool.name}
                  </span>
                  {tool.available ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Available</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400">
                      <XCircle className="w-4 h-4" />
                      <span>Missing</span>
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-300 font-mono break-all">
                  {tool.resolvedPath || tool.configuredPath || 'No path resolved'}
                </div>
                <div className="text-xs text-slate-400">
                  {tool.version || tool.error}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Wrench className="w-5 h-5 text-cyan-400" />
                <h2 className="font-display text-base font-semibold text-white">
                  USB Driver & Platform Checklist
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {diag.platform} · {diag.arch}
              </span>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-300">
              {diag.driverNotes.map((note) => (
                <li key={note} className="flex items-start gap-2.5">
                  <span className="text-cyan-400 mt-1">•</span>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
