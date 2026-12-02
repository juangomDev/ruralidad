import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Lock, RotateCcw, Save, Search, X } from 'lucide-react';
import {
  createDefaultGerenciasCatalog,
  DEFAULT_SEDE_CENTRAL_CODE,
  deriveSignerInitials,
  type GerenciaOficioRecord,
} from '@ruralidad/shared';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  useGerenciasCatalog,
  useSaveGerenciasMutation,
} from '../../queries/useRuralidadQueries';
import { AnalistasAdminTab } from './AnalistasAdminTab';
import styles from './GerenciasConfigModal.module.css';

const DEFAULT_CATALOG = createDefaultGerenciasCatalog();

export interface GerenciasConfigModalProps {
  open: boolean;
  folderId?: string | null;
  initialCode?: string;
  onClose: () => void;
}

/**
 * Modal de administración de Gerencias y Firmantes por Entidad INE (`01`..`25`).
 * Persiste los cambios mediante Hot-Swap sobre `gerencias-oficio.json` en `monolith-backend`.
 * `ADMIN` y `MANAGER` pueden editar y guardar; `COLLABORATOR` accede en modo lectura.
 */
export function GerenciasConfigModal({
  open,
  folderId,
  initialCode,
  onClose,
}: GerenciasConfigModalProps) {
  const user = useOptionalAuth()?.user ?? null;
  const { pushToast } = useToast();
  const catalogQuery = useGerenciasCatalog(open ? folderId : null);
  const saveMutation = useSaveGerenciasMutation(folderId);

  const canEdit = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const [draftRecords, setDraftRecords] = useState<GerenciaOficioRecord[]>(DEFAULT_CATALOG);
  const [selectedCode, setSelectedCode] = useState(DEFAULT_SEDE_CENTRAL_CODE);
  const [activeTab, setActiveTab] = useState<'gerencias' | 'analistas'>('gerencias');
  const [filterText, setFilterText] = useState('');
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const markDirty = (next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  };

  useEffect(() => {
    if (!open) {
      dirtyRef.current = false;
      setDirty(false);
      return;
    }
    setSelectedCode(initialCode || DEFAULT_SEDE_CENTRAL_CODE);
    setFilterText('');
    setValidationError(null);
  }, [open, initialCode]);

  useEffect(() => {
    if (!open || dirtyRef.current) return;
    const loaded = catalogQuery.data?.records;
    if (loaded && loaded.length > 0) {
      setDraftRecords(loaded.map((r) => ({ ...r })));
      dirtyRef.current = false;
      setDirty(false);
    }
  }, [open, catalogQuery.data]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saveMutation.isPending) onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, saveMutation.isPending]);

  const filteredRecords = useMemo(() => {
    const needle = filterText.trim().toLowerCase();
    if (!needle) return draftRecords;
    return draftRecords.filter(
      (rec) =>
        rec.codigo_entidad.includes(needle) ||
        rec.entidad.toLowerCase().includes(needle) ||
        rec.ciudad.toLowerCase().includes(needle) ||
        rec.firmante_nombre.toLowerCase().includes(needle)
    );
  }, [draftRecords, filterText]);

  const activeRecord = useMemo(
    () =>
      draftRecords.find((r) => r.codigo_entidad === selectedCode) ??
      draftRecords[0] ??
      DEFAULT_CATALOG[0],
    [draftRecords, selectedCode]
  );

  if (!open) return null;

  const isCentral = activeRecord.codigo_entidad === DEFAULT_SEDE_CENTRAL_CODE;

  const updateField = <K extends keyof GerenciaOficioRecord>(
    field: K,
    value: GerenciaOficioRecord[K]
  ) => {
    setValidationError(null);
    markDirty(true);
    setDraftRecords((prev) =>
      prev.map((rec) =>
        rec.codigo_entidad === activeRecord.codigo_entidad ? { ...rec, [field]: value } : rec
      )
    );
  };

  const handleSignerNameBlur = () => {
    if (!canEdit) return;
    const name = activeRecord.firmante_nombre.trim();
    if (name && !activeRecord.firmante_iniciales.trim()) {
      updateField('firmante_iniciales', deriveSignerInitials(name));
    }
  };

  const handleClearToFallback = () => {
    if (!canEdit || isCentral) return;
    setValidationError(null);
    markDirty(true);
    setDraftRecords((prev) =>
      prev.map((rec) =>
        rec.codigo_entidad === activeRecord.codigo_entidad
          ? {
              ...rec,
              firmante_nombre: '',
              firmante_iniciales: '',
              firmante_cargo: '',
              pie_pagina: '',
            }
          : rec
      )
    );
  };

  const handleSave = async () => {
    if (!canEdit || !folderId) return;

    const central = draftRecords.find((r) => r.codigo_entidad === DEFAULT_SEDE_CENTRAL_CODE);
    if (
      !central?.ciudad.trim() ||
      !central?.firmante_nombre.trim() ||
      !central?.firmante_cargo.trim() ||
      !central?.pie_pagina.trim()
    ) {
      setSelectedCode(DEFAULT_SEDE_CENTRAL_CODE);
      setValidationError(
        'La Sede Central (01 — Distrito Capital) sirve como respaldo nacional y debe tener ciudad, firmante, cargo y pie de página completos.'
      );
      return;
    }

    const prepared = draftRecords.map((rec) => {
      const nombre = rec.firmante_nombre.trim();
      const iniciales = rec.firmante_iniciales
        .replace(/[^a-zA-Z]/g, '')
        .toUpperCase()
        .slice(0, 4);
      return {
        ...rec,
        ciudad: rec.ciudad.trim(),
        firmante_nombre: nombre,
        firmante_iniciales: nombre ? iniciales || deriveSignerInitials(nombre) : '',
        firmante_cargo: rec.firmante_cargo.trim(),
        pie_pagina: rec.pie_pagina.trim(),
      };
    });

    try {
      await saveMutation.mutateAsync({
        tableId: catalogQuery.data?.tableId ?? null,
        records: prepared,
      });
      markDirty(false);
      pushToast('Catálogo de Gerencias y Firmantes guardado en el servidor.', 'success');
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudieron guardar las gerencias.',
        'error'
      );
    }
  };

  const configuredCount = draftRecords.filter((r) => Boolean(r.firmante_nombre.trim())).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gerencias-modal-title"
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saveMutation.isPending) onClose();
      }}
    >
      <div className={styles.dialog}>
        <div className={styles.header}>
          <div>
            <h3 id="gerencias-modal-title" className={styles.title}>
              <Building2 size={18} />
              <span>Gerencias y Firmantes por Entidad</span>
            </h3>
            <p className={styles.subtitle}>
              Configuración de firmante, cargo institucional, ciudad y pie de página oficial para
              los Oficios PDF ({configuredCount} de {draftRecords.length} entidades con firmante
              propio).
            </p>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Cerrar configuración de gerencias"
            disabled={saveMutation.isPending}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {canEdit ? (
          <div
            role="tablist"
            aria-label="Secciones de configuración"
            style={{
              display: 'flex',
              gap: 6,
              padding: '8px 22px',
              borderBottom: '1px solid var(--ledger-border-soft)',
              background: 'var(--ledger-paper)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gerencias'}
              onClick={() => setActiveTab('gerencias')}
              data-testid="gerencias-tab-btn"
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: '1px solid var(--ledger-border)',
                background:
                  activeTab === 'gerencias' ? 'var(--ledger-surface-inset)' : 'transparent',
                color: 'var(--ledger-ink)',
                fontWeight: activeTab === 'gerencias' ? 700 : 500,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Gerencias y firmantes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'analistas'}
              onClick={() => setActiveTab('analistas')}
              data-testid="analistas-tab-btn"
              style={{
                padding: '6px 12px',
                borderRadius: 6,
                border: '1px solid var(--ledger-border)',
                background:
                  activeTab === 'analistas' ? 'var(--ledger-surface-inset)' : 'transparent',
                color: 'var(--ledger-ink)',
                fontWeight: activeTab === 'analistas' ? 700 : 500,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Analistas registrados
            </button>
          </div>
        ) : null}

        {activeTab === 'analistas' && canEdit ? (
          <AnalistasAdminTab folderId={folderId} />
        ) : (
        <>
        <div className={styles.body}>
          <aside className={styles.sidebar}>
            <div className={styles.searchBox}>
              <Search size={14} className={styles.searchIcon} />
              <input
                type="search"
                className={styles.searchInput}
                placeholder="Filtrar entidad o código..."
                aria-label="Filtrar entidad"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </div>

            <div className={styles.entityList} role="listbox" aria-label="Entidades INE">
              {filteredRecords.map((rec) => {
                const active = rec.codigo_entidad === activeRecord.codigo_entidad;
                const isRowCentral = rec.codigo_entidad === DEFAULT_SEDE_CENTRAL_CODE;
                const hasOwn = Boolean(rec.firmante_nombre.trim());
                return (
                  <button
                    key={rec.codigo_entidad}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`${styles.entityItem} ${active ? styles.entityItemActive : ''}`}
                    onClick={() => {
                      setSelectedCode(rec.codigo_entidad);
                      setValidationError(null);
                    }}
                    data-testid={`gerencia-item-${rec.codigo_entidad}`}
                  >
                    <span className={styles.entityMain}>
                      <span className={`${styles.entityCode} mono`}>{rec.codigo_entidad}</span>
                      <span className={styles.entityName}>{rec.entidad}</span>
                    </span>
                    {isRowCentral ? (
                      <span className={styles.pillCentral}>Sede Central</span>
                    ) : hasOwn ? (
                      <span className={styles.pillOwn}>Propia</span>
                    ) : (
                      <span className={styles.pillFallback}>Respaldo 01</span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className={styles.editor}>
            <div className={styles.editorHead}>
              <div>
                <h4 className={styles.editorTitle}>
                  {activeRecord.codigo_entidad} — {activeRecord.entidad}
                </h4>
                <p className={styles.editorHint}>
                  {isCentral
                    ? 'Sede Central / Caracas. Se usa en oficios 01-* y como respaldo automático para cualquier entidad sin firmante propio.'
                    : 'Si deja el Nombre del Firmante vacío, los oficios de esta entidad heredan automáticamente el firmante, cargo y pie de Sede Central (01).'}
                </p>
              </div>

              {canEdit && !isCentral && activeRecord.firmante_nombre.trim() ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnGhostDanger}`}
                  onClick={handleClearToFallback}
                >
                  <RotateCcw size={14} />
                  <span>Usar respaldo 01</span>
                </button>
              ) : null}
            </div>

            {!canEdit ? (
              <div className={styles.readonlyBanner} data-testid="gerencias-readonly-notice">
                <Lock size={14} />
                <span>
                  Modo lectura: solo usuarios con rol ADMIN o MANAGER pueden modificar las
                  gerencias.
                </span>
              </div>
            ) : null}

            {validationError ? (
              <p className={styles.errorMsg} role="alert">
                {validationError}
              </p>
            ) : null}

            <div className={styles.formGrid}>
              <div className={styles.field}>
                <label htmlFor="gerencia_firmante_nombre" className={styles.label}>
                  Nombre del Firmante
                </label>
                <input
                  id="gerencia_firmante_nombre"
                  type="text"
                  className={styles.input}
                  value={activeRecord.firmante_nombre}
                  disabled={!canEdit}
                  placeholder={isCentral ? 'Arold Santana' : 'Vacío = hereda Sede Central (01)'}
                  onChange={(e) => updateField('firmante_nombre', e.target.value)}
                  onBlur={handleSignerNameBlur}
                  data-testid="gerencia-firmante-nombre"
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="gerencia_firmante_iniciales" className={styles.label}>
                  Iniciales (MAYÚS)
                </label>
                <input
                  id="gerencia_firmante_iniciales"
                  type="text"
                  maxLength={4}
                  className={`${styles.input} mono`}
                  value={activeRecord.firmante_iniciales}
                  disabled={!canEdit}
                  placeholder="AS"
                  onChange={(e) =>
                    updateField(
                      'firmante_iniciales',
                      e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 4)
                    )
                  }
                  data-testid="gerencia-firmante-iniciales"
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="gerencia_firmante_cargo" className={styles.label}>
                  Cargo Institucional
                </label>
                <input
                  id="gerencia_firmante_cargo"
                  type="text"
                  className={styles.input}
                  value={activeRecord.firmante_cargo}
                  disabled={!canEdit}
                  placeholder="Gerente de Servicios de Atención al Usuario"
                  onChange={(e) => updateField('firmante_cargo', e.target.value)}
                  data-testid="gerencia-firmante-cargo"
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="gerencia_ciudad" className={styles.label}>
                  Ciudad
                </label>
                <input
                  id="gerencia_ciudad"
                  type="text"
                  className={styles.input}
                  value={activeRecord.ciudad}
                  disabled={!canEdit}
                  placeholder="Caracas"
                  onChange={(e) => updateField('ciudad', e.target.value)}
                  data-testid="gerencia-ciudad"
                />
              </div>

              <div className={`${styles.field} ${styles.spanFull}`}>
                <label htmlFor="gerencia_pie_pagina" className={styles.label}>
                  Pie de página oficial (hasta 3 líneas)
                </label>
                <textarea
                  id="gerencia_pie_pagina"
                  rows={3}
                  className={styles.textarea}
                  value={activeRecord.pie_pagina}
                  disabled={!canEdit}
                  placeholder="Dirección de la gerencia regional, edificio / piso y teléfonos de contacto..."
                  onChange={(e) => updateField('pie_pagina', e.target.value)}
                  data-testid="gerencia-pie-pagina"
                />
                <span className={styles.fieldHelp}>
                  Cada salto de línea se imprime centrado al pie de la Página 1 del Oficio PDF.
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.footer}>
          <span className={styles.statusText}>
            {catalogQuery.isLoading ? (
              'Cargando catálogo desde el servidor...'
            ) : catalogQuery.data?.isPersisted ? (
              <>
                Tabla vinculada:{' '}
                <strong className="mono">{catalogQuery.data.tableName}</strong>
                {catalogQuery.data.shortCode ? (
                  <span className="mono">({catalogQuery.data.shortCode})</span>
                ) : null}
              </>
            ) : (
              'Catálogo local inicial: se creará gerencias-oficio.json al guardar.'
            )}
          </span>

          <div className={styles.footerActions}>
            <button
              type="button"
              className={styles.btn}
              disabled={saveMutation.isPending}
              onClick={onClose}
            >
              Cerrar
            </button>
            {canEdit ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={
                  !folderId ||
                  saveMutation.isPending ||
                  (!dirty && Boolean(catalogQuery.data?.isPersisted))
                }
                onClick={() => void handleSave()}
                data-testid="gerencias-save-btn"
              >
                <Save size={15} />
                <span>
                  {saveMutation.isPending
                    ? 'Guardando...'
                    : catalogQuery.data?.isPersisted
                      ? 'Guardar cambios'
                      : 'Crear tabla y guardar'}
                </span>
              </button>
            ) : null}
          </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
