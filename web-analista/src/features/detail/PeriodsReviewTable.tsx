import { MapPin } from 'lucide-react';
import {
  CENSO_YEARS,
  digitsOnly,
  type CensoYear,
  type FieldErrorMap,
  type PeriodoCombinado,
  type PeriodoResolucionDraft,
} from '@ruralidad/shared';
import styles from './EntryDetailPage.module.css';

export interface PeriodsReviewTableProps {
  periodos: PeriodoCombinado[];
  editable: boolean;
  drafts: PeriodoResolucionDraft[];
  rowErrors: Array<FieldErrorMap<'es_rural' | 'poblacion' | 'censo'>>;
  onChangeDraft: <K extends keyof PeriodoResolucionDraft>(
    index: number,
    field: K,
    value: PeriodoResolucionDraft[K]
  ) => void;
}

/**
 * Tabla de períodos en la vista del analista:
 * datos del solicitante en solo lectura + dictamen editable (es_rural, poblacion, censo) si status === NEW.
 */
export function PeriodsReviewTable({
  periodos,
  editable,
  drafts,
  rowErrors,
  onChangeDraft,
}: PeriodsReviewTableProps) {
  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <h2 className={styles.cardTitle}>
          <MapPin size={17} />
          <span>Períodos, Ubicación y Dictamen Censal ({periodos.length})</span>
        </h2>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>#</th>
              <th>Período</th>
              <th>Ubicación (Estado / Municipio / Parroquia)</th>
              <th>Centro Poblado e Institución</th>
              <th>¿Es Rural? *</th>
              <th>Población *</th>
              <th>Censo *</th>
            </tr>
          </thead>
          <tbody>
            {periodos.map((p, idx) => {
              const draft = drafts[idx];
              const err = rowErrors[idx] || {};

              return (
                <tr key={`${p.anio_inicio}-${p.anio_culminacion}-${idx}`}>
                  <td className="tabular">{idx + 1}</td>
                  <td className="tabular" style={{ whiteSpace: 'nowrap' }}>
                    <strong>
                      {p.anio_inicio} – {p.anio_culminacion}
                    </strong>
                  </td>
                  <td>
                    <div>
                      <strong>{p.estado}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ledger-ink-tertiary)' }}>
                      {p.municipio} · {p.parroquia}
                    </div>
                  </td>
                  <td>
                    <div>
                      <strong>{p.centro_poblado}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--ledger-ink-tertiary)' }}>
                      {p.institucion_educativa}
                    </div>
                  </td>

                  {/* Es Rural */}
                  <td>
                    {editable && draft ? (
                      <div>
                        <div className={styles.ruralToggle} role="group" aria-label={`Es rural período ${idx + 1}`}>
                          <button
                            type="button"
                            className={`${styles.ruralBtn} ${draft.es_rural === true ? styles.ruralBtnYes : ''}`}
                            aria-pressed={draft.es_rural === true}
                            onClick={() => onChangeDraft(idx, 'es_rural', true)}
                          >
                            Sí · Rural
                          </button>
                          <button
                            type="button"
                            className={`${styles.ruralBtn} ${draft.es_rural === false ? styles.ruralBtnNo : ''}`}
                            aria-pressed={draft.es_rural === false}
                            onClick={() => onChangeDraft(idx, 'es_rural', false)}
                          >
                            No · Urbano
                          </button>
                        </div>
                        {err.es_rural ? <span className={styles.cellError}>{err.es_rural}</span> : null}
                      </div>
                    ) : p.es_rural === true ? (
                      <strong style={{ color: 'var(--rural-emerald-deep)' }}>Sí (Rural)</strong>
                    ) : p.es_rural === false ? (
                      <span>No (Urbano)</span>
                    ) : (
                      <span style={{ color: 'var(--ledger-ink-muted)' }}>—</span>
                    )}
                  </td>

                  {/* Población */}
                  <td>
                    {editable && draft ? (
                      <div>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Población período ${idx + 1}`}
                          className={`${styles.cellInput} tabular`}
                          placeholder="Ej. 850"
                          value={draft.poblacion}
                          onChange={(e) => onChangeDraft(idx, 'poblacion', digitsOnly(e.target.value))}
                        />
                        {err.poblacion ? <span className={styles.cellError}>{err.poblacion}</span> : null}
                      </div>
                    ) : typeof p.poblacion === 'number' ? (
                      <strong className="tabular">{p.poblacion.toLocaleString('es-VE')} hab.</strong>
                    ) : (
                      <span style={{ color: 'var(--ledger-ink-muted)' }}>—</span>
                    )}
                  </td>

                  {/* Censo */}
                  <td>
                    {editable && draft ? (
                      <div>
                        <select
                          aria-label={`Censo período ${idx + 1}`}
                          className={`${styles.cellSelect} tabular`}
                          value={draft.censo}
                          onChange={(e) => onChangeDraft(idx, 'censo', e.target.value as CensoYear)}
                        >
                          {CENSO_YEARS.map((yr) => (
                            <option key={yr} value={yr}>
                              {yr}
                            </option>
                          ))}
                        </select>
                        {err.censo ? <span className={styles.cellError}>{err.censo}</span> : null}
                      </div>
                    ) : p.censo ? (
                      <span className="tabular">{p.censo}</span>
                    ) : (
                      <span style={{ color: 'var(--ledger-ink-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
