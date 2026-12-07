import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Home,
  Mail,
  Map,
  MapPin,
  Plus,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import {
  buildEntryPayload,
  CEDULA_PREFIXES,
  digitsOnly,
  hasPartialPeriodoDraft,
  PHONE_OPERATORS,
  validatePeriodoDraft,
  validatePersonalData,
  type CedulaPrefix,
  type FieldErrorMap,
  type PeriodoDraft,
  type PeriodoEntrada,
  type PersonalDataDraft,
  type PhoneOperator,
  type RuralidadEntryPayload,
  type SubmitEntryResponse,
} from '@ruralidad/shared';
import { appEnv } from '../../config/env';
import { useOptionalAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ruralidadApi } from '../../services/ruralidadApi';
import {
  clearNewEntryDraft,
  readNewEntryDraft,
  writeNewEntryDraft,
} from './newEntryDraftStorage';
import { PeriodsDraftTable } from './PeriodsDraftTable';
import { useDptCascade } from './useDptCascade';
import styles from './NewEntryPage.module.css';

const INITIAL_PERSONAL: PersonalDataDraft = {
  nombres_apellidos: '',
  cedulaPrefix: 'V',
  cedulaNumber: '',
  correo: '',
  entidad_federal: '',
  phoneOperator: '0412',
  phoneNumber: '',
  direccion: '',
};

const EMPTY_PERIODO: PeriodoDraft = {
  anio_inicio: '',
  anio_culminacion: '',
  estado: '',
  municipio: '',
  parroquia: '',
  centro_poblado: '',
  institucion_educativa: '',
};

export interface NewEntryPageProps {
  fetcher?: typeof fetch;
}

