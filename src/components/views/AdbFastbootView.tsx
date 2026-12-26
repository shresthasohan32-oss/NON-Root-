import { type FormEvent, useState } from 'react';
import { Activity, AlertTriangle, Play, Power, RefreshCw, Terminal } from 'lucide-react';
import type { AdbDeviceSummary, FastbootDeviceSummary } from '../../../shared/types';
import { api } from '../../lib/api';

interface AdbFastbootViewProps {
  adbDevices: AdbDeviceSummary[];
  fastbootDevices: FastbootDeviceSummary[];
  selectedSerial: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function AdbFastbootView({
  adbDevices,
  fastbootDevices,
  selectedSerial,
  onRefresh,
  onNotify,
}: AdbFastbootViewProps) {
  const [command, setCommand] = useState('getprop ro.build.version.release');
  const [history, setHistory] = useState<string[]>([]);
  const [consoleOutput, setConsoleOutput] = useState<string>('Ready for authorized ADB shell commands.');
  const [running, setRunning] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    mode: 'adb-reboot' | 'fastboot-reboot' | 'shell';
    target?: 'system' | 'recovery' | 'bootloader';
    shellCommand?: string;
    serial: string;
    warningText: string;
  } | null>(null);

  const runShell = async (cmd: string, confirmed: boolean) => {
    if (!selectedSerial) {
      onNotify('warning', 'No Device Selected', 'Connect an authorized ADB device first.');
      return;
    }
    setRunning(true);
    try {
      const res = await api.runAdbShell(selectedSerial, cmd, confirmed);
      setConsoleOutput(res.output || `(Exited with code ${res.exitCode})`);
      setHistory((prev) => [cmd, ...prev.filter((h) => h !== cmd)].slice(0, 12));
    } catch (err) {
      const msg = (err as Error).message;
      if (/requires explicit confirmation/i.test(msg) && !confirmed) {
        setPendingAction({
          mode: 'shell',
          shellCommand: cmd,
          serial: selectedSerial,
          warningText: `You are about to run a potentially state-changing command on ${selectedSerial}: "${cmd}". Confirm to execute.`,
        });
      } else {
        setConsoleOutput(`Error: ${msg}`);
        onNotify('error', 'Shell Command Rejected', msg);
      }
    } finally {
      setRunning(false);
    }
  };

  const handleShellSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!command.trim()) return;
    runShell(command.trim(), false);
  };

  const confirmAndExecute = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);

    if (action.mode === 'shell' && action.shellCommand) {
      await runShell(action.shellCommand, true);
      return;
    }

    try {
      if (action.mode === 'adb-reboot' && action.target) {
        const res = await api.rebootAdb(action.serial, action.target, true);
        onNotify(res.ok ? 'success' : 'error', `Reboot -> ${action.target}`, res.output);
        await onRefresh();
      } else if (action.mode === 'fastboot-reboot' && action.target) {
        const res = await api.rebootFastboot(action.serial, action.target, true);
        onNotify(res.ok ? 'success' : 'error', `Fastboot Reboot -> ${action.target}`, res.output);
        await onRefresh();
      }
    } catch (err) {
      onNotify('error', 'Command Failed', (err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">ADB & Fastboot Suite</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Verify protocol connections, execute authorized shell diagnostics, and trigger confirmed reboots
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRefresh()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Check Connections</span>
        </button>
      </div>

      {/* Protocol Status Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-display text-base font-semibold text-white">ADB Connections</span>
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>
          {adbDevices.length === 0 ? (
            <div className="text-xs text-slate-400">No ADB endpoints attached.</div>
          ) : (
            <div className="space-y-2">
              {adbDevices.map((d) => (
                <div
                  key={d.serial}
                  className="px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/15 flex items-center justify-between text-xs"
                >
                  <span className="font-mono text-white">{d.serial}</span>
                  <span className="text-cyan-300">{d.state}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-display text-base font-semibold text-white">Fastboot Connections</span>
            <Power className="w-4 h-4 text-pink-400" />
          </div>
          {fastbootDevices.length === 0 ? (
            <div className="text-xs text-slate-400">No devices currently in Fastboot mode.</div>
          ) : (
            <div className="space-y-2">
              {fastbootDevices.map((d) => (
                <div
                  key={d.serial}
                  className="px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/15 flex items-center justify-between text-xs"
                >
                  <span className="font-mono text-white">{d.serial}</span>
                  <span className="text-pink-300">{d.mode}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Confirmed Reboot Controls */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Power & Boot Modes</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              All reboot commands prompt for confirmation before signaling the device
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {(['system', 'recovery', 'bootloader'] as const).map((target) => (
            <button
              key={target}
              type="button"
              disabled={!selectedSerial && fastbootDevices.length === 0}
              onClick={() => {
                if (selectedSerial) {
                  setPendingAction({
                    mode: 'adb-reboot',
                    target,
                    serial: selectedSerial,
                    warningText: `Reboot device ${selectedSerial} into ${target.toUpperCase()} mode? Ensure unsaved work on the device is closed.`,
                  });
                } else if (fastbootDevices[0]) {
                  setPendingAction({
                    mode: 'fastboot-reboot',
                    target,
                    serial: fastbootDevices[0].serial,
                    warningText: `Reboot Fastboot device ${fastbootDevices[0].serial} into ${target.toUpperCase()}?`,
                  });
                }
              }}
              className="px-4 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/35 border border-purple-400/35 text-xs font-semibold text-white capitalize cursor-pointer disabled:opacity-45"
            >
              Reboot to {target}
            </button>
          ))}
        </div>
      </div>

      {/* Authorized ADB Shell */}
      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-cyan-400" />
          <h2 className="font-display text-base font-semibold text-white">Authorized ADB Shell</h2>
        </div>

        <form onSubmit={handleShellSubmit} className="flex gap-2.5">
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="e.g. getprop ro.product.model"
            className="flex-1 px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-cyan-200 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={running || !selectedSerial}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{running ? 'Running...' : 'Execute'}</span>
          </button>
        </form>

        {history.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {history.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setCommand(h)}
                className="px-2.5 py-1 rounded-lg bg-[#07050f] border border-purple-500/20 font-mono text-[11px] text-slate-300 hover:text-cyan-300 cursor-pointer"
              >
                {h}
              </button>
            ))}
          </div>
        ) : null}

        <pre className="rounded-xl bg-[#06040c] border border-purple-500/20 p-4 font-mono text-xs text-cyan-300 max-h-72 overflow-y-auto whitespace-pre-wrap break-all">
          {consoleOutput}
        </pre>
      </div>

      {/* Confirmation Modal */}
      {pendingAction ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#100a21] border border-amber-500/40 p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-300">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-display text-base font-semibold">Confirm Device Action</h3>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{pendingAction.warningText}</p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmAndExecute}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-slate-950 cursor-pointer"
              >
                Confirm & Execute
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
