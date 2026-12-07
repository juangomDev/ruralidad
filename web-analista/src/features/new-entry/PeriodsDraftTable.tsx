import { Pencil, Trash2 } from 'lucide-react';
import type { PeriodoEntrada } from '@ruralidad/shared';
import styles from './NewEntryPage.module.css';

export interface PeriodsDraftTableProps {
  periodos: PeriodoEntrada[];
  editingIndex: number | null;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}

export function PeriodsDraftTable({
  periodos,
  editingIndex,
  onEdit,
  onRemove,
}: PeriodsDraftTableProps) {
  if (periodos.length === 0) {
    return (
      <div className={styles.emptyPeriods}>
        Aún no hay lugares de trabajo agregados. Complete los campos de arriba y pulse{' '}
        <strong>«Añadir lugar de trabajo»</strong>.
      </div>
    );
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Período</th>
            <th>Ubicación geográfica</th>
            <th>Centro poblado</th>
            <th>Institución educativa</th>
            <th className={styles.thActions}>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {periodos.map((item, index) => {
            const isEditing = editingIndex === index;
            return (
              <tr
                key={`${item.anio_inicio}-${item.anio_culminacion}-${item.estado}-${item.centro_poblado}-${index}`}
                className={isEditing ? styles.rowEditing : undefined}
              >
                <td className="mono">
                  {item.anio_inicio} – {item.anio_culminacion}
                </td>
                <td>
                  <div className={styles.locPrimary}>{item.estado}</div>
                  <div className={styles.locSecondary}>
                    {item.municipio} · {item.parroquia}
                  </div>
                </td>
                <td>{item.centro_poblado}</td>
                <td>{item.institucion_educativa}</td>
                <td className={styles.tdActions}>
                  <button
                    type="button"
                    className={styles.rowActionBtn}
                    onClick={() => onEdit(index)}
                    aria-label={`Editar período ${index + 1}`}
                    title="Editar período"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className={`${styles.rowActionBtn} ${styles.rowActionDanger}`}
                    onClick={() => onRemove(index)}
                    aria-label={`Eliminar período ${index + 1}`}
                    title="Eliminar período"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
