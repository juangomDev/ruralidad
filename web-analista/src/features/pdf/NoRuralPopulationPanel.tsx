import type { NoRuralPopulationRowDescriptor } from '../../pdf/noRuralPopulationRows';
import styles from './OficioPdfModal.module.css';

export interface NoRuralPopulationValues {
  hombres: string;
  mujeres: string;
}

export function parsePopulationCount(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function isValidPopulationValues(values: NoRuralPopulationValues | undefined): boolean {
  if (!values) return false;
  const hombres = parsePopulationCount(values.hombres);
  const mujeres = parsePopulationCount(values.mujeres);
  return hombres !== null && mujeres !== null && Number.isSafeInteger(hombres + mujeres);
}

export interface NoRuralPopulationPanelProps {
  descriptors: readonly NoRuralPopulationRowDescriptor[];
  values: Record<string, NoRuralPopulationValues>;
  complete: boolean;
  compact?: boolean;
  sideBySide?: boolean;
  onChangeValue: (rowId: string, field: 'hombres' | 'mujeres', next: string) => void;
}

export function NoRuralPopulationPanel({
  descriptors,
  values,
  complete,
  compact = false,
  sideBySide = false,
  onChangeValue,
}: NoRuralPopulationPanelProps) {
  return (
    <section
      className={`${styles.populationInputPanel} ${compact ? styles.populationInputCompact : ''} ${sideBySide ? styles.populationInputSidebar : ''}`}
      aria-labelledby="no-rural-population-title"
      data-testid="pdf-no-rural-population-inputs"
    >
      <div className={styles.populationInputHeader}>
        <div>
          <h4 id="no-rural-population-title">Datos de población urbana</h4>
          <p>Ingresa hombres y mujeres por nivel territorial. Estos datos no se guardan.</p>
        </div>
        {!complete ? (
          <span className={styles.populationInputHint} role="status">
            Completa todos los campos para generar el Oficio No Rural.
          </span>
        ) : null}
      </div>

      <div
        className={styles.populationInputTable}
        role="table"
        aria-label="Desglose de población por entidad territorial"
      >
        <div className={styles.populationInputRow} role="row">
          <span role="columnheader">Entidad Federal</span>
          <span role="columnheader">Hombres</span>
          <span role="columnheader">Mujeres</span>
          <span role="columnheader">Total</span>
        </div>
        {descriptors.map((row, index) => {
          const current = values[row.id] ?? { hombres: '', mujeres: '' };
          const hombres = parsePopulationCount(current.hombres);
          const mujeres = parsePopulationCount(current.mujeres);
          const total =
            hombres !== null && mujeres !== null
              ? (hombres + mujeres).toLocaleString('es-VE')
              : '—';

          return (
            <div className={styles.populationInputRow} role="row" key={row.id}>
              <span className={styles.populationEntity}>{row.entidadFederal}</span>
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                className={styles.input}
                aria-label={`Hombres: ${row.entidadFederal.replace(/\n/g, ' ')}`}
                value={current.hombres}
                onChange={(event) => onChangeValue(row.id, 'hombres', event.currentTarget.value)}
                data-testid={`pdf-no-rural-men-${index}`}
              />
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                className={styles.input}
                aria-label={`Mujeres: ${row.entidadFederal.replace(/\n/g, ' ')}`}
                value={current.mujeres}
                onChange={(event) => onChangeValue(row.id, 'mujeres', event.currentTarget.value)}
                data-testid={`pdf-no-rural-women-${index}`}
              />
              <output className={styles.populationTotal} data-testid={`pdf-no-rural-total-${index}`}>
                {total}
              </output>
            </div>
          );
        })}
      </div>
    </section>
  );
}
