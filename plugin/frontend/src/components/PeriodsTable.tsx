import { Calendar, Pencil, Trash2 } from 'lucide-react';
import type { PeriodoEntrada } from '@ruralidad/shared';

export interface PeriodsTableProps {
  periodos: PeriodoEntrada[];
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}

/**
 * Tabla de períodos laborales registrados antes de enviar la solicitud.
 */
export function PeriodsTable({ periodos, onEdit, onRemove }: PeriodsTableProps) {
  const countLabel = `${periodos.length} ${periodos.length === 1 ? 'registro' : 'registros'}`;

  return (
    <div>
      <div className="rur-table-bar">
        <h3 className="rur-table-heading">Períodos y Ubicaciones Registradas</h3>
        <span className="rur-pill">{countLabel}</span>
      </div>

      <div className="rur-table-wrap">
        <table className="rur-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Período</th>
              <th>Estado</th>
              <th>Municipio</th>
              <th>Parroquia</th>
              <th>Centro Poblado</th>
              <th>Institución Educativa</th>
              <th style={{ textAlign: 'right' }}>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {periodos.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <div className="rur-empty-state">
                    <Calendar size={28} strokeWidth={1.6} />
                    <p className="rur-empty-title">No ha añadido ningún período geográfico aún.</p>
                    <p className="rur-empty-sub">
                      Complete los campos de arriba y presione «Añadir Otro Lugar de Trabajo».
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              periodos.map((item, idx) => (
                <tr key={`${item.anio_inicio}-${item.anio_culminacion}-${item.centro_poblado}-${idx}`}>
                  <td className="rur-num">{idx + 1}</td>
                  <td className="rur-num">
                    <strong>
                      {item.anio_inicio} - {item.anio_culminacion}
                    </strong>
                  </td>
                  <td>{item.estado}</td>
                  <td>{item.municipio}</td>
                  <td>{item.parroquia}</td>
                  <td>
                    <strong>{item.centro_poblado}</strong>
                  </td>
                  <td>{item.institucion_educativa}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div className="rur-row-actions">
                      <button
                        type="button"
                        className="rur-icon-btn"
                        aria-label={`Editar período ${idx + 1}`}
                        title="Editar período"
                        onClick={() => onEdit(idx)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="rur-icon-btn is-danger"
                        aria-label={`Eliminar período ${idx + 1}`}
                        title="Eliminar período"
                        onClick={() => onRemove(idx)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
