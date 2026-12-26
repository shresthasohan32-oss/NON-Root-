import { type FormEvent, useEffect, useState } from 'react';
import { KeyRound, Save, Trash2 } from 'lucide-react';
import type { AppSettings, NavSectionId } from '../../../shared/types';
import { api } from '../../lib/api';

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (next: Partial<AppSettings>) => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, message?: string) => void;
}

export function SettingsView({
  settings,
  onSaveSettings,
  onNavigate,
  onNotify,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);
  const [saving, setSaving] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(draft);
      onNotify('success', 'Settings Saved', 'Preferences persisted to local SQLite.');
    } catch (err) {
      onNotify('error', 'Save Failed', (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      onNotify('warning', 'Missing Fields', 'Enter both current and new password.');
      return;
    }
    setChangingPass(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      onNotify('success', 'Password Updated', 'Operator password rotated securely.');
    } catch (err) {
      onNotify('error', 'Password Change Failed', (err as Error).message);
    } finally {
      setChangingPass(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const res = await api.clearCache();
      onNotify(
        'info',
        'Cache Cleared',
        `Removed ${res.removedFiles} staged files (${res.freedBytes} bytes).`
      );
    } catch (err) {
      onNotify('error', 'Cache Clear Failed', (err as Error).message);
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white">Settings</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Appearance, executable paths, Windows startup, authentication, and storage maintenance
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Appearance */}
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-white">
            Interface & Animations
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Application Theme</label>
              <select
                value={draft.theme}
                onChange={(e) =>
                  setDraft({ ...draft, theme: e.target.value as AppSettings['theme'] })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white"
              >
                <option value="obsidian-violet">Obsidian Violet (Default)</option>
                <option value="midnight-indigo">Midnight Indigo</option>
                <option value="carbon-slate">Carbon Slate</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Accent Palette</label>
              <select
                value={draft.accentColor}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    accentColor: e.target.value as AppSettings['accentColor'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-sm text-white"
              >
                <option value="cyan-violet">Neon Cyan & Purple</option>
                <option value="neon-pink">Neon Pink & Violet</option>
                <option value="emerald-cyan">Emerald & Cyan</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.animationsEnabled}
              onChange={(e) => setDraft({ ...draft, animationsEnabled: e.target.checked })}
              className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
            />
            <span>Enable smooth ambient glows and interface transitions</span>
          </label>
        </div>

        {/* Executable Locations */}
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">
              Toolchain Executable Paths
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('drivers-tools')}
              className="text-xs text-cyan-300 hover:underline cursor-pointer"
            >
              Inspect Driver Info
            </button>
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                ADB Executable Location (leave blank for auto-detection)
              </label>
              <input
                type="text"
                value={draft.adbPath}
                onChange={(e) => setDraft({ ...draft, adbPath: e.target.value })}
                placeholder="C:\platform-tools\adb.exe"
                className="w-full px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Fastboot Executable Location
              </label>
              <input
                type="text"
                value={draft.fastbootPath}
                onChange={(e) => setDraft({ ...draft, fastbootPath: e.target.value })}
                placeholder="C:\platform-tools\fastboot.exe"
                className="w-full px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Scrcpy Executable Location
              </label>
              <input
                type="text"
                value={draft.scrcpyPath}
                onChange={(e) => setDraft({ ...draft, scrcpyPath: e.target.value })}
                placeholder="C:\scrcpy\scrcpy.exe"
                className="w-full px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Default Device Transfer Directory
              </label>
              <input
                type="text"
                value={draft.defaultTransferDest}
                onChange={(e) => setDraft({ ...draft, defaultTransferDest: e.target.value })}
                placeholder="/sdcard/Download/"
                className="w-full px-3.5 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 font-mono text-xs text-cyan-300"
              />
            </div>
          </div>
        </div>

        {/* Startup & Session Preferences */}
        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-white">
            Startup & Authentication Behavior
          </h2>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.requireAuthOnStartup}
              onChange={(e) => setDraft({ ...draft, requireAuthOnStartup: e.target.checked })}
              className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
            />
            <span>Prompt for authentication on desktop startup</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.rememberLogin}
              onChange={(e) => setDraft({ ...draft, rememberLogin: e.target.checked })}
              className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
            />
            <span>Remember last Operator ID</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.launchOnStartup}
              onChange={(e) => setDraft({ ...draft, launchOnStartup: e.target.checked })}
              className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f]"
            />
            <span>Launch KxnLy Tool Ultimate when signing in to Windows</span>
          </label>

          <div className="pt-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Password Rotation & Cache */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <KeyRound className="w-4 h-4 text-cyan-400" />
            <span>Update Operator Password</span>
          </div>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-xs text-white"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password"
            className="w-full px-3 py-2 rounded-xl bg-[#07050f] border border-purple-500/25 text-xs text-white"
          />
          <button
            type="submit"
            disabled={changingPass}
            className="px-4 py-2 rounded-xl bg-purple-600/25 border border-purple-400/35 text-xs font-semibold text-white cursor-pointer"
          >
            {changingPass ? 'Updating...' : 'Rotate Password'}
          </button>
        </form>

        <div className="rounded-2xl bg-[#0e091d]/90 border border-purple-500/20 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-white">Staging Cache Maintenance</h3>
            <p className="text-xs text-slate-400">
              Remove temporary uploaded APKs, module ZIPs, and staging buffers stored locally.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearCache}
            disabled={clearingCache}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{clearingCache ? 'Clearing...' : 'Clear Application Cache'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
