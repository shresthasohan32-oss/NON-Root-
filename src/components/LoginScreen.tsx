import { type FormEvent, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import type { AuthSessionState } from '../../shared/types';
import { api } from '../lib/api';

interface LoginScreenProps {
  initialSession: AuthSessionState;
  onAuthenticated: (session: AuthSessionState) => void;
}

export function LoginScreen({ initialSession, onAuthenticated }: LoginScreenProps) {
  const [username, setUsername] = useState(initialSession.rememberedUsername || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberLogin, setRememberLogin] = useState(initialSession.rememberLogin);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bgFailed, setBgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Please enter both your Operator ID and password.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await api.login(username.trim(), password, rememberLogin);
      onAuthenticated(session);
    } catch (err) {
      setError((err as Error).message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex-1 flex items-center justify-center p-6 overflow-hidden bg-[#07050f]">
      {/* Backdrop artwork with dark scrim */}
      {!bgFailed ? (
        <img
          src="/src/assets/images/login_backdrop_1797585585902.jpg"
          alt="Hardware engineering laboratory backdrop"
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover opacity-40 pointer-events-none select-none"
        />
      ) : null}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-[#07050f]/92 via-[#120826]/85 to-[#060914]/95 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="animate-kxnly-ambient absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full bg-purple-600/20 blur-3xl pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="animate-kxnly-ambient absolute -bottom-32 -right-24 w-[420px] h-[420px] rounded-full bg-cyan-500/15 blur-3xl pointer-events-none"
      />

      <div className="relative w-full max-w-[440px] rounded-2xl bg-[#0e091d]/90 backdrop-blur-xl border border-purple-500/25 shadow-2xl shadow-purple-950/50 p-8">
        <div className="flex items-center gap-4 mb-7">
          {!logoFailed ? (
            <img
              src="/src/assets/images/kxnly_emblem_1797585583769.jpg"
              alt="KxnLy Tool Ultimate Emblem"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="w-14 h-14 rounded-xl object-cover border border-cyan-400/35 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-600 via-fuchsia-600 to-cyan-500 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-7 h-7 text-white" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white">
              KxnLy Tool Ultimate
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Android PC Servicing Suite · Operator Access
            </p>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-3 text-sm text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="operator-id"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Operator ID
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="operator-id"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter Operator ID"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#07050f]/90 border border-purple-500/25 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 transition-colors"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="operator-password"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="operator-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter Password"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#07050f]/90 border border-purple-500/25 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberLogin}
                onChange={(e) => setRememberLogin(e.target.checked)}
                className="w-4 h-4 rounded border-purple-500/40 bg-[#07050f] text-cyan-400 focus:ring-cyan-400/30"
              />
              <span>Remember login on this workstation</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg shadow-purple-900/40 transition-all disabled:opacity-60 cursor-pointer"
          >
            <span>{submitting ? 'Verifying credentials...' : 'Unlock Workstation'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-purple-500/15 flex items-center justify-between text-xs text-slate-400">
          <span>Local Scrypt Vault · SQLite</span>
          <span>Windows 10 / 11 Ready</span>
        </div>
      </div>
    </div>
  );
}
