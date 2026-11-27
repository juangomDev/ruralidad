import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { InboxPage } from './features/inbox/InboxPage';

const LoginPage = lazy(() =>
  import('./features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const EntryDetailPage = lazy(() =>
  import('./features/detail/EntryDetailPage').then((m) => ({ default: m.EntryDetailPage }))
);

function PageFallback() {
  return (
    <div style={{ padding: 48, textAlign: 'center', color: 'var(--ledger-ink-tertiary)' }}>
      Cargando vista...
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth();
  if (checking) return <PageFallback />;
  if (!user) return <Navigate to="/login" replace />;
  return <AppShell>{children}</AppShell>;
}

export function AppRouter() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <InboxPage />
            </RequireAuth>
          }
        />
        <Route
          path="/solicitudes/:entryId"
          element={
            <RequireAuth>
              <EntryDetailPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
