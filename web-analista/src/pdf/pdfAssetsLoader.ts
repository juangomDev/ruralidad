import { normalizeApiBaseUrl } from '@ruralidad/shared';
import { appEnv } from '../config/env';

export type PdfImageFormat = 'PNG' | 'JPEG';

export interface PdfImageAsset {
  data: Uint8Array | string;
  format: PdfImageFormat;
}

export interface OficioPdfAssets {
  logo: PdfImageAsset | null;
  watermark: PdfImageAsset | null;
  seal: PdfImageAsset | null;
  noRuralHeader?: PdfImageAsset | null;
}

export const DEFAULT_INE_SEAL_SHORT_CODE = 'Fatd2otG2D';
export const DEFAULT_INE_NO_RURAL_HEADER_SHORT_CODE = 'F5ediNWDmJ';

export interface OficioPdfAssetsLoaderConfig {
  apiBaseUrl: string;
  logoShortCode: string;
  watermarkShortCode: string;
  sealShortCode?: string;
  noRuralHeaderShortCode?: string;
  fetcher?: typeof fetch;
}

function detectImageFormat(bytes: Uint8Array, contentType: string): PdfImageFormat | 'OTHER' {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'JPEG';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'PNG';
  }
  const mime = contentType.toLowerCase();
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'JPEG';
  if (mime.includes('png')) return 'PNG';
  return 'OTHER';
}

async function transcodeToPngDataUrl(bytes: Uint8Array, contentType: string): Promise<string | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return null;
  }
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: contentType || 'application/octet-stream' });
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0);
      return canvas.toDataURL('image/png');
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

/**
 * Crea un cargador con caché en memoria y deduplicación `inFlight` para los activos institucionales
 * institucionales alojados en `monolith-backend` (`/i/:shortCode`).
 * Usa `cache: 'no-cache'` en la descarga inicial para respetar reemplazos Hot-Swap pese a `immutable`,
 * y nunca cachea fallos de red para permitir recuperación automática en el siguiente intento.
 */
export function createOficioPdfAssetsLoader(config: OficioPdfAssetsLoaderConfig) {
  const baseUrl = normalizeApiBaseUrl(config.apiBaseUrl);
  const doFetch = config.fetcher ?? ((input, init) => fetch(input, init));

  const cache = new Map<string, PdfImageAsset>();
  const inFlight = new Map<string, Promise<PdfImageAsset | null>>();

  const loadSingle = async (shortCode: string): Promise<PdfImageAsset | null> => {
    const code = shortCode.trim();
    if (!code) return null;

    const cached = cache.get(code);
    if (cached) return cached;

    const existing = inFlight.get(code);
    if (existing) return existing;

    const url = `${baseUrl}/i/${encodeURIComponent(code)}`;
    const task = (async (): Promise<PdfImageAsset | null> => {
      try {
        const res = await doFetch(url, {
          method: 'GET',
          cache: 'no-cache',
        });
        if (!res.ok) return null;

        const contentType = res.headers.get('content-type') || '';
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (bytes.byteLength === 0) return null;

        const detected = detectImageFormat(bytes, contentType);
        let asset: PdfImageAsset | null = null;
        if (detected === 'PNG' || detected === 'JPEG') {
          asset = { data: bytes, format: detected };
        } else {
          const pngDataUrl = await transcodeToPngDataUrl(bytes, contentType);
          if (pngDataUrl) {
            asset = { data: pngDataUrl, format: 'PNG' };
          }
        }

        if (asset) {
          cache.set(code, asset);
        }
        return asset;
      } catch {
        return null;
      } finally {
        inFlight.delete(code);
      }
    })();

    inFlight.set(code, task);
    return task;
  };

  return {
    async load(): Promise<OficioPdfAssets> {
      const [logo, watermark, seal, noRuralHeader] = await Promise.all([
        loadSingle(config.logoShortCode),
        loadSingle(config.watermarkShortCode),
        loadSingle(config.sealShortCode ?? DEFAULT_INE_SEAL_SHORT_CODE),
        loadSingle(config.noRuralHeaderShortCode ?? DEFAULT_INE_NO_RURAL_HEADER_SHORT_CODE),
      ]);
      return { logo, watermark, seal, noRuralHeader };
    },
  };
}

let defaultLoader: ReturnType<typeof createOficioPdfAssetsLoader> | null = null;

/** Descarga y cachea en sesión los activos institucionales desde `monolith-backend`. */
export function loadOficioPdfAssets(): Promise<OficioPdfAssets> {
  if (!defaultLoader) {
    defaultLoader = createOficioPdfAssetsLoader({
      apiBaseUrl: appEnv.apiBaseUrl,
      logoShortCode: appEnv.ineLogoShortCode,
      watermarkShortCode: appEnv.ineWatermarkShortCode,
      noRuralHeaderShortCode: appEnv.ineNoRuralHeaderShortCode,
    });
  }
  return defaultLoader.load();
}
