import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export interface CopyButtonProps {
  value: string;
  label: string;
}

export function CopyButton({ value, label }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Sin permiso de portapapeles
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      title={copied ? 'Copiado' : label}
      style={{
        appearance: 'none',
        border: '1px solid var(--ledger-border)',
        background: copied ? 'var(--rural-emerald-soft)' : 'var(--ledger-paper)',
        color: copied ? 'var(--rural-emerald-deep)' : 'var(--ledger-ink-tertiary)',
        borderRadius: 'var(--radius-sm)',
        width: 28,
        height: 28,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flexShrink: 0,
      }}
    >
      {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  );
}
