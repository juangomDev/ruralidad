import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, FileText, Loader2, RefreshCw, X } from 'lucide-react';
import {
  createDefaultGerenciasCatalog,
  deriveAnalystInitials,
  extractStateCodeFromOficio,
  formatCedulaWithDots,
  normalizeAnalystInitials,
  resolveGerenciaForOficio,
  type RuralidadFormEntry,
} from '@ruralidad/shared';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  buildOficioPdfInput,
  downloadOficioPdfLazy,
  generateOficioPdfBlobLazy,
} from '../../pdf/oficioPdfClient';
import { useGerenciasCatalog } from '../../queries/useRuralidadQueries';
import {
  getAnalystInitialsForUser,
  saveAnalystInitialsForUser,
} from '../../services/analystInitialsStorage';
import styles from './OficioPdfModal.module.css';

const FALLBACK_CATALOG = createDefaultGerenciasCatalog();

export interface OficioPdfModalProps {
  open: boolean;
  entry: RuralidadFormEntry | null;
  folderId?: string | null;
  loadingEntry?: boolean;
  onClose: () => void;
  onOpenGerencias?: (stateCode: string) => void;
}

/**
 * Modal de vista previa y descarga del Oficio PDF de Constancia de Ruralidad INE.
 * Selecciona automáticamente la gerencia según el prefijo `CC-` del N° de Oficio,
 * aplica respaldo a Sede Central (`01`) si la entidad aún no tiene firmante configurado
 * y recuerda las iniciales en minúsculas por usuario analista.
 */
