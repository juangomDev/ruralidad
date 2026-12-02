import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DptClient,
  type FormEntryStatus,
  type GerenciaOficioRecord,
  type ResolutionStatus,
  type RuralidadResolutionPayload,
} from '@ruralidad/shared';
import { appEnv } from '../config/env';
import { authService } from '../services/authService';
import { gerenciasService } from '../services/gerenciasService';
import { ruralidadApi } from '../services/ruralidadApi';

const dptClient = new DptClient({
  apiBaseUrl: appEnv.apiBaseUrl,
  shortCode: appEnv.dptShortCode,
  rootId: appEnv.dptRootId,
});

export const ruralidadKeys = {
  form: (slug: string) => ['ruralidad', 'form', slug] as const,
  entries: (formId: string, status: string, month: string, page: number) =>
    ['ruralidad', 'entries', formId, status, month, page] as const,
  openSearch: (shortCode: string, search: string, status: string, month: string) =>
    ['ruralidad', 'search', shortCode, search, status, month] as const,
  entry: (entryId: string) => ['ruralidad', 'entry', entryId] as const,
  oficios: (shortCode: string) => ['ruralidad', 'oficios', shortCode] as const,
  dptStates: () => ['ruralidad', 'dpt-states'] as const,
  subscription: (formId: string) => ['ruralidad', 'subscription', formId] as const,
  gerencias: (folderId: string) => ['ruralidad', 'gerencias', folderId] as const,
  collaborators: () => ['ruralidad', 'collaborators'] as const,
};

export function useRuralidadForm(enabled: boolean) {
  return useQuery({
    queryKey: ruralidadKeys.form(appEnv.formSlug),
    queryFn: () => ruralidadApi.getFormBySlug(appEnv.formSlug),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useEntriesInbox(params: {
  formId?: string;
  status: FormEntryStatus | 'ALL';
  month: string;
  page: number;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: ruralidadKeys.entries(params.formId || '', params.status, params.month, params.page),
    queryFn: () =>
      ruralidadApi.listEntries(params.formId!, {
        status: params.status,
        month: params.month || undefined,
        page: params.page,
        limit: 25,
      }),
    enabled: params.enabled && Boolean(params.formId),
  });
}

export function useGlobalCedulaSearch(params: {
  linkedTableShortCode?: string;
  search: string;
  status: FormEntryStatus | 'ALL';
  month: string;
}) {
  const cleanSearch = params.search.trim();
  return useQuery({
    queryKey: ruralidadKeys.openSearch(
      params.linkedTableShortCode || '',
      cleanSearch,
      params.status,
      params.month
    ),
    queryFn: () =>
      ruralidadApi.searchEntriesInOpenTable(params.linkedTableShortCode!, {
        search: cleanSearch,
        status: params.status,
        month: params.month || undefined,
      }),
    enabled: Boolean(params.linkedTableShortCode) && cleanSearch.length >= 2,
  });
}

export function useEntryDetail(entryId?: string) {
  return useQuery({
    queryKey: ruralidadKeys.entry(entryId || ''),
    queryFn: () => ruralidadApi.getEntry(entryId!),
    enabled: Boolean(entryId),
  });
}

export function useDptStates() {
  return useQuery({
    queryKey: ruralidadKeys.dptStates(),
    queryFn: () => dptClient.getStates(),
    staleTime: 30 * 60_000,
  });
}

export function useResolveEntryMutation(entryId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { status: ResolutionStatus; resolutionPayload: RuralidadResolutionPayload }) =>
      ruralidadApi.resolveEntry(entryId, input),
    onSuccess: (updated) => {
      qc.setQueryData(ruralidadKeys.entry(entryId), updated);
      void qc.invalidateQueries({ queryKey: ['ruralidad', 'entries'] });
      void qc.invalidateQueries({ queryKey: ['ruralidad', 'search'] });
      void qc.invalidateQueries({ queryKey: ['ruralidad', 'oficios'] });
    },
  });
}

export function useFormSubscription(formId?: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ruralidadKeys.subscription(formId || ''),
    queryFn: () => ruralidadApi.getSubscription(formId!),
    enabled: Boolean(formId),
  });

  const toggle = useMutation({
    mutationFn: async (currentlySubscribed: boolean) => {
      if (!formId) return;
      if (currentlySubscribed) {
        await ruralidadApi.unsubscribe(formId);
      } else {
        await ruralidadApi.subscribe(formId);
      }
    },
    onSuccess: () => {
      if (formId) {
        void qc.invalidateQueries({ queryKey: ruralidadKeys.subscription(formId) });
      }
    },
  });

  return { query, toggle };
}

export function useGerenciasCatalog(folderId?: string | null) {
  return useQuery({
    queryKey: ruralidadKeys.gerencias(folderId || ''),
    queryFn: () => gerenciasService.loadCatalog(folderId!),
    enabled: Boolean(folderId),
    staleTime: 2 * 60_000,
  });
}

export function useSaveGerenciasMutation(folderId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { tableId: string | null; records: readonly GerenciaOficioRecord[] }) =>
      gerenciasService.saveCatalog({
        folderId: folderId!,
        tableId: params.tableId,
        records: params.records,
      }),
    onSuccess: (updated) => {
      if (folderId) {
        qc.setQueryData(ruralidadKeys.gerencias(folderId), updated);
      }
    },
  });
}

export function useCollaboratorsQuery(enabled = true) {
  return useQuery({
    queryKey: ruralidadKeys.collaborators(),
    queryFn: () => authService.listCollaborators(),
    enabled,
    staleTime: 60_000,
  });
}

export function useUpdateCollaboratorProfileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { userId: string; profile: Record<string, unknown> | null }) =>
      authService.updateUserProfile(params.userId, params.profile),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ruralidadKeys.collaborators() });
    },
  });
}
