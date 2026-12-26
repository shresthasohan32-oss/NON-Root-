import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AdbDeviceSummary,
  AppSettings,
  AuthSessionState,
  DeviceDetails,
  FastbootDeviceSummary,
  LogEntry,
  NavSectionId,
  OperationRecord,
} from '../shared/types';
import { LoginScreen } from './components/LoginScreen';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import { AboutView } from './components/views/AboutView';
import { AdbFastbootView } from './components/views/AdbFastbootView';
import { ApkInstallerView } from './components/views/ApkInstallerView';
import { DashboardView } from './components/views/DashboardView';
import { DeviceInfoView } from './components/views/DeviceInfoView';
import { DriversToolsView } from './components/views/DriversToolsView';
import { FileTransferView } from './components/views/FileTransferView';
import { HistoryView } from './components/views/HistoryView';
import { NetNonRootView } from './components/views/NetNonRootView';
import { PartitionManagerView } from './components/views/PartitionManagerView';
import { RootModulesView } from './components/views/RootModulesView';
import { ScreenMirroringView } from './components/views/ScreenMirroringView';
import { SettingsView } from './components/views/SettingsView';
import { TerminalView } from './components/views/TerminalView';
import { api } from './lib/api';

const DEFAULT_CLIENT_SETTINGS: AppSettings = {
  theme: 'obsidian-violet',
  accentColor: 'cyan-violet',
  animationsEnabled: true,
  adbPath: '',
  fastbootPath: '',
  scrcpyPath: '',
  launchOnStartup: false,
  requireAuthOnStartup: true,
  rememberLogin: true,
  defaultTransferDest: '/sdcard/Download/',
  scrcpyMaxSize: 1280,
  scrcpyMaxFps: 60,
  scrcpyBitRate: '8M',
  scrcpyWindowWidth: 420,
  scrcpyWindowHeight: 860,
};

