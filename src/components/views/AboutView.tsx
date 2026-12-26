import { ShieldCheck, Terminal, Cpu, HardDrive } from 'lucide-react';

export function AboutView() {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">About KxnLy Tool Ultimate</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Advanced Android PC Servicing Suite for Windows 10 & Windows 11
        </p>
      </div>

      <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
        <div className="flex items-center gap-4">
          <img
            src="/src/assets/images/kxnly_emblem_1797585583769.jpg"
            alt="KxnLy Tool Ultimate Emblem"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-xl object-cover border border-cyan-400/35"
          />
          <div>
            <h2 className="font-display text-xl font-bold text-white">KxnLy Tool Ultimate</h2>
            <p className="text-xs text-slate-400 mt-1">
              Electron · React · TypeScript · Tailwind CSS · Node.js · SQLite · ADB · Fastboot · Scrcpy
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">
          Engineered as a clean, reliable Android workstation suite. Every device reading, APK installation, file push, root inspection, and partition image verification executes directly against real host binaries and local SQLite telemetry without simulated statuses.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-2">
          <div className="flex items-center gap-2 text-cyan-300 font-semibold text-sm">
            <ShieldCheck className="w-4 h-4" />
            <span>Safety & Isolation Architecture</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Electron context isolation enabled, Node integration disabled in the renderer, scrypt-hashed local credentials, strict path confinement, and safety locks preventing automatic partition flashing or bootloader tampering.
          </p>
        </div>

        <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-2">
          <div className="flex items-center gap-2 text-purple-300 font-semibold text-sm">
            <Terminal className="w-4 h-4" />
            <span>Transparent Operations</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Every command and file transfer is logged in real time with timestamps, durations, and SQLite audit history exportable to plain text.
          </p>
        </div>

        <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-2">
          <div className="flex items-center gap-2 text-pink-300 font-semibold text-sm">
            <Cpu className="w-4 h-4" />
            <span>Real ADB & Fastboot Bridge</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Direct USB and Wireless TCP/IP device interrogation using platform-tools binaries with zero shell interpolation.
          </p>
        </div>

        <div className="rounded-xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-2">
          <div className="flex items-center gap-2 text-cyan-300 font-semibold text-sm">
            <HardDrive className="w-4 h-4" />
            <span>Windows Desktop Packaging</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Includes Electron Main/Preload IPC and electron-builder scripts for generating Windows 10/11 NSIS installers and portable executables.
          </p>
        </div>
      </div>
    </div>
  );
}
