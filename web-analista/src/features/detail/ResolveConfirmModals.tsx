import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import {
  INE_STATES,
  isValidOficioNumber,
  type PeriodoResolucion,
  type RuralidadEntryPayload,
} from '@ruralidad/shared';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import styles from './EntryDetailPage.module.css';

export interface ApproveModalProps {
  open: boolean;
  loadingOficio: boolean;
  submitting: boolean;
  stateCode: string;
  oficioNumber: string;
  residenceStateName?: string;
  residenceStateCode?: string | null;
  duplicateWarning: boolean;
  periodosCount: number;
  resolvedValues: PeriodoResolucion[];
  onChangeStateCode: (code: string) => void;
  onChangeOficioNumber: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function ApproveConfirmModal({
  open,
  loadingOficio,
  submitting,
  stateCode,
  oficioNumber,
  residenceStateName,
  residenceStateCode,
  duplicateWarning,
  periodosCount,
  resolvedValues,
  onChangeStateCode,
  onChangeOficioNumber,
  onClose,
  onConfirm,
}: ApproveModalProps) {
  const validFormat = isValidOficioNumber(oficioNumber);
  const oficioPrefixMatch = /^(\d{2})-/.exec(oficioNumber.trim());
  const effectivePrefix = oficioPrefixMatch ? oficioPrefixMatch[1] : stateCode;
  const hasResidenceMismatch =
    !loadingOficio &&
    Boolean(residenceStateCode) &&
    Boolean(effectivePrefix) &&
    effectivePrefix !== residenceStateCode;

  return (
    <ConfirmDialog
      open={open}
      title="Confirmar aprobación definitiva (Write-Once)"
      subtitle="Una vez sellada la solicitud como APROBADA, el backend no permite editarla nuevamente."
      onClose={onClose}
    >
      <div className={styles.oficioHero}>
        <span className={styles.metaLabel}>Número de Oficio asignado automáticamente</span>
        <div
          className="mono"
          style={{ fontSize: 22, fontWeight: 700, color: 'var(--ine-cobalt-deep)', marginTop: 2 }}
        >
          {loadingOficio ? 'Calculando correlativo...' : oficioNumber}
        </div>
        {residenceStateName ? (
          <div style={{ fontSize: 12.5, color: 'var(--ledger-ink-secondary)', marginTop: 4 }}>
            Entidad Federal (Residencia):{' '}
            <strong>
              {residenceStateCode ? `${residenceStateCode} — ` : ''}
              {residenceStateName}
            </strong>
          </div>
        ) : null}

        <div className={styles.oficioInputRow}>
          <div>
            <label htmlFor="modal_state_code" className={styles.metaLabel}>
              Código de Estado INE
            </label>
            <select
              id="modal_state_code"
              className={styles.cellSelect}
              style={{ width: '100%' }}
              value={stateCode}
              disabled={loadingOficio || submitting}
              onChange={(e) => onChangeStateCode(e.target.value)}
            >
              {INE_STATES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.code} — {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="modal_oficio_manual" className={styles.metaLabel}>
              N° de Oficio (ajustable)
            </label>
            <input
              id="modal_oficio_manual"
              type="text"
              className={`${styles.cellInput} mono`}
              style={{ width: '100%' }}
              value={oficioNumber}
              disabled={loadingOficio || submitting}
              onChange={(e) => onChangeOficioNumber(e.target.value)}
            />
          </div>
        </div>

        {!loadingOficio && !validFormat ? (
          <span className={styles.cellError}>
            El formato debe ser CC-NNNNNNN (2 dígitos de estado, guion y 7 dígitos, ej. 01-0000001).
          </span>
        ) : null}
      </div>

      {hasResidenceMismatch ? (
        <div
          className={styles.warnBanner}
          role="alert"
          data-testid="oficio-residence-mismatch-warning"
        >
          <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          El prefijo <strong className="mono">{effectivePrefix}</strong> del N° de Oficio no
          coincide con la Entidad Federal de residencia (
          <strong>
            {residenceStateCode} — {residenceStateName}
          </strong>
          ). Confirme solo si el oficio debe emitirse desde otra gerencia.
        </div>
      ) : null}

      {duplicateWarning ? (
        <div className={styles.warnBanner} role="alert">
          <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
          Este número de oficio ya aparece registrado en otra solicitud aprobada. Verifique antes de
          confirmar.
        </div>
      ) : null}

      <p style={{ fontSize: 13.5, color: 'var(--ledger-ink-secondary)', marginBottom: 16 }}>
        Se sellarán <strong className="tabular">{periodosCount}</strong>{' '}
        {periodosCount === 1 ? 'período' : 'períodos'} (
        <strong className="tabular">{resolvedValues.filter((v) => v.es_rural).length}</strong> rural /{' '}
        <strong className="tabular">{resolvedValues.filter((v) => !v.es_rural).length}</strong> no rural).
      </p>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className={styles.btn} onClick={onClose} disabled={submitting}>
          Cancelar
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnApprove}`}
          disabled={loadingOficio || submitting || !validFormat}
          onClick={onConfirm}
        >
          <CheckCircle2 size={16} />
          <span>{submitting ? 'Sellando solicitud...' : 'Sellar y Aprobar'}</span>
        </button>
      </div>
    </ConfirmDialog>
  );
}

export interface RejectModalProps {
  open: boolean;
  submitting: boolean;
  applicant: RuralidadEntryPayload;
  observaciones: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function RejectConfirmModal({
  open,
  submitting,
  applicant,
  observaciones,
  onClose,
  onConfirm,
}: RejectModalProps) {
  return (
    <ConfirmDialog
      open={open}
      title="Confirmar descarte definitivo (INVALID)"
      subtitle="Esta acción sella la solicitud como descartada sin asignar número de oficio y no puede deshacerse."
      onClose={onClose}
    >
      <div className={styles.warnBanner}>
        Recuerde comunicar el motivo al solicitante utilizando su contacto:
        <div style={{ marginTop: 6, color: 'var(--ledger-ink)' }}>
          <strong>{applicant.correo}</strong> · <span className="mono">{applicant.telefono}</span>
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <span className={styles.metaLabel}>Motivo registrado en observaciones</span>
        <p
          style={{
            background: 'var(--ledger-surface-soft)',
            border: '1px solid var(--ledger-border)',
            borderRadius: 'var(--radius-sm)',
            padding: '10px 12px',
            fontSize: 13.5,
          }}
        >
          {observaciones}
        </p>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className={styles.btn} onClick={onClose} disabled={submitting}>
          Cancelar
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnRejectSolid}`}
          disabled={submitting}
          onClick={onConfirm}
        >
          <XCircle size={16} />
          <span>{submitting ? 'Descartando...' : 'Confirmar Descarte'}</span>
        </button>
      </div>
    </ConfirmDialog>
  );
}
