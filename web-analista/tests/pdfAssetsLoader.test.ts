import { describe, expect, it, vi } from 'vitest';
import { createOficioPdfAssetsLoader } from '../src/pdf/pdfAssetsLoader';

// 1x1 PNG válido (67 bytes)
const TINY_PNG_BYTES = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  ),
  (c) => c.charCodeAt(0)
);

// 1x1 JPEG válido (JFIF)
const TINY_JPEG_BYTES = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='
  ),
  (c) => c.charCodeAt(0)
);

function binaryResponse(bytes: Uint8Array, contentType: string, status = 200): Response {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Response(copy.buffer, {
    status,
    headers: { 'Content-Type': contentType },
  });
}

describe('web-analista/pdfAssetsLoader (imágenes remotas /i/:shortCode)', () => {
  it('descarga logo JPEG y marca de agua PNG con cache no-cache y detecta su formato real', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/i/EvhfbFeTqd')) {
        return binaryResponse(TINY_JPEG_BYTES, 'image/jpeg');
      }
      if (url.endsWith('/i/CvLpgTgBVE')) {
        return binaryResponse(TINY_PNG_BYTES, 'image/png');
      }
      if (url.endsWith('/i/Fatd2otG2D')) {
        return binaryResponse(TINY_PNG_BYTES, 'image/png');
      }
      if (url.endsWith('/i/F5ediNWDmJ')) {
        return binaryResponse(TINY_PNG_BYTES, 'image/png');
      }
      return new Response('Not found', { status: 404 });
    });

    const loader = createOficioPdfAssetsLoader({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      logoShortCode: 'EvhfbFeTqd',
      watermarkShortCode: 'CvLpgTgBVE',
      fetcher: fetcher as unknown as typeof fetch,
    });

    const assets = await loader.load();

    expect(assets.logo).toEqual({
      format: 'JPEG',
      data: expect.any(Uint8Array),
    });
    expect(assets.watermark).toEqual({
      format: 'PNG',
      data: expect.any(Uint8Array),
    });
    expect(assets.seal).toEqual({
      format: 'PNG',
      data: expect.any(Uint8Array),
    });
    expect(assets.noRuralHeader).toEqual({
      format: 'PNG',
      data: expect.any(Uint8Array),
    });
    expect(fetcher).toHaveBeenCalledWith(
      'http://divulgacion.ine.gob.ve/api/v1/i/EvhfbFeTqd',
      expect.objectContaining({ method: 'GET', cache: 'no-cache' })
    );
    expect(fetcher).toHaveBeenCalledWith(
      'http://divulgacion.ine.gob.ve/api/v1/i/CvLpgTgBVE',
      expect.objectContaining({ method: 'GET', cache: 'no-cache' })
    );
    expect(fetcher).toHaveBeenCalledWith(
      'http://divulgacion.ine.gob.ve/api/v1/i/Fatd2otG2D',
      expect.objectContaining({ method: 'GET', cache: 'no-cache' })
    );
  });

  it('deduplica descargas concurrentes inFlight y cachea en memoria los activos exitosos', async () => {
    let releaseLogo!: (res: Response) => void;
    const logoGate = new Promise<Response>((res) => {
      releaseLogo = res;
    });

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/i/EvhfbFeTqd')) return logoGate;
      return binaryResponse(TINY_PNG_BYTES, 'image/png');
    });

    const loader = createOficioPdfAssetsLoader({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      logoShortCode: 'EvhfbFeTqd',
      watermarkShortCode: 'CvLpgTgBVE',
      fetcher: fetcher as unknown as typeof fetch,
    });

    const p1 = loader.load();
    const p2 = loader.load();
    releaseLogo(binaryResponse(TINY_JPEG_BYTES, 'image/jpeg'));

    const [a1, a2] = await Promise.all([p1, p2]);
    expect(a1.logo?.format).toBe('JPEG');
    expect(a2.watermark?.format).toBe('PNG');
    expect(fetcher).toHaveBeenCalledTimes(4);

    // Tercera llamada lee desde caché sin red
    const a3 = await loader.load();
    expect(a3.logo).toBe(a1.logo);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('no cachea fallos de red y reintenta únicamente el activo que falló en la siguiente generación', async () => {
    let logoAttempts = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith('/i/EvhfbFeTqd')) {
        logoAttempts += 1;
        if (logoAttempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return binaryResponse(TINY_JPEG_BYTES, 'image/jpeg');
      }
      return binaryResponse(TINY_PNG_BYTES, 'image/png');
    });

    const loader = createOficioPdfAssetsLoader({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      logoShortCode: 'EvhfbFeTqd',
      watermarkShortCode: 'CvLpgTgBVE',
      fetcher: fetcher as unknown as typeof fetch,
    });

    const first = await loader.load();
    expect(first.logo).toBeNull();
    expect(first.watermark?.format).toBe('PNG');
    expect(fetcher).toHaveBeenCalledTimes(4);

    // Reintento: marca de agua ya está cacheada; solo vuelve a pedir el logo
    const second = await loader.load();
    expect(second.logo?.format).toBe('JPEG');
    expect(second.watermark?.format).toBe('PNG');
    expect(fetcher).toHaveBeenCalledTimes(5);
  });
});
