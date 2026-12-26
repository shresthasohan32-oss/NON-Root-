import { useState } from 'react';
import { LogOut, Maximize2, Minimize2, Minus, Smartphone, TerminalSquare, X } from 'lucide-react';

declare global {
  interface Window {
    kxnlyDesktop?: {
      isDesktop: boolean;
      platform: string;
      windowControls: {
        minimize: () => Promise<void>;
        maximize: () => Promise<boolean>;
        close: () => Promise<void>;
      };
    };
  }
}

interface TitleBarProps {
  operatorName: string | null;
  connectedModel?: string | null;
  onToggleTerminalDrawer?: () => void;
  terminalDrawerOpen?: boolean;
  onLogout?: () => void;
  compactMode?: boolean;
  onToggleCompactMode?: () => void;
}

export function TitleBar({
  operatorName,
  connectedModel,
  onToggleTerminalDrawer,
  terminalDrawerOpen,
  onLogout,
  compactMode,
  onToggleCompactMode,
}: TitleBarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const desktop = typeof window !== 'undefined' ? window.kxnlyDesktop : undefined;

  const handleMinimize = async () => {
    if (desktop?.windowControls) {
      await desktop.windowControls.minimize();
    } else if (onToggleCompactMode) {
      onToggleCompactMode();
    }
  };

  const handleMaximize = async () => {
    if (desktop?.windowControls) {
      const next = await desktop.windowControls.maximize();
      setIsMaximized(next);
    } else if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      setIsMaximized(false);
    } else {
      await document.documentElement.requestFullscreen?.().catch(() => {});
      setIsMaximized(true);
    }
  };

  const handleClose = async () => {
    if (desktop?.windowControls) {
      await desktop.windowControls.close();
    } else if (onLogout) {
      onLogout();
    }
  };

  return (
    <header className="kxnly-drag h-11 shrink-0 flex items-center justify-between px-4 bg-[#0b0717]/95 border-b border-purple-500/20 select-none z-40">
      <div className="flex items-center gap-3 min-w-0">
        {!imgFailed ? (
          <img
            src="/src/assets/images/kxnly_emblem_1797585583769.jpg"
            alt="KxnLy emblem"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-6 h-6 rounded-md object-cover border border-cyan-400/30 shrink-0"
          />
        ) : (
          <div className="w-6 h-6 rounded-md bg-gradient-to-br from-purple-600 to-cyan-500 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
            K
          </div>
        )}
        <span className="font-display text-sm font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          KxnLy Tool Ultimate
        </span>
        {connectedModel ? (
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-cyan-300/90 truncate max-w-[260px]">
            <span aria-hidden="true" className="text-slate-600">·</span>
            <Smartphone className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
            <span className="truncate">{connectedModel}</span>
          </span>
        ) : null}
      </div>

      <div className="kxnly-no-drag flex items-center gap-2 shrink-0">
        {operatorName && onToggleTerminalDrawer ? (
          <button
            type="button"
            onClick={onToggleTerminalDrawer}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              terminalDrawerOpen
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/40'
                : 'text-slate-300 hover:text-white hover:bg-purple-500/15 border border-transparent'
            }`}
            title="Toggle Live Terminal Drawer"
          >
            <TerminalSquare className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Console</span>
          </button>
        ) : null}

        {operatorName && onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-slate-300 hover:text-pink-300 hover:bg-pink-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Logout ({operatorName})</span>
          </button>
        ) : null}

        <div className="flex items-center gap-1 pl-2 ml-1 border-l border-purple-500/20">
          <button
            type="button"
            onClick={handleMinimize}
            title={desktop ? 'Minimize window' : compactMode ? 'Expand workspace' : 'Compact workspace'}
            aria-label="Minimize"
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleMaximize}
            title={isMaximized ? 'Restore window' : 'Maximize window'}
            aria-label="Maximize"
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/10 transition-colors cursor-pointer"
          >
            {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleClose}
            title={desktop ? 'Close application' : 'Lock & Sign Out'}
            aria-label="Close"
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-rose-600/80 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
