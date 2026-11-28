# Diseño Corto — Activos Remotos del Oficio PDF (`Pr2Yy8k946`, Logo y Marca de Agua) y Limpieza

**Fecha:** 2026-11-28  
**Alcance:** Cambio pequeño en `ruralidad/` (`shared`, `web-analista`) + limpieza de archivos obsoletos (`pdf-v2/` y `gerencias-oficio.json` en la raíz del workspace). Cero cambios en `monolith-backend`, `gestor-multimedia` ni `ruralidad/plugin`.

---

## 1. Intención y Por Qué

Centralizar en `monolith-backend` tanto el catálogo de gerencias (`Pr2Yy8k946`) como las imágenes institucionales del INE (logo `EvhfbFeTqd` y marca de agua `CvLpgTgBVE`) para que sean **fuente única de verdad** reutilizable en la Constancia de Ruralidad, en el futuro documento *No Rural* y en otros desarrollos institucionales, eliminando duplicación en el repositorio (`ineAssets.ts`, `pdf-v2/` y `gerencias-oficio.json` local).

## 2. Objetivos, No-Objetivos y Restricciones

- **Objetivos:**
  - Conectar `web-analista` directamente a la tabla `Pr2Yy8k946` (`http://divulgacion.ine.gob.ve/api/v1/t/Pr2Yy8k946`) garantizando que al guardar desde **Gerencias** siempre se haga Hot-Swap (`PUT /api/v1/tables/:id`) sobre `Pr2Yy8k946` sin crear duplicados, incluso si la tabla se subió en una carpeta distinta a `solicitudes`.
  - Cargar el logo (`EvhfbFeTqd` — `logo-ine.jpg`) y la marca de agua (`CvLpgTgBVE` — `INE.png`) desde `GET /i/:shortCode` con detección automática de formato (`JPEG` / `PNG` + conversión vía `<canvas>` si algún día se reemplaza por `WebP`) y caché en memoria por sesión.
  - Eliminar el archivo Base64 embebido `src/pdf/ineAssets.ts` (~190 KB fuera del chunk PDF) y eliminar `pdf-v2/` y `gerencias-oficio.json` de la raíz del espacio de trabajo.
- **No-Objetivos:**
  - No modificar `monolith-backend` (sus cabeceras `Cache-Control: immutable` se compensan en cliente pidiendo `cache: 'no-cache'` en la carga inicial por sesión).
  - No añadir columnas de imágenes a `Pr2Yy8k946` ni construir todavía el documento *No Rural*.
- **Anti-Objetivos:**
  - Duplicar `Pr2Yy8k946` al editar gerencias desde la UI.
  - Romper `jsPDF` al recibir `logo-ine.jpg` (`image/jpeg`) en lugar de `PNG`.

## 3. Enfoques Evaluados

| Enfoque | Resumen | Trade-offs | Decisión |
|---|---|---|---|
| **Enfoque 1: `shortCode` públicos `/i/:shortCode` en `.env` + constantes en `@ruralidad/shared`** | `Pr2Yy8k946`, `EvhfbFeTqd` y `CvLpgTgBVE` configurados como defaults y sobreescribibles vía `.env`; cargador `pdfAssetsLoader.ts` con caché de sesión. | Simple, sin permisos de carpeta extra, reutilizable en el futuro documento *No Rural* y soporta Hot-Swap en Gestor Multimedia sin cambiar `.env`. | **Elegido** |
| **Enfoque 2: Guardar `shortCode` de imágenes en `Pr2Yy8k946`** | Añadir columnas de logo/marca de agua a las 25 filas de `gerencias-oficio.json`. | Acopla activos institucionales globales dentro de una tabla específica de ruralidad y exige cambiar el esquema ya subido. | Descartado |
| **Enfoque 3: Descubrimiento por nombre en carpeta `IMAGE`** | Listar `GET /api/v1/images?folderId=...` y buscar por nombre. | Añade llamada autenticada y exige permisos sobre la carpeta de imágenes a todos los analistas/sistemas consumidores. | Descartado |

