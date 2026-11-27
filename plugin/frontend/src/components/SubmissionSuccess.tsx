import { useState } from 'react';
import { Check, CheckCircle2, Copy, RotateCcw } from 'lucide-react';
import type { RuralidadEntryPayload, SubmitEntryResponse } from '@ruralidad/shared';

export interface SubmissionSuccessProps {
  result: SubmitEntryResponse;
  payload: RuralidadEntryPayload;
  onReset: () => void;
}

/**
 * Pantalla de confirmación posterior al envío exitoso de una solicitud.
 */
export function SubmissionSuccess({ result, payload, onReset }: SubmissionSuccessProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API no disponible en contextos sin permiso
    }
  };

  return (
    <section className="rur-success" aria-labelledby="rur-success-heading">
      <div className="rur-success-icon" aria-hidden="true">
        <CheckCircle2 size={30} />
      </div>
      <h2 id="rur-success-heading" className="rur-section-title" style={{ display: 'block' }}>
        Solicitud de Ruralidad Registrada
      </h2>
      <p className="rur-section-subtitle">
        Sus datos fueron recibidos correctamente. Conserve el código de referencia de su solicitud.
      </p>

      <div className="rur-code-box">
        <span>{result.id}</span>
        <button
          type="button"
          className="rur-icon-btn"
          onClick={handleCopy}
          aria-label="Copiar código de solicitud"
          title="Copiar código"
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>

      <div className="rur-summary-grid">
        <div>
          <span className="rur-summary-label">Solicitante</span>
          <strong>{payload.nombres_apellidos}</strong>
        </div>
        <div>
          <span className="rur-summary-label">Cédula</span>
          <strong className="rur-num">{payload.cedula}</strong>
        </div>
        <div>
          <span className="rur-summary-label">Correo / Teléfono</span>
          <span>
            {payload.correo} · {payload.telefono}
          </span>
        </div>
        <div>
          <span className="rur-summary-label">Períodos registrados</span>
          <strong className="rur-num">{payload.periodos.length}</strong>
        </div>
      </div>

      <button type="button" className="rur-btn rur-btn-secondary" onClick={onReset}>
        <RotateCcw size={16} />
        <span>Registrar nueva solicitud</span>
      </button>
    </section>
  );
}
