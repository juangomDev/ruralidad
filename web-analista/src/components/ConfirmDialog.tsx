import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

/** Modal accesible con cierre por Escape y bloqueo de scroll mientras está abierto. */
export function ConfirmDialog({ open, title, subtitle, onClose, children }: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rur-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'var(--ledger-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--ledger-paper)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-dialog)',
          padding: 24,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h3 id="rur-dialog-title" style={{ fontSize: 18, fontWeight: 700, color: 'var(--ledger-ink)' }}>
              {title}
            </h3>
            {subtitle ? (
              <p style={{ fontSize: 13, color: 'var(--ledger-ink-tertiary)', marginTop: 4 }}>
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Cerrar diálogo"
            onClick={onClose}
            style={{
              border: '1px solid var(--ledger-border-soft)',
              background: 'var(--ledger-surface-soft)',
              color: 'var(--ledger-ink-tertiary)',
              borderRadius: 'var(--radius-sm)',
              width: 32,
              height: 32,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
