import { useState, type FormEvent } from 'react';
import { Lock, LogOut, Save, UserCheck } from 'lucide-react';
import {
  DEFAULT_SEDE_CENTRAL_CODE,
  deriveInitialsFromFullName,
  INE_STATES,
  normalizeAnalystInitials,
} from '@ruralidad/shared';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import styles from './AnalystOnboardingModal.module.css';

export interface AnalystOnboardingModalProps {
  open: boolean;
  folderId?: string;
}

/**
 * Modal obligatorio de primer ingreso para colaboradores (`COLLABORATOR`).
 * Captura una única vez nombre completo, iniciales y estado/gerencia de origen
 * vía `PATCH /auth/profile` (Write-Once) antes de permitir responder solicitudes.
 */
export function AnalystOnboardingModal({ open }: AnalystOnboardingModalProps) {
  const { user, logout, updateOwnProfile } = useAuth();
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [initials, setInitials] = useState('');
  const [initialsTouched, setInitialsTouched] = useState(false);
  const [entityCode, setEntityCode] = useState(DEFAULT_SEDE_CENTRAL_CODE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !user) return null;

  const handleFullNameChange = (next: string) => {
    setFullName(next);
    if (!initialsTouched) {
      setInitials(deriveInitialsFromFullName(next, user.username));
    }
    if (error) setError(null);
  };

  const handleInitialsChange = (raw: string) => {
    setInitialsTouched(true);
    setInitials(normalizeAnalystInitials(raw));
    if (error) setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanInitials = normalizeAnalystInitials(initials);

    if (cleanName.length < 3) {
      setError('Indique su nombre y apellido completo (mínimo 3 caracteres).');
      return;
    }
    if (cleanInitials.length < 2 || cleanInitials.length > 4) {
      setError('Las iniciales deben tener entre 2 y 4 letras minúsculas (ej. mp).');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await updateOwnProfile({
        fullName: cleanName,
        initials: cleanInitials,
        entityCode,
        registeredAt: new Date().toISOString(),
      });
      pushToast('Perfil de analista registrado. Ya puedes gestionar solicitudes.', 'success');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar tu perfil de analista. Intenta nuevamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="analyst-onboarding-title"
      className={styles.backdrop}
      data-testid="analyst-onboarding-modal"
    >
      <div className={styles.dialog}>
        <div className={styles.header}>
          <span className={styles.iconBadge} aria-hidden="true">
            <UserCheck size={20} />
          </span>
          <div>
            <h2 id="analyst-onboarding-title" className={styles.title}>
              Completa tus datos de analista
            </h2>
            <p className={styles.subtitle}>
              Registro único para <strong>{user.username}</strong> antes de responder solicitudes.
            </p>
          </div>
        </div>

        <div className={styles.notice} role="note">
          <Lock size={14} aria-hidden="true" />
          <span>
            Tus iniciales y tu estado de origen se usarán automáticamente al generar los oficios
            PDF y quedarán bloqueados. Si luego necesitas corregirlos, solicítalo a tu gestor.
          </span>
        </div>

        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)} noValidate>
          <div className={styles.field}>
            <label htmlFor="onboarding_full_name" className={styles.label}>
              Nombre y apellido *
            </label>
            <input
              id="onboarding_full_name"
              type="text"
              className={styles.input}
              value={fullName}
              onChange={(e) => handleFullNameChange(e.target.value)}
              placeholder="Ej. María Pérez"
              autoFocus
              disabled={saving}
              data-testid="onboarding-fullname-input"
            />
          </div>

          <div className={styles.twoCols}>
            <div className={styles.field}>
              <label htmlFor="onboarding_initials" className={styles.label}>
                Iniciales (2–4 letras) *
              </label>
              <input
                id="onboarding_initials"
                type="text"
                maxLength={4}
                className={`${styles.input} mono`}
                value={initials}
                onChange={(e) => handleInitialsChange(e.target.value)}
                placeholder="mp"
                disabled={saving}
                data-testid="onboarding-initials-input"
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="onboarding_entity" className={styles.label}>
                Estado / Gerencia de origen *
              </label>
              <select
                id="onboarding_entity"
                className={styles.select}
                value={entityCode}
                onChange={(e) => setEntityCode(e.target.value)}
                disabled={saving}
                data-testid="onboarding-entity-select"
              >
                {INE_STATES.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.code} — {st.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error ? (
            <div className={styles.errorBox} role="alert" data-testid="onboarding-error">
              {error}
            </div>
          ) : null}

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => void logout()}
              disabled={saving}
            >
              <LogOut size={14} />
              <span>Cerrar sesión</span>
            </button>
            <button
              type="submit"
              className={styles.btnPrimary}
              disabled={saving}
              data-testid="onboarding-submit-btn"
            >
              <Save size={15} />
              <span>{saving ? 'Guardando...' : 'Guardar y continuar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
