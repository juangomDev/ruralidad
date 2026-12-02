import { useState } from 'react';
import {
  buildEntryPayload,
  hasPartialPeriodoDraft,
  validatePeriodoDraft,
  validatePersonalData,
  type FieldErrorMap,
  type PeriodoDraft,
  type PeriodoEntrada,
  type PersonalDataDraft,
  type RuralidadEntryPayload,
  type SubmitEntryResponse,
} from '@ruralidad/shared';
import { submitRuralidadRequest } from '../api/submitRequest';
import { useDptCascade } from '../hooks/useDptCascade';
import { PeriodsLocationStep } from './PeriodsLocationStep';
import { PersonalDataStep } from './PersonalDataStep';
import { StepperHeader } from './StepperHeader';
import { SubmissionSuccess } from './SubmissionSuccess';
import { redirectToTelegram } from '../utils/telegram';

export interface PluginMountConfig {
  apiBaseUrl: string;
  formSlug: string;
  dptShortCode: string;
  dptRootId: string;
}

export interface RuralidadFormAppProps {
  config: PluginMountConfig;
  fetcher?: typeof fetch;
}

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

/**
 * Orquestador principal del plugin WordPress [ruralidad_solicitud].
 */
export function RuralidadFormApp({ config, fetcher }: RuralidadFormAppProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [step1Done, setStep1Done] = useState(false);

  const [personal, setPersonal] = useState<PersonalDataDraft>(INITIAL_PERSONAL);
  const [personalErrors, setPersonalErrors] = useState<FieldErrorMap<keyof PersonalDataDraft>>({});

  const [periodoDraft, setPeriodoDraft] = useState<PeriodoDraft>(EMPTY_PERIODO);
  const [periodoErrors, setPeriodoErrors] = useState<FieldErrorMap<keyof PeriodoDraft>>({});
  const [periodos, setPeriodos] = useState<PeriodoEntrada[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [partialDraftWarning, setPartialDraftWarning] = useState<string | null>(null);
  const [submittedData, setSubmittedData] = useState<{
    result: SubmitEntryResponse;
    payload: RuralidadEntryPayload;
  } | null>(null);

  const dpt = useDptCascade({
    apiBaseUrl: config.apiBaseUrl,
    shortCode: config.dptShortCode,
    rootId: config.dptRootId,
    fetcher,
  });

  const handlePersonalChange = <K extends keyof PersonalDataDraft>(
    field: K,
    value: PersonalDataDraft[K]
  ) => {
    setPersonal((prev) => ({ ...prev, [field]: value }));
    if (personalErrors[field]) {
      setPersonalErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleContinueToStep2 = () => {
    const errors = validatePersonalData(personal);
    setPersonalErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setStep1Done(true);
    setStep(2);
  };

  const handlePeriodoChange = <K extends keyof PeriodoDraft>(field: K, value: PeriodoDraft[K]) => {
    setPeriodoDraft((prev) => ({ ...prev, [field]: value }));
    setPartialDraftWarning(null);
    if (periodoErrors[field]) {
      setPeriodoErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handlePeriodoStateChange = (stateName: string) => {
    setPeriodoDraft((prev) => ({
      ...prev,
      estado: stateName,
      municipio: '',
      parroquia: '',
    }));
    setPartialDraftWarning(null);
    setPeriodoErrors((prev) => ({ ...prev, estado: undefined, municipio: undefined, parroquia: undefined }));
    void dpt.selectStateByName(stateName);
  };

  const handlePeriodoMunicipalityChange = (municipalityName: string) => {
    setPeriodoDraft((prev) => ({
      ...prev,
      municipio: municipalityName,
      parroquia: '',
    }));
    setPartialDraftWarning(null);
    setPeriodoErrors((prev) => ({ ...prev, municipio: undefined, parroquia: undefined }));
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
    if (Object.keys(step1Check).length > 0) {
      setPersonalErrors(step1Check);
      setStep(1);
      return;
    }

    if (hasPartialPeriodoDraft(periodoDraft) && !partialDraftWarning) {
      setPartialDraftWarning(
        'Tiene datos escritos en el formulario de período sin agregar a la tabla. Presione «Añadir Otro Lugar de Trabajo» o vuelva a pulsar «Enviar Solicitud de Ruralidad» para enviar solo los ya registrados.'
      );
      return;
    }

    if (periodos.length === 0) {
      setSubmitError('Debe añadir al menos un período laboral antes de enviar la solicitud.');
      return;
    }

    const payload = buildEntryPayload(personal, periodos);
    setSubmitting(true);
    try {
      const result = await submitRuralidadRequest({
        apiBaseUrl: config.apiBaseUrl,
        formSlug: config.formSlug,
        payload,
        fetcher,
      });
      setSubmittedData({ result, payload });
      setPartialDraftWarning(null);
      await redirectToTelegram(payload, result);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Error inesperado al enviar la solicitud.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAll = () => {
    setSubmittedData(null);
    setStep(1);
    setStep1Done(false);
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

  return (
    <div className="rur-card">
      {!submittedData ? (
        <StepperHeader
          activeStep={step}
          step1Completed={step1Done}
          onSelectStep={(targetStep) => {
            if (targetStep === 1) {
              setStep(1);
            } else {
              handleContinueToStep2();
            }
          }}
        />
      ) : null}

      <div className="rur-body">
        {submittedData ? (
          <SubmissionSuccess
            result={submittedData.result}
            payload={submittedData.payload}
            onReset={handleResetAll}
          />
        ) : step === 1 ? (
          <PersonalDataStep
            draft={personal}
            errors={personalErrors}
            states={dpt.states}
            loadingStates={dpt.loadingStates}
            statesError={dpt.statesError}
            onReloadStates={dpt.reloadStates}
            onChange={handlePersonalChange}
            onContinue={handleContinueToStep2}
          />
        ) : (
          <PeriodsLocationStep
            draft={periodoDraft}
            draftErrors={periodoErrors}
            periodos={periodos}
            editingIndex={editingIndex}
            states={dpt.states}
            municipalities={dpt.municipalities}
            parishes={dpt.parishes}
            loadingStates={dpt.loadingStates}
            loadingMunicipalities={dpt.loadingMunicipalities}
            loadingParishes={dpt.loadingParishes}
            submitting={submitting}
            submitError={submitError}
            partialDraftWarning={partialDraftWarning}
            onDraftChange={handlePeriodoChange}
            onStateChange={handlePeriodoStateChange}
            onMunicipalityChange={handlePeriodoMunicipalityChange}
            onAddOrSavePeriodo={handleAddOrSavePeriodo}
            onEditPeriodo={(idx) => {
              void handleEditPeriodo(idx);
            }}
            onRemovePeriodo={handleRemovePeriodo}
            onBack={() => setStep(1)}
            onSubmit={() => {
              void handleSubmit();
            }}
          />
        )}
      </div>
    </div>
  );
}
