import {
  normalizeApiBaseUrl,
  type ProblemDetails,
  type RuralidadEntryPayload,
  type SubmitEntryResponse,
} from '@ruralidad/shared';

export class SubmissionError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'SubmissionError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Envía la solicitud completa en 1 sola petición pública a monolith-backend
 * (`POST /api/v1/public/forms/:slug/entries`).
 */
export async function submitRuralidadRequest(options: {
  apiBaseUrl: string;
  formSlug: string;
  payload: RuralidadEntryPayload;
  fetcher?: typeof fetch;
}): Promise<SubmitEntryResponse> {
  const baseUrl = normalizeApiBaseUrl(options.apiBaseUrl);
  const url = `${baseUrl}/api/v1/public/forms/${encodeURIComponent(options.formSlug.trim())}/entries`;
  const doFetch = options.fetcher ?? fetch;

  let response: Response;
  try {
    response = await doFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(options.payload),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SubmissionError(
      'No se pudo establecer conexión con el servidor. Verifique su conexión e intente nuevamente.',
      0,
      'NETWORK_ERROR'
    );
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const problem = (parsed && typeof parsed === 'object' ? parsed : {}) as ProblemDetails;
    if (response.status === 429) {
      throw new SubmissionError(
        'Se ha alcanzado temporalmente el límite de envíos. Espere un minuto e intente nuevamente.',
        429,
        problem.code || 'RATE_LIMIT_EXCEEDED'
      );
    }
    const detail =
      problem.detail ||
      problem.message ||
      problem.title ||
      `No se pudo registrar la solicitud (error HTTP ${response.status}).`;
    throw new SubmissionError(detail, response.status, problem.code);
  }

  return parsed as SubmitEntryResponse;
}
