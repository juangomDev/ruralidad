import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, CheckCircle2, Download, Eye, FileText, Lock, XCircle } from 'lucide-react';
import {
  classifyEntryOficios,
  computeNextOficioNumber,
  deriveAnalystInitials,
  extractStateCodeFromOficio,
  getIneStateByCode,
  isDuplicateOficio,
  parseAnalystProfile,
  resolveDefaultOficioStateCode,
  resolveGerenciaForOficio,
  resolveIneStateCode,
  validatePeriodosResolution,
  validateRejectionReason,
  type FieldErrorMap,
  type OficioRowLike,
  type PeriodoResolucion,
  type PeriodoResolucionDraft,
} from '@ruralidad/shared';
import { CopyButton } from '../../components/CopyButton';
import { StatusBadge } from '../../components/StatusBadge';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { buildOficioPdfInput, downloadOficioPdfLazy } from '../../pdf/oficioPdfClient';
import {
  useDptStates,
  useEntryDetail,
  useGerenciasCatalog,
  useResolveEntryMutation,
  useRuralidadForm,
} from '../../queries/useRuralidadQueries';
import { ApiError } from '../../services/apiClient';
import { ruralidadApi } from '../../services/ruralidadApi';
import { GerenciasConfigModal } from '../pdf/GerenciasConfigModal';
import { OficioPdfModal, type PdfViewMode } from '../pdf/OficioPdfModal';
import { ApplicantCard } from './ApplicantCard';
import { PeriodsReviewTable } from './PeriodsReviewTable';
import { ApproveConfirmModal, RejectConfirmModal } from './ResolveConfirmModals';
import styles from './EntryDetailPage.module.css';

