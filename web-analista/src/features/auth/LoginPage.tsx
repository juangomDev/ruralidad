import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { Eye, EyeOff, LogIn, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { ApiError } from '../../services/apiClient';
import {
  getRememberMePreference,
  getRememberedUsername,
  setRememberMePreference,
} from '../../services/sessionKeepAliveStorage';
import styles from './LoginPage.module.css';

export function LoginPage() {
  const { user, login } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [username, setUsername] = useState(() => getRememberedUsername());
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(() => getRememberMePreference());
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Ingrese su usuario y contraseña.');
      return;
    }

    setSubmitting(true);
    setRememberMePreference(rememberMe);
    try {
      await login(username, password, rememberMe);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 429) {
        setError('Demasiados intentos de inicio de sesión. Espere un minuto e intente nuevamente.');
      } else {
        setError(err instanceof Error ? err.message : 'Credenciales inválidas.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page} data-testid="login-page">
      <div className={styles.topBar}>
        <button
          type="button"
          className={styles.themeBtn}
          onClick={toggleTheme}
          aria-label={resolvedTheme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          data-testid="login-theme-toggle"
        >
          {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          <span>{resolvedTheme === 'dark' ? 'Modo claro' : 'Modo oscuro'}</span>
        </button>
      </div>

      <main className={styles.center}>
        <section className={styles.card} aria-labelledby="login-heading">
          <div className={styles.brandRow}>
            <span className={styles.mark} aria-hidden="true">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h1 id="login-heading" className={styles.title}>
                Panel de Ruralidad
              </h1>
              <p className={styles.subtitle}>Acceso exclusivo para analistas INE</p>
            </div>
          </div>

          <form className={styles.form} onSubmit={(e) => void handleSubmit(e)} noValidate>
            <div className={styles.field}>
              <label htmlFor="login_user" className={styles.label}>
                Usuario
              </label>
              <input
                id="login_user"
                name="username"
                type="text"
                className={styles.input}
                autoComplete="username"
                autoFocus
                disabled={submitting}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Ej. Arold"
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="login_pass" className={styles.label}>
                Contraseña
              </label>
              <div className={styles.passwordWrap}>
                <input
                  id="login_pass"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  className={`${styles.input} ${styles.passwordInput}`}
                  autoComplete="current-password"
                  disabled={submitting}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  className={styles.passToggle}
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={submitting}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  data-testid="toggle-password-btn"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <label className={styles.rememberRow} data-testid="remember-me-row">
              <input
                type="checkbox"
                name="rememberMe"
                className={styles.rememberCheckbox}
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                disabled={submitting}
                data-testid="remember-me-checkbox"
              />
              <span className={styles.rememberTitle}>Recuérdame</span>
            </label>

            {error ? (
              <div className={styles.errorBox} role="alert" data-testid="login-error">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              className={styles.submitBtn}
              disabled={submitting}
              data-testid="login-submit-btn"
            >
              <LogIn size={16} aria-hidden="true" />
              <span>{submitting ? 'Verificando credenciales...' : 'Iniciar sesión'}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
