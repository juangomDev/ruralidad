import { jsPDF, GState } from 'jspdf';
import {
  DEFAULT_OFICIO_FUENTE,
  DEFAULT_OFICIO_NOTA_CENSAL,
  formatCedulaWithDots,
  formatSpanishLongDate,
  type PeriodoCombinado,
} from '@ruralidad/shared';
import { LOGO_INE_BASE64, MARCA_AGUA_INE_BASE64 } from './ineAssets';

export interface OficioPdfInput {
  numeroOficio: string;
  ciudad: string;
  fechaEmision: Date | string;
  fechaSolicitud: Date | string;
  solicitanteNombre: string;
  solicitanteCedula: string;
  firmanteNombre: string;
  firmanteCargo: string;
  codigoReferencia: string;
  piePagina: string;
  periodos: readonly PeriodoCombinado[];
}

const TAMANIO_PDF_INCREMENTO = 2;
const fontPt = (valor: number): number => Number((valor + TAMANIO_PDF_INCREMENTO).toFixed(2));

function dibujarEncabezadoPagina(doc: jsPDF, anchoPagina: number, altoPagina: number, margen: number): void {
  // 1. Marca de agua institucional rotada 32° al 18% de opacidad (fórmula exacta de pdf-v2)
  if (MARCA_AGUA_INE_BASE64) {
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
        MARCA_AGUA_INE_BASE64,
        'PNG',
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

  // 2. Logo institucional superior izquierdo (coordenadas exactas de pdf-v2)
  if (LOGO_INE_BASE64) {
    doc.addImage(LOGO_INE_BASE64, 'PNG', margen, 55, 130, 36);
  }

  // Asegurar texto y bordes en negro sólido 100%
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
}

interface TableSegment {
  rows: string[][][];
  rowHeights: number[];
}

function dibujarTablaRegistrosPDF(
  doc: jsPDF,
  x: number,
  startY: number,
  anchoTotal: number,
  altoPagina: number,
  margen: number,
  filas: readonly PeriodoCombinado[]
): number {
  const encabezados = ['Centro Poblado', 'Entidad', 'Municipio', 'Parroquia', 'Población', 'Censo'];
  const proporciones = [0.22, 0.17, 0.18, 0.19, 0.14, 0.1];
  const margenCelda = 4;
  const anchos = proporciones.map((p) => p * anchoTotal);
  const altoFilaBase = 21;
  const espacioSuperiorTexto = 14;
  const espacioInferiorTexto = 7;
  const limiteInferiorPagina = altoPagina - 70;
  const yContinuacion = 130;

  doc.setFontSize(fontPt(8));
  const altoLinea = doc.getLineHeight();

  const textoEncabezados = encabezados.map((texto, indice) =>
    doc.splitTextToSize(texto, anchos[indice] - margenCelda * 2) as string[]
  );

  const lineasPorFila = filas.map((fila) => {
    const poblacionTexto =
      typeof fila.poblacion === 'number' && !Number.isNaN(fila.poblacion)
        ? String(fila.poblacion)
        : '—';
    const celdas = [
      fila.centro_poblado || '',
      fila.estado || '',
      fila.municipio || '',
      fila.parroquia || '',
      poblacionTexto,
      fila.censo || '2011',
    ];
    return celdas.map(
      (texto, indice) => doc.splitTextToSize(String(texto), anchos[indice] - margenCelda * 2) as string[]
    );
  });

  const alturaParaLineas = (cantidad: number): number =>
    Math.max(altoFilaBase, espacioSuperiorTexto + (cantidad - 1) * altoLinea + espacioInferiorTexto);

  const alturaEncabezado = alturaParaLineas(
    Math.max(...textoEncabezados.map((lineas) => lineas.length))
  );
  const alturasFilas = lineasPorFila.map((celdas) =>
    alturaParaLineas(Math.max(...celdas.map((lineas) => lineas.length)))
  );

  // Particionar en segmentos por página (si todas caben en Página 2, es 1 único segmento idéntico a pdf-v2)
  const segments: TableSegment[] = [];
  let currentRows: string[][][] = [];
  let currentHeights: number[] = [];
  let cursorY = startY + alturaEncabezado;

  for (let i = 0; i < lineasPorFila.length; i++) {
    const h = alturasFilas[i];
    if (currentRows.length > 0 && cursorY + h > limiteInferiorPagina) {
      segments.push({ rows: currentRows, rowHeights: currentHeights });
      currentRows = [];
      currentHeights = [];
      cursorY = yContinuacion + alturaEncabezado;
    }
    currentRows.push(lineasPorFila[i]);
    currentHeights.push(h);
    cursorY += h;
  }
  segments.push({ rows: currentRows, rowHeights: currentHeights });

  let lastBottomY = startY;
  const anchoPagina = doc.internal.pageSize.getWidth();

  segments.forEach((segment, segIdx) => {
    let segY = startY;
    if (segIdx > 0) {
      doc.addPage();
      dibujarEncabezadoPagina(doc, anchoPagina, altoPagina, margen);
      segY = yContinuacion;
    }

    const alturaTotal =
      alturaEncabezado + segment.rowHeights.reduce((total, altura) => total + altura, 0);

    doc.setFontSize(fontPt(8));
    doc.setDrawColor(140, 140, 140);
    doc.setLineWidth(0.5);

    // Fondo gris del encabezado
    doc.setFillColor(242, 244, 247);
    doc.rect(x, segY, anchoTotal, alturaEncabezado, 'FD');

    // Borde exterior
    doc.rect(x, segY, anchoTotal, alturaTotal);

    // Líneas horizontales
    const posicionesFilas = [segY + alturaEncabezado];
    segment.rowHeights.forEach((altura) => {
      posicionesFilas.push(posicionesFilas[posicionesFilas.length - 1] + altura);
    });
    posicionesFilas.forEach((posicion) => {
      doc.line(x, posicion, x + anchoTotal, posicion);
    });

    // Líneas verticales
    let cx = x;
    for (let j = 0; j < anchos.length - 1; j++) {
      cx += anchos[j];
      doc.line(cx, segY, cx, segY + alturaTotal);
    }

    // Encabezados
    doc.setFont('helvetica', 'bold');
    cx = x;
    textoEncabezados.forEach((lineas, j) => {
      doc.text(lineas, cx + margenCelda, segY + espacioSuperiorTexto, {
        maxWidth: anchos[j] - margenCelda * 2,
      });
      cx += anchos[j];
    });

    // Filas
    doc.setFont('helvetica', 'normal');
    let filaY = segY + alturaEncabezado;
    segment.rows.forEach((celdas, i) => {
      cx = x;
      celdas.forEach((lineas, j) => {
        doc.text(lineas, cx + margenCelda, filaY + espacioSuperiorTexto, {
          maxWidth: anchos[j] - margenCelda * 2,
        });
        cx += anchos[j];
      });
      filaY += segment.rowHeights[i];
    });

    lastBottomY = segY + alturaTotal;
  });

  doc.setDrawColor(0, 0, 0);
  return lastBottomY;
}

/**
 * Construye el documento PDF oficial de Constancia de Ruralidad INE con paridad visual 1:1
 * respecto a `pdf-v2/app.js` (carta `612×792 pt`, margen `72 pt`, marca de agua `32°`, 2+ páginas).
 */
export function buildOficioPdfDocument(input: OficioPdfInput): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const anchoPagina = doc.internal.pageSize.getWidth(); // 612 pt
  const altoPagina = doc.internal.pageSize.getHeight(); // 792 pt
  const margen = 72; // 1 pulgada
  const anchoUtil = anchoPagina - margen * 2; // 468 pt

  const nombre = input.solicitanteNombre.trim();
  const cedulaFormateada = formatCedulaWithDots(input.solicitanteCedula);
  const numeroOficio = input.numeroOficio.trim() || '01-0000001';
  const ciudad = input.ciudad.trim() || 'Caracas';
  const fechaEmisionTexto = formatSpanishLongDate(input.fechaEmision);
  const fechaSolicitudTexto = formatSpanishLongDate(input.fechaSolicitud);
  const firmanteNombre = input.firmanteNombre.trim() || 'Arold Santana';
  const firmanteCargo = input.firmanteCargo.trim() || 'Gerente de Servicios de Atención al Usuario';
  const codigoRef = input.codigoReferencia.trim();
  const piePaginaOficial = input.piePagina
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter(Boolean);

  /* ============================================================
     PÁGINA 1: COMUNICACIÓN OFICIAL
  ============================================================ */
  dibujarEncabezadoPagina(doc, anchoPagina, altoPagina, margen);

  // N° de Oficio y Ciudad + Fecha de emisión (alineados a la derecha)
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10));
  doc.text(`N° ${numeroOficio}`, anchoPagina - margen, 115, { align: 'right' });
  doc.text(`${ciudad}, ${fechaEmisionTexto}`, anchoPagina - margen, 129, { align: 'right' });

  // Destinatario
  let y = 220;
  doc.text('Ciudadano(a)', margen, y);
  y += 16;
  doc.setFont('helvetica', 'bold').setFontSize(fontPt(10.5));
  doc.text(nombre, margen, y);
  y += 15;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10));
  doc.text(`C.I. N° ${cedulaFormateada}`, margen, y);
  y += 24;
  doc.text('Presente.-', margen, y);
  y += 60;

  // Cuerpo oficial
  const parrafo1 = `Tengo el agrado de dirigirme a usted, en la oportunidad de dar respuesta a su solicitud de fecha ${fechaSolicitudTexto}, en la cual requiere información sobre los habitantes de los Centros Poblados del país.`;
  const parrafo2 =
    'A este respecto cumplo con remitirle anexo a la presente, un cuadro contentivo de la información por usted solicitada.';

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10.5));
  const lineasP1 = doc.splitTextToSize(parrafo1, anchoUtil) as string[];
  doc.text(lineasP1, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += lineasP1.length * 15 + 5;

  const lineasP2 = doc.splitTextToSize(parrafo2, anchoUtil) as string[];
  doc.text(lineasP2, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += lineasP2.length * 15 + 60;

  // Firma en Página 1
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(11));
  doc.text('Atentamente,', anchoPagina / 2, y, { align: 'center' });
  y += 65;
  doc.setFont('helvetica', 'bold').setFontSize(fontPt(11));
  doc.text(firmanteNombre, anchoPagina / 2, y, { align: 'center' });
  y += 15;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(9.5));
  doc.text(firmanteCargo, anchoPagina / 2, y, { align: 'center' });

  // Pie de página oficial
  const pieY = altoPagina - 90;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  doc.text(codigoRef, margen, pieY - 20);

  doc.setFontSize(fontPt(8));
  const interlineadoPie = 11;
  const yInicialPie =
    pieY + interlineadoPie - ((piePaginaOficial.length - 1) * interlineadoPie) / 2;
  piePaginaOficial.forEach((linea, indice) => {
    doc.text(linea, anchoPagina / 2, yInicialPie + indice * interlineadoPie, { align: 'center' });
  });
  doc.setTextColor(0, 0, 0);

  /* ============================================================
     PÁGINA 2: CUADRO DE CENTROS POBLADOS
  ============================================================ */
  doc.addPage();
  dibujarEncabezadoPagina(doc, anchoPagina, altoPagina, margen);

  // Título centrado
  doc.setFont('helvetica', 'bold').setFontSize(fontPt(11));
  doc.text('POBLACIÓN DE CENTROS POBLADOS', anchoPagina / 2, 130, { align: 'center' });

  // Metadatos a la derecha
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(9.5));
  doc.text(`N° ${numeroOficio}`, anchoPagina - margen, 170, { align: 'right' });
  doc.text(`${ciudad}, ${fechaEmisionTexto}`, anchoPagina - margen, 180, { align: 'right' });

  doc.text(`Nombre y Apellido: ${nombre}`, anchoPagina - margen, 230, { align: 'right' });
  doc.text(`C.I. N° ${cedulaFormateada}`, anchoPagina - margen, 245, { align: 'right' });

  // Tabla de registros
  const yFinTabla = dibujarTablaRegistrosPDF(
    doc,
    margen,
    253,
    anchoUtil,
    altoPagina,
    margen,
    input.periodos
  );

  // Verificar si la firma cabe en la página actual o requiere página adicional
  const alturaRequeridaFirma = 190;
  let ySeccionFinal = yFinTabla + 20;

  if (ySeccionFinal + alturaRequeridaFirma > altoPagina - 50) {
    doc.addPage();
    dibujarEncabezadoPagina(doc, anchoPagina, altoPagina, margen);
    ySeccionFinal = 150;
  }

  // Nota censal histórica
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8));
  const lineasNota = doc.splitTextToSize(DEFAULT_OFICIO_NOTA_CENSAL, anchoUtil) as string[];
  doc.text(lineasNota, margen, ySeccionFinal, { align: 'justify', maxWidth: anchoUtil });
  ySeccionFinal += lineasNota.length * 10 + 12;

  // Fuente oficial
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  doc.text(DEFAULT_OFICIO_FUENTE, margen, ySeccionFinal);
  ySeccionFinal += 45;

  // Firma en Página 2
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(11));
  doc.text('Atentamente,', anchoPagina / 2, ySeccionFinal, { align: 'center' });
  ySeccionFinal += 50;
  doc.setFont('helvetica', 'bold').setFontSize(fontPt(11));
  doc.text(firmanteNombre, anchoPagina / 2, ySeccionFinal, { align: 'center' });
  ySeccionFinal += 14;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(9.5));
  doc.text(firmanteCargo, anchoPagina / 2, ySeccionFinal, { align: 'center' });

  // Código de archivo al pie
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  doc.text(codigoRef, margen, altoPagina - 55);

  return doc;
}

/** Genera el archivo PDF como `Blob` (para previsualización en `<iframe>` o descarga). */
export function buildOficioPdfBlob(input: OficioPdfInput): Blob {
  const doc = buildOficioPdfDocument(input);
  return doc.output('blob');
}

/** Genera el archivo PDF como `Uint8Array` (útil en pruebas unitarias y comparación binaria). */
export function buildOficioPdfBytes(input: OficioPdfInput): Uint8Array {
  const doc = buildOficioPdfDocument(input);
  return new Uint8Array(doc.output('arraybuffer'));
}
