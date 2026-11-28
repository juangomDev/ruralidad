import { useDeferredValue, useRef, useState } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { FormEntryStatus, RuralidadFormEntry } from '@ruralidad/shared';
import { appEnv } from '../../config/env';
import { useToast } from '../../context/ToastContext';
import {
  useEntriesInbox,
  useGlobalCedulaSearch,
  useRuralidadForm,
} from '../../queries/useRuralidadQueries';
import { ruralidadApi } from '../../services/ruralidadApi';
import { GerenciasConfigModal } from '../pdf/GerenciasConfigModal';
import { OficioPdfModal } from '../pdf/OficioPdfModal';
import { InboxTable } from './InboxTable';
import styles from './InboxPage.module.css';

const STATUS_TABS: Array<{ value: FormEntryStatus | 'ALL'; label: string }> = [
  { value: 'NEW', label: 'Pendientes' },
  { value: 'VALID', label: 'Aprobadas' },
  { value: 'INVALID', label: 'Descartadas' },
  { value: 'ALL', label: 'Todas' },
];

export function InboxPage() {
  const { pushToast } = useToast();
  const [status, setStatus] = useState<FormEntryStatus | 'ALL'>('NEW');
  const [month, setMonth] = useState('');
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState('');
  const [exporting, setExporting] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfTargetEntry, setPdfTargetEntry] = useState<RuralidadFormEntry | null>(null);
  const [loadingPdfEntry, setLoadingPdfEntry] = useState(false);
  const [gerenciasOpen, setGerenciasOpen] = useState(false);
  const [gerenciasCode, setGerenciasCode] = useState<string | undefined>(undefined);
  const pdfRequestSeqRef = useRef(0);

  const deferredSearch = useDeferredValue(searchText.trim());
  const isSearchMode = deferredSearch.length >= 2;

  const formQuery = useRuralidadForm(true);
  const form = formQuery.data;

  const inboxQuery = useEntriesInbox({
    formId: form?.id,
    status,
    month,
    page,
    enabled: !isSearchMode,
  });

  const searchQuery = useGlobalCedulaSearch({
    linkedTableShortCode: form?.linkedTable?.shortCode,
    search: deferredSearch,
    status,
    month,
  });

  const handleExport = async () => {
    if (!form?.id) return;
    setExporting(true);
    try {
      const { blob, filename } = await ruralidadApi.exportExcel(form.id, {
        status,
        month: month || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Archivo Excel descargado con 2 hojas (Solicitudes y Detalle de períodos).', 'success');
    } catch (err: unknown) {
      pushToast(err instanceof Error ? err.message : 'No se pudo exportar el Excel.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleOpenPdf = (entry: RuralidadFormEntry) => {
    const reqSeq = ++pdfRequestSeqRef.current;
    setPdfModalOpen(true);

    const hasMergedPeriodos =
      Array.isArray(entry.mergedPayload?.periodos) && entry.mergedPayload.periodos.length > 0;
    if (hasMergedPeriodos) {
      setPdfTargetEntry(entry);
      setLoadingPdfEntry(false);
      return;
    }

    setPdfTargetEntry(entry);
    setLoadingPdfEntry(true);
    void ruralidadApi
      .getEntry(entry.id)
      .then((fullEntry) => {
        if (pdfRequestSeqRef.current !== reqSeq) return;
        setPdfTargetEntry(fullEntry);
        setLoadingPdfEntry(false);
      })
      .catch((err: unknown) => {
        if (pdfRequestSeqRef.current !== reqSeq) return;
        setLoadingPdfEntry(false);
        pushToast(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el detalle completo de la solicitud para el PDF.',
          'error'
        );
      });
  };

  if (formQuery.isLoading) {
    return <div className={styles.emptyState}>Conectando con el formulario de ruralidad...</div>;
  }

  if (formQuery.isError || !form) {
    return (
      <div className={styles.diagBox}>
        <h2 style={{ fontSize: 18, marginBottom: 8 }}>No se encontró el formulario «{appEnv.formSlug}»</h2>
        <p style={{ color: 'var(--ledger-ink-secondary)', marginBottom: 12 }}>
          Verifique que su usuario tenga permisos sobre la carpeta <code>solicitudes</code> en{' '}
          <code>monolith-backend</code> o ejecute <code>npm run setup:form</code> para vincular el
          formulario.
        </p>
        <p style={{ fontSize: 12.5, color: 'var(--reject-crimson)' }}>
          {formQuery.error instanceof Error ? formQuery.error.message : 'Error de conexión.'}
        </p>
      </div>
    );
  }

  const activeEntries = isSearchMode ? (searchQuery.data ?? []) : (inboxQuery.data?.entries ?? []);
  const loadingRows = isSearchMode ? searchQuery.isLoading : inboxQuery.isLoading;

  return (
    <section>
      <div className={styles.topBar}>
        <div>
          <h1 className={styles.heading}>Bandeja de Solicitudes</h1>
          <p className={styles.subheading}>
            {form.title} · Slug <span className="mono">{form.slug}</span>
          </p>
        </div>

        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.btn}
            onClick={() => {
              if (isSearchMode) {
                void searchQuery.refetch();
              } else {
                void inboxQuery.refetch();
              }
            }}
          >
            <RefreshCw size={15} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            <Download size={15} />
            <span>{exporting ? 'Exportando...' : 'Exportar Excel (.xlsx)'}</span>
          </button>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="Filtrar por estado">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              className={`${styles.tab} ${status === tab.value ? styles.tabActive : ''}`}
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className={styles.filters}>
          <div className={styles.searchWrap}>
            <Search size={15} className={styles.searchIcon} />
            <input
              type="search"
              aria-label="Buscar por cédula, nombre o número de oficio"
              className={styles.searchInput}
              placeholder="Buscar por cédula, nombre u oficio..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            {searchText ? (
              <button
                type="button"
                className={styles.clearBtn}
                aria-label="Limpiar búsqueda"
                onClick={() => setSearchText('')}
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          <input
            type="month"
            aria-label="Filtrar por mes"
            className={styles.monthInput}
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {isSearchMode ? (
        <div className={styles.searchBanner}>
          <span>
            Búsqueda global en todo el historial para <strong>«{deferredSearch}»</strong>:{' '}
            <strong className="tabular">{activeEntries.length}</strong>{' '}
            {activeEntries.length === 1 ? 'coincidencia' : 'coincidencias'}.
          </span>
          <button
            type="button"
            className={styles.btn}
            style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
            onClick={() => setSearchText('')}
          >
            Volver al listado paginado
          </button>
        </div>
      ) : null}

      <InboxTable
        entries={activeEntries}
        loading={loadingRows}
        page={inboxQuery.data?.page ?? page}
        totalPages={inboxQuery.data?.totalPages ?? 1}
        total={inboxQuery.data?.total ?? activeEntries.length}
        isSearchMode={isSearchMode}
        onPageChange={setPage}
        onOpenPdf={handleOpenPdf}
      />

      {pdfModalOpen ? (
        <OficioPdfModal
          open={pdfModalOpen}
          entry={pdfTargetEntry}
          folderId={form.folderId}
          loadingEntry={loadingPdfEntry}
          onClose={() => {
            pdfRequestSeqRef.current += 1;
            setPdfModalOpen(false);
            setLoadingPdfEntry(false);
          }}
          onOpenGerencias={(code) => {
            setPdfModalOpen(false);
            setGerenciasCode(code);
            setGerenciasOpen(true);
          }}
        />
      ) : null}

      {gerenciasOpen ? (
        <GerenciasConfigModal
          open={gerenciasOpen}
          folderId={form.folderId}
          initialCode={gerenciasCode}
          onClose={() => setGerenciasOpen(false)}
        />
      ) : null}
    </section>
  );
}
