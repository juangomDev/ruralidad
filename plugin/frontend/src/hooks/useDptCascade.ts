import { useCallback, useEffect, useMemo, useState } from 'react';
import { DptClient, type DptNode } from '@ruralidad/shared';

export interface UseDptCascadeOptions {
  apiBaseUrl: string;
  shortCode: string;
  rootId: string;
  fetcher?: typeof fetch;
}

export interface UseDptCascadeResult {
  states: DptNode[];
  municipalities: DptNode[];
  parishes: DptNode[];
  loadingStates: boolean;
  loadingMunicipalities: boolean;
  loadingParishes: boolean;
  statesError: string | null;
  reloadStates: () => void;
  selectStateByName: (stateName: string) => Promise<void>;
  selectMunicipalityByName: (municipalityName: string, stateName?: string) => Promise<void>;
  resetLocationChildren: () => void;
}

/**
 * Hook de carga en cascada DPT (Estados → Municipios → Parroquias)
 * respaldado por la caché en memoria de `DptClient`.
 */
export function useDptCascade(options: UseDptCascadeOptions): UseDptCascadeResult {
  const client = useMemo(
    () =>
      new DptClient({
        apiBaseUrl: options.apiBaseUrl,
        shortCode: options.shortCode,
        rootId: options.rootId,
        fetcher: options.fetcher,
      }),
    [options.apiBaseUrl, options.shortCode, options.rootId, options.fetcher]
  );

  const [states, setStates] = useState<DptNode[]>([]);
  const [municipalities, setMunicipalities] = useState<DptNode[]>([]);
  const [parishes, setParishes] = useState<DptNode[]>([]);
  const [loadingStates, setLoadingStates] = useState(true);
  const [loadingMunicipalities, setLoadingMunicipalities] = useState(false);
  const [loadingParishes, setLoadingParishes] = useState(false);
  const [statesError, setStatesError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingStates(true);
    setStatesError(null);

    client
      .getStates(controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          setStates(rows);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setStatesError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo de estados.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingStates(false);
        }
      });

    return () => controller.abort();
  }, [client, reloadTick]);

  const reloadStates = useCallback(() => {
    client.clearCache();
    setReloadTick((prev) => prev + 1);
  }, [client]);

  const resetLocationChildren = useCallback(() => {
    setMunicipalities([]);
    setParishes([]);
  }, []);

  const selectStateByName = useCallback(
    async (stateName: string) => {
      setParishes([]);
      const node = states.find((item) => item.name === stateName);
      if (!node) {
        setMunicipalities([]);
        return;
      }
      setLoadingMunicipalities(true);
      try {
        const children = await client.getChildren(node.id);
        setMunicipalities(children);
      } catch {
        setMunicipalities([]);
      } finally {
        setLoadingMunicipalities(false);
      }
    },
    [client, states]
  );

  const selectMunicipalityByName = useCallback(
    async (municipalityName: string, stateName?: string) => {
      let currentMunis = municipalities;
      if (stateName) {
        const stateNode = states.find((item) => item.name === stateName);
        if (stateNode) {
          try {
            currentMunis = await client.getChildren(stateNode.id);
            setMunicipalities(currentMunis);
          } catch {
            currentMunis = [];
          }
        }
      }
      const muniNode = currentMunis.find((item) => item.name === municipalityName);
      if (!muniNode) {
        setParishes([]);
        return;
      }
      setLoadingParishes(true);
      try {
        const children = await client.getChildren(muniNode.id);
        setParishes(children);
      } catch {
        setParishes([]);
      } finally {
        setLoadingParishes(false);
      }
    },
    [client, municipalities, states]
  );

  return {
    states,
    municipalities,
    parishes,
    loadingStates,
    loadingMunicipalities,
    loadingParishes,
    statesError,
    reloadStates,
    selectStateByName,
    selectMunicipalityByName,
    resetLocationChildren,
  };
}
