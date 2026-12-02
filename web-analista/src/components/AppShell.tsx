import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, Building2, FileSpreadsheet, LogOut, Moon, Sun } from 'lucide-react';
import { parseAnalystProfile } from '@ruralidad/shared';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { AnalystOnboardingModal } from '../features/analistas/AnalystOnboardingModal';
import { GerenciasConfigModal } from '../features/pdf/GerenciasConfigModal';
import {
  useFormSubscription,
  useRuralidadForm,
} from '../queries/useRuralidadQueries';
import { connectLiveNotifications } from '../services/notificationsStream';
import styles from './AppShell.module.css';

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const qc = useQueryClient();
  const [sseState, setSseState] = useState<'connecting' | 'live' | 'offline'>('offline');
  const [gerenciasOpen, setGerenciasOpen] = useState(false);

  const formQuery = useRuralidadForm(Boolean(user));
  const formId = formQuery.data?.id;
  const folderId = formQuery.data?.folderId;
  const sub = useFormSubscription(formId);

  const canManageGerencias = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const isCollaborator = user?.role === 'COLLABORATOR';
  const needsAnalystOnboarding = Boolean(isCollaborator && !parseAnalystProfile(user?.profile));

  useEffect(() => {
    if (!user) return;
    return connectLiveNotifications({
      onStatusChange: setSseState,
      onNotification: (payload) => {
        if (payload.type !== 'FORM_ENTRY_NEW' && payload.type !== 'FORM_ENTRY_RESOLVED') {
          return;
        }
        if (payload.formId && formId && payload.formId !== formId) {
          return;
        }
        void qc.invalidateQueries({ queryKey: ['ruralidad', 'entries'] });
        void qc.invalidateQueries({ queryKey: ['ruralidad', 'search'] });
        if (payload.resourceId) {
          void qc.invalidateQueries({ queryKey: ['ruralidad', 'entry', payload.resourceId] });
        }
        pushToast(
          payload.type === 'FORM_ENTRY_NEW'
            ? 'Nueva solicitud de ruralidad recibida.'
            : 'Una solicitud de ruralidad fue actualizada.',
          'info'
        );
      },
    });
  }, [user, formId, qc, pushToast]);

  const isSubscribed = Boolean(sub.query.data?.subscribed);

  return (
    <div>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              <FileSpreadsheet size={18} />
            </span>
            <div>
              <div className={styles.brandTitle}>Registro de Ruralidad</div>
              <div className={styles.brandSub}>Panel de Analistas · INE</div>
            </div>
          </Link>

          <div className={styles.controls}>
            <span className={styles.ssePill} title="Estado de alertas en tiempo real (SSE)">
              <span
                className={`${styles.sseDot} ${
                  sseState === 'live'
                    ? styles.sseDotLive
                    : sseState === 'connecting'
                      ? styles.sseDotConnecting
                      : ''
                }`}
              />
              <span>
                {sseState === 'live' ? 'En vivo' : sseState === 'connecting' ? 'Conectando...' : 'Sin conexión'}
              </span>
            </span>

            {formId ? (
              <button
                type="button"
                className={styles.iconAction}
                disabled={sub.toggle.isPending}
                onClick={() => sub.toggle.mutate(isSubscribed)}
                title={isSubscribed ? 'Desactivar alertas del formulario' : 'Suscribirme a nuevas solicitudes'}
              >
                {isSubscribed ? <Bell size={15} /> : <BellOff size={15} />}
                <span>{isSubscribed ? 'Alertas activas' : 'Activar alertas'}</span>
              </button>
            ) : null}

            {folderId && canManageGerencias ? (
              <button
                type="button"
                className={styles.iconAction}
                onClick={() => setGerenciasOpen(true)}
                title="Configurar gerencias, firmantes y perfiles de analistas"
                data-testid="open-gerencias-btn"
              >
                <Building2 size={15} />
                <span>Gerencias</span>
              </button>
            ) : null}

            {user ? (
              <div className={styles.userChip}>
                <strong>{user.username}</strong>
                <span className={styles.userRole}>{user.role}</span>
              </div>
            ) : null}

            <button
              type="button"
              className={styles.themeToggle}
              onClick={toggleTheme}
              aria-label={
                resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
              }
              title={resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              data-testid="shell-theme-toggle"
            >
              {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              className={styles.iconAction}
              onClick={() => {
                void logout();
              }}
            >
              <LogOut size={15} />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className={styles.main}>{children}</main>

      {gerenciasOpen && canManageGerencias ? (
        <GerenciasConfigModal
          open={gerenciasOpen}
          folderId={folderId}
          onClose={() => setGerenciasOpen(false)}
        />
      ) : null}

      {needsAnalystOnboarding ? (
        <AnalystOnboardingModal open={needsAnalystOnboarding} />
      ) : null}
    </div>
  );
}
