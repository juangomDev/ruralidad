import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BellOff,
  Building2,
  FilePlus2,
  Inbox,
  LogOut,
  Moon,
  Sun,
} from 'lucide-react';
import { parseAnalystProfile } from '@ruralidad/shared';
import { appEnv } from '../config/env';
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

const NAV_ITEMS = [
  { to: '/', label: 'Bandeja de Solicitudes', icon: Inbox, end: true },
  { to: '/nueva-solicitud', label: 'Nueva Solicitud', icon: FilePlus2, end: false },
] as const;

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
    <div className={styles.shell}>
      <header className={styles.instBanner}>
        <div className={styles.bannerInner}>
          <Link to="/" className={styles.bannerLogoLink} title="Ir a la Bandeja de Solicitudes">
            <img
              src={appEnv.bannerUrl}
              alt="Ministerio del Poder Popular de Planificación — Instituto Nacional de Estadística"
              className={styles.bannerImg}
            />
          </Link>
        </div>
      </header>

      <nav className={styles.navBar} aria-label="Navegación principal del panel de ruralidad">
        <div className={styles.navInner}>
          <div className={styles.tabsTrack}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `${styles.tabLink} ${isActive ? styles.tabLinkActive : ''}`
                  }
                >
                  <Icon size={15} strokeWidth={2.1} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>

          <div className={styles.controls}>
            {formId ? (
              <button
                type="button"
                className={styles.navAction}
                disabled={sub.toggle.isPending}
                onClick={() => sub.toggle.mutate(isSubscribed)}
                title={isSubscribed ? 'Desactivar alertas del formulario' : 'Suscribirme a nuevas solicitudes'}
              >
                {isSubscribed ? <Bell size={14} /> : <BellOff size={14} />}
                <span>{isSubscribed ? 'Alertas activas' : 'Activar alertas'}</span>
              </button>
            ) : null}

            {folderId && canManageGerencias ? (
              <button
                type="button"
                className={styles.navAction}
                onClick={() => setGerenciasOpen(true)}
                title="Configurar gerencias, firmantes y perfiles de analistas"
                data-testid="open-gerencias-btn"
              >
                <Building2 size={14} />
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
              className={styles.navAction}
              onClick={() => {
                void logout();
              }}
            >
              <LogOut size={14} />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </nav>

      <main className={styles.main}>{children}</main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span className={styles.footerSource}>
            Fuente: Instituto Nacional de Estadística (INE) · Registro de Ruralidad
          </span>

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
        </div>
      </footer>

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
