import {
  buildArchivoReferenceCode,
  buildOficioPdfFilename,
  classifyEntryOficios,
  getPeriodosForOficioType,
  type OficioDocumentType,
  type ResolvedGerenciaOficio,
  type RuralidadFormEntry,
} from '@ruralidad/shared';
import { getOficioTemplate, OficioTemplateNotImplementedError } from './oficioTemplates';
import { loadOficioPdfAssets } from './pdfAssetsLoader';
import type { OficioPdfInput } from './pdfLayoutPrimitives';

/**
 * Construye la entrada tipada del motor PDF combinando la solicitud sellada con la gerencia vigente
 * y filtrando los períodos que corresponden al tipo de oficio (`RURAL` o `NO_RURAL`).
 */
export function buildOficioPdfInput(params: {
  entry: RuralidadFormEntry;
  gerencia: ResolvedGerenciaOficio;
  analistaIniciales: string;
  analistaResponsable?: string;
  docType?: OficioDocumentType;
  emissionDate?: Date;
}): OficioPdfInput {
  const {
    entry,
    gerencia,
    analistaIniciales,
    analistaResponsable,
    docType,
    emissionDate = new Date(),
  } = params;
  const allPeriodos = entry.mergedPayload?.periodos ?? entry.entryPayload?.periodos ?? [];
  const resolvedDocType = docType ?? classifyEntryOficios(allPeriodos).defaultType;
  const periodos = getPeriodosForOficioType(allPeriodos, resolvedDocType);
  const numeroOficio = entry.resolutionPayload?.numero_oficio || '01-0000001';

  return {
    docType: resolvedDocType,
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
    analistaResponsable: analistaResponsable?.trim() || entry.resolvedBy?.username || '',
    piePagina: gerencia.piePagina,
    periodos,
  };
}

/**
 * Genera el `Blob` del Oficio PDF cargando únicamente la plantilla solicitada en un chunk diferido
 * y descargando/cacheando las imágenes institucionales desde `monolith-backend` (`/i/:shortCode`).
 */
export async function generateOficioPdfBlobLazy(input: OficioPdfInput): Promise<Blob> {
  const docType: OficioDocumentType = input.docType ?? 'RURAL';
  const template = getOficioTemplate(docType);
  if (!template.implemented) {
    throw new OficioTemplateNotImplementedError(docType);
  }

  const [buildBlob, assets] = await Promise.all([
    template.loadBuilder(),
    input.assets ? Promise.resolve(input.assets) : loadOficioPdfAssets(),
  ]);
  return buildBlob({ ...input, docType, assets });
}

/** Dispara la descarga de un `Blob` PDF ya generado en el navegador. */
export function triggerPdfBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/** Genera y dispara la descarga del archivo PDF oficial en el navegador. */
export async function downloadOficioPdfLazy(input: OficioPdfInput): Promise<string> {
  const docType: OficioDocumentType = input.docType ?? 'RURAL';
  const blob = await generateOficioPdfBlobLazy({ ...input, docType });
  const filename = buildOficioPdfFilename(input.numeroOficio, input.solicitanteCedula, docType);
  return triggerPdfBlobDownload(blob, filename);
}