export function OficioPdfModal({
  open,
  entry,
  folderId,
  loadingEntry = false,
  onClose,
  onOpenGerencias,
}: OficioPdfModalProps) {
  const user = useOptionalAuth()?.user ?? null;
  const { pushToast } = useToast();
  const catalogQuery = useGerenciasCatalog(open ? folderId : null);

  const [selectedCode, setSelectedCode] = useState('01');
  const [analistaIniciales, setAnalistaIniciales] = useState('an');
  const [emissionDate, setEmissionDate] = useState<Date>(() => new Date());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const activeUrlRef = useRef<string | null>(null);

  const revokePreviewUrl = () => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setPreviewUrl(null);
  };

  // Inicializar estado de sesión del modal al abrir o cambiar de solicitud
  useEffect(() => {
    if (!open) {
      revokePreviewUrl();
      setPreviewError(null);
      return;
    }
    setEmissionDate(new Date());
    setSelectedCode(extractStateCodeFromOficio(entry?.resolutionPayload?.numero_oficio));
    setAnalistaIniciales(getAnalystInitialsForUser(user?.username));
  }, [open, entry?.id, entry?.resolutionPayload?.numero_oficio, user?.username]);

  // Cierre accesible por Escape y bloqueo de scroll del fondo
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

  // Liberar Blob URL al desmontar
  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  const records = catalogQuery.data?.records ?? FALLBACK_CATALOG;

  const resolvedGerencia = useMemo(
    () => resolveGerenciaForOficio(selectedCode, records),
    [selectedCode, records]
  );

  const effectiveAnalystInitials =
    normalizeAnalystInitials(analistaIniciales) || deriveAnalystInitials(user?.username);

  const pdfInput = useMemo(() => {
    if (!entry) return null;
    return buildOficioPdfInput({
      entry,
      gerencia: resolvedGerencia,
      analistaIniciales: effectiveAnalystInitials,
      emissionDate,
    });
  }, [entry, resolvedGerencia, effectiveAnalystInitials, emissionDate]);

  // Regenerar vista previa PDF con debounce ligero al cambiar entidad o iniciales
  useEffect(() => {
    if (!open || !pdfInput || loadingEntry || catalogQuery.isLoading) {
      return;
    }

    let cancelled = false;
    setGenerating(true);
    setPreviewError(null);

    const timer = setTimeout(() => {
      void generateOficioPdfBlobLazy(pdfInput)
        .then((blob) => {
          if (cancelled) return;
          const nextUrl = URL.createObjectURL(blob);
          if (activeUrlRef.current) {
            URL.revokeObjectURL(activeUrlRef.current);
          }
          activeUrlRef.current = nextUrl;
          setPreviewUrl(nextUrl);
          setGenerating(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setGenerating(false);
          setPreviewError(
            err instanceof Error ? err.message : 'No se pudo generar la vista previa del PDF.'
          );
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, pdfInput, loadingEntry, catalogQuery.isLoading, retryTick]);

  if (!open) return null;

  const handleInitialsChange = (raw: string) => {
    const cleaned = normalizeAnalystInitials(raw);
    setAnalistaIniciales(cleaned);
    if (cleaned.length >= 2) {
      saveAnalystInitialsForUser(user?.username, cleaned);
    }
  };

  const handleInitialsBlur = () => {
    const fallback = normalizeAnalystInitials(analistaIniciales) || deriveAnalystInitials(user?.username);
    setAnalistaIniciales(fallback);
    saveAnalystInitialsForUser(user?.username, fallback);
  };

  const handleDownload = async () => {
    if (!pdfInput) return;
    setDownloading(true);
    try {
      saveAnalystInitialsForUser(user?.username, effectiveAnalystInitials);
      const filename = await downloadOficioPdfLazy(pdfInput);
      pushToast(`Oficio descargado: ${filename}`, 'success');
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudo descargar el documento PDF.',
        'error'
      );
    } finally {
      setDownloading(false);
    }
  };

  const numeroOficio = entry?.resolutionPayload?.numero_oficio || '—';
  const applicantName = entry?.entryPayload?.nombres_apellidos || 'Solicitud aprobada';
  const applicantCedula = formatCedulaWithDots(entry?.entryPayload?.cedula || '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="oficio-pdf-modal-title"
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.dialog}>
        <div className={styles.header}>
          <div>
            <h3 id="oficio-pdf-modal-title" className={styles.title}>
              <FileText size={18} />
              <span>Vista previa del Oficio PDF</span>
            </h3>
            <p className={styles.subtitle}>
              N° <span className="mono">{numeroOficio}</span> · {applicantName}
              {applicantCedula ? ` (${applicantCedula})` : ''}
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Cerrar vista previa del PDF"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.toolbar}>
          <div className={styles.controlsGroup}>
            <div className={`${styles.field} ${styles.fieldEntity}`}>
              <label htmlFor="pdf_entity_select" className={styles.fieldLabel}>
                Gerencia / Entidad emisora
              </label>
              <select
                id="pdf_entity_select"
                className={styles.select}
                value={selectedCode}
                onChange={(e) => setSelectedCode(e.target.value)}
                disabled={catalogQuery.isLoading}
                data-testid="pdf-entity-select"
              >
                {records.map((rec) => {
                  const hasOwn = Boolean(rec.firmante_nombre.trim());
                  const suffix =
                    rec.codigo_entidad === '01'
                      ? `Sede Central · ${rec.firmante_nombre}`
                      : hasOwn
                        ? rec.firmante_nombre
                        : 'Respaldo 01';
                  return (
                    <option key={rec.codigo_entidad} value={rec.codigo_entidad}>
                      {rec.codigo_entidad} — {rec.entidad} ({suffix})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className={`${styles.field} ${styles.fieldInitials}`}>
              <label htmlFor="pdf_analyst_initials" className={styles.fieldLabel}>
                Tus iniciales
              </label>
              <input
                id="pdf_analyst_initials"
                type="text"
                maxLength={4}
                className={`${styles.input} mono`}
                value={analistaIniciales}
                onChange={(e) => handleInitialsChange(e.target.value)}
                onBlur={handleInitialsBlur}
                placeholder="sg"
                data-testid="pdf-analyst-initials"
              />
            </div>

            <div className={styles.field}>
              <span className={styles.fieldLabel}>Código de archivo</span>
              <span className={`${styles.refChip} mono`} data-testid="pdf-ref-code">
                {pdfInput?.codigoReferencia || '—'}
              </span>
            </div>
          </div>

          <div className={styles.actionsGroup}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={!pdfInput || loadingEntry || downloading}
              onClick={() => void handleDownload()}
              data-testid="pdf-modal-download-btn"
            >
              <Download size={15} />
              <span>{downloading ? 'Generando...' : 'Descargar PDF'}</span>
            </button>
          </div>
        </div>

        <div className={styles.metaBar}>
          <div className={styles.signerSummary}>
            <span>
              <strong>Firmante:</strong> {resolvedGerencia.firmanteNombre}
            </span>
            <span>·</span>
            <span>{resolvedGerencia.firmanteCargo}</span>
            <span>·</span>
            <span>
              <strong>Ciudad:</strong> {resolvedGerencia.ciudad}
            </span>
          </div>

          {resolvedGerencia.usedFallbackToCentral ? (
            <div className={styles.fallbackNotice} data-testid="pdf-fallback-notice">
              <AlertTriangle size={13} />
              <span>
                {resolvedGerencia.requestedCode} ({resolvedGerencia.requestedEntidad}) sin firmante
                propio · Usando respaldo Sede Central (01)
              </span>
              {onOpenGerencias ? (
                <button
                  type="button"
                  className={styles.inlineLinkBtn}
                  onClick={() => onOpenGerencias(resolvedGerencia.requestedCode)}
                >
                  Configurar
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className={styles.previewArea}>
          {loadingEntry || catalogQuery.isLoading || (generating && !previewUrl) ? (
            <div className={styles.stateBox}>
              <Loader2 size={24} className={styles.spin} />
              <span>Generando documento oficial en formato carta...</span>
            </div>
          ) : previewError ? (
            <div className={styles.stateBox}>
              <p className={styles.errorText}>{previewError}</p>
              <button
                type="button"
                className={styles.btn}
                onClick={() => setRetryTick((t) => t + 1)}
              >
                <RefreshCw size={14} />
                <span>Reintentar vista previa</span>
              </button>
            </div>
          ) : previewUrl ? (
            <iframe
              title="Vista previa del Oficio PDF"
              src={previewUrl}
              className={styles.iframe}
              data-testid="pdf-preview-iframe"
            />
          ) : (
            <div className={styles.stateBox}>
              <span>Seleccione una solicitud aprobada para visualizar el oficio.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
