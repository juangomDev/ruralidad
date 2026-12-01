import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Clock, Download, FileText, Loader2, RefreshCw, X } from 'lucide-react';
import {
  classifyEntryOficios,
  createDefaultGerenciasCatalog,
  deriveAnalystInitials,
  extractStateCodeFromOficio,
  formatCedulaWithDots,
  normalizeAnalystInitials,
  resolveGerenciaForOficio,
  type OficioDocumentType,
  type RuralidadFormEntry,
} from '@ruralidad/shared';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  buildOficioPdfInput,
  downloadOficioPdfLazy,
  generateOficioPdfBlobLazy,
} from '../../pdf/oficioPdfClient';
import { buildNoRuralPopulationRowDescriptors } from '../../pdf/noRuralPopulationRows';
import type { OficioNoRuralPopulationRow } from '../../pdf/pdfLayoutPrimitives';
import { getOficioTemplate } from '../../pdf/oficioTemplates';
import { useGerenciasCatalog } from '../../queries/useRuralidadQueries';
import {
  getAnalystInitialsForUser,
  saveAnalystInitialsForUser,
} from '../../services/analystInitialsStorage';
import styles from './OficioPdfModal.module.css';

const FALLBACK_CATALOG = createDefaultGerenciasCatalog();

interface NoRuralPopulationValues {
  hombres: string;
  mujeres: string;
}

