import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  ChevronLeft,
  Clock,
  Home,
  Map,
  MapPin,
  Plus,
  Send,
} from 'lucide-react';
import {
  digitsOnly,
  type DptNode,
  type FieldErrorMap,
  type PeriodoDraft,
  type PeriodoEntrada,
} from '@ruralidad/shared';
import { PeriodsTable } from './PeriodsTable';

export interface PeriodsLocationStepProps {
  draft: PeriodoDraft;
  draftErrors: FieldErrorMap<keyof PeriodoDraft>;
  periodos: PeriodoEntrada[];
  editingIndex: number | null;
  states: DptNode[];
  municipalities: DptNode[];
  parishes: DptNode[];
  loadingStates: boolean;
  loadingMunicipalities: boolean;
  loadingParishes: boolean;
  submitting: boolean;
  submitError: string | null;
  partialDraftWarning: string | null;
  onDraftChange: <K extends keyof PeriodoDraft>(field: K, value: PeriodoDraft[K]) => void;
  onStateChange: (stateName: string) => void;
  onMunicipalityChange: (municipalityName: string) => void;
  onAddOrSavePeriodo: () => void;
  onEditPeriodo: (index: number) => void;
  onRemovePeriodo: (index: number) => void;
  onBack: () => void;
  onSubmit: () => void;
}

/**
 * Paso 2 del plugin: Períodos y Ubicación Geográfica (1..N registros con cascada DPT).
 */
