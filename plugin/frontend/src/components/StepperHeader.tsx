import { Check } from 'lucide-react';

export interface StepperHeaderProps {
  activeStep: 1 | 2;
  step1Completed: boolean;
  onSelectStep: (step: 1 | 2) => void;
}

/**
 * Barra superior de 2 pasos fiel a las capturas de referencia:
 * Paso 1 (Datos Personales) y Paso 2 (Períodos y Ubicación).
 */
export function StepperHeader({ activeStep, step1Completed, onSelectStep }: StepperHeaderProps) {
  return (
    <div className="rur-stepper" role="tablist" aria-label="Pasos del formulario de ruralidad">
      <button
        type="button"
        role="tab"
        aria-selected={activeStep === 1}
        className={`rur-step is-clickable ${activeStep === 1 ? 'is-active' : ''} ${
          activeStep === 2 && step1Completed ? 'is-done' : ''
        }`}
        onClick={() => onSelectStep(1)}
      >
        <span className="rur-step-badge" aria-hidden="true">
          {activeStep === 2 && step1Completed ? <Check size={15} strokeWidth={2.5} /> : '1'}
        </span>
        <span>Datos Personales</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeStep === 2}
        className={`rur-step ${step1Completed ? 'is-clickable' : ''} ${activeStep === 2 ? 'is-active' : ''}`}
        disabled={!step1Completed && activeStep === 1}
        onClick={() => {
          if (step1Completed) onSelectStep(2);
        }}
      >
        <span className="rur-step-badge" aria-hidden="true">
          2
        </span>
        <span>Períodos y Ubicación</span>
      </button>
    </div>
  );
}
