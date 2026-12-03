import { useEffect, useMemo, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import {
  buildOficioPdfFilename,
  classifyEntryOficios,
  createDefaultGerenciasCatalog,
  deriveAnalystInitials,
  extractStateCodeFromOficio,
  formatCedulaWithDots,
  parseAnalystProfile,
  resolveGerenciaForOficio,
  type OficioDocumentType,
  type RuralidadFormEntry,
} from '@ruralidad/shared';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  buildOficioPdfInput,
  downloadOficioPdfLazy,
  triggerPdfBlobDownload,
} from '../../pdf/oficioPdfClient';
import { buildNoRuralPopulationRowDescriptors } from '../../pdf/noRuralPopulationRows';
import type { OficioNoRuralPopulationRow } from '../../pdf/pdfLayoutPrimitives';
import { useGerenciasCatalog } from '../../queries/useRuralidadQueries';
import {
  isValidPopulationValues,
  NoRuralPopulationPanel,
  parsePopulationCount,
  type NoRuralPopulationValues,
} from './NoRuralPopulationPanel';
import { OficioPdfPane } from './OficioPdfPane';
import { useOficioPdfPreview } from './useOficioPdfPreview';
import styles from './OficioPdfModal.module.css';

const FALLBACK_CATALOG = createDefaultGerenciasCatalog();

export type PdfViewMode = 'BOTH' | OficioDocumentType;

export interface OficioPdfModalProps {
  open: boolean;
  entry: RuralidadFormEntry | null;
  folderId?: string | null;
  loadingEntry?: boolean;
  initialDocType?: OficioDocumentType;
  initialViewMode?: PdfViewMode;
  onClose: () => void;
  onOpenGerencias?: (stateCode: string) => void;
}

/**
 * Modal de vista previa y descarga de Oficios PDF (Rural y No Rural).
 * Resuelve automáticamente la gerencia emisora y las iniciales desde `analistas-oficio.json`
 * y `gerencias-oficio.json` sin exponer controles editables en el visor.
 */
