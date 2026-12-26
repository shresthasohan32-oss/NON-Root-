import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Settings2, TerminalSquare, Wrench, XCircle } from 'lucide-react';
import type { NavSectionId, ToolsDiagnostics } from '../../../shared/types';
import { api } from '../../lib/api';

interface DriversToolsViewProps {
  onNavigate: (section: NavSectionId) => void;
  onNotify?: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function DriversToolsView({ onNavigate, onNotify }: DriversToolsViewProps) {
  const [diag, setDiag] = useState<ToolsDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getToolsDiagnostics();
      setDiag(data);
    } catch (err) {
      const msg = (err as Error).message || 'Failed to probe host binaries.';
      setError(msg);
      onNotify?.('error', 'Diagnostics Failed', msg);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void load();
  }, [load]);

  const anyMissing = diag ? !diag.adb.available || !diag.fastboot.available || !diag.scrcpy.available : false;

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
            onClick={() => void load()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Re-Scan Host</span>
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      {diag?.isCloudSandbox ? (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/35 p-5 flex items-start gap-3.5">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-xs leading-relaxed text-amber-100/90">
            <div className="font-display text-sm font-semibold text-amber-200">
              Running in Cloud Browser Preview (No USB Access)
            </div>
            <p>
              This preview runs inside an isolated Linux container (<span className="font-mono">{diag.platform}</span>), so it cannot see phones plugged into your PC and does not include <span className="font-mono">adb</span>, <span className="font-mono">fastboot</span>, or <span className="font-mono">scrcpy</span>.
            </p>
            <p>
              To detect phones and use live ADB, Fastboot, File Transfer, APK Install, Net &amp; Non-Root, and Screen Mirroring, run the <span className="font-semibold text-white">Windows x64 desktop build</span> (built via GitHub Actions). It now automatically bundles <span className="font-mono">adb.exe</span>, <span className="font-mono">fastboot.exe</span>, and <span className="font-mono">scrcpy.exe</span>.
            </p>
          </div>
        </div>
      ) : null}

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

          {!diag.isCloudSandbox && anyMissing ? (
            <div className="rounded-2xl bg-[#0e091d]/90 border border-cyan-500/25 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-cyan-200">
                <TerminalSquare className="w-4 h-4 text-cyan-400" />
                <span>Quick Windows Installation Commands</span>
              </div>
              <div className="rounded-xl bg-[#07050f] border border-purple-500/20 p-3 font-mono text-xs text-cyan-300 space-y-1">
                <div>winget install Google.PlatformTools</div>
                <div>winget install Genymobile.scrcpy</div>
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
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
