import type { jsPDF } from 'jspdf';
import { OficioTemplateNotImplementedError } from './oficioTemplates';
import type { OficioPdfInput } from './pdfLayoutPrimitives';

export { OficioTemplateNotImplementedError } from './oficioTemplates';

/**
 * Punto de extensión para el **Oficio No Rural** (períodos dictaminados con `es_rural === false`).
 *
 * Para activarlo:
 * 1. Reemplaza el cuerpo de esta función usando las primitivas ya disponibles en `./pdfLayoutPrimitives`:
 *    - `createOficioLetterDoc()`
 *    - `drawInstitutionalHeader(doc, metrics, input.assets)` (logo `EvhfbFeTqd` + marca de agua `CvLpgTgBVE`)
 *    - `drawOficioHeaderRight(doc, metrics, numeroOficio, ciudad, fechaEmisionTexto)`
 *    - `drawRecipientBlock(doc, metrics, nombre, cedulaFormateada)`
 *    - `drawSignatureBlock(doc, metrics, firmanteNombre, firmanteCargo, y)`
 *    - `drawArchiveFooter(doc, metrics, codigoRef, piePaginaLineas)`
 * 2. Cambia `implemented: true` en `OFICIO_TEMPLATES.NO_RURAL` dentro de `./oficioTemplates.ts`.
 */
export function buildOficioNoRuralPdfDocument(_input: OficioPdfInput): jsPDF {
  throw new OficioTemplateNotImplementedError('NO_RURAL');
}

/** Genera el Oficio No Rural como `Blob` una vez implementado su trazado. */
export function buildOficioNoRuralPdfBlob(input: OficioPdfInput): Blob {
  return buildOficioNoRuralPdfDocument(input).output('blob');
}

/** Genera el Oficio No Rural como `Uint8Array` una vez implementado su trazado. */
export function buildOficioNoRuralPdfBytes(input: OficioPdfInput): Uint8Array {
  return new Uint8Array(buildOficioNoRuralPdfDocument(input).output('arraybuffer'));
}