## 4. Decisiones de Diseño (y Llamadas Propias)

1. **Constantes compartidas en `@ruralidad/shared` (`oficioPdf.ts`):** *(llamada propia para reutilizar en el futuro documento No Rural)*
   - `DEFAULT_OFICIO_CONFIG_SHORT_CODE = 'Pr2Yy8k946'`
   - `DEFAULT_INE_LOGO_SHORT_CODE = 'EvhfbFeTqd'`
   - `DEFAULT_INE_WATERMARK_SHORT_CODE = 'CvLpgTgBVE'`
   - Sobreescribibles en `web-analista/.env` (`VITE_OFICIO_CONFIG_SHORT_CODE`, `VITE_INE_LOGO_SHORT_CODE`, `VITE_INE_WATERMARK_SHORT_CODE`).
2. **Resolución segura de `tableId` para `Pr2Yy8k946` (`gerenciasService.ts`):**
   - `findConfigTable(folderId)` prioriza coincidencia por `shortCode === appEnv.oficioConfigShortCode` o `tableName` dentro de `folderId`; si no la halla allí y existe `oficioConfigShortCode`, realiza búsqueda global (`GET /api/v1/tables?limit=100`) para resolver el `id` real de `Pr2Yy8k946` y garantizar Hot-Swap (`PUT`) sin duplicar tablas.
3. **Cargador remoto de imágenes (`src/pdf/pdfAssetsLoader.ts`) — Variante 1A sin Base64 local:** *(llamada propia; avisar si prefieres conservar respaldo Base64)*
   - Elimina `src/pdf/ineAssets.ts` (~190 KB menos en el bundle lazy).
   - Descarga en paralelo `GET ${apiBaseUrl}/i/${logoShortCode}` y `GET ${apiBaseUrl}/i/${watermarkShortCode}` con `cache: 'no-cache'` (evita quedar atascado con `immutable` tras un Hot-Swap) y los cachea en memoria durante la sesión (`inFlight` deduplicado).
   - Detecta el formato real desde `Content-Type` / magic bytes (`JPEG` para `logo-ine.jpg`, `PNG` para `INE.png`, y fallback `<canvas>` → `PNG` para `WebP`).
   - Si una imagen remota falla temporalmente por red, devuelve `null` para ese activo (no cachea el fallo para reintentar en la siguiente generación) y permite generar el PDF sin bloquear al analista (o mostrar aviso discreto).
   - `buildOficioPdfDocument(input)` se mantiene puro y síncrono recibiendo `assets?: { logo?: PdfImageAsset | null; watermark?: PdfImageAsset | null }` con `doc.addImage(asset.data, asset.format, ...)`.
4. **Limpieza del workspace:**
   - Eliminar la carpeta `pdf-v2/` y el archivo `gerencias-oficio.json` en la raíz de `E/`.
   - Mantener `ruralidad/scripts/setup-oficio-config.mjs` (útil para entornos nuevos/staging) y actualizar las referencias a `pdf-v2` solo en comentarios técnicos si hiciera falta.

## 5. Verificación Planificada (TDD)

- **RED → GREEN** en `gerenciasService`: test de búsqueda global por `shortCode` cuando `Pr2Yy8k946` no está en `solicitudes` → verifica `PUT /api/v1/tables/:id` (sin `POST` duplicado).
- **RED → GREEN** en `pdfAssetsLoader`: detección `JPEG` (`logo-ine.jpg`) y `PNG` (`INE.png`), deduplicación `inFlight`, caché de sesión y no cachear errores de red.
- **RED → GREEN** en `buildOficioPdf`: acepta `JPEG` y `PNG` dinámicamente desde `input.assets` manteniendo exactas las coordenadas `(72, 55, 130, 36)` y marca de agua `32° / 0.18`.
- **Suite completa:** `npm run build` y `npm test` en los 3 workspaces de `ruralidad`, verificando reducción de ~190 KB en el chunk `buildOficioPdf`.
