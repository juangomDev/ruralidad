# Diseño Corto — Preparativos para Oficio No Rural (Enfoque 1 · Regla B)

**Fecha:** 2026-11-28  
**Alcance:** `@ruralidad/shared` y `@ruralidad/web-analista`. Cero cambios en `monolith-backend`, `gestor-multimedia` ni `ruralidad/plugin`.

---

## 1. Regla de Negocio (Regla B)

En solicitudes selladas como aprobadas (`status === 'VALID'`):
- Los períodos con `es_rural === true` corresponden al **Oficio Rural** (`docType: 'RURAL'`).
- Los períodos con `es_rural === false` corresponden al **Oficio No Rural** (`docType: 'NO_RURAL'`).
- En solicitudes **mixtas** (períodos `Sí` y `No`), el analista puede emitir **ambos oficios por separado**, cada uno filtrando únicamente sus filas correspondientes.
- En solicitudes antiguas sin `es_rural` booleano explícito, los períodos caen en `RURAL` como respaldo seguro.
- Mientras el generador de *Oficio No Rural* no esté implementado (`implemented: false`), la opción aparece visible en la interfaz con la etiqueta editorial **«Próximamente»** y sin errores rotos.

## 2. Arquitectura Preparada

1. **`@ruralidad/shared` (`src/oficioPdf.ts`):**
   - `OficioDocumentType = 'RURAL' | 'NO_RURAL'`
   - `EntryOficiosClassification` + `classifyEntryOficios(periodos)` (una sola pasada `O(n)`).
   - `getPeriodosForOficioType(periodos, docType)`
   - `buildOficioPdfFilename(numeroOficio, cedula, docType = 'RURAL')` → `Oficio_<num>_CI<dig>.pdf` (`RURAL`) o `Oficio_NoRural_<num>_CI<dig>.pdf` (`NO_RURAL`).
2. **Motor PDF modular (`web-analista/src/pdf/`):**
   - `pdfLayoutPrimitives.ts`: constantes de página (`612×792 pt`, margen `72 pt`, `fontPt`), `drawInstitutionalHeader` (marca de agua `CvLpgTgBVE` 32°/18% + logo `EvhfbFeTqd` JPEG/PNG), `drawOficioHeaderRight`, `drawRecipientBlock`, `drawSignatureBlock`, `drawArchiveFooter`.
   - `buildOficioRuralPdf.ts`: plantilla actual de Constancia de Ruralidad (paridad 1:1 usando `pdfLayoutPrimitives.ts`).
   - `buildOficioNoRuralPdf.ts`: stub listo con firma `(input: OficioPdfInput) => jsPDF` y `OficioTemplateNotImplementedError` hasta completar su trazado.
   - `oficioTemplates.ts`: registro declarativo `OFICIO_TEMPLATES` con carga diferida `import()` independiente por plantilla y flag `implemented`.
   - `buildOficioPdf.ts`: re-export compatible de la plantilla Rural + tipos para mantener retrocompatibilidad de imports.
3. **Interfaz *Archivo Editorial* (`OficioPdfModal` + `EntryDetailPage`):**
   - `EntryDetailPage`: desglose de períodos (`X rural · Y no rural`), botón **Oficio No Rural · Próximamente** cuando `hasNoRural` (abre el modal directo en la pestaña *No Rural*), y acciones Rural activas cuando `hasRural`.
   - `OficioPdfModal`: control segmentado `[ Oficio Rural (n) ] [ Oficio No Rural (m) · Próximamente ]` cuando la solicitud es mixta (o badge claro cuando es solo No Rural), filtrando `periodos` por plantilla y mostrando una tarjeta editorial informativa en *No Rural* con las ubicaciones no rurales, firmante y código de archivo listos.

## 3. Cómo activar el Oficio No Rural mañana (2 pasos)

1. Implementar el trazado `jsPDF` en `web-analista/src/pdf/buildOficioNoRuralPdf.ts` reutilizando `pdfLayoutPrimitives.ts`.
2. Cambiar `implemented: true` en `OFICIO_TEMPLATES.NO_RURAL` dentro de `web-analista/src/pdf/oficioTemplates.ts`.