export function PeriodsLocationStep({
  draft,
  draftErrors,
  periodos,
  editingIndex,
  states,
  municipalities,
  parishes,
  loadingStates,
  loadingMunicipalities,
  loadingParishes,
  submitting,
  submitError,
  partialDraftWarning,
  onDraftChange,
  onStateChange,
  onMunicipalityChange,
  onAddOrSavePeriodo,
  onEditPeriodo,
  onRemovePeriodo,
  onBack,
  onSubmit,
}: PeriodsLocationStepProps) {
  return (
    <section aria-labelledby="rur-step2-heading">
      <div className="rur-section-head">
        <h2 id="rur-step2-heading" className="rur-section-title">
          <Calendar size={20} strokeWidth={2} />
          <span>Paso 2: Períodos y Ubicación Geográfica</span>
        </h2>
        <p className="rur-section-subtitle">
          Llene los datos de período y ubicación y haga clic en «Añadir Otro Lugar de Trabajo».
          Puede registrar uno o varios lugares.
        </p>
      </div>

      {/* Subformulario punteado */}
      <div className="rur-subform">
        <div className="rur-subform-head">
          <h3 className="rur-subform-title">
            <Plus size={16} />
            <span>{editingIndex !== null ? 'Editando Período de Trabajo' : 'Periodo de Trabajos'}</span>
          </h3>
          <button type="button" className="rur-btn rur-btn-rural" onClick={onAddOrSavePeriodo}>
            <Plus size={16} />
            <span>
              {editingIndex !== null ? 'Guardar Cambios del Período' : 'Añadir Otro Lugar de Trabajo'}
            </span>
          </button>
        </div>

        <div className="rur-grid-2">
          {/* Año de inicio */}
          <div className={`rur-field ${draftErrors.anio_inicio ? 'has-error' : ''}`}>
            <label htmlFor="rur_anio_inicio" className="rur-label">
              Año de inicio<span className="rur-req">*</span>
            </label>
            <div className="rur-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <Clock size={16} />
              </span>
              <input
                id="rur_anio_inicio"
                type="text"
                inputMode="numeric"
                maxLength={4}
                className="rur-input has-icon rur-num"
                placeholder="Ej. 2016"
                value={draft.anio_inicio}
                onChange={(e) => onDraftChange('anio_inicio', digitsOnly(e.target.value))}
              />
            </div>
            {draftErrors.anio_inicio ? (
              <span className="rur-error-text">{draftErrors.anio_inicio}</span>
            ) : null}
          </div>

          {/* Año de culminación */}
          <div className={`rur-field ${draftErrors.anio_culminacion ? 'has-error' : ''}`}>
            <label htmlFor="rur_anio_culminacion" className="rur-label">
              Año de culminación<span className="rur-req">*</span>
            </label>
            <div className="rur-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <Clock size={16} />
              </span>
              <input
                id="rur_anio_culminacion"
                type="text"
                inputMode="numeric"
                maxLength={4}
                className="rur-input has-icon rur-num"
                placeholder="Ej. 2026"
                value={draft.anio_culminacion}
                onChange={(e) => onDraftChange('anio_culminacion', digitsOnly(e.target.value))}
              />
            </div>
            {draftErrors.anio_culminacion ? (
              <span className="rur-error-text">{draftErrors.anio_culminacion}</span>
            ) : null}
          </div>

          {/* Estado */}
          <div className={`rur-field ${draftErrors.estado ? 'has-error' : ''}`}>
            <label htmlFor="rur_estado" className="rur-label">
              Estado<span className="rur-req">*</span>
            </label>
            <div className="rur-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <Map size={16} />
              </span>
              <select
                id="rur_estado"
                className="rur-select has-icon"
                value={draft.estado}
                disabled={loadingStates && states.length === 0}
                onChange={(e) => onStateChange(e.target.value)}
              >
                <option value="">Seleccione el estado...</option>
                {states.map((st) => (
                  <option key={st.id} value={st.name}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
            {draftErrors.estado ? <span className="rur-error-text">{draftErrors.estado}</span> : null}
          </div>

          {/* Municipio */}
          <div className={`rur-field ${draftErrors.municipio ? 'has-error' : ''}`}>
            <label htmlFor="rur_municipio" className="rur-label">
              Municipio<span className="rur-req">*</span>
            </label>
            <div className="rur-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <MapPin size={16} />
              </span>
              <select
                id="rur_municipio"
                className="rur-select has-icon"
                value={draft.municipio}
                disabled={!draft.estado || loadingMunicipalities}
                onChange={(e) => onMunicipalityChange(e.target.value)}
              >
                <option value="">
                  {!draft.estado
                    ? 'Seleccione primero un estado...'
                    : loadingMunicipalities
                      ? 'Cargando municipios...'
                      : 'Seleccione el municipio...'}
                </option>
                {municipalities.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            {draftErrors.municipio ? (
              <span className="rur-error-text">{draftErrors.municipio}</span>
            ) : null}
          </div>

          {/* Parroquia */}
          <div className={`rur-field ${draftErrors.parroquia ? 'has-error' : ''}`}>
            <label htmlFor="rur_parroquia" className="rur-label">
              Parroquia<span className="rur-req">*</span>
            </label>
            <div className="rur-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <Home size={16} />
              </span>
              <select
                id="rur_parroquia"
                className="rur-select has-icon"
                value={draft.parroquia}
                disabled={!draft.municipio || loadingParishes}
                onChange={(e) => onDraftChange('parroquia', e.target.value)}
              >
                <option value="">
                  {!draft.municipio
                    ? 'Seleccione primero un municipio...'
                    : loadingParishes
                      ? 'Cargando parroquias...'
                      : 'Seleccione la parroquia...'}
                </option>
                {parishes.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            {draftErrors.parroquia ? (
              <span className="rur-error-text">{draftErrors.parroquia}</span>
            ) : null}
          </div>

          {/* Centro poblado */}
          <div className={`rur-field ${draftErrors.centro_poblado ? 'has-error' : ''}`}>
            <label htmlFor="rur_centro_poblado" className="rur-label">
              Centro poblado / Sector / Caserío<span className="rur-req">*</span>
            </label>
            <div className="rur-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <MapPin size={16} />
              </span>
              <input
                id="rur_centro_poblado"
                type="text"
                className="rur-input has-icon"
                placeholder="Ej. El Castrero / Caserío Las Flores"
                value={draft.centro_poblado}
                onChange={(e) => onDraftChange('centro_poblado', e.target.value)}
              />
            </div>
            {draftErrors.centro_poblado ? (
              <span className="rur-error-text">{draftErrors.centro_poblado}</span>
            ) : null}
          </div>

          {/* Institución educativa */}
          <div className={`rur-field rur-col-span-2 ${draftErrors.institucion_educativa ? 'has-error' : ''}`}>
            <label htmlFor="rur_institucion" className="rur-label">
              Institución educativa donde trabaja<span className="rur-req">*</span>
            </label>
            <input
              id="rur_institucion"
              type="text"
              className="rur-input"
              placeholder="Ej. Escuela Básica Rural..."
              value={draft.institucion_educativa}
              onChange={(e) => onDraftChange('institucion_educativa', e.target.value)}
            />
            {draftErrors.institucion_educativa ? (
              <span className="rur-error-text">{draftErrors.institucion_educativa}</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Tabla de períodos registrados */}
      <PeriodsTable periodos={periodos} onEdit={onEditPeriodo} onRemove={onRemovePeriodo} />

      {partialDraftWarning ? (
        <div className="rur-alert rur-alert-warn" role="alert">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{partialDraftWarning}</span>
        </div>
      ) : null}

      {submitError ? (
        <div className="rur-alert rur-alert-error" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{submitError}</span>
        </div>
      ) : null}

      <div className="rur-footer">
        <button type="button" className="rur-btn rur-btn-secondary" onClick={onBack} disabled={submitting}>
          <ChevronLeft size={16} />
          <span>Volver al Paso 1</span>
        </button>

        <button
          type="button"
          className="rur-btn rur-btn-primary"
          disabled={periodos.length === 0 || submitting}
          onClick={onSubmit}
        >
          <Send size={16} />
          <span>{submitting ? 'Enviando solicitud...' : 'Enviar Solicitud de Ruralidad'}</span>
        </button>
      </div>
    </section>
  );
}
