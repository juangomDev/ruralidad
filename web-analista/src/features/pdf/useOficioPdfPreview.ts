import { useCallback, useEffect, useRef, useState } from 'react';
import { generateOficioPdfBlobLazy } from '../../pdf/oficioPdfClient';
import type { OficioPdfInput } from '../../pdf/pdfLayoutPrimitives';

export interface OficioPdfPreviewState {
  blob: Blob | null;
  previewUrl: string | null;
  generating: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Genera y gestiona de forma independiente la vista previa `Blob` + `ObjectURL` de un oficio PDF.
 * Al aislar cada documento (`RURAL` vs `NO_RURAL`), editar `Hombres / Mujeres` del Oficio No Rural
 * nunca regenera ni hace parpadear el `<iframe>` del Oficio Rural.
 */
export function useOficioPdfPreview(params: {
  enabled: boolean;
  input: OficioPdfInput | null;
}): OficioPdfPreviewState {
  const { enabled, input } = params;
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const activeUrlRef = useRef<string | null>(null);

  const clearPreview = useCallback(() => {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setBlob(null);
    setPreviewUrl(null);
  }, []);

  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!enabled || !input) {
      clearPreview();
      setGenerating(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setGenerating(true);
    setError(null);

    const timer = setTimeout(() => {
      void generateOficioPdfBlobLazy(input)
        .then((nextBlob) => {
          if (cancelled) return;
          const nextUrl = URL.createObjectURL(nextBlob);
          if (activeUrlRef.current) {
            URL.revokeObjectURL(activeUrlRef.current);
          }
          activeUrlRef.current = nextUrl;
          setBlob(nextBlob);
          setPreviewUrl(nextUrl);
          setGenerating(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setGenerating(false);
          setError(
            err instanceof Error ? err.message : 'No se pudo generar la vista previa del PDF.'
          );
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, input, retryTick, clearPreview]);

  const retry = useCallback(() => {
    setRetryTick((t) => t + 1);
  }, []);

  return { blob, previewUrl, generating, error, retry };
}
