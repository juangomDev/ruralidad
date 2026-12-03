import type { ReactNode } from 'react';
import { Download, Loader2, RefreshCw } from 'lucide-react';
import type { OficioDocumentType } from '@ruralidad/shared';
import type { OficioPdfPreviewState } from './useOficioPdfPreview';
import styles from './OficioPdfModal.module.css';

export interface OficioPdfPaneProps {
  docType: OficioDocumentType;
  label: string;
  periodsCount: number;
  isDualMode: boolean;
  sideBySide?: boolean;
  loadingData: boolean;
  blockedMessage?: string | null;
  preview: OficioPdfPreviewState;
  downloading: boolean;
  canDownload: boolean;
  onDownload: () => void;
  topSlot?: ReactNode;
}

export function OficioPdfPane({
  docType,
  label,
  periodsCount,
  isDualMode,
  sideBySide = false,
  loadingData,
  blockedMessage,
  preview,
  downloading,
  canDownload,
  onDownload,
  topSlot,
}: OficioPdfPaneProps) {
  const iframeTestId = isDualMode ? `pdf-preview-iframe-${docType}` : 'pdf-preview-iframe';
  const useSplitLayout = !isDualMode && sideBySide && Boolean(topSlot);

  return (
    <section
      className={
        isDualMode
          ? styles.dualPane
          : useSplitLayout
            ? `${styles.singlePane} ${styles.singlePaneSplit}`
            : styles.singlePane
      }
      aria-label={label}
      data-testid={`pdf-pane-${docType}`}
    >
      {isDualMode ? (
        <div className={styles.dualPaneHeader}>
          <div className={styles.dualPaneTitleGroup}>
            <h4 className={styles.dualPaneTitle}>{label}</h4>
            <span className={`${styles.dualPaneCount} tabular`}>
              {periodsCount} {periodsCount === 1 ? 'ubicación' : 'ubicaciones'}
            </span>
          </div>
          <button
            type="button"
            className={styles.btn}
            disabled={!canDownload || downloading}
            onClick={onDownload}
            data-testid={`pdf-download-btn-${docType}`}
          >
            <Download size={14} />
            <span>{downloading ? 'Generando...' : `Descargar ${docType === 'RURAL' ? 'Rural' : 'No Rural'}`}</span>
          </button>
        </div>
      ) : null}

      {topSlot}

      <div className={styles.previewArea}>
        {loadingData ? (
          <div className={styles.stateBox}>
            <Loader2 size={24} className={styles.spin} />
            <span>Preparando datos de la solicitud...</span>
          </div>
        ) : blockedMessage ? (
          <div className={styles.stateBox}>
            <span>{blockedMessage}</span>
          </div>
        ) : preview.generating && !preview.previewUrl ? (
          <div className={styles.stateBox}>
            <Loader2 size={24} className={styles.spin} />
            <span>Generando {label} en formato carta...</span>
          </div>
        ) : preview.error ? (
          <div className={styles.stateBox}>
            <p className={styles.errorText}>{preview.error}</p>
            <button type="button" className={styles.btn} onClick={preview.retry}>
              <RefreshCw size={14} />
              <span>Reintentar vista previa</span>
            </button>
          </div>
        ) : preview.previewUrl ? (
          <iframe
            title={`Vista previa · ${label}`}
            src={preview.previewUrl}
            className={styles.iframe}
            data-testid={iframeTestId}
          />
        ) : (
          <div className={styles.stateBox}>
            <span>Seleccione una solicitud aprobada para visualizar el oficio.</span>
          </div>
        )}
      </div>
    </section>
  );
}
