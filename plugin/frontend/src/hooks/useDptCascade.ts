import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const muniReqSeqRef = useRef(0);
  const parishReqSeqRef = useRef(0);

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
    muniReqSeqRef.current += 1;
    parishReqSeqRef.current += 1;
    setMunicipalities([]);
    setParishes([]);
    setLoadingMunicipalities(false);
    setLoadingParishes(false);
  }, []);

  const selectStateByName = useCallback(
    async (stateName: string) => {
      const reqId = ++muniReqSeqRef.current;
      parishReqSeqRef.current += 1;
      setParishes([]);
      setLoadingParishes(false);
      const node = states.find((item) => item.name === stateName);
      if (!node) {
        setMunicipalities([]);
        setLoadingMunicipalities(false);
        return;
      }
      setLoadingMunicipalities(true);
      try {
        const children = await client.getChildren(node.id);
        if (muniReqSeqRef.current !== reqId) return;
        setMunicipalities(children);
      } catch {
        if (muniReqSeqRef.current !== reqId) return;
        setMunicipalities([]);
      } finally {
        if (muniReqSeqRef.current === reqId) {
          setLoadingMunicipalities(false);
        }
      }
    },
    [client, states]
  );

  const selectMunicipalityByName = useCallback(
    async (municipalityName: string, stateName?: string) => {
      const reqId = ++parishReqSeqRef.current;
      let currentMunis = municipalities;
      if (stateName) {
        const stateNode = states.find((item) => item.name === stateName);
        if (stateNode) {
          try {
            currentMunis = await client.getChildren(stateNode.id);
            if (parishReqSeqRef.current !== reqId) return;
            setMunicipalities(currentMunis);
          } catch {
            if (parishReqSeqRef.current !== reqId) return;
            currentMunis = [];
          }
        }
      }
      const muniNode = currentMunis.find((item) => item.name === municipalityName);
      if (!muniNode) {
        setParishes([]);
        setLoadingParishes(false);
        return;
      }
      setLoadingParishes(true);
      try {
        const children = await client.getChildren(muniNode.id);
        if (parishReqSeqRef.current !== reqId) return;
        setParishes(children);
      } catch {
        if (parishReqSeqRef.current !== reqId) return;
        setParishes([]);
      } finally {
        if (parishReqSeqRef.current === reqId) {
          setLoadingParishes(false);
        }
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
