import { Link } from 'react-router';
import { ArrowRight, ChevronLeft, ChevronRight, FileText, Inbox } from 'lucide-react';
import type { RuralidadFormEntry } from '@ruralidad/shared';
import { StatusBadge } from '../../components/StatusBadge';
import styles from './InboxPage.module.css';

export interface InboxTableProps {
  entries: RuralidadFormEntry[];
  loading: boolean;
  page: number;
  totalPages: number;
  total: number;
  isSearchMode: boolean;
  onPageChange: (nextPage: number) => void;
  onOpenPdf?: (entry: RuralidadFormEntry) => void;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function InboxTable({
  entries,
  loading,
  page,
  totalPages,
  total,
  isSearchMode,
  onPageChange,
  onOpenPdf,
}: InboxTableProps) {
  return (
    <div className={styles.card}>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Solicitante</th>
              <th>Cédula</th>
              <th>Períodos</th>
              <th>Estado</th>
              <th>N° de Oficio</th>
              <th>Recibida</th>
              <th style={{ textAlign: 'right' }}>Acción</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className={styles.emptyState}>
                  Cargando solicitudes...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={7} className={styles.emptyState}>
                  <Inbox size={26} style={{ marginBottom: 8, opacity: 0.6 }} />
                  <p style={{ fontWeight: 600, color: 'var(--ledger-ink-secondary)' }}>
                    No se encontraron solicitudes con estos filtros.
                  </p>
                </td>
              </tr>
            ) : (
              entries.map((entry) => {
                const payload = entry.entryPayload;
                const periodCount = Array.isArray(payload?.periodos) ? payload.periodos.length : 0;
                const oficio = entry.resolutionPayload?.numero_oficio;
                return (
                  <tr key={entry.id} className={styles.row}>
                    <td>
                      <div className={styles.applicantName}>
                        {payload?.nombres_apellidos || 'Sin nombre'}
                      </div>
                      <div className={styles.applicantSub}>
                        {payload?.entidad_federal || '—'} · {payload?.correo || '—'}
                      </div>
                    </td>
                    <td className="mono">{payload?.cedula || '—'}</td>
                    <td className="tabular">
                      <strong>{periodCount}</strong> {periodCount === 1 ? 'período' : 'períodos'}
                    </td>
                    <td>
                      <StatusBadge status={entry.status} />
                    </td>
                    <td>
                      {oficio ? (
                        <span className={`${styles.oficioTag} mono`}>{oficio}</span>
                      ) : (
                        <span style={{ color: 'var(--ledger-ink-muted)' }}>—</span>
                      )}
                    </td>
                    <td className="tabular">{formatShortDate(entry.createdAt)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className={styles.rowActions}>
                        {entry.status === 'VALID' && onOpenPdf ? (
                          <button
                            type="button"
                            className={styles.pdfBtn}
                            onClick={() => onOpenPdf(entry)}
                            title="Vista previa y descarga del Oficio PDF"
                            data-testid={`inbox-pdf-btn-${entry.id}`}
                          >
                            <FileText size={14} />
                            <span>PDF</span>
                          </button>
                        ) : null}
                        <Link to={`/solicitudes/${entry.id}`} className={styles.openLink}>
                          <span>{entry.status === 'NEW' ? 'Revisar' : 'Ver detalle'}</span>
                          <ArrowRight size={14} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {!isSearchMode && totalPages > 1 ? (
        <div className={styles.pagination}>
          <span className="tabular">
            Página {page} de {totalPages} · {total} solicitudes
          </span>
          <div className={styles.pageBtns}>
            <button
              type="button"
              className={styles.btn}
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={15} />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              className={styles.btn}
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              <span>Siguiente</span>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
