import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'error';

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

interface ToastContextValue {
  pushToast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = nextToastId++;
      setItems((prev) => [...prev.slice(-3), { id, tone, message }]);
      setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        style={{
          position: 'fixed',
          right: 20,
          bottom: 20,
          zIndex: 90,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          maxWidth: 380,
        }}
      >
        {items.map((item) => {
          const border =
            item.tone === 'success'
              ? 'var(--rural-emerald-border)'
              : item.tone === 'error'
                ? 'var(--reject-crimson-border)'
                : 'var(--ine-cobalt-border)';
          const color =
            item.tone === 'success'
              ? 'var(--rural-emerald-deep)'
              : item.tone === 'error'
                ? 'var(--reject-crimson)'
                : 'var(--ine-cobalt-deep)';
          return (
            <div
              key={item.id}
              role="status"
              style={{
                background: 'var(--ledger-surface-elevated)',
                border: `1px solid ${border}`,
                borderRadius: 'var(--radius-md)',
                boxShadow: 'var(--shadow-dialog)',
                padding: '12px 14px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                fontSize: 13.5,
                color: 'var(--ledger-ink)',
              }}
            >
              <span style={{ color, marginTop: 1, flexShrink: 0 }}>
                {item.tone === 'success' ? (
                  <CheckCircle2 size={17} />
                ) : item.tone === 'error' ? (
                  <AlertCircle size={17} />
                ) : (
                  <Info size={17} />
                )}
              </span>
              <span style={{ flex: 1 }}>{item.message}</span>
              <button
                type="button"
                aria-label="Cerrar notificación"
                onClick={() => dismiss(item.id)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--ledger-ink-tertiary)',
                  cursor: 'pointer',
                  padding: 2,
                }}
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de ToastProvider');
  return ctx;
}