export default function App() {
  const [session, setSession] = useState<AuthSessionState | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [compactMode, setCompactMode] = useState(false);
  const [terminalDrawerOpen, setTerminalDrawerOpen] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_CLIENT_SETTINGS);
  const [adbAvailable, setAdbAvailable] = useState(true);
  const [fastbootAvailable, setFastbootAvailable] = useState(true);
  const [adbError, setAdbError] = useState<string | null>(null);
  const [adbDevices, setAdbDevices] = useState<AdbDeviceSummary[]>([]);
  const [fastbootDevices, setFastbootDevices] = useState<FastbootDeviceSummary[]>([]);
  const [selectedSerial, setSelectedSerial] = useState<string | null>(null);
  const [deviceDetails, setDeviceDetails] = useState<DeviceDetails | null>(null);
  const [loadingDevices, setLoadingDevices] = useState(false);

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [history, setHistory] = useState<OperationRecord[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const knownSerialsRef = useRef<Set<string>>(new Set());
  const firstPollRef = useRef(true);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  // Check session on startup
  useEffect(() => {
    api
      .getSession()
      .then((s) => setSession(s))
      .catch(() =>
        setSession({
          authenticated: false,
          username: null,
          rememberedUsername: null,
          rememberLogin: true,
          requireAuthOnStartup: true,
          expiresAt: null,
        })
      );
  }, []);

  const refreshDevices = useCallback(async (manual = false) => {
    setLoadingDevices(true);
    try {
      const [adbRes, fbRes] = await Promise.all([
        api.listAdbDevices(),
        api.listFastbootDevices(),
      ]);
      setAdbAvailable(adbRes.adbAvailable);
      setFastbootAvailable(fbRes.fastbootAvailable);
      setAdbError(adbRes.error);
      setAdbDevices(adbRes.devices);
      setFastbootDevices(fbRes.devices);

      const currentSerials = new Set(adbRes.devices.map((d) => d.serial));
      if (!firstPollRef.current) {
        for (const d of adbRes.devices) {
          if (!knownSerialsRef.current.has(d.serial)) {
            notify('info', 'Device Connected', `${d.model || d.serial} (${d.state})`);
          }
        }
        for (const prevSerial of knownSerialsRef.current) {
          if (!currentSerials.has(prevSerial)) {
            notify('warning', 'Device Disconnected', prevSerial);
          }
        }
      }
      knownSerialsRef.current = currentSerials;
      firstPollRef.current = false;

      setSelectedSerial((prev) => {
        if (prev && adbRes.devices.some((d) => d.serial === prev)) return prev;
        const authorized = adbRes.devices.find((d) => d.state === 'device');
        return authorized ? authorized.serial : adbRes.devices[0]?.serial || null;
      });

      if (manual) {
        if (!adbRes.adbAvailable) {
          notify('warning', 'ADB Not Installed', adbRes.error || 'Open Drivers & Tools to check host readiness.');
        } else if (adbRes.devices.length === 0 && fbRes.devices.length === 0) {
          notify('info', 'No Devices Found', 'Check USB cable, USB Debugging authorization, or Drivers & Tools.');
        } else {
          notify('success', 'Device Scan Complete', `ADB: ${adbRes.devices.length} · Fastboot: ${fbRes.devices.length}`);
        }
      }
    } catch (err) {
      if (manual) {
        notify('error', 'Device Scan Failed', (err as Error).message);
      }
    } finally {
      setLoadingDevices(false);
    }
  }, [notify]);

  const refreshHistory = useCallback(async () => {
    try {
      const res = await api.getHistory();
      setHistory(res.history);
    } catch {
      // ignore
    }
  }, []);

  // Load workspace data + subscribe to live SSE logs once authenticated
  useEffect(() => {
    if (!session?.authenticated) return;

    let cancelled = false;
    api.getSettings().then((s) => !cancelled && setSettings(s)).catch(() => {});
    api.getLogs().then((r) => !cancelled && setLogs(r.logs)).catch(() => {});
    refreshHistory();
    refreshDevices();

    const pollTimer = setInterval(() => {
      void refreshDevices(false);
    }, 6000);

    let es: EventSource | null = null;
    let logPoll: ReturnType<typeof setInterval> | null = null;

    const startLogPolling = () => {
      if (logPoll) return;
      logPoll = setInterval(() => {
        api.getLogs().then((r) => !cancelled && setLogs(r.logs)).catch(() => {});
      }, 3000);
    };

    if (session.rememberLogin) {
      es = new EventSource('/api/logs/stream', { withCredentials: true });
      es.onmessage = (ev) => {
        try {
          const entry = JSON.parse(ev.data) as LogEntry;
          setLogs((prev) => {
            if (prev.some((existing) => existing.id === entry.id)) return prev;
            return [...prev.slice(-399), entry];
          });
        } catch {
          // ignore malformed chunk
        }
      };
      es.onerror = () => {
        startLogPolling();
      };
    } else {
      startLogPolling();
    }

    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      if (logPoll) clearInterval(logPoll);
      if (es) es.close();
    };
  }, [session?.authenticated, session?.rememberLogin, refreshDevices, refreshHistory]);

  const selectedDeviceState =
    adbDevices.find((d) => d.serial === selectedSerial)?.state ?? null;

  // Fetch detailed properties whenever selected authorized ADB device or its state changes
  useEffect(() => {
    if (!session?.authenticated || !selectedSerial || selectedDeviceState !== 'device') {
      setDeviceDetails(null);
      return;
    }

    let cancelled = false;
    api
      .getDeviceDetails(selectedSerial)
      .then((details) => {
        if (!cancelled) setDeviceDetails(details);
      })
      .catch(() => {
        if (!cancelled) setDeviceDetails(null);
      });

    return () => {
      cancelled = true;
    };
  }, [session?.authenticated, selectedSerial, selectedDeviceState]);

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setSession((prev) => ({
      authenticated: false,
      username: null,
      rememberedUsername: prev?.rememberLogin ? prev.username : null,
      rememberLogin: prev?.rememberLogin ?? true,
      requireAuthOnStartup: prev?.requireAuthOnStartup ?? true,
      expiresAt: null,
    }));
    setDeviceDetails(null);
    setAdbDevices([]);
    notify('info', 'Signed Out', 'Operator workstation locked.');
  };

  const handleSaveSettings = async (next: Partial<AppSettings>) => {
    const saved = await api.saveSettings(next);
    setSettings(saved);
  };

  const themeBg =
    settings.theme === 'midnight-indigo'
      ? 'bg-gradient-to-br from-[#060714] via-[#0c0e24] to-[#050814]'
      : settings.theme === 'carbon-slate'
      ? 'bg-gradient-to-br from-[#09090d] via-[#11131a] to-[#08090c]'
      : 'bg-gradient-to-br from-[#07050f] via-[#110822] to-[#060914]';

  if (!session) {
    return (
      <div className="min-h-screen flex flex-col bg-[#07050f] text-slate-100">
        <TitleBar operatorName={null} />
        <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
          Initializing KxnLy Tool Ultimate...
        </div>
      </div>
    );
  }

  return (
    <div
      data-accent={settings.accentColor}
      data-animations={settings.animationsEnabled ? 'on' : 'off'}
      className={`min-h-screen h-screen flex flex-col overflow-hidden ${themeBg} text-slate-100`}
    >
      <TitleBar
        operatorName={session.authenticated ? session.username : null}
        connectedModel={deviceDetails ? `${deviceDetails.name} · ${deviceDetails.androidVersion}` : null}
        terminalDrawerOpen={terminalDrawerOpen}
        onToggleTerminalDrawer={() => setTerminalDrawerOpen((prev) => !prev)}
        onLogout={session.authenticated ? handleLogout : undefined}
        compactMode={compactMode}
        onToggleCompactMode={() => setCompactMode((prev) => !prev)}
      />

      {!session.authenticated ? (
        <LoginScreen
          initialSession={session}
          onAuthenticated={(nextSession) => {
            setSession(nextSession);
            notify('success', 'Authenticated', `Welcome back, ${nextSession.username}.`);
          }}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            devices={adbDevices}
            selectedSerial={selectedSerial}
            onSelectSerial={setSelectedSerial}
            onRefreshDevices={() => refreshDevices(true)}
            refreshing={loadingDevices}
            compactMode={compactMode}
          />

          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            <main className="flex-1 overflow-y-auto p-6 lg:p-8">
              <div className="max-w-6xl mx-auto">
                {activeSection === 'dashboard' ? (
                  <DashboardView
                    adbAvailable={adbAvailable}
                    fastbootAvailable={fastbootAvailable}
                    adbError={adbError}
                    adbDevices={adbDevices}
                    fastbootDevices={fastbootDevices}
                    selectedSerial={selectedSerial}
                    deviceDetails={deviceDetails}
                    loadingDetails={loadingDevices}
                    onRefresh={refreshDevices}
                    onNavigate={setActiveSection}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'net-non-root' ? (
                  <NetNonRootView selectedSerial={selectedSerial} onNotify={notify} />
                ) : null}

                {activeSection === 'device-info' ? (
                  <DeviceInfoView
                    deviceDetails={deviceDetails}
                    loading={loadingDevices}
                    onRefresh={() => refreshDevices(true)}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'root-modules' ? (
                  <RootModulesView
                    selectedSerial={selectedSerial}
                    defaultDestination={settings.defaultTransferDest}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'file-transfer' ? (
                  <FileTransferView
                    selectedSerial={selectedSerial}
                    defaultDestination={settings.defaultTransferDest}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'drivers-tools' ? (
                  <DriversToolsView onNavigate={setActiveSection} onNotify={notify} />
                ) : null}

                {activeSection === 'partition-manager' ? (
                  <PartitionManagerView
                    fastbootSerials={fastbootDevices.map((d) => d.serial)}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'apk-installer' ? (
                  <ApkInstallerView
                    selectedSerial={selectedSerial}
                    apkHistory={history.filter((h) => h.category === 'APK Installer')}
                    onRefreshHistory={refreshHistory}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'adb-fastboot' ? (
                  <AdbFastbootView
                    adbDevices={adbDevices}
                    fastbootDevices={fastbootDevices}
                    selectedSerial={selectedSerial}
                    onRefresh={refreshDevices}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'screen-mirroring' ? (
                  <ScreenMirroringView
                    selectedSerial={selectedSerial}
                    settings={settings}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'terminal' ? (
                  <TerminalView
                    logs={logs}
                    onNotify={notify}
                    onClearLogs={async () => {
                      await api.clearLogs();
                      const res = await api.getLogs();
                      setLogs(res.logs);
                    }}
                  />
                ) : null}

                {activeSection === 'history' ? (
                  <HistoryView
                    history={history}
                    onNotify={notify}
                    onClearHistory={async () => {
                      await api.clearHistory();
                      await refreshHistory();
                      notify('info', 'History Cleared');
                    }}
                  />
                ) : null}

                {activeSection === 'settings' ? (
                  <SettingsView
                    settings={settings}
                    onSaveSettings={handleSaveSettings}
                    onNavigate={setActiveSection}
                    onNotify={notify}
                  />
                ) : null}

                {activeSection === 'about' ? <AboutView /> : null}
              </div>
            </main>

            {terminalDrawerOpen && activeSection !== 'terminal' ? (
              <div className="shrink-0 p-3 border-t border-purple-500/20 bg-[#080512]/95">
                <TerminalView
                  compact
                  logs={logs}
                  onNotify={notify}
                  onClearLogs={async () => {
                    await api.clearLogs();
                    const res = await api.getLogs();
                    setLogs(res.logs);
                  }}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}

      <ToastBanner
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
