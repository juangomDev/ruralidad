import { jsPDF, GState } from 'jspdf';
import type { OficioDocumentType, PeriodoCombinado } from '@ruralidad/shared';
import type { OficioPdfAssets, PdfImageAsset } from './pdfAssetsLoader';

export interface OficioPdfInput {
  docType?: OficioDocumentType;
  numeroOficio: string;
  ciudad: string;
  fechaEmision: Date | string;
  fechaSolicitud: Date | string;
  solicitanteNombre: string;
  solicitanteCedula: string;
  firmanteNombre: string;
  firmanteCargo: string;
  codigoReferencia: string;
  analistaResponsable?: string;
  piePagina: string;
  periodos: readonly PeriodoCombinado[];
  noRuralPopulationRows?: readonly OficioNoRuralPopulationRow[];
  assets?: Partial<OficioPdfAssets>;
}

export interface OficioNoRuralPopulationRow {
  id: string;
  entidadFederal: string;
  hombres: number;
  mujeres: number;
}

export interface OficioPageMetrics {
  anchoPagina: number;
  altoPagina: number;
  margen: number;
  anchoUtil: number;
}

const TAMANIO_PDF_INCREMENTO = 2;

/** Escala de fuente institucional (+2 pt) compartida por las plantillas de oficios INE. */
export const fontPt = (valor: number): number =>
  Number((valor + TAMANIO_PDF_INCREMENTO).toFixed(2));

/** Inicializa un documento `jsPDF` en formato Carta (`612×792 pt`) y margen de `72 pt` (1 pulgada). */
export function createOficioLetterDoc(): { doc: jsPDF; metrics: OficioPageMetrics } {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const anchoPagina = doc.internal.pageSize.getWidth();
  const altoPagina = doc.internal.pageSize.getHeight();
  const margen = 72;
  return {
    doc,
    metrics: {
      anchoPagina,
      altoPagina,
      margen,
      anchoUtil: anchoPagina - margen * 2,
    },
  };
}

/**
 * Dibuja la marca de agua institucional (rotada `32°` al `18%` de opacidad) y el logo INE
 * superior izquierdo `(72, 55, 130, 36)` usando activos remotos `JPEG` o `PNG`.
 */
export function drawInstitutionalHeader(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  assets?: Partial<OficioPdfAssets>
): void {
  const { anchoPagina, altoPagina, margen } = metrics;
  const watermark = assets?.watermark;
  const logo = assets?.logo;

  if (watermark) {
    const wAgua = 580;
    const hAgua = 300;
    const rotacionAgua = 32;
    const anguloAgua = (rotacionAgua * Math.PI) / 180;
    const centroXRotado = (wAgua * Math.cos(anguloAgua) - hAgua * Math.sin(anguloAgua)) / 2;
    const centroYRotado =
      hAgua - (wAgua * Math.sin(anguloAgua) + hAgua * Math.cos(anguloAgua)) / 2;
    const xAgua = anchoPagina / 2.2 - centroXRotado;
    const yAgua = altoPagina / 2 - centroYRotado;

    let gStateApplied = false;
    try {
      if (typeof doc.saveGraphicsState === 'function' && typeof GState === 'function') {
        doc.saveGraphicsState();
        doc.setGState(new GState({ opacity: 0.18 }));
        gStateApplied = true;
      }

      doc.addImage(
        watermark.data,
        watermark.format,
        xAgua,
        yAgua,
        wAgua,
        hAgua,
        undefined,
        'FAST',
        rotacionAgua
      );
    } finally {
      if (gStateApplied) {
        doc.restoreGraphicsState();
      }
      if (typeof doc.setGState === 'function' && typeof GState === 'function') {
        doc.setGState(new GState({ opacity: 1.0 }));
      }
    }
  }

  if (logo) {
    doc.addImage(logo.data, logo.format, margen, 55, 130, 36);
  }

  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
}

