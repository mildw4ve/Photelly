import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastsProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
  aboveFilmstrip?: boolean;
}

export function Toasts({ toasts, onDismiss, aboveFilmstrip = false }: ToastsProps) {
  const { t } = useI18n();
  return (
    <div className={`toast-stack ${aboveFilmstrip ? 'above-filmstrip' : ''}`} aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.kind}`} role="status" data-toast-id={toast.id}>
          <span className="toast-icon" aria-hidden="true">
            {toast.kind === 'success' ? (
              <CheckCircle2 size={18} />
            ) : toast.kind === 'error' ? (
              <AlertTriangle size={18} />
            ) : (
              <Info size={18} />
            )}
          </span>
          <span className="toast-message">{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            onClick={() => onDismiss(toast.id)}
            aria-label={t('Dismiss notification')}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