export function OficioPdfModal({
  open,
  entry,
  folderId,
  loadingEntry = false,
  initialDocType,
  initialViewMode,
  onClose,
}: OficioPdfModalProps) {
  const user = useOptionalAuth()?.user ?? null;
  const { pushToast } = useToast();
  const catalogQuery = useGerenciasCatalog(open ? folderId : null);

  const allPeriodos = entry?.mergedPayload?.periodos ?? entry?.entryPayload?.periodos ?? [];
  const classification = useMemo(() => classifyEntryOficios(allPeriodos), [allPeriodos]);

  const [viewMode, setViewMode] = useState<PdfViewMode>('RURAL');
  const [emissionDate, setEmissionDate] = useState<Date>(() => new Date());
  const [downloadingKey, setDownloadingKey] = useState<PdfViewMode | null>(null);
  const [noRuralPopulationValues, setNoRuralPopulationValues] = useState<
    Record<string, NoRuralPopulationValues>
  >({});

  useEffect(() => {
    setNoRuralPopulationValues({});
  }, [open, entry?.id]);

  useEffect(() => {
    if (!open) return;
    setEmissionDate(new Date());

    const requested = initialViewMode ?? initialDocType;
    if (requested === 'BOTH' && classification.isMixed) {
      setViewMode('BOTH');
    } else if (requested === 'NO_RURAL' && classification.hasNoRural) {
      setViewMode('NO_RURAL');
    } else if (requested === 'RURAL' && classification.hasRural) {
      setViewMode('RURAL');
    } else if (classification.isMixed) {
      setViewMode('BOTH');
    } else {
      setViewMode(classification.defaultType);
    }
  }, [
    open,
    entry?.id,
    initialDocType,
    initialViewMode,
    classification.defaultType,
    classification.hasRural,
    classification.hasNoRural,
    classification.isMixed,
  ]);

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

  const records = catalogQuery.data?.records ?? FALLBACK_CATALOG;

  // Resuelve el perfil del analista desde `entry.resolvedBy.profile` (o `user.profile` del colaborador)
  const analystProfile = useMemo(() => {
    const byResolver = parseAnalystProfile(entry?.resolvedBy?.profile);
    if (byResolver) return byResolver;
    if (user?.role === 'COLLABORATOR') {
      return parseAnalystProfile(user.profile);
    }
    return null;
  }, [entry?.resolvedBy?.profile, user?.profile, user?.role]);

  const effectiveEntityCode =
    analystProfile?.entityCode || extractStateCodeFromOficio(entry?.resolutionPayload?.numero_oficio);

  const resolvedGerencia = useMemo(
    () => resolveGerenciaForOficio(effectiveEntityCode, records),
    [effectiveEntityCode, records]
  );

  const effectiveAnalystInitials =
    analystProfile?.initials ||
    deriveAnalystInitials(entry?.resolvedBy?.username || user?.username);

  const effectiveAnalystFullName =
    analystProfile?.fullName || entry?.resolvedBy?.username || user?.username || '';

  const noRuralPopulationRowDescriptors = useMemo(
    () => buildNoRuralPopulationRowDescriptors(classification.noRuralPeriodos),
    [classification.noRuralPeriodos]
  );
  const noRuralPopulationComplete =
    !classification.hasNoRural ||
    (noRuralPopulationRowDescriptors.length > 0 &&
      noRuralPopulationRowDescriptors.every((row) =>
        isValidPopulationValues(noRuralPopulationValues[row.id])
      ));

  const noRuralPopulationRows = useMemo<OficioNoRuralPopulationRow[] | undefined>(() => {
    if (
      !classification.hasNoRural ||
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
    classification.hasNoRural,
    noRuralPopulationComplete,
    noRuralPopulationRowDescriptors,
    noRuralPopulationValues,
  ]);

  const ruralPdfInput = useMemo(() => {
    if (!entry || !classification.hasRural) return null;
    return buildOficioPdfInput({
      entry,
      gerencia: resolvedGerencia,
      analistaIniciales: effectiveAnalystInitials,
      docType: 'RURAL',
      emissionDate,
    });
  }, [entry, classification.hasRural, resolvedGerencia, effectiveAnalystInitials, emissionDate]);

  const noRuralPdfInput = useMemo(() => {
    if (!entry || !classification.hasNoRural) return null;
    const base = buildOficioPdfInput({
      entry,
      gerencia: resolvedGerencia,
      analistaIniciales: effectiveAnalystInitials,
      analistaResponsable: effectiveAnalystFullName,
      docType: 'NO_RURAL',
      emissionDate,
    });
    return { ...base, noRuralPopulationRows };
  }, [
    entry,
    classification.hasNoRural,
    resolvedGerencia,
    effectiveAnalystInitials,
    effectiveAnalystFullName,
    emissionDate,
    noRuralPopulationRows,
  ]);

  const loadingData = loadingEntry || catalogQuery.isLoading;
  const showRuralPane = classification.hasRural && (viewMode === 'BOTH' || viewMode === 'RURAL');
  const showNoRuralPane =
    classification.hasNoRural && (viewMode === 'BOTH' || viewMode === 'NO_RURAL');

  const ruralPreview = useOficioPdfPreview({
    enabled: open && !loadingData && showRuralPane && Boolean(ruralPdfInput),
    input: ruralPdfInput,
  });

  const noRuralPreview = useOficioPdfPreview({
    enabled:
      open &&
      !loadingData &&
      showNoRuralPane &&
      Boolean(noRuralPdfInput) &&
      noRuralPopulationComplete,
    input: noRuralPdfInput,
  });

  if (!open) return null;

  const isDualMode = classification.isMixed && viewMode === 'BOTH';

  const handlePopulationValueChange = (
    rowId: string,
    field: 'hombres' | 'mujeres',
    next: string
  ) => {
    setNoRuralPopulationValues((current) => ({
      ...current,
      [rowId]: {
        ...(current[rowId] ?? { hombres: '', mujeres: '' }),
        [field]: next,
      },
    }));
  };

  const downloadSingleDoc = async (docType: OficioDocumentType): Promise<string | null> => {
    const input = docType === 'RURAL' ? ruralPdfInput : noRuralPdfInput;
    const preview = docType === 'RURAL' ? ruralPreview : noRuralPreview;
    if (!input) return null;
    if (docType === 'NO_RURAL' && !noRuralPopulationComplete) return null;

    if (preview.blob) {
      const filename = buildOficioPdfFilename(input.numeroOficio, input.solicitanteCedula, docType);
      return triggerPdfBlobDownload(preview.blob, filename);
    }
    return downloadOficioPdfLazy(input);
  };

  const handleDownloadOne = async (docType: OficioDocumentType) => {
    setDownloadingKey(docType);
    try {
      const filename = await downloadSingleDoc(docType);
      if (filename) {
        pushToast(`Oficio descargado: ${filename}`, 'success');
      }
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudo descargar el documento PDF.',
        'error'
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadBoth = async () => {
    if (!ruralPdfInput || !noRuralPdfInput || !noRuralPopulationComplete) return;
    setDownloadingKey('BOTH');
    try {
      const ruralName = await downloadSingleDoc('RURAL');
      await new Promise((r) => setTimeout(r, 180));
      const noRuralName = await downloadSingleDoc('NO_RURAL');
      if (ruralName && noRuralName) {
        pushToast(`Ambos oficios descargados (${ruralName} y ${noRuralName}).`, 'success');
      }
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudieron descargar ambos documentos PDF.',
        'error'
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleToolbarDownload = () => {
    if (viewMode === 'BOTH') {
      void handleDownloadBoth();
    } else {
      void handleDownloadOne(viewMode);
    }
  };

  const toolbarCanDownload =
    !loadingData &&
    downloadingKey === null &&
    (viewMode === 'BOTH'
      ? Boolean(ruralPdfInput && noRuralPdfInput && noRuralPopulationComplete)
      : viewMode === 'RURAL'
        ? Boolean(ruralPdfInput)
        : Boolean(noRuralPdfInput && noRuralPopulationComplete));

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
      <div className={`${styles.dialog} ${isDualMode || showNoRuralPane ? styles.dialogDual : ''}`}>
        <div className={styles.header}>
          <div>
            <h3 id="oficio-pdf-modal-title" className={styles.title}>
              <FileText size={18} />
              <span>
                {isDualMode ? 'Vista previa dual · Oficios PDF' : 'Vista previa del Oficio PDF'}
              </span>
            </h3>
            <p className={styles.subtitle}>
              N° <span className="mono">{numeroOficio}</span> · {applicantName}
              {applicantCedula ? ` (${applicantCedula})` : ''}
            </p>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={!toolbarCanDownload}
              title={
                !noRuralPopulationComplete && viewMode !== 'RURAL'
                  ? 'Completa los datos de hombres y mujeres para generar el Oficio No Rural'
                  : undefined
              }
              onClick={handleToolbarDownload}
              data-testid="pdf-modal-download-btn"
            >
              <Download size={15} />
              <span>
                {downloadingKey !== null
                  ? 'Generando...'
                  : viewMode === 'BOTH'
                    ? 'Descargar ambos PDFs'
                    : 'Descargar PDF'}
              </span>
            </button>
            <button
              type="button"
              className={styles.closeBtn}
              aria-label="Cerrar vista previa del PDF"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {showDocTypeBar ? (
          <div className={styles.docTypeBar}>
            <div className={styles.docTypeTabs} role="tablist" aria-label="Vista de oficios">
              {classification.isMixed ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'BOTH'}
                  className={`${styles.docTypeTab} ${
                    viewMode === 'BOTH' ? styles.docTypeTabActive : ''
                  }`}
                  onClick={() => setViewMode('BOTH')}
                  data-testid="pdf-doctype-tab-BOTH"
                >
                  <span>Ambos</span>
                  <span className={`${styles.docTypeCount} tabular`}>(2)</span>
                </button>
              ) : null}

              {classification.hasRural ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'RURAL'}
                  className={`${styles.docTypeTab} ${
                    viewMode === 'RURAL' ? styles.docTypeTabActive : ''
                  }`}
                  onClick={() => setViewMode('RURAL')}
                  data-testid="pdf-doctype-tab-RURAL"
                >
                  <span>{classification.isMixed ? 'Solo Rural' : 'Oficio Rural'}</span>
                  <span className={`${styles.docTypeCount} tabular`}>
                    ({classification.ruralPeriodos.length})
                  </span>
                </button>
              ) : null}

              {classification.hasNoRural ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'NO_RURAL'}
                  className={`${styles.docTypeTab} ${
                    viewMode === 'NO_RURAL' ? styles.docTypeTabActive : ''
                  }`}
                  onClick={() => setViewMode('NO_RURAL')}
                  data-testid="pdf-doctype-tab-NO_RURAL"
                >
                  <span>{classification.isMixed ? 'Solo No Rural' : 'Oficio No Rural'}</span>
                  <span className={`${styles.docTypeCount} tabular`}>
                    ({classification.noRuralPeriodos.length})
                  </span>
                </button>
              ) : null}
            </div>

            <span className={styles.docTypeHint}>
              {classification.isMixed
                ? 'Solicitud mixta: puedes comparar ambos oficios en paralelo o ver cada uno a pantalla completa.'
                : 'Solicitud con ubicaciones dictaminadas como No (Urbano).'}
            </span>
          </div>
        ) : null}

        <div className={isDualMode ? styles.dualGrid : styles.singleContainer}>
          {showRuralPane ? (
            <OficioPdfPane
              docType="RURAL"
              label="Oficio Rural"
              periodsCount={classification.ruralPeriodos.length}
              isDualMode={isDualMode}
              loadingData={loadingData}
              preview={ruralPreview}
              downloading={downloadingKey === 'RURAL' || downloadingKey === 'BOTH'}
              canDownload={!loadingData && Boolean(ruralPdfInput)}
              onDownload={() => void handleDownloadOne('RURAL')}
            />
          ) : null}

          {showNoRuralPane ? (
            <OficioPdfPane
              docType="NO_RURAL"
              label="Oficio No Rural"
              periodsCount={classification.noRuralPeriodos.length}
              isDualMode={isDualMode}
              sideBySide={!isDualMode}
              loadingData={loadingData}
              blockedMessage={
                !noRuralPopulationComplete
                  ? 'Completa hombres y mujeres para cada nivel territorial para generar el Oficio No Rural.'
                  : null
              }
              preview={noRuralPreview}
              downloading={downloadingKey === 'NO_RURAL' || downloadingKey === 'BOTH'}
              canDownload={!loadingData && Boolean(noRuralPdfInput) && noRuralPopulationComplete}
              onDownload={() => void handleDownloadOne('NO_RURAL')}
              topSlot={
                <NoRuralPopulationPanel
                  descriptors={noRuralPopulationRowDescriptors}
                  values={noRuralPopulationValues}
                  complete={noRuralPopulationComplete}
                  compact={isDualMode}
                  sideBySide={!isDualMode}
                  onChangeValue={handlePopulationValueChange}
                />
              }
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
