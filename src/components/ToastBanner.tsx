import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

interface ToastBannerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastBanner({ toasts, onDismiss }: ToastBannerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 w-full max-w-sm pointer-events-none">
      {toasts.map((t) => {
        const colors =
          t.type === 'success'
            ? 'bg-[#0b1517]/95 border-emerald-500/35 text-emerald-100'
            : t.type === 'error'
            ? 'bg-[#190914]/95 border-rose-500/40 text-rose-100'
            : t.type === 'warning'
            ? 'bg-[#1a1308]/95 border-amber-500/35 text-amber-100'
            : 'bg-[#0f0a20]/95 border-cyan-500/35 text-slate-100';

        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error' || t.type === 'warning'
            ? AlertCircle
            : Info;

        const iconColor =
          t.type === 'success'
            ? 'text-emerald-400'
            : t.type === 'error'
            ? 'text-rose-400'
            : t.type === 'warning'
            ? 'text-amber-400'
            : 'text-cyan-400';

        return (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-lg ${colors}`}
          >
            <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold">{t.title}</div>
              {t.message ? (
                <div className="text-xs opacity-85 mt-0.5 break-words">{t.message}</div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
