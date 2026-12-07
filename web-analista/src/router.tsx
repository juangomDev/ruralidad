import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { InboxPage } from './features/inbox/InboxPage';

const LoginPage = lazy(() =>
  import('./features/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const EntryDetailPage = lazy(() =>
  import('./features/detail/EntryDetailPage').then((m) => ({ default: m.EntryDetailPage }))
);
const NewEntryPage = lazy(() =>
  import('./features/new-entry/NewEntryPage').then((m) => ({ default: m.NewEntryPage }))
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
  const location = useLocation();
  if (checking) return <PageFallback />;
  if (!user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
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
          path="/nueva-solicitud"
          element={
            <RequireAuth>
              <NewEntryPage />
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
