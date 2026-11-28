import { deriveAnalystInitials, normalizeAnalystInitials } from '@ruralidad/shared';

export const ANALYST_INITIALS_KEY = 'ruralidad_analyst_initials_v1';

let cachedMap: Record<string, string> | null = null;
let listenersAttached = false;

function ensureStorageListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('storage', (event) => {
    if (event.key === ANALYST_INITIALS_KEY || event.key === null) {
      cachedMap = null;
    }
  });
}

function readMap(): Record<string, string> {
  ensureStorageListeners();
  if (cachedMap !== null) return cachedMap;
  try {
    const raw = localStorage.getItem(ANALYST_INITIALS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      cachedMap = parsed as Record<string, string>;
      return cachedMap;
    }
  } catch {
    // Sin acceso a localStorage
  }
  cachedMap = {};
  return cachedMap;
}

function writeMap(next: Record<string, string>): void {
  ensureStorageListeners();
  cachedMap = next;
  try {
    localStorage.setItem(ANALYST_INITIALS_KEY, JSON.stringify(next));
  } catch {
    // Sin acceso a localStorage
  }
}

/** Obtiene las iniciales en minúsculas recordadas para el colaborador autenticado (o sugiere desde `username`). */
export function getAnalystInitialsForUser(username: string | null | undefined): string {
  const key = (username || '').trim().toLowerCase();
  if (key) {
    const stored = readMap()[key];
    if (stored) {
      const normalized = normalizeAnalystInitials(stored);
      if (normalized) return normalized;
    }
  }
  return deriveAnalystInitials(username);
}

/** Persiste las iniciales en minúsculas para el colaborador autenticado. */
export function saveAnalystInitialsForUser(
  username: string | null | undefined,
  rawInitials: string
): string {
  const normalized = normalizeAnalystInitials(rawInitials);
  const key = (username || '').trim().toLowerCase();
  if (key && normalized) {
    const current = { ...readMap(), [key]: normalized };
    writeMap(current);
  }
  return normalized;
}