/** Dibuja el encabezado derecho de Página 1 (`N° <oficio>` y `<ciudad>, <fechaEmision>`). */
export function drawOficioHeaderRight(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  numeroOficio: string,
  ciudad: string,
  fechaEmisionTexto: string
): void {
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10));
  doc.text(`N° ${numeroOficio}`, metrics.anchoPagina - metrics.margen, 115, { align: 'right' });
  doc.text(`${ciudad}, ${fechaEmisionTexto}`, metrics.anchoPagina - metrics.margen, 129, {
    align: 'right',
  });
}

/** Dibuja el bloque estándar de destinatario y devuelve la coordenada `y` donde inicia el cuerpo. */
export function drawRecipientBlock(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  nombre: string,
  cedulaFormateada: string,
  startY = 200,
  closingText = 'Presente.-'
): number {
  let y = startY - 30;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10));
  doc.text('Ciudadano(a)', metrics.margen, y);
  y += 16;
  doc.setFont('helvetica', 'bold').setFontSize(fontPt(10.5));
  doc.text(nombre, metrics.margen, y);
  y += 15;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10));
  doc.text(`C.I. N° ${cedulaFormateada}`, metrics.margen, y);
  y += 24;
  doc.text(closingText, metrics.margen, y);
  return y + 60;
}

/** Dibuja el bloque centrado de firma (`Atentamente,`, firmante en negrita y cargo). */
export function drawSignatureBlock(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  firmanteNombre: string,
  firmanteCargo: string,
  startY: number,
  options?: {
    gapAfterAtentamente?: number;
    gapAfterNombre?: number;
  }
): number {
  const gapAfterAtentamente = options?.gapAfterAtentamente ?? 65;
  const gapAfterNombre = options?.gapAfterNombre ?? 15;
  let y = startY;

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(11));
  doc.text('Atentamente,', metrics.anchoPagina / 2, y, { align: 'center' });
  y += gapAfterAtentamente;
  doc.setFont('helvetica', 'bold').setFontSize(fontPt(11));
  doc.text(firmanteNombre, metrics.anchoPagina / 2, y, { align: 'center' });
  y += gapAfterNombre;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(9.5));
  doc.text(firmanteCargo, metrics.anchoPagina / 2, y, { align: 'center' });
  return y;
}

/** Dibuja el sello al final del documento preservando su relación de aspecto real. */
export function drawSealOverlays(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  seal: PdfImageAsset | null | undefined,
  placements: readonly { page: number; centerY: number }[]
): void {
  if (!seal) return;

  const maxSealSize = 115;
  let drawW = maxSealSize;
  let drawH = maxSealSize;

  try {
    const props = doc.getImageProperties(seal.data);
    if (props && props.width > 0 && props.height > 0) {
      const aspect = props.width / props.height;
      if (aspect >= 1) {
        drawW = maxSealSize;
        drawH = maxSealSize / aspect;
      } else {
        drawH = maxSealSize;
        drawW = maxSealSize * aspect;
      }
    }
  } catch {
    // Mantiene cuadrado por defecto si no se pueden leer metadatos
  }

  placements.forEach(({ page, centerY }) => {
    doc.setPage(page);
    doc.addImage(
      seal.data,
      seal.format,
      (metrics.anchoPagina - drawW) / 2 + 108,
      centerY - drawH / 2,
      drawW,
      drawH,
      undefined,
      'FAST'
    );
  });
}

/** Dibuja el código de archivo (`XX/yy YYYYMMDD`) y las líneas centradas del pie oficial de página. */
export function drawArchiveFooter(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  codigoRef: string,
  piePaginaLineas: readonly string[]
): void {
  const pieY = metrics.altoPagina - 90;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  doc.text(codigoRef, metrics.margen, pieY - 20);

  doc.setFontSize(fontPt(8));
  const interlineadoPie = 11;
  const yInicialPie =
    pieY + interlineadoPie - ((piePaginaLineas.length - 1) * interlineadoPie) / 2;
  piePaginaLineas.forEach((linea, indice) => {
    doc.text(linea, metrics.anchoPagina / 2, yInicialPie + indice * interlineadoPie, {
      align: 'center',
    });
  });
  doc.setTextColor(0, 0, 0);
}
