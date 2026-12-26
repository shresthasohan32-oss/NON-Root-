import { useEffect, useState } from 'react';
import { MonitorSmartphone, Play, RefreshCw, Square, TerminalSquare } from 'lucide-react';
import type { AppSettings, ScrcpyStatus } from '../../../shared/types';
import { api } from '../../lib/api';

interface ScreenMirroringViewProps {
  selectedSerial: string | null;
  settings: AppSettings;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function ScreenMirroringView({
  selectedSerial,
  settings,
  onNotify,
}: ScreenMirroringViewProps) {
  const [status, setStatus] = useState<ScrcpyStatus | null>(null);
  const [maxSize, setMaxSize] = useState(settings.scrcpyMaxSize);
  const [maxFps, setMaxFps] = useState(settings.scrcpyMaxFps);
  const [bitRate, setBitRate] = useState(settings.scrcpyBitRate);
  const [windowWidth, setWindowWidth] = useState(settings.scrcpyWindowWidth);
  const [windowHeight, setWindowHeight] = useState(settings.scrcpyWindowHeight);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [stayAwake, setStayAwake] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMaxSize(settings.scrcpyMaxSize);
    setMaxFps(settings.scrcpyMaxFps);
    setBitRate(settings.scrcpyBitRate);
    setWindowWidth(settings.scrcpyWindowWidth);
    setWindowHeight(settings.scrcpyWindowHeight);
  }, [
    settings.scrcpyMaxSize,
    settings.scrcpyMaxFps,
    settings.scrcpyBitRate,
    settings.scrcpyWindowWidth,
    settings.scrcpyWindowHeight,
  ]);

  const loadStatus = async (manual = false) => {
    try {
      const s = await api.getScrcpyStatus();
      setStatus(s);
      if (manual) {
        onNotify(
          s.available ? 'success' : 'warning',
          s.available ? 'Scrcpy Ready' : 'Scrcpy Not Found',
          s.resolvedPath || 'Check Drivers & Tools or Settings.'
        );
      }
    } catch (err) {
      if (manual) {
        onNotify('error', 'Scrcpy Check Failed', (err as Error).message);
      }
    }
  };

  useEffect(() => {
    void loadStatus(false);
  }, []);

  const handleLaunch = async () => {
    if (!selectedSerial) {
      onNotify('warning', 'No Device Selected', 'Connect an authorized ADB device before launching Scrcpy.');
      return;
    }
    setBusy(true);
    try {
      const next = await api.startScrcpy({
        serial: selectedSerial,
        maxSize,
        maxFps,
        bitRate,
        windowWidth,
        windowHeight,
        alwaysOnTop,
        stayAwake,
      });
      setStatus(next);
      onNotify('success', 'Screen Mirroring Launched', `Scrcpy attached to ${selectedSerial}`);
    } catch (err) {
      onNotify('error', 'Mirroring Error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    setBusy(true);
    try {
      const next = await api.stopScrcpy();
      setStatus(next);
      onNotify('info', 'Mirroring Stopped', 'Scrcpy session closed.');
    } catch (err) {
      onNotify('error', 'Stop Failed', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Screen Mirroring (Scrcpy)</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Real-time low-latency display mirroring and input control via Genymobile Scrcpy
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadStatus(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-purple-600/20 border border-purple-400/30 text-xs font-medium text-white cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Check Scrcpy</span>
          </button>
          {status?.running ? (
            <button
              type="button"
              onClick={handleStop}
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white cursor-pointer"
            >
              <Square className="w-4 h-4" />
              <span>Stop Mirroring</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLaunch}
              disabled={busy || !status?.available || !selectedSerial}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>Launch Mirroring</span>
            </button>
          )}
        </div>
      </div>

      {/* Binary Detection Status */}
      {status && !status.available ? (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-6 space-y-3">
          <div className="flex items-center gap-2.5 text-amber-200 font-semibold text-sm">
            <TerminalSquare className="w-5 h-5 text-amber-400" />
            <span>Scrcpy Binary Not Found on Host</span>
          </div>
          <p className="text-xs text-amber-100/85">
            Install Scrcpy on Windows 10/11 or configure the <code className="font-mono">scrcpy.exe</code> path in Settings:
          </p>
          <div className="rounded-xl bg-[#07050f] border border-purple-500/20 p-3 font-mono text-xs text-cyan-300 space-y-1">
            <div>Windows (winget): winget install Genymobile.scrcpy</div>
            <div>Windows (scoop): scoop install scrcpy</div>
            <div>Linux (apt): sudo apt install scrcpy</div>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Configuration Panel */}
        <div className="lg:col-span-2 rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-5">
          <h2 className="font-display text-base font-semibold text-white">Stream Configuration</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Max Resolution (px)</label>
              <select
                value={maxSize}
                onChange={(e) => setMaxSize(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white font-mono"
              >
                <option value={0}>Native Device Resolution</option>
                <option value={1920}>1920p</option>
                <option value={1280}>1280p</option>
                <option value={1024}>1024p</option>
                <option value={720}>720p</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Frame Rate Cap (FPS)</label>
              <select
                value={maxFps}
                onChange={(e) => setMaxFps(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white font-mono"
              >
                <option value={30}>30 FPS</option>
                <option value={60}>60 FPS</option>
                <option value={90}>90 FPS</option>
                <option value={120}>120 FPS</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Video Bitrate</label>
              <select
                value={bitRate}
                onChange={(e) => setBitRate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white font-mono"
              >
                <option value="4M">4 Mbps</option>
                <option value="8M">8 Mbps</option>
                <option value="16M">16 Mbps</option>
                <option value="24M">24 Mbps</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Window Width (px)</label>
              <input
                type="number"
                value={windowWidth}
                onChange={(e) => setWindowWidth(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Window Height (px)</label>
              <input
                type="number"
                value={windowHeight}
                onChange={(e) => setWindowHeight(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={stayAwake}
                onChange={(e) => setStayAwake(e.target.checked)}
                className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
              />
              <span>Keep device awake while plugged in</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={alwaysOnTop}
                onChange={(e) => setAlwaysOnTop(e.target.checked)}
                className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
              />
              <span>Pin Scrcpy window always on top</span>
            </label>
          </div>
        </div>

        {/* Live Mirror Session Status */}
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/30 flex items-center justify-center">
              <MonitorSmartphone className="w-5 h-5 text-cyan-400" />
            </div>
            <h3 className="font-display text-base font-semibold text-white">Mirror Session</h3>
            <div className="text-xs space-y-2 text-slate-300">
              <div>
                State:{' '}
                <span className={status?.running ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                  {status?.running ? `Streaming (PID ${status.pid})` : 'Idle'}
                </span>
              </div>
              <div>
                Binary:{' '}
                <span className="font-mono text-cyan-300 break-all">
                  {status?.resolvedPath || 'Not detected'}
                </span>
              </div>
              <div>Target: {selectedSerial || 'No device selected'}</div>
            </div>
          </div>

          {status?.lastError ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 break-all">
              {status.lastError}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
