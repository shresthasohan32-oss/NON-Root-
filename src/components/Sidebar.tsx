import {
  Activity,
  Cpu,
  FolderUp,
  HardDrive,
  History,
  Info,
  LayoutDashboard,
  MonitorSmartphone,
  Network,
  PackagePlus,
  RefreshCw,
  Settings,
  ShieldAlert,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { AdbDeviceSummary, NavSectionId } from '../../shared/types';

export const NAV_ITEMS: Array<{
  id: NavSectionId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'net-non-root', label: 'Net & Non-Root', icon: Network },
  { id: 'device-info', label: 'Device Information', icon: Cpu },
  { id: 'root-modules', label: 'Root & Modules', icon: ShieldAlert },
  { id: 'file-transfer', label: 'File Transfer', icon: FolderUp },
  { id: 'drivers-tools', label: 'Drivers & Tools', icon: Wrench },
  { id: 'partition-manager', label: 'Partition Manager', icon: HardDrive },
  { id: 'apk-installer', label: 'APK Installer', icon: PackagePlus },
  { id: 'adb-fastboot', label: 'ADB & Fastboot', icon: Activity },
  { id: 'screen-mirroring', label: 'Screen Mirroring', icon: MonitorSmartphone },
  { id: 'terminal', label: 'Terminal', icon: Terminal },
  { id: 'history', label: 'Operation History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
];

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  devices: AdbDeviceSummary[];
  selectedSerial: string | null;
  onSelectSerial: (serial: string) => void;
  onRefreshDevices: () => void;
  refreshing: boolean;
  compactMode?: boolean;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  devices,
  selectedSerial,
  onSelectSerial,
  onRefreshDevices,
  refreshing,
  compactMode,
}: SidebarProps) {
  return (
    <aside
      className={`${
        compactMode ? 'w-20' : 'w-64'
      } shrink-0 flex flex-col bg-[#0a0616]/95 border-r border-purple-500/20 transition-all duration-200 select-none`}
    >
      {/* Active Device Selector */}
      <div className="p-3 border-b border-purple-500/15">
        {!compactMode ? (
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-400">Target Device</span>
            <button
              type="button"
              onClick={onRefreshDevices}
              disabled={refreshing}
              title="Refresh ADB & Fastboot devices"
              className="p-1 rounded-md text-slate-400 hover:text-cyan-300 hover:bg-purple-500/15 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onRefreshDevices}
            disabled={refreshing}
            title="Refresh devices"
            className="w-full py-2 flex items-center justify-center rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-purple-500/15 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        )}

        {!compactMode ? (
          devices.length > 0 ? (
            <select
              value={selectedSerial || ''}
              onChange={(e) => onSelectSerial(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#07050f] border border-purple-500/25 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              {devices.map((d) => (
                <option key={d.serial} value={d.serial}>
                  {d.model || d.device || d.serial} ({d.state})
                </option>
              ))}
            </select>
          ) : (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#07050f]/80 border border-purple-500/15 text-xs text-slate-400">
              No ADB device detected
            </div>
          )
        ) : null}
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto p-2.5 space-y-0.5" aria-label="Primary Workspace">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              title={compactMode ? item.label : undefined}
              className={`w-full flex items-center ${
                compactMode ? 'justify-center px-2' : 'gap-3 px-3'
              } py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-purple-600/30 to-cyan-500/15 text-white border border-cyan-400/35'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-purple-500/10 border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-cyan-400' : 'text-slate-400'
                }`}
              />
              {!compactMode ? <span className="truncate">{item.label}</span> : null}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
