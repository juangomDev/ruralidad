import type { FormEntryStatus } from '@ruralidad/shared';

const STATUS_META: Record<FormEntryStatus, { label: string; bg: string; color: string; border: string }> = {
  NEW: {
    label: 'Pendiente',
    bg: 'var(--pending-amber-soft)',
    color: 'var(--pending-amber)',
    border: 'var(--pending-amber-border)',
  },
  VALID: {
    label: 'Aprobada',
    bg: 'var(--rural-emerald-soft)',
    color: 'var(--rural-emerald-deep)',
    border: 'var(--rural-emerald-border)',
  },
  INVALID: {
    label: 'Descartada',
    bg: 'var(--reject-crimson-soft)',
    color: 'var(--reject-crimson)',
    border: 'var(--reject-crimson-border)',
  },
};

export function StatusBadge({ status }: { status: FormEntryStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.NEW;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        background: meta.bg,
        color: meta.color,
        border: `1px solid ${meta.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {meta.label}
    </span>
  );
}
