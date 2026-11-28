import type { OficioDocumentType } from '@ruralidad/shared';
import type { OficioPdfInput } from './pdfLayoutPrimitives';

export type OficioPdfBlobBuilder = (input: OficioPdfInput) => Blob;

/** Error tipado emitido si se intenta generar una plantilla PDF marcada aún como «Próximamente». */
export class OficioTemplateNotImplementedError extends Error {
  readonly code = 'OFICIO_TEMPLATE_NOT_IMPLEMENTED';
  readonly docType: OficioDocumentType;

  constructor(docType: OficioDocumentType) {
    super(
      docType === 'NO_RURAL'
        ? 'La plantilla oficial del Oficio No Rural estará disponible próximamente.'
        : `La plantilla de oficio "${docType}" aún no está implementada.`
    );
    this.name = 'OficioTemplateNotImplementedError';
    this.docType = docType;
  }
}

export interface OficioTemplateDescriptor {
  type: OficioDocumentType;
  label: string;
  shortLabel: string;
  implemented: boolean;
  loadBuilder: () => Promise<OficioPdfBlobBuilder>;
}

/**
 * Registro declarativo de plantillas de Oficios PDF con carga diferida independiente (`import()`).
 * Para activar el Oficio No Rural basta implementar `buildOficioNoRuralPdf.ts` y cambiar `implemented: true`.
 */
export const OFICIO_TEMPLATES: Record<OficioDocumentType, OficioTemplateDescriptor> = {
  RURAL: {
    type: 'RURAL',
    label: 'Oficio Rural',
    shortLabel: 'Rural',
    implemented: true,
    loadBuilder: () => import('./buildOficioRuralPdf').then((m) => m.buildOficioRuralPdfBlob),
  },
  NO_RURAL: {
    type: 'NO_RURAL',
    label: 'Oficio No Rural',
    shortLabel: 'No Rural',
    implemented: false,
    loadBuilder: () => import('./buildOficioNoRuralPdf').then((m) => m.buildOficioNoRuralPdfBlob),
  },
};

/** Devuelve el descriptor registrado para un tipo de oficio (`RURAL` o `NO_RURAL`). */
export function getOficioTemplate(docType: OficioDocumentType): OficioTemplateDescriptor {
  return OFICIO_TEMPLATES[docType];
}