function parsePopulationCount(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function isValidPopulationValues(values: NoRuralPopulationValues | undefined): boolean {
  if (!values) return false;
  const hombres = parsePopulationCount(values.hombres);
  const mujeres = parsePopulationCount(values.mujeres);
  return hombres !== null && mujeres !== null && Number.isSafeInteger(hombres + mujeres);
}

export interface OficioPdfModalProps {
  open: boolean;
  entry: RuralidadFormEntry | null;
  folderId?: string | null;
  loadingEntry?: boolean;
  initialDocType?: OficioDocumentType;
  onClose: () => void;
  onOpenGerencias?: (stateCode: string) => void;
}

/**
 * Modal de vista previa y descarga de Oficios PDF (Rural y No Rural).
 * Clasifica automáticamente los períodos aprobados, selecciona la gerencia desde el prefijo `CC-`,
 * aplica respaldo a Sede Central (`01`) y recuerda las iniciales por usuario analista.
 */
export function OficioPdfModal({
  open,
  entry,
  folderId,
  loadingEntry = false,
  initialDocType,
  onClose,
  onOpenGerencias,
}: OficioPdfModalProps) {
  const user = useOptionalAuth()?.user ?? null;
  const { pushToast } = useToast();
  const catalogQuery = useGerenciasCatalog(open ? folderId : null);

  const allPeriodos = entry?.mergedPayload?.periodos ?? entry?.entryPayload?.periodos ?? [];
  const classification = useMemo(() => classifyEntryOficios(allPeriodos), [allPeriodos]);

  const [selectedDocType, setSelectedDocType] = useState<OficioDocumentType>('RURAL');
  const [selectedCode, setSelectedCode] = useState('01');
  const [analistaIniciales, setAnalistaIniciales] = useState('an');
  const [emissionDate, setEmissionDate] = useState<Date>(() => new Date());
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [noRuralPopulationValues, setNoRuralPopulationValues] = useState<
    Record<string, NoRuralPopulationValues>
  >({});

  const activeUrlRef = useRef<string | null>(null);

  const revokePreviewUrl = () => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setPreviewUrl(null);
  };

  // Inicializar estado de sesión del modal al abrir o cambiar de solicitud / plantilla inicial
  useEffect(() => {
    setNoRuralPopulationValues({});
  }, [open, entry?.id]);

  useEffect(() => {
    if (!open) {
      revokePreviewUrl();
      setPreviewError(null);
      return;
    }
    setEmissionDate(new Date());
    setSelectedCode(extractStateCodeFromOficio(entry?.resolutionPayload?.numero_oficio));
    setAnalistaIniciales(getAnalystInitialsForUser(user?.username));

    const requestedValid =
      initialDocType === 'NO_RURAL'
        ? classification.hasNoRural
        : initialDocType === 'RURAL'
          ? classification.hasRural
          : false;
    setSelectedDocType(requestedValid && initialDocType ? initialDocType : classification.defaultType);
  }, [
    open,
    entry?.id,
    entry?.resolutionPayload?.numero_oficio,
    user?.username,
    initialDocType,
    classification.defaultType,
    classification.hasRural,
    classification.hasNoRural,
  ]);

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
  const activeTemplate = getOficioTemplate(selectedDocType);
  const isTemplateReady = activeTemplate.implemented;
  const noRuralPopulationRowDescriptors = useMemo(
    () => buildNoRuralPopulationRowDescriptors(classification.noRuralPeriodos),
    [classification.noRuralPeriodos]
  );
  const noRuralPopulationComplete =
    selectedDocType !== 'NO_RURAL' ||
    (noRuralPopulationRowDescriptors.length > 0 &&
      noRuralPopulationRowDescriptors.every((row) =>
        isValidPopulationValues(noRuralPopulationValues[row.id])
      ));
  const noRuralPopulationRows = useMemo<OficioNoRuralPopulationRow[] | undefined>(() => {
    if (
      selectedDocType !== 'NO_RURAL' ||
      noRuralPopulationRowDescriptors.length === 0 ||
      !noRuralPopulationComplete
    ) {
      return undefined;
    }

    return noRuralPopulationRowDescriptors.map((row) => {
      const values = noRuralPopulationValues[row.id] ?? { hombres: '', mujeres: '' };
      return {
        ...row,
        hombres: parsePopulationCount(values.hombres) ?? 0,
        mujeres: parsePopulationCount(values.mujeres) ?? 0,
      };
    });
  }, [
    noRuralPopulationComplete,
    noRuralPopulationRowDescriptors,
    noRuralPopulationValues,
    selectedDocType,
  ]);

  const resolvedGerencia = useMemo(
    () => resolveGerenciaForOficio(selectedCode, records),
    [selectedCode, records]
  );

  const effectiveAnalystInitials =
    normalizeAnalystInitials(analistaIniciales) || deriveAnalystInitials(user?.username);

  const pdfInput = useMemo(() => {
    if (!entry) return null;
    const input = buildOficioPdfInput({
      entry,
      gerencia: resolvedGerencia,
      analistaIniciales: effectiveAnalystInitials,
      docType: selectedDocType,
      emissionDate,
    });
    return selectedDocType === 'NO_RURAL'
      ? { ...input, noRuralPopulationRows }
      : input;
  }, [
    entry,
    resolvedGerencia,
    effectiveAnalystInitials,
    selectedDocType,
    emissionDate,
    noRuralPopulationRows,
  ]);

  // Regenerar vista previa PDF solo cuando la plantilla seleccionada está implementada
  useEffect(() => {
    if (!open || !pdfInput || loadingEntry || catalogQuery.isLoading) {
      return;
    }

    if (!isTemplateReady) {
      revokePreviewUrl();
      setGenerating(false);
      setPreviewError(null);
      return;
    }

    if (!noRuralPopulationComplete) {
      revokePreviewUrl();
      setGenerating(false);
      setPreviewError(null);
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
  }, [
    open,
    pdfInput,
    loadingEntry,
    catalogQuery.isLoading,
    isTemplateReady,
    noRuralPopulationComplete,
    retryTick,
  ]);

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
    if (!pdfInput || !isTemplateReady || !noRuralPopulationComplete) return;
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
  const showDocTypeBar = classification.isMixed || classification.hasNoRural;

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

        {showDocTypeBar ? (
          <div className={styles.docTypeBar}>
            <div className={styles.docTypeTabs} role="tablist" aria-label="Tipo de oficio">
              {classification.hasRural ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedDocType === 'RURAL'}
                  className={`${styles.docTypeTab} ${
                    selectedDocType === 'RURAL' ? styles.docTypeTabActive : ''
                  }`}
                  onClick={() => setSelectedDocType('RURAL')}
                  data-testid="pdf-doctype-tab-RURAL"
                >
                  <span>Oficio Rural</span>
                  <span className={`${styles.docTypeCount} tabular`}>
                    ({classification.ruralPeriodos.length})
                  </span>
                </button>
              ) : null}

              {classification.hasNoRural ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedDocType === 'NO_RURAL'}
                  className={`${styles.docTypeTab} ${
                    selectedDocType === 'NO_RURAL' ? styles.docTypeTabActive : ''
                  }`}
                  onClick={() => setSelectedDocType('NO_RURAL')}
                  data-testid="pdf-doctype-tab-NO_RURAL"
                >
                  <span>Oficio No Rural</span>
                  <span className={`${styles.docTypeCount} tabular`}>
                    ({classification.noRuralPeriodos.length})
                  </span>
                  {!getOficioTemplate('NO_RURAL').implemented ? (
                    <span className={styles.soonBadge}>Próximamente</span>
                  ) : null}
                </button>
              ) : null}
            </div>

            <span className={styles.docTypeHint}>
              {classification.isMixed
                ? 'Solicitud mixta: cada oficio incluye únicamente sus ubicaciones dictaminadas.'
                : 'Solicitud con ubicaciones dictaminadas como No (Urbano).'}
            </span>
          </div>
        ) : null}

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
              disabled={
                !pdfInput ||
                loadingEntry ||
                downloading ||
                !isTemplateReady ||
                !noRuralPopulationComplete
              }
              title={
                !isTemplateReady
                  ? 'Plantilla de Oficio No Rural próximamente'
                  : !noRuralPopulationComplete
                    ? 'Completa los datos de hombres y mujeres para generar el PDF'
                    : undefined
              }
              onClick={() => void handleDownload()}
              data-testid="pdf-modal-download-btn"
            >
              <Download size={15} />
              <span>
                {!isTemplateReady
                  ? 'Próximamente'
                  : downloading
                    ? 'Generando...'
                    : 'Descargar PDF'}
              </span>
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

        {selectedDocType === 'NO_RURAL' ? (
          <section
            className={styles.populationInputPanel}
            aria-labelledby="no-rural-population-title"
            data-testid="pdf-no-rural-population-inputs"
          >
            <div className={styles.populationInputHeader}>
              <div>
                <h4 id="no-rural-population-title">Datos de población urbana</h4>
                <p>Ingresa hombres y mujeres por nivel territorial. Estos datos no se guardan.</p>
              </div>
              {!noRuralPopulationComplete ? (
                <span className={styles.populationInputHint} role="status">
                  Completa todos los campos para generar la vista previa y el PDF.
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
              {noRuralPopulationRowDescriptors.map((row, index) => {
                const values = noRuralPopulationValues[row.id] ?? { hombres: '', mujeres: '' };
                const hombres = parsePopulationCount(values.hombres);
                const mujeres = parsePopulationCount(values.mujeres);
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
                      value={values.hombres}
                      onChange={(event) => {
                        const hombres = event.currentTarget.value;
                        setNoRuralPopulationValues((current) => ({
                          ...current,
                          [row.id]: {
                            ...(current[row.id] ?? { hombres: '', mujeres: '' }),
                            hombres,
                          },
                        }));
                      }}
                      data-testid={`pdf-no-rural-men-${index}`}
                    />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      className={styles.input}
                      aria-label={`Mujeres: ${row.entidadFederal.replace(/\n/g, ' ')}`}
                      value={values.mujeres}
                      onChange={(event) => {
                        const mujeres = event.currentTarget.value;
                        setNoRuralPopulationValues((current) => ({
                          ...current,
                          [row.id]: {
                            ...(current[row.id] ?? { hombres: '', mujeres: '' }),
                            mujeres,
                          },
                        }));
                      }}
                      data-testid={`pdf-no-rural-women-${index}`}
                    />
                    <output
                      className={styles.populationTotal}
                      data-testid={`pdf-no-rural-total-${index}`}
                    >
                      {total}
                    </output>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <div className={styles.previewArea}>
          {loadingEntry || catalogQuery.isLoading ? (
            <div className={styles.stateBox}>
              <Loader2 size={24} className={styles.spin} />
              <span>Preparando datos de la solicitud...</span>
            </div>
          ) : !isTemplateReady ? (
            <div className={styles.comingSoonWrap} data-testid="pdf-coming-soon-panel">
              <div className={styles.comingSoonCard}>
                <div className={styles.comingSoonHead}>
                  <div>
                    <span className={styles.comingSoonPill}>
                      <Clock size={13} />
                      <span>Próximamente</span>
                    </span>
                    <h4 className={styles.comingSoonTitle}>{activeTemplate.label} en preparación</h4>
                  </div>
                </div>

                <p className={styles.comingSoonText}>
                  La plantilla oficial del <strong>{activeTemplate.label}</strong> estará disponible
                  próximamente. Los datos del solicitante, la gerencia firmante y las ubicaciones
                  dictaminadas como <strong>No (Urbano)</strong> ya están preparados para su emisión.
                </p>

                <div className={styles.comingSoonMeta}>
                  <div>
                    <span className={styles.comingSoonMetaLabel}>N° de Oficio</span>
                    <span className={`${styles.comingSoonMetaValue} mono`}>{numeroOficio}</span>
                  </div>
                  <div>
                    <span className={styles.comingSoonMetaLabel}>Firmante resuelto</span>
                    <span className={styles.comingSoonMetaValue}>
                      {resolvedGerencia.firmanteNombre} ({resolvedGerencia.ciudad})
                    </span>
                  </div>
                  <div>
                    <span className={styles.comingSoonMetaLabel}>Código de archivo</span>
                    <span className={`${styles.comingSoonMetaValue} mono`}>
                      {pdfInput?.codigoReferencia || '—'}
                    </span>
                  </div>
                </div>

                {classification.noRuralPeriodos.length > 0 ? (
                  <div className={styles.comingSoonTableWrap}>
                    <table className={styles.comingSoonTable}>
                      <thead>
                        <tr>
                          <th>Centro Poblado</th>
                          <th>Entidad / Municipio</th>
                          <th>Población</th>
                          <th>Censo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {classification.noRuralPeriodos.map((p, idx) => (
                          <tr key={`${p.centro_poblado}-${p.anio_inicio}-${idx}`}>
                            <td>
                              <strong>{p.centro_poblado}</strong>
                            </td>
                            <td>
                              <div>{p.estado}</div>
                              <div className={styles.comingSoonSub}>
                                {p.municipio} · {p.parroquia}
                              </div>
                            </td>
                            <td className="tabular">
                              {typeof p.poblacion === 'number'
                                ? `${p.poblacion.toLocaleString('es-VE')} hab.`
                                : '—'}
                            </td>
                            <td className="tabular">{p.censo || '2011'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            </div>
          ) : !noRuralPopulationComplete ? (
            <div className={styles.stateBox}>
              <span>Completa hombres y mujeres para cada nivel territorial para generar el PDF.</span>
            </div>
          ) : generating && !previewUrl ? (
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
