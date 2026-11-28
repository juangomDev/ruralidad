import {
  buildArchivoReferenceCode,
  buildOficioPdfFilename,
  type ResolvedGerenciaOficio,
  type RuralidadFormEntry,
} from '@ruralidad/shared';
import type { OficioPdfInput } from './buildOficioPdf';

/** Construye la entrada tipada del motor PDF combinando la solicitud sellada con la gerencia vigente. */
export function buildOficioPdfInput(params: {
  entry: RuralidadFormEntry;
  gerencia: ResolvedGerenciaOficio;
  analistaIniciales: string;
  emissionDate?: Date;
}): OficioPdfInput {
  const { entry, gerencia, analistaIniciales, emissionDate = new Date() } = params;
  const periodos = entry.mergedPayload?.periodos ?? entry.entryPayload?.periodos ?? [];
  const numeroOficio = entry.resolutionPayload?.numero_oficio || '01-0000001';

  return {
    numeroOficio,
    ciudad: gerencia.ciudad,
    fechaEmision: emissionDate,
    fechaSolicitud: entry.createdAt,
    solicitanteNombre: entry.entryPayload?.nombres_apellidos || '',
    solicitanteCedula: entry.entryPayload?.cedula || '',
    firmanteNombre: gerencia.firmanteNombre,
    firmanteCargo: gerencia.firmanteCargo,
    codigoReferencia: buildArchivoReferenceCode(
      gerencia.firmanteIniciales,
      analistaIniciales,
      emissionDate
    ),
    piePagina: gerencia.piePagina,
    periodos,
  };
}

/**
 * Genera el `Blob` del Oficio PDF cargando `jspdf` y los assets INE en un chunk diferido
 * (`import()` dinámico) para no aumentar el bundle inicial de `web-analista`.
 */
export async function generateOficioPdfBlobLazy(input: OficioPdfInput): Promise<Blob> {
  const { buildOficioPdfBlob } = await import('./buildOficioPdf');
  return buildOficioPdfBlob(input);
}

/** Genera y dispara la descarga del archivo `Oficio_<num>_CI<cedula>.pdf` en el navegador. */
export async function downloadOficioPdfLazy(input: OficioPdfInput): Promise<string> {
  const blob = await generateOficioPdfBlobLazy(input);
  const filename = buildOficioPdfFilename(input.numeroOficio, input.solicitanteCedula);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