export function EntryDetailPage() {
  const { entryId = '' } = useParams();
  const user = useOptionalAuth()?.user ?? null;
  const { pushToast } = useToast();

  const formQuery = useRuralidadForm(true);
  const entryQuery = useEntryDetail(entryId);
  const dptStatesQuery = useDptStates();
  const gerenciasQuery = useGerenciasCatalog(formQuery.data?.folderId);
  const resolveMutation = useResolveEntryMutation(entryId);

  const [drafts, setDrafts] = useState<PeriodoResolucionDraft[]>([]);
  const [rowErrors, setRowErrors] = useState<Array<FieldErrorMap<'es_rural' | 'poblacion' | 'censo'>>>([]);
  const [observaciones, setObservaciones] = useState('');
  const [obsError, setObsError] = useState<string | null>(null);

  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfInitialViewMode, setPdfInitialViewMode] = useState<PdfViewMode>('RURAL');
  const [gerenciasOpen, setGerenciasOpen] = useState(false);
  const [gerenciasTargetCode, setGerenciasTargetCode] = useState<string | undefined>(undefined);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [validatedValues, setValidatedValues] = useState<PeriodoResolucion[]>([]);

  const [loadingOficio, setLoadingOficio] = useState(false);
  const [existingOficios, setExistingOficios] = useState<OficioRowLike[]>([]);
  const [oficioStateCode, setOficioStateCode] = useState('01');
  const [oficioNumber, setOficioNumber] = useState('');

  const entry = entryQuery.data;
  const mergedPeriodos = entry?.mergedPayload?.periodos ?? entry?.entryPayload?.periodos ?? [];

  useEffect(() => {
    if (!entry) return;
    const basePeriodos = entry.entryPayload?.periodos ?? [];
    setDrafts(
      basePeriodos.map(() => ({
        es_rural: null,
        poblacion: '',
        censo: '2011',
      }))
    );
    setRowErrors([]);
    setObservaciones(entry.resolutionPayload?.observaciones ?? '');
    setObsError(null);
  }, [entry?.id, entry?.status]);

  if (entryQuery.isLoading) {
    return <div style={{ padding: 48, textAlign: 'center', color: 'var(--ledger-ink-tertiary)' }}>Cargando detalle de la solicitud...</div>;
  }

  if (entryQuery.isError || !entry) {
    return (
      <div className={styles.card}>
        <p style={{ color: 'var(--reject-crimson)', marginBottom: 12 }}>
          {entryQuery.error instanceof Error ? entryQuery.error.message : 'No se pudo cargar la solicitud.'}
        </p>
        <Link to="/" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Volver a la bandeja</span>
        </Link>
      </div>
    );
  }

  const isPending = entry.status === 'NEW';
  const linkedShortCode = formQuery.data?.linkedTable?.shortCode;

  const handleDraftChange = <K extends keyof PeriodoResolucionDraft>(
    idx: number,
    field: K,
    value: PeriodoResolucionDraft[K]
  ) => {
    setDrafts((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
    setRowErrors((prev) =>
      prev.map((err, i) => (i === idx ? { ...err, [field]: undefined } : err))
    );
  };

  const openApproveModal = async () => {
    setObsError(null);
    const check = validatePeriodosResolution(drafts);
    setRowErrors(check.rowErrors);
    if (!check.valid) {
      pushToast('Complete Es Rural, Población y Censo en todos los períodos antes de aprobar.', 'error');
      return;
    }
    setValidatedValues(check.values);

    const defaultCode = resolveDefaultOficioStateCode(entry.entryPayload, dptStatesQuery.data);
    setOficioStateCode(defaultCode);
    setApproveModalOpen(true);
    setLoadingOficio(true);

    try {
      const rows = linkedShortCode ? await ruralidadApi.fetchValidOficios(linkedShortCode) : [];
      setExistingOficios(rows);
      setOficioNumber(computeNextOficioNumber(defaultCode, rows));
    } catch {
      setExistingOficios([]);
      setOficioNumber(computeNextOficioNumber(defaultCode, []));
    } finally {
      setLoadingOficio(false);
    }
  };

  const handleStateCodeChange = (nextCode: string) => {
    setOficioStateCode(nextCode);
    setOficioNumber(computeNextOficioNumber(nextCode, existingOficios));
  };

  const handleOficioNumberChange = (nextValue: string) => {
    setOficioNumber(nextValue);
    const prefixMatch = /^(\d{2})-/.exec(nextValue.trim());
    if (prefixMatch && getIneStateByCode(prefixMatch[1])) {
      setOficioStateCode(prefixMatch[1]);
    }
  };

  const residenceStateCode = resolveIneStateCode(
    entry.entryPayload?.entidad_federal,
    dptStatesQuery.data
  );

  const executeResolve = async (status: 'VALID' | 'INVALID') => {
    try {
      let finalOficio: string | null = null;
      if (status === 'VALID') {
        finalOficio = oficioNumber.trim();
        if (linkedShortCode && !isDuplicateOficio(finalOficio, existingOficios)) {
          // Revalidación rápida antes de sellar para minimizar colisiones concurrentes
          const latestRows = await ruralidadApi.fetchValidOficios(linkedShortCode).catch(() => existingOficios);
          if (isDuplicateOficio(finalOficio, latestRows)) {
            finalOficio = computeNextOficioNumber(oficioStateCode, latestRows);
            setOficioNumber(finalOficio);
          }
        }
      }

      await resolveMutation.mutateAsync({
        status,
        resolutionPayload: {
          numero_oficio: finalOficio,
          observaciones: observaciones.trim(),
          periodos: status === 'VALID' ? validatedValues : [],
        },
      });

      setApproveModalOpen(false);
      setRejectModalOpen(false);
      pushToast(
        status === 'VALID'
          ? `Solicitud aprobada y sellada con N° de Oficio ${finalOficio}.`
          : 'Solicitud marcada como descartada (INVALID).',
        'success'
      );
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setApproveModalOpen(false);
        setRejectModalOpen(false);
        pushToast('Esta solicitud ya fue sellada previamente por otro analista. Se actualizó la vista.', 'error');
        void entryQuery.refetch();
      } else {
        pushToast(err instanceof Error ? err.message : 'No se pudo guardar la resolución.', 'error');
      }
    }
  };

  const openRejectModal = () => {
    const errMsg = validateRejectionReason(observaciones);
    setObsError(errMsg);
    if (errMsg) return;
    setRejectModalOpen(true);
  };

  const oficioClassification = classifyEntryOficios(mergedPeriodos);

  const openPdfModalFor = (mode: PdfViewMode) => {
    setPdfInitialViewMode(mode);
    setPdfModalOpen(true);
  };

  const handleDirectDownloadPdf = async () => {
    if (entry.status !== 'VALID' || !oficioClassification.hasRural) return;
    setDownloadingPdf(true);
    try {
      const profile =
        parseAnalystProfile(entry.resolvedBy?.profile) ||
        (user?.role === 'COLLABORATOR' ? parseAnalystProfile(user.profile) : null);

      const gerenciaCode =
        profile?.entityCode || extractStateCodeFromOficio(entry.resolutionPayload?.numero_oficio);
      const gerencia = resolveGerenciaForOficio(gerenciaCode, gerenciasQuery.data?.records);
      const analistaIniciales =
        profile?.initials ||
        deriveAnalystInitials(entry.resolvedBy?.username || user?.username);
      const pdfInput = buildOficioPdfInput({
        entry,
        gerencia,
        analistaIniciales,
        docType: 'RURAL',
      });
      const filename = await downloadOficioPdfLazy(pdfInput);
      pushToast(`Oficio descargado: ${filename}`, 'success');
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudo generar el documento PDF.',
        'error'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className={styles.stack}>
      <div className={styles.backRow}>
        <Link to="/" className={styles.backLink}>
          <ArrowLeft size={16} />
          <span>Volver a la bandeja</span>
        </Link>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span className="mono" style={{ fontSize: 12, color: 'var(--ledger-ink-tertiary)' }}>
            ID: {entry.id}
          </span>
          <StatusBadge status={entry.status} />
        </div>
      </div>

      <ApplicantCard payload={entry.entryPayload} createdAt={entry.createdAt} />

      <PeriodsReviewTable
        periodos={mergedPeriodos}
        editable={isPending}
        drafts={drafts}
        rowErrors={rowErrors}
        onChangeDraft={handleDraftChange}
      />

      {isPending ? (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <Lock size={17} />
              <span>Dictamen Definitivo (Write-Once)</span>
            </h2>
          </div>

          <div>
            <label htmlFor="detail_observaciones" className={styles.metaLabel}>
              Observaciones (opcional al aprobar · obligatorio al descartar)
            </label>
            <textarea
              id="detail_observaciones"
              className={styles.obsTextarea}
              placeholder="Indique notas internas o el motivo exacto si la solicitud debe descartarse..."
              value={observaciones}
              onChange={(e) => {
                setObservaciones(e.target.value);
                if (obsError) setObsError(null);
              }}
            />
            {obsError ? <span className={styles.cellError}>{obsError}</span> : null}
          </div>

          <div className={styles.decisionBar}>
            <button type="button" className={`${styles.btn} ${styles.btnReject}`} onClick={openRejectModal}>
              <XCircle size={16} />
              <span>Descartar solicitud (INVALID)</span>
            </button>

            <button
              type="button"
              className={`${styles.btn} ${styles.btnApprove}`}
              onClick={() => void openApproveModal()}
            >
              <CheckCircle2 size={16} />
              <span>Aprobar y asignar oficio (VALID)</span>
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <Lock size={17} />
              <span>Registro Sellado (Inmutable)</span>
            </h2>
            <StatusBadge status={entry.status} />
          </div>

          <div className={styles.sealedBox}>
            <div>
              <span className={styles.metaLabel}>N° de Oficio</span>
              <span className={`${styles.metaValue} mono`}>
                {entry.resolutionPayload?.numero_oficio ? (
                  <>
                    <span>{entry.resolutionPayload.numero_oficio}</span>
                    <CopyButton
                      value={entry.resolutionPayload.numero_oficio}
                      label="Copiar número de oficio"
                    />
                  </>
                ) : (
                  'Sin oficio (descartada)'
                )}
              </span>
            </div>

            <div>
              <span className={styles.metaLabel}>Analista</span>
              <span className={styles.metaValue}>{entry.resolvedBy?.username || '—'}</span>
            </div>

            <div>
              <span className={styles.metaLabel}>Fecha de sellado</span>
              <span className={`${styles.metaValue} tabular`}>
                {entry.resolvedAt ? new Date(entry.resolvedAt).toLocaleString('es-VE') : '—'}
              </span>
            </div>

            <div className={styles.spanFull}>
              <span className={styles.metaLabel}>Observaciones registradas</span>
              <span className={styles.metaValue}>
                {entry.resolutionPayload?.observaciones || 'Sin observaciones.'}
              </span>
            </div>
          </div>

          {entry.status === 'VALID' ? (
            <div className={styles.pdfActionBar}>
              <span className={styles.pdfActionMeta}>
                Emisión oficial de constancias (PDF) ·{' '}
                <strong className="tabular">{oficioClassification.ruralPeriodos.length}</strong>{' '}
                rural /{' '}
                <strong className="tabular">{oficioClassification.noRuralPeriodos.length}</strong>{' '}
                no rural
              </span>
              <div className={styles.pdfActionBtns}>
                {oficioClassification.isMixed ? (
                  <>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      onClick={() => openPdfModalFor('BOTH')}
                      data-testid="open-pdf-both-btn"
                    >
                      <Eye size={15} />
                      <span>Ver ambos oficios (PDF)</span>
                    </button>
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={() => openPdfModalFor('RURAL')}
                      data-testid="open-pdf-preview-btn"
                    >
                      <FileText size={15} />
                      <span>Solo Rural</span>
                    </button>
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={() => openPdfModalFor('NO_RURAL')}
                      data-testid="open-pdf-norural-btn"
                    >
                      <FileText size={15} />
                      <span>Solo No Rural</span>
                    </button>
                  </>
                ) : (
                  <>
                    {oficioClassification.hasNoRural ? (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnPrimary}`}
                        onClick={() => openPdfModalFor('NO_RURAL')}
                        data-testid="open-pdf-norural-btn"
                      >
                        <Eye size={15} />
                        <span>Vista previa Oficio No Rural</span>
                      </button>
                    ) : null}
                    {oficioClassification.hasRural ? (
                      <>
                        <button
                          type="button"
                          className={styles.btn}
                          onClick={() => openPdfModalFor('RURAL')}
                          data-testid="open-pdf-preview-btn"
                        >
                          <Eye size={15} />
                          <span>Vista previa PDF</span>
                        </button>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnPrimary}`}
                          disabled={downloadingPdf}
                          onClick={() => void handleDirectDownloadPdf()}
                          data-testid="download-pdf-direct-btn"
                        >
                          <Download size={15} />
                          <span>{downloadingPdf ? 'Generando PDF...' : 'Descargar PDF'}</span>
                        </button>
                      </>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {pdfModalOpen ? (
        <OficioPdfModal
          open={pdfModalOpen}
          entry={entry}
          folderId={formQuery.data?.folderId}
          initialViewMode={pdfInitialViewMode}
          onClose={() => setPdfModalOpen(false)}
          onOpenGerencias={(code) => {
            setPdfModalOpen(false);
            setGerenciasTargetCode(code);
            setGerenciasOpen(true);
          }}
        />
      ) : null}

      {gerenciasOpen ? (
        <GerenciasConfigModal
          open={gerenciasOpen}
          folderId={formQuery.data?.folderId}
          initialCode={
            gerenciasTargetCode || extractStateCodeFromOficio(entry.resolutionPayload?.numero_oficio)
          }
          onClose={() => setGerenciasOpen(false)}
        />
      ) : null}

      <ApproveConfirmModal
        open={approveModalOpen}
        loadingOficio={loadingOficio}
        submitting={resolveMutation.isPending}
        stateCode={oficioStateCode}
        oficioNumber={oficioNumber}
        residenceStateName={entry.entryPayload?.entidad_federal}
        residenceStateCode={residenceStateCode}
        duplicateWarning={isDuplicateOficio(oficioNumber, existingOficios)}
        periodosCount={mergedPeriodos.length}
        resolvedValues={validatedValues}
        onChangeStateCode={handleStateCodeChange}
        onChangeOficioNumber={handleOficioNumberChange}
        onClose={() => setApproveModalOpen(false)}
        onConfirm={() => void executeResolve('VALID')}
      />

      <RejectConfirmModal
        open={rejectModalOpen}
        submitting={resolveMutation.isPending}
        applicant={entry.entryPayload}
        observaciones={observaciones.trim()}
        onClose={() => setRejectModalOpen(false)}
        onConfirm={() => void executeResolve('INVALID')}
      />
    </div>
  );
}
