import { ChevronRight, CreditCard, Mail, Map, User } from 'lucide-react';
import {
  CEDULA_PREFIXES,
  digitsOnly,
  PHONE_OPERATORS,
  type CedulaPrefix,
  type DptNode,
  type FieldErrorMap,
  type PersonalDataDraft,
  type PhoneOperator,
} from '@ruralidad/shared';

export interface PersonalDataStepProps {
  draft: PersonalDataDraft;
  errors: FieldErrorMap<keyof PersonalDataDraft>;
  states: DptNode[];
  loadingStates: boolean;
  statesError: string | null;
  onReloadStates: () => void;
  onChange: <K extends keyof PersonalDataDraft>(field: K, value: PersonalDataDraft[K]) => void;
  onContinue: () => void;
}

/**
 * Paso 1 del plugin: Información del Solicitante (6 campos obligatorios).
 */
export function PersonalDataStep({
  draft,
  errors,
  states,
  loadingStates,
  statesError,
  onReloadStates,
  onChange,
  onContinue,
}: PersonalDataStepProps) {
  return (
    <section aria-labelledby="rur-step1-heading">
      <div className="rur-section-head">
        <h2 id="rur-step1-heading" className="rur-section-title">
          <User size={20} strokeWidth={2} />
          <span>Paso 1: Información del Solicitante</span>
        </h2>
        <p className="rur-section-subtitle">
          Ingrese los datos de identificación de quien solicita la certificación.
        </p>
      </div>

      <div className="rur-grid-2">
        {/* Nombres y Apellidos */}
        <div className={`rur-field ${errors.nombres_apellidos ? 'has-error' : ''}`}>
          <label htmlFor="rur_nombres" className="rur-label">
            Nombres y Apellidos<span className="rur-req">*</span>
          </label>
          <div className="rur-input-wrap">
            <span className="rur-input-icon" aria-hidden="true">
              <User size={16} />
            </span>
            <input
              id="rur_nombres"
              type="text"
              className="rur-input has-icon"
              placeholder="Ej. Juan Carlos Pérez"
              value={draft.nombres_apellidos}
              onChange={(e) => onChange('nombres_apellidos', e.target.value)}
              autoComplete="name"
            />
          </div>
          {errors.nombres_apellidos ? (
            <span className="rur-error-text">{errors.nombres_apellidos}</span>
          ) : null}
        </div>

        {/* Cédula de Identidad */}
        <div className={`rur-field ${errors.cedulaNumber ? 'has-error' : ''}`}>
          <label htmlFor="rur_cedula_num" className="rur-label">
            Cédula de Identidad<span className="rur-req">*</span>
          </label>
          <div className="rur-combo">
            <select
              aria-label="Prefijo de cédula"
              className="rur-combo-prefix"
              value={draft.cedulaPrefix}
              onChange={(e) => onChange('cedulaPrefix', e.target.value as CedulaPrefix)}
            >
              {CEDULA_PREFIXES.map((prefix) => (
                <option key={prefix} value={prefix}>
                  {prefix}-
                </option>
              ))}
            </select>
            <div className="rur-combo-input-wrap">
              <span className="rur-input-icon" aria-hidden="true">
                <CreditCard size={16} />
              </span>
              <input
                id="rur_cedula_num"
                type="text"
                inputMode="numeric"
                maxLength={9}
                className="rur-combo-input has-icon"
                placeholder="12345678"
                value={draft.cedulaNumber}
                onChange={(e) => onChange('cedulaNumber', digitsOnly(e.target.value))}
              />
            </div>
          </div>
          {errors.cedulaNumber ? <span className="rur-error-text">{errors.cedulaNumber}</span> : null}
        </div>

        {/* Correo Electrónico */}
        <div className={`rur-field ${errors.correo ? 'has-error' : ''}`}>
          <label htmlFor="rur_correo" className="rur-label">
            Correo Electrónico<span className="rur-req">*</span>
          </label>
          <div className="rur-input-wrap">
            <span className="rur-input-icon" aria-hidden="true">
              <Mail size={16} />
            </span>
            <input
              id="rur_correo"
              type="email"
              className="rur-input has-icon"
              placeholder="ejemplo@correo.com"
              value={draft.correo}
              onChange={(e) => onChange('correo', e.target.value)}
              autoComplete="email"
            />
          </div>
          {errors.correo ? <span className="rur-error-text">{errors.correo}</span> : null}
        </div>

        {/* Entidad Federal */}
        <div className={`rur-field ${errors.entidad_federal ? 'has-error' : ''}`}>
          <label htmlFor="rur_entidad" className="rur-label">
            Entidad Federal (Estado de Residencia)<span className="rur-req">*</span>
          </label>
          <div className="rur-input-wrap">
            <span className="rur-input-icon" aria-hidden="true">
              <Map size={16} />
            </span>
            <select
              id="rur_entidad"
              className="rur-select has-icon"
              value={draft.entidad_federal}
              disabled={loadingStates && states.length === 0}
              onChange={(e) => onChange('entidad_federal', e.target.value)}
            >
              <option value="">
                {loadingStates ? 'Cargando entidades federales...' : 'Seleccione su entidad federal...'}
              </option>
              {states.map((st) => (
                <option key={st.id} value={st.name}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>
          {statesError ? (
            <span className="rur-error-text">
              {statesError}{' '}
              <button type="button" className="rur-btn-inline-link" onClick={onReloadStates}>
                Reintentar
              </button>
            </span>
          ) : null}
          {errors.entidad_federal ? (
            <span className="rur-error-text">{errors.entidad_federal}</span>
          ) : null}
        </div>

        {/* Teléfono celular */}
        <div className={`rur-field rur-col-span-2 ${errors.phoneNumber ? 'has-error' : ''}`}>
          <label htmlFor="rur_telefono_num" className="rur-label">
            Teléfono celular<span className="rur-req">*</span>
          </label>
          <div className="rur-combo">
            <select
              aria-label="Operadora telefónica"
              className="rur-combo-prefix"
              value={draft.phoneOperator}
              onChange={(e) => onChange('phoneOperator', e.target.value as PhoneOperator)}
            >
              {PHONE_OPERATORS.map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <div className="rur-combo-input-wrap">
              <input
                id="rur_telefono_num"
                type="text"
                inputMode="numeric"
                maxLength={7}
                className="rur-combo-input"
                placeholder="1234567"
                value={draft.phoneNumber}
                onChange={(e) => onChange('phoneNumber', digitsOnly(e.target.value))}
                autoComplete="tel-national"
              />
            </div>
          </div>
          {errors.phoneNumber ? <span className="rur-error-text">{errors.phoneNumber}</span> : null}
        </div>

        {/* Dirección de Habitación */}
        <div className={`rur-field rur-col-span-2 ${errors.direccion ? 'has-error' : ''}`}>
          <label htmlFor="rur_direccion" className="rur-label">
            Dirección de Habitación<span className="rur-req">*</span>
          </label>
          <textarea
            id="rur_direccion"
            className="rur-textarea"
            placeholder="Indique sector, calle, número o punto de referencia..."
            value={draft.direccion}
            onChange={(e) => onChange('direccion', e.target.value)}
          />
          {errors.direccion ? <span className="rur-error-text">{errors.direccion}</span> : null}
        </div>
      </div>

      <div className="rur-footer is-end">
        <button type="button" className="rur-btn rur-btn-primary" onClick={onContinue}>
          <span>Continuar a períodos y ubicación</span>
          <ChevronRight size={17} />
        </button>
      </div>
    </section>
  );
}
