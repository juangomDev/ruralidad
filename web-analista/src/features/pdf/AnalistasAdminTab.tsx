import { useState } from 'react';
import { Save, Users } from 'lucide-react';
import {
  DEFAULT_SEDE_CENTRAL_CODE,
  INE_STATES,
  normalizeAnalystInitials,
  parseAnalystProfile,
} from '@ruralidad/shared';
import { useToast } from '../../context/ToastContext';
import {
  useCollaboratorsQuery,
  useUpdateCollaboratorProfileMutation,
} from '../../queries/useRuralidadQueries';
import type { AuthUser } from '../../services/authService';

export interface AnalistasAdminTabProps {
  folderId?: string | null;
}

interface AnalystDraft {
  fullName: string;
  initials: string;
  entityCode: string;
  registeredAt: string;
}

function buildInitialDraft(user: AuthUser): AnalystDraft {
  const parsed = parseAnalystProfile(user.profile);
  return {
    fullName: parsed?.fullName || user.username,
    initials: parsed?.initials || '',
    entityCode: parsed?.entityCode || DEFAULT_SEDE_CENTRAL_CODE,
    registeredAt: parsed?.registeredAt || new Date().toISOString(),
  };
}

/**
 * Pestaña administrativa dentro de `GerenciasConfigModal` (solo `ADMIN`/`MANAGER`)
 * para visualizar y corregir el perfil guardado (`User.profile`) de cualquier colaborador.
 */
export function AnalistasAdminTab(_props: AnalistasAdminTabProps) {
  const { pushToast } = useToast();
  const collaboratorsQuery = useCollaboratorsQuery(true);
  const saveMutation = useUpdateCollaboratorProfileMutation();
  const [drafts, setDrafts] = useState<Record<string, AnalystDraft>>({});

  const collaborators = collaboratorsQuery.data ?? [];

  if (collaboratorsQuery.isLoading) {
    return (
      <div style={{ padding: 24, color: 'var(--ledger-ink-tertiary)', fontSize: 13 }}>
        Cargando analistas registrados...
      </div>
    );
  }

  if (collaborators.length === 0) {
    return (
      <div
        style={{
          padding: 32,
          textAlign: 'center',
          color: 'var(--ledger-ink-tertiary)',
          fontSize: 13,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}
        data-testid="analistas-empty-state"
      >
        <Users size={22} />
        <p style={{ margin: 0, fontWeight: 600, color: 'var(--ledger-ink-secondary)' }}>
          Aún no hay colaboradores registrados
        </p>
        <p style={{ margin: 0 }}>
          Cada colaborador completará sus datos (nombre, iniciales y estado de origen) al ingresar
          por primera vez.
        </p>
      </div>
    );
  }

  const getDraft = (u: AuthUser): AnalystDraft => drafts[u.id] ?? buildInitialDraft(u);

  const updateDraft = (u: AuthUser, patch: Partial<AnalystDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [u.id]: { ...getDraft(u), ...patch },
    }));
  };

  const handleSave = async (u: AuthUser) => {
    const draft = getDraft(u);
    const cleanInit = normalizeAnalystInitials(draft.initials);
    if (cleanInit.length < 2 || cleanInit.length > 4) {
      pushToast('Las iniciales deben tener entre 2 y 4 letras minúsculas.', 'error');
      return;
    }
    try {
      await saveMutation.mutateAsync({
        userId: u.id,
        profile: {
          fullName: draft.fullName.trim() || u.username,
          initials: cleanInit,
          entityCode: draft.entityCode,
          registeredAt: draft.registeredAt || new Date().toISOString(),
        },
      });
      pushToast(`Perfil de ${u.username} actualizado.`, 'success');
    } catch (err: unknown) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudo actualizar el perfil del analista.',
        'error'
      );
    }
  };

  return (
    <div style={{ padding: 18, overflowY: 'auto', flex: 1 }} data-testid="analistas-admin-tab">
      <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--ledger-ink-tertiary)' }}>
        Corrige nombre, iniciales o estado de origen de colaboradores registrados. Los colaboradores
        no pueden editar estos valores una vez guardados.
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--ledger-border)' }}>
            <th style={{ padding: '8px 6px' }}>Usuario</th>
            <th style={{ padding: '8px 6px' }}>Nombre completo</th>
            <th style={{ padding: '8px 6px', width: 90 }}>Iniciales</th>
            <th style={{ padding: '8px 6px', width: 210 }}>Estado / Gerencia</th>
            <th style={{ padding: '8px 6px', width: 110, textAlign: 'right' }}>Acción</th>
          </tr>
        </thead>
        <tbody>
          {collaborators.map((u) => {
            const draft = getDraft(u);
            return (
              <tr key={u.id} style={{ borderBottom: '1px solid var(--ledger-border-soft)' }}>
                <td className="mono" style={{ padding: '8px 6px', fontWeight: 600 }}>
                  {u.username}
                </td>
                <td style={{ padding: '8px 6px' }}>
                  <input
                    type="text"
                    aria-label={`Nombre completo de ${u.username}`}
                    value={draft.fullName}
                    onChange={(e) => updateDraft(u, { fullName: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: 4,
                      border: '1px solid var(--ledger-border)',
                      background: 'var(--ledger-paper)',
                      color: 'var(--ledger-ink)',
                    }}
                  />
                </td>
                <td style={{ padding: '8px 6px' }}>
                  <input
                    type="text"
                    maxLength={4}
                    aria-label={`Iniciales de ${u.username}`}
                    className="mono"
                    value={draft.initials}
                    onChange={(e) =>
                      updateDraft(u, { initials: normalizeAnalystInitials(e.target.value) })
                    }
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: 4,
                      border: '1px solid var(--ledger-border)',
                      background: 'var(--ledger-paper)',
                      color: 'var(--ledger-ink)',
                    }}
                  />
                </td>
                <td style={{ padding: '8px 6px' }}>
                  <select
                    aria-label={`Estado de origen de ${u.username}`}
                    value={draft.entityCode}
                    onChange={(e) => updateDraft(u, { entityCode: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '5px 8px',
                      borderRadius: 4,
                      border: '1px solid var(--ledger-border)',
                      background: 'var(--ledger-paper)',
                      color: 'var(--ledger-ink)',
                    }}
                  >
                    {INE_STATES.map((st) => (
                      <option key={st.code} value={st.code}>
                        {st.code} — {st.name}
                      </option>
                    ))}
                  </select>
                </td>
                <td style={{ padding: '8px 6px', textAlign: 'right' }}>
                  <button
                    type="button"
                    disabled={saveMutation.isPending}
                    onClick={() => void handleSave(u)}
                    data-testid={`save-analista-btn-${u.username}`}
                    style={{
                      appearance: 'none',
                      border: '1px solid var(--ledger-border)',
                      background: 'var(--ledger-paper)',
                      color: 'var(--ledger-ink)',
                      borderRadius: 4,
                      padding: '5px 10px',
                      fontSize: 12,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      cursor: 'pointer',
                    }}
                  >
                    <Save size={13} />
                    <span>Guardar</span>
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
