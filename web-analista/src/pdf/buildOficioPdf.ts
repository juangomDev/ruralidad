/**
 * Re-export compatible de la plantilla de Oficio Rural y tipos del motor PDF.
 */
export type { OficioPdfInput } from './pdfLayoutPrimitives';
export {
  buildOficioRuralPdfBlob as buildOficioPdfBlob,
  buildOficioRuralPdfBytes as buildOficioPdfBytes,
  buildOficioRuralPdfDocument as buildOficioPdfDocument,
} from './buildOficioRuralPdf';