export function NewEntryPage({ fetcher }: NewEntryPageProps) {
  const auth = useOptionalAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const [initialDraft] = useState(() => readNewEntryDraft());
  const [restoredFromDraft, setRestoredFromDraft] = useState(() => Boolean(initialDraft));

  const [personal, setPersonal] = useState<PersonalDataDraft>(
    () => initialDraft?.personal ?? INITIAL_PERSONAL
  );
  const [personalErrors, setPersonalErrors] = useState<FieldErrorMap<keyof PersonalDataDraft>>({});

  const [periodoDraft, setPeriodoDraft] = useState<PeriodoDraft>(
    () => initialDraft?.periodoDraft ?? EMPTY_PERIODO
  );
  const [periodoErrors, setPeriodoErrors] = useState<FieldErrorMap<keyof PeriodoDraft>>({});
  const [periodos, setPeriodos] = useState<PeriodoEntrada[]>(() => initialDraft?.periodos ?? []);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [partialDraftWarning, setPartialDraftWarning] = useState<string | null>(null);
  const [submittedData, setSubmittedData] = useState<{
    result: SubmitEntryResponse;
    payload: RuralidadEntryPayload;
  } | null>(null);

  useEffect(() => {
    if (submittedData) return;
    writeNewEntryDraft({ personal, periodoDraft, periodos });
  }, [personal, periodoDraft, periodos, submittedData]);

  const dpt = useDptCascade({
    apiBaseUrl: appEnv.apiBaseUrl,
    shortCode: appEnv.dptShortCode,
    rootId: appEnv.dptRootId,
    fetcher,
  });

  const handlePersonalChange = <K extends keyof PersonalDataDraft>(
    field: K,
    value: PersonalDataDraft[K]
  ) => {
    setPersonal((prev) => ({ ...prev, [field]: value }));
    setPersonalErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const handlePeriodoChange = <K extends keyof PeriodoDraft>(field: K, value: PeriodoDraft[K]) => {
    setPeriodoDraft((prev) => ({ ...prev, [field]: value }));
    setPartialDraftWarning(null);
    setPeriodoErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  };

  const handlePeriodoStateChange = (stateName: string) => {
    setPeriodoDraft((prev) => ({
      ...prev,
      estado: stateName,
      municipio: '',
      parroquia: '',
    }));
    setPartialDraftWarning(null);
    setPeriodoErrors((prev) => ({
      ...prev,
      estado: undefined,
      municipio: undefined,
      parroquia: undefined,
    }));
    void dpt.selectStateByName(stateName);
  };

  const handlePeriodoMunicipalityChange = (municipalityName: string) => {
    setPeriodoDraft((prev) => ({
      ...prev,
      municipio: municipalityName,
      parroquia: '',
    }));
    setPartialDraftWarning(null);
    setPeriodoErrors((prev) => ({
      ...prev,
      municipio: undefined,
      parroquia: undefined,
    }));
    void dpt.selectMunicipalityByName(municipalityName);
  };

  const handleAddOrSavePeriodo = () => {
    const { errors, value } = validatePeriodoDraft(periodoDraft);
    setPeriodoErrors(errors);
    if (!value) return;

    setPeriodos((prev) => {
      if (editingIndex !== null) {
        return prev.map((item, idx) => (idx === editingIndex ? value : item));
      }
      return [...prev, value];
    });
    setEditingIndex(null);
    setPeriodoDraft(EMPTY_PERIODO);
    setPartialDraftWarning(null);
    setSubmitError(null);
    dpt.resetLocationChildren();
  };

  const handleCancelEditPeriodo = () => {
    setEditingIndex(null);
    setPeriodoDraft(EMPTY_PERIODO);
    setPeriodoErrors({});
    setPartialDraftWarning(null);
    dpt.resetLocationChildren();
  };

  const handleEditPeriodo = async (index: number) => {
    const target = periodos[index];
    if (!target) return;
    setEditingIndex(index);
    setPeriodoDraft({
      anio_inicio: String(target.anio_inicio),
      anio_culminacion: String(target.anio_culminacion),
      estado: target.estado,
      municipio: target.municipio,
      parroquia: target.parroquia,
      centro_poblado: target.centro_poblado,
      institucion_educativa: target.institucion_educativa,
    });
    setPeriodoErrors({});
    setPartialDraftWarning(null);
    await dpt.selectStateByName(target.estado);
    await dpt.selectMunicipalityByName(target.municipio, target.estado);
  };

  const handleRemovePeriodo = (index: number) => {
    setPeriodos((prev) => prev.filter((_, idx) => idx !== index));
    if (editingIndex === index) {
      setEditingIndex(null);
      setPeriodoDraft(EMPTY_PERIODO);
      dpt.resetLocationChildren();
    } else if (editingIndex !== null && index < editingIndex) {
      setEditingIndex(editingIndex - 1);
    }
  };

  const handleSubmit = async () => {
    setSubmitError(null);

    const step1Check = validatePersonalData(personal);
    setPersonalErrors(step1Check);
    if (Object.keys(step1Check).length > 0) {
      setSubmitError('Revise los datos obligatorios del solicitante antes de registrar la solicitud.');
      return;
    }

    if (hasPartialPeriodoDraft(periodoDraft) && !partialDraftWarning) {
      setPartialDraftWarning(
        'Hay datos escritos en el subformulario de período sin agregar a la tabla. Pulse «Añadir lugar de trabajo» o vuelva a pulsar «Registrar Solicitud» para enviar solo los períodos agregados.'
      );
      return;
    }

    if (periodos.length === 0) {
      setSubmitError('Debe añadir al menos un período laboral antes de registrar la solicitud.');
      return;
    }

    const payload = buildEntryPayload(personal, periodos);
    setSubmitting(true);
    try {
      if (auth) {
        const sessionOk = await auth.ensureFreshSession();
        if (!sessionOk) {
          return;
        }
      }
      const result = await ruralidadApi.submitPublicEntry(appEnv.formSlug, payload);
      clearNewEntryDraft();
      setRestoredFromDraft(false);
      setSubmittedData({ result, payload });
      setPartialDraftWarning(null);
      void qc.invalidateQueries({ queryKey: ['ruralidad', 'entries'] });
      void qc.invalidateQueries({ queryKey: ['ruralidad', 'search'] });
      pushToast('Solicitud presencial registrada correctamente.', 'success');
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'Error inesperado al registrar la solicitud.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAll = () => {
    clearNewEntryDraft();
    setRestoredFromDraft(false);
    setSubmittedData(null);
    setPersonal(INITIAL_PERSONAL);
    setPersonalErrors({});
    setPeriodoDraft(EMPTY_PERIODO);
    setPeriodoErrors({});
    setPeriodos([]);
    setEditingIndex(null);
    setSubmitError(null);
    setPartialDraftWarning(null);
    dpt.resetLocationChildren();
  };

  if (submittedData) {
    const { result, payload } = submittedData;
    return (
      <section className={styles.successCard} aria-live="polite">
        <span className={styles.successIcon} aria-hidden="true">
          <CheckCircle2 size={24} />
        </span>
        <div>
          <h1 className={styles.successTitle}>Solicitud presencial registrada</h1>
          <p className={styles.successDesc}>
            La solicitud ya ingresó en la bandeja en estado <strong>Pendiente</strong> y está lista
            para dictaminar y generar el oficio.
          </p>
        </div>

        <div className={styles.summaryGrid}>
          <div>
            <div className={styles.summaryLabel}>Código de referencia</div>
            <div className={`${styles.summaryValue} mono`}>{result.id}</div>
          </div>
          <div>
            <div className={styles.summaryLabel}>Solicitante</div>
            <div className={styles.summaryValue}>{payload.nombres_apellidos}</div>
          </div>
          <div>
            <div className={styles.summaryLabel}>Cédula</div>
            <div className={`${styles.summaryValue} mono`}>{payload.cedula}</div>
          </div>
          <div>
            <div className={styles.summaryLabel}>Períodos registrados</div>
            <div className={`${styles.summaryValue} tabular`}>
              {payload.periodos.length} {payload.periodos.length === 1 ? 'período' : 'períodos'}
            </div>
          </div>
        </div>

        <div className={styles.successActions}>
          <Link to={`/solicitudes/${result.id}`} className={`${styles.btn} ${styles.btnPrimary}`}>
            <span>Revisar solicitud ahora</span>
            <ArrowRight size={15} />
          </Link>
          <button type="button" className={styles.btn} onClick={handleResetAll}>
            <RotateCcw size={15} />
            <span>Registrar otra solicitud</span>
          </button>
          <Link to="/" className={styles.btn}>
            <span>Volver a la bandeja</span>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.page}>
      <div className={styles.topBar}>
        <div>
          <h1 className={styles.heading}>Registrar Solicitud Presencial</h1>
          <p className={styles.subheading}>
            Capture los datos del solicitante y sus períodos laborales con el mismo formato oficial
            del formulario de ruralidad.
          </p>
        </div>

        <button
          type="button"
          className={styles.btn}
          onClick={handleResetAll}
          disabled={submitting}
        >
          <RotateCcw size={14} />
          <span>Limpiar formulario</span>
        </button>
      </div>

      {restoredFromDraft ? (
        <div className={`${styles.alert} ${styles.alertInfo}`} role="status">
          <span className={styles.alertBody}>
            Se restauró un borrador guardado automáticamente en esta pestaña.
          </span>
          <button
            type="button"
            className={styles.inlineLinkBtn}
            onClick={handleResetAll}
          >
            Descartar borrador
          </button>
        </div>
      ) : null}

      {/* Sección 1: Datos del Solicitante */}
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitleGroup}>
              <span className={styles.stepNum}>01</span>
              <h2 className={styles.cardTitle}>Información del Solicitante</h2>
            </div>
            <p className={styles.cardSubtitle}>
              Datos de identificación y contacto de quien solicita la constancia.
            </p>
          </div>
        </div>

        <div className={styles.grid2}>
          {/* Nombres y Apellidos */}
          <div className={`${styles.field} ${personalErrors.nombres_apellidos ? styles.fieldError : ''}`}>
            <label htmlFor="pres_nombres" className={styles.label}>
              Nombres y Apellidos<span className={styles.req}>*</span>
            </label>
            <div className={styles.inputWrap}>
              <span className={styles.inputIcon} aria-hidden="true">
                <User size={15} />
              </span>
              <input
                id="pres_nombres"
                type="text"
                className={`${styles.input} ${styles.hasIcon}`}
                placeholder="Ej. Juan Carlos Pérez"
                value={personal.nombres_apellidos}
                onChange={(e) => handlePersonalChange('nombres_apellidos', e.target.value)}
                autoComplete="name"
              />
            </div>
            {personalErrors.nombres_apellidos ? (
              <span className={styles.errorText}>{personalErrors.nombres_apellidos}</span>
            ) : null}
          </div>

          {/* Cédula de Identidad */}
          <div className={`${styles.field} ${personalErrors.cedulaNumber ? styles.fieldError : ''}`}>
            <label htmlFor="pres_cedula_num" className={styles.label}>
              Cédula de Identidad<span className={styles.req}>*</span>
            </label>
            <div className={styles.combo}>
              <select
                aria-label="Prefijo de cédula"
                className={styles.select}
                value={personal.cedulaPrefix}
                onChange={(e) =>
                  handlePersonalChange('cedulaPrefix', e.target.value as CedulaPrefix)
                }
              >
                {CEDULA_PREFIXES.map((prefix) => (
                  <option key={prefix} value={prefix}>
                    {prefix}-
                  </option>
                ))}
              </select>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <CreditCard size={15} />
                </span>
                <input
                  id="pres_cedula_num"
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  className={`${styles.input} ${styles.hasIcon} tabular`}
                  placeholder="12345678"
                  value={personal.cedulaNumber}
                  onChange={(e) => handlePersonalChange('cedulaNumber', digitsOnly(e.target.value))}
                />
              </div>
            </div>
            {personalErrors.cedulaNumber ? (
              <span className={styles.errorText}>{personalErrors.cedulaNumber}</span>
            ) : null}
          </div>

          {/* Correo Electrónico */}
          <div className={`${styles.field} ${personalErrors.correo ? styles.fieldError : ''}`}>
            <label htmlFor="pres_correo" className={styles.label}>
              Correo Electrónico<span className={styles.req}>*</span>
            </label>
            <div className={styles.inputWrap}>
              <span className={styles.inputIcon} aria-hidden="true">
                <Mail size={15} />
              </span>
              <input
                id="pres_correo"
                type="email"
                className={`${styles.input} ${styles.hasIcon}`}
                placeholder="ejemplo@correo.com"
                value={personal.correo}
                onChange={(e) => handlePersonalChange('correo', e.target.value)}
                autoComplete="email"
              />
            </div>
            {personalErrors.correo ? (
              <span className={styles.errorText}>{personalErrors.correo}</span>
            ) : null}
          </div>

          {/* Entidad Federal */}
          <div className={`${styles.field} ${personalErrors.entidad_federal ? styles.fieldError : ''}`}>
            <label htmlFor="pres_entidad" className={styles.label}>
              Entidad Federal (Estado de Residencia)<span className={styles.req}>*</span>
            </label>
            <div className={styles.inputWrap}>
              <span className={styles.inputIcon} aria-hidden="true">
                <Map size={15} />
              </span>
              <select
                id="pres_entidad"
                className={`${styles.select} ${styles.hasIcon}`}
                value={personal.entidad_federal}
                disabled={dpt.loadingStates && dpt.states.length === 0}
                onChange={(e) => handlePersonalChange('entidad_federal', e.target.value)}
              >
                <option value="">
                  {dpt.loadingStates
                    ? 'Cargando entidades federales...'
                    : 'Seleccione la entidad federal...'}
                </option>
                {dpt.states.map((st) => (
                  <option key={st.id} value={st.name}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
            {dpt.statesError ? (
              <span className={styles.errorText}>
                {dpt.statesError}
                <button type="button" className={styles.inlineLinkBtn} onClick={dpt.reloadStates}>
                  Reintentar
                </button>
              </span>
            ) : null}
            {personalErrors.entidad_federal ? (
              <span className={styles.errorText}>{personalErrors.entidad_federal}</span>
            ) : null}
          </div>

          {/* Teléfono celular */}
          <div className={`${styles.field} ${personalErrors.phoneNumber ? styles.fieldError : ''}`}>
            <label htmlFor="pres_telefono_num" className={styles.label}>
              Teléfono celular<span className={styles.req}>*</span>
            </label>
            <div className={styles.combo}>
              <select
                aria-label="Operadora telefónica"
                className={styles.select}
                value={personal.phoneOperator}
                onChange={(e) =>
                  handlePersonalChange('phoneOperator', e.target.value as PhoneOperator)
                }
              >
                {PHONE_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <input
                id="pres_telefono_num"
                type="text"
                inputMode="numeric"
                maxLength={7}
                className={`${styles.input} tabular`}
                placeholder="1234567"
                value={personal.phoneNumber}
                onChange={(e) => handlePersonalChange('phoneNumber', digitsOnly(e.target.value))}
                autoComplete="tel-national"
              />
            </div>
            {personalErrors.phoneNumber ? (
              <span className={styles.errorText}>{personalErrors.phoneNumber}</span>
            ) : null}
          </div>

          {/* Dirección de Habitación */}
          <div
            className={`${styles.field} ${styles.colSpan2} ${
              personalErrors.direccion ? styles.fieldError : ''
            }`}
          >
            <label htmlFor="pres_direccion" className={styles.label}>
              Dirección de Habitación<span className={styles.req}>*</span>
            </label>
            <textarea
              id="pres_direccion"
              className={styles.textarea}
              placeholder="Indique sector, calle, número o punto de referencia..."
              value={personal.direccion}
              onChange={(e) => handlePersonalChange('direccion', e.target.value)}
            />
            {personalErrors.direccion ? (
              <span className={styles.errorText}>{personalErrors.direccion}</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Sección 2: Períodos y Ubicación Geográfica */}
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitleGroup}>
              <span className={styles.stepNum}>02</span>
              <h2 className={styles.cardTitle}>Períodos y Ubicación Geográfica</h2>
            </div>
            <p className={styles.cardSubtitle}>
              Agregue uno o varios lugares de trabajo antes de registrar la solicitud.
            </p>
          </div>
        </div>

        <div className={styles.subform}>
          <div className={styles.subformHead}>
            <h3 className={styles.subformTitle}>
              <Plus size={15} />
              <span>
                {editingIndex !== null
                  ? `Editando período #${editingIndex + 1}`
                  : 'Agregar lugar de trabajo'}
              </span>
            </h3>

            <div className={styles.subformActions}>
              {editingIndex !== null ? (
                <button type="button" className={styles.btn} onClick={handleCancelEditPeriodo}>
                  Cancelar edición
                </button>
              ) : null}
              <button
                type="button"
                className={`${styles.btn} ${styles.btnEmerald}`}
                onClick={handleAddOrSavePeriodo}
              >
                <Plus size={15} />
                <span>
                  {editingIndex !== null ? 'Guardar cambios del período' : 'Añadir lugar de trabajo'}
                </span>
              </button>
            </div>
          </div>

          <div className={styles.grid2}>
            {/* Año de inicio */}
            <div className={`${styles.field} ${periodoErrors.anio_inicio ? styles.fieldError : ''}`}>
              <label htmlFor="pres_anio_inicio" className={styles.label}>
                Año de inicio<span className={styles.req}>*</span>
              </label>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <Clock size={15} />
                </span>
                <input
                  id="pres_anio_inicio"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className={`${styles.input} ${styles.hasIcon} tabular`}
                  placeholder="Ej. 2016"
                  value={periodoDraft.anio_inicio}
                  onChange={(e) => handlePeriodoChange('anio_inicio', digitsOnly(e.target.value))}
                />
              </div>
              {periodoErrors.anio_inicio ? (
                <span className={styles.errorText}>{periodoErrors.anio_inicio}</span>
              ) : null}
            </div>

            {/* Año de culminación */}
            <div
              className={`${styles.field} ${periodoErrors.anio_culminacion ? styles.fieldError : ''}`}
            >
              <label htmlFor="pres_anio_culminacion" className={styles.label}>
                Año de culminación<span className={styles.req}>*</span>
              </label>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <Clock size={15} />
                </span>
                <input
                  id="pres_anio_culminacion"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className={`${styles.input} ${styles.hasIcon} tabular`}
                  placeholder="Ej. 2026"
                  value={periodoDraft.anio_culminacion}
                  onChange={(e) =>
                    handlePeriodoChange('anio_culminacion', digitsOnly(e.target.value))
                  }
                />
              </div>
              {periodoErrors.anio_culminacion ? (
                <span className={styles.errorText}>{periodoErrors.anio_culminacion}</span>
              ) : null}
            </div>

            {/* Estado */}
            <div className={`${styles.field} ${periodoErrors.estado ? styles.fieldError : ''}`}>
              <label htmlFor="pres_estado" className={styles.label}>
                Estado<span className={styles.req}>*</span>
              </label>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <Map size={15} />
                </span>
                <select
                  id="pres_estado"
                  className={`${styles.select} ${styles.hasIcon}`}
                  value={periodoDraft.estado}
                  disabled={dpt.loadingStates && dpt.states.length === 0}
                  onChange={(e) => handlePeriodoStateChange(e.target.value)}
                >
                  <option value="">Seleccione el estado...</option>
                  {dpt.states.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </div>
              {periodoErrors.estado ? (
                <span className={styles.errorText}>{periodoErrors.estado}</span>
              ) : null}
            </div>

            {/* Municipio */}
            <div className={`${styles.field} ${periodoErrors.municipio ? styles.fieldError : ''}`}>
              <label htmlFor="pres_municipio" className={styles.label}>
                Municipio<span className={styles.req}>*</span>
              </label>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <MapPin size={15} />
                </span>
                <select
                  id="pres_municipio"
                  className={`${styles.select} ${styles.hasIcon}`}
                  value={periodoDraft.municipio}
                  disabled={!periodoDraft.estado || dpt.loadingMunicipalities}
                  onChange={(e) => handlePeriodoMunicipalityChange(e.target.value)}
                >
                  <option value="">
                    {!periodoDraft.estado
                      ? 'Seleccione primero un estado...'
                      : dpt.loadingMunicipalities
                        ? 'Cargando municipios...'
                        : 'Seleccione el municipio...'}
                  </option>
                  {dpt.municipalities.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              {periodoErrors.municipio ? (
                <span className={styles.errorText}>{periodoErrors.municipio}</span>
              ) : null}
            </div>

            {/* Parroquia */}
            <div className={`${styles.field} ${periodoErrors.parroquia ? styles.fieldError : ''}`}>
              <label htmlFor="pres_parroquia" className={styles.label}>
                Parroquia<span className={styles.req}>*</span>
              </label>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <Home size={15} />
                </span>
                <select
                  id="pres_parroquia"
                  className={`${styles.select} ${styles.hasIcon}`}
                  value={periodoDraft.parroquia}
                  disabled={!periodoDraft.municipio || dpt.loadingParishes}
                  onChange={(e) => handlePeriodoChange('parroquia', e.target.value)}
                >
                  <option value="">
                    {!periodoDraft.municipio
                      ? 'Seleccione primero un municipio...'
                      : dpt.loadingParishes
                        ? 'Cargando parroquias...'
                        : 'Seleccione la parroquia...'}
                  </option>
                  {dpt.parishes.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {periodoErrors.parroquia ? (
                <span className={styles.errorText}>{periodoErrors.parroquia}</span>
              ) : null}
            </div>

            {/* Centro poblado */}
            <div
              className={`${styles.field} ${periodoErrors.centro_poblado ? styles.fieldError : ''}`}
            >
              <label htmlFor="pres_centro_poblado" className={styles.label}>
                Centro poblado / Sector / Caserío<span className={styles.req}>*</span>
              </label>
              <div className={styles.inputWrap}>
                <span className={styles.inputIcon} aria-hidden="true">
                  <MapPin size={15} />
                </span>
                <input
                  id="pres_centro_poblado"
                  type="text"
                  className={`${styles.input} ${styles.hasIcon}`}
                  placeholder="Ej. El Castrero / Caserío Las Flores"
                  value={periodoDraft.centro_poblado}
                  onChange={(e) => handlePeriodoChange('centro_poblado', e.target.value)}
                />
              </div>
              {periodoErrors.centro_poblado ? (
                <span className={styles.errorText}>{periodoErrors.centro_poblado}</span>
              ) : null}
            </div>

            {/* Institución educativa */}
            <div
              className={`${styles.field} ${styles.colSpan2} ${
                periodoErrors.institucion_educativa ? styles.fieldError : ''
              }`}
            >
              <label htmlFor="pres_institucion" className={styles.label}>
                Institución educativa donde trabaja<span className={styles.req}>*</span>
              </label>
              <input
                id="pres_institucion"
                type="text"
                className={styles.input}
                placeholder="Ej. Escuela Básica Rural..."
                value={periodoDraft.institucion_educativa}
                onChange={(e) => handlePeriodoChange('institucion_educativa', e.target.value)}
              />
              {periodoErrors.institucion_educativa ? (
                <span className={styles.errorText}>{periodoErrors.institucion_educativa}</span>
              ) : null}
            </div>
          </div>
        </div>

        <PeriodsDraftTable
          periodos={periodos}
          editingIndex={editingIndex}
          onEdit={(idx) => {
            void handleEditPeriodo(idx);
          }}
          onRemove={handleRemovePeriodo}
        />

        {partialDraftWarning ? (
          <div className={`${styles.alert} ${styles.alertWarn}`} role="alert">
            <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{partialDraftWarning}</span>
          </div>
        ) : null}

        {submitError ? (
          <div className={`${styles.alert} ${styles.alertError}`} role="alert">
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{submitError}</span>
          </div>
        ) : null}

        <div className={styles.submitBar}>
          <span className={styles.submitMeta}>
            Períodos listos para enviar:{' '}
            <strong className="tabular">{periodos.length}</strong>
          </span>

          <div className={styles.submitActions}>
            <Link to="/" className={styles.btn}>
              Cancelar
            </Link>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={periodos.length === 0 || submitting}
              onClick={() => {
                void handleSubmit();
              }}
            >
              <Send size={15} />
              <span>{submitting ? 'Registrando solicitud...' : 'Registrar Solicitud'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
