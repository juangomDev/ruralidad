# Diseño Técnico — `ruralidad/web-analista` v2: Seguridad Zero-Secret, SSE/Subruta y Visor Dual de Oficios PDF

**Fecha:** 2026-12-01  
**Alcance:** `ruralidad/web-analista` (sin cambios destructivos en `ruralidad/plugin` ni `ruralidad/shared`)  
**Alineación:** 1:1 con `monolith-backend` v2 y paridad de seguridad con `gestor-multimedia` v3

---

## 1. Intención y Porqué

1. **Cerrar todas las brechas de seguridad de sesión en `web-analista`:** actualmente guarda contraseñas en Base64 en `localStorage` (`ruralidad_keep_alive_auth`), persiste `token`/`refreshToken` en `localStorage`, envía un header obsoleto (`x-refresh-token`), hace re-login silencioso y no revoca la sesión de inmediato ante `401 SESSION_REVOKED`. En producción HTTP (`http://divulgacion.ine.gob.ve/ruralidad`) se aplica la misma política **Zero-Secret** ya desplegada en `gestor-multimedia` v3.
2. **Permitir ver y descargar ambos oficios PDF en solicitudes mixtas:** ambas plantillas (`RURAL` y `NO_RURAL`) ya están implementadas, pero el modal solo muestra un `<iframe>` por pestaña y obliga a alternar para comparar o descargar. Los analistas necesitan inspeccionar ambos documentos simultáneamente en el modal (modo dual lado a lado) y descargarlos individualmente o juntos.
3. **Endurecer SSE, subruta `/ruralidad` y contratos reales:** aprovechar los ajustes de `monolith-backend` v2 (`FORM_ENTRY_NEW` con `formId`, CORS SSE con `Cache-Control` y `Last-Event-ID`), normalizar el `basename` de React Router v7 y respaldar la integración con pruebas de contrato en vivo contra `monolith-backend` v2 en memoria.

---

## 2. Objetivos, No-Objetivos y Anti-Objetivos

### Objetivos
- **Seguridad Zero-Secret:** cero contraseñas ni `refreshToken` en `localStorage`/`sessionStorage`; `accessToken` (15 min) exclusivamente en `sessionStorage`; purga automática de claves heredadas al iniciar; logout inmediato en `401 SESSION_REVOKED`.
- **Visor PDF Dual (Enfoque A):** en solicitudes mixtas (`hasRural && hasNoRural`), abrir en modo **Ambos (lado a lado)** con 2 `<iframe>` simultáneos (`Rural` a la izquierda, `No Rural` a la derecha con su panel de población), selector de vista (`Ambos` | `Solo Rural` | `Solo No Rural`), descarga individual por panel y botón **"Descargar ambos PDFs"**.
- **Acceso claro desde `EntryDetailPage`:** en solicitudes mixtas mostrar botón principal **"Ver ambos oficios (PDF)"** junto a accesos individuales (`Oficio Rural`, `Oficio No Rural`).
- **SSE robusto:** filtrar eventos por `payload.formId === formId` (con fallback si `formId` no viene), detener reconexión ante `403`, enviar `Last-Event-ID` y cancelar el `reader` al desmontar.
- **Subruta `/ruralidad` limpia:** `basename="/ruralidad"` sin barra final en `BrowserRouter` y middleware en `vite.config.ts` para redirigir `/ruralidad` → `/ruralidad/` en `dev` y `preview`.
- **Modularidad:** extraer subcomponentes y hook de generación de previews de `OficioPdfModal.tsx` (742 LOC) y eliminar código muerto de «Próximamente».
- **Pruebas de contrato en vivo:** nueva suite contra `monolith-backend/dist` (`DB_DRIVER=memory`) que valide el flujo real de ruralidad.

### No-Objetivos
- No modificar `ruralidad/plugin/` (WordPress) ni el esquema maestro-detalle de `ruralidad/shared/` (ya son 100 % compatibles con `monolith-backend` v2).
- No persistir los datos temporales de población (`hombres`/`mujeres`) del Oficio No Rural en el backend (se mantienen efímeros en el modal).
- No introducir `localStorage` como almacenamiento de sesión ni re-login automático.

### Anti-Objetivos
- No romper la compatibilidad con el despliegue HTTP en `http://divulgacion.ine.gob.ve/ruralidad` ni recortar `/api/v1` de `VITE_API_BASE_URL`.
- No provocar parpadeo ni regeneraciones innecesarias del PDF Rural mientras el analista escribe `hombres`/`mujeres` del PDF No Rural (cada preview PDF se genera de forma independiente).

---

## 3. Enfoques Evaluados para el Visor Mixto

| Enfoque | Descripción | Trade-offs | Decisión |
| :--- | :--- | :--- | :--- |
| **A — Dual lado a lado + selector de vista** | Modal ensanchado (`max-width: 1360px` en modo dual) con 2 paneles simultáneos (`Rural` y `No Rural`), selector `Ambos \| Solo Rural \| Solo No Rural`, descarga por panel y «Descargar ambos PDFs». En móvil/pantallas `< 960px` apila ambos paneles automáticamente. | Máxima visibilidad y menos clics para el analista; requiere dividir `OficioPdfModal.tsx` en subcomponentes cohesivos. | **Elegido** |
| **B — Apilado vertical** | Dos `<iframe>` uno debajo del otro en scroll continuo. | Conserva ancho completo por hoja, pero obliga a hacer scroll para comparar ambos oficios. | Descartado |
| **C — Solo pestañas + descarga combinada** | Un solo `<iframe>` por pestaña con botón «Descargar ambos». | Menor refactor, pero impide ver ambos PDFs a la vez. | Descartado |

---

## 4. Diseño Detallado

### 4.1 Seguridad Zero-Secret (`web-analista`)
- **Eliminar** `src/services/sessionKeepAliveStorage.ts` y `tests/keepAliveRefresh.test.ts`.
- **Nuevo `sessionStore` en `src/services/apiClient.ts` (o `src/services/sessionStore.ts`):**
  - Clave única `ruralidad_analyst_session_v2` almacenada **exclusivamente en `sessionStorage`** con `{ token, user }` (sin `refreshToken`).
  - Al iniciar (`AuthProvider` / `sessionStore.purgeLegacy()`), borrar cualquier residuo de `localStorage`: `ruralidad_keep_alive_auth`, `ruralidad_remember_me`, `ruralidad_remembered_username`, `ruralidad_analyst_session_v1`.
  - Mantener `ruralidad_theme` y las iniciales del analista (`analystInitialsStorage.ts`) intactos (no son secretos).
- **`AnalystApiClient`:**
  - Eliminar envío de `x-refresh-token` y el bloque de re-login silencioso.
  - En `refreshAccessToken()`: solo `POST /api/v1/auth/refresh` con `credentials: 'include'`. Si falla (esperado tras 15 min en HTTP), llama `notifyUnauthorized()` y limpia sesión limpiamente.
  - Si una petición responde `401` con `code === 'SESSION_REVOKED'`, ejecutar `notifyUnauthorized()` de inmediato sin intentar `refresh`.
- **`LoginPage.tsx` y `AuthContext.tsx`:**
  - Eliminar checkbox «Recuérdame» y parámetro `rememberMe` de `login()`.
  - Mantener UX limpia con aviso claro cuando la sesión expira.

### 4.2 SSE y Subruta `/ruralidad`
- **`src/services/notificationsStream.ts`:**
  - Leer `id:` de las tramas SSE y enviarlo como `Last-Event-ID` en reconexiones.
  - Detener definitivamente la reconexión ante `403` o cuando `refreshAccessToken()` falla (sin bucles infinitos).
  - Cancelar explícitamente `reader.cancel()` en cleanup (`dispose`) antes de abortar el `AbortController`.
  - Incluir `formId?: string` y `folderId?: string` en `LiveNotificationPayload`.
- **`src/components/AppShell.tsx`:**
  - Ignorar eventos `FORM_ENTRY_NEW` / `FORM_ENTRY_RESOLVED` si `payload.formId` está presente y no coincide con el `formId` de ruralidad.
- **Subruta `/ruralidad`:**
  - Crear `src/config/routerBase.ts` (normaliza `VITE_BASE_PATH` → `viteBase = '/ruralidad/'` y `routerBasename = '/ruralidad'`, más helper `computeSubpathRedirect`).
  - Actualizar `vite.config.ts` con plugin de redirección `/ruralidad` → `/ruralidad/` en `dev` y `preview`.
  - Actualizar `App.tsx` para usar `basename={routerBasename}` (sin barra final).

### 4.3 Visor Dual de Oficios PDF (Enfoque A)
- **Tipo de vista del modal:**
  - `type PdfViewMode = 'BOTH' | 'RURAL' | 'NO_RURAL';`
  - Para solicitudes **mixtas** (`classification.isMixed`):
    - Modo por defecto al abrir: `'BOTH'` (salvo que `initialDocType` sea explícitamente `'RURAL'` o `'NO_RURAL'` desde un botón específico).
    - Selector de vista con 3 opciones: **`Ambos (R+NR)`**, **`Solo Rural (N)`**, **`Solo No Rural (M)`**.
    - En modo `'BOTH'`, el diálogo se ensancha (`max-width: 1360px`) y muestra un grid de 2 columnas (`grid-template-columns: repeat(2, minmax(0, 1fr))`, colapsando a 1 columna bajo `960px`):
      - **Panel Izquierdo — Oficio Rural:** encabezado con badge de conteo de períodos + botón **Descargar Rural** + `<iframe>` independiente.
      - **Panel Derecho — Oficio No Rural:** encabezado con badge de conteo de períodos + botón **Descargar No Rural** (habilitado cuando población esté completa) + panel compacto de inputs `Hombres / Mujeres` + `<iframe>` independiente.
    - Botón principal en toolbar: **"Descargar ambos PDFs"** (genera/reutiliza ambos `Blob` y dispara ambas descargas secuencialmente con una pausa corta para evitar bloqueo del navegador; deshabilitado con tooltip claro si falta completar `Hombres / Mujeres` del No Rural, permitiendo siempre descargar el Rural desde su propio panel).
  - Para solicitudes **no mixtas** (solo Rural o solo No Rural):
    - Se muestra un único panel al ancho completo (sin selector `Ambos`), conservando exactamente la experiencia limpia actual.
- **Generación independiente de previews (`useOficioPdfPreview`):**
  - Un hook dedicado `src/features/pdf/useOficioPdfPreview.ts` maneja la generación con debounce (120 ms), `Blob` + `ObjectURL` (revocado al cambiar/desmontar), estado `generating`, `error` y `retry()` por cada `OficioDocumentType`.
  - Así, editar `Hombres / Mujeres` del No Rural **nunca** regenera ni parpadea el `<iframe>` del Oficio Rural.
  - Además, al descargar se reutiliza el `Blob` ya generado si los parámetros no cambiaron.
- **Descomposición modular de `OficioPdfModal.tsx`:**
  - `src/features/pdf/useOficioPdfPreview.ts` — hook reutilizable de preview + cache de `Blob` por documento.
  - `src/features/pdf/NoRuralPopulationPanel.tsx` — tabla de captura temporal de `Hombres / Mujeres` + validación.
  - `src/features/pdf/OficioPdfPane.tsx` — panel reutilizable con cabecera, botón de descarga individual, estados de carga/error/reintento e `<iframe>`.
  - `src/features/pdf/OficioPdfModal.tsx` — orquestador limpio (sin el bloque muerto `comingSoonWrap`, ya que ambas plantillas están implementadas).
- **Accesos desde `EntryDetailPage.tsx`:**
  - En solicitudes mixtas: botón principal **"Ver ambos oficios (PDF)"** (`initialViewMode="BOTH"`), acompañado de botones secundarios **"Solo Rural"** y **"Solo No Rural"** (eliminando la asimetría anterior donde solo el Rural tenía descarga directa y el No Rural no).
  - Desde `InboxTable.tsx`: al pulsar `PDF` en una solicitud mixta, abre directamente en modo `'BOTH'`.

### 4.4 Pruebas de Contrato en Vivo vs `monolith-backend` v2
- Añadir `web-analista/vitest.contract.config.ts` y `web-analista/tests/contracts/ruralidad-backend-v2.contract.test.ts` (entorno `node`), arrancando `monolith-backend/dist` con `DB_DRIVER=memory` y verificando:
  1. `POST /api/v1/auth/login` + `GET /api/v1/auth/me` + `POST /api/v1/auth/logout` (revocación inmediata `401 SESSION_REVOKED`).
  2. Creación del formulario maestro-detalle con `buildCreateRuralidadFormPayload` de `@ruralidad/shared`.
  3. Envío público con 2 períodos (uno rural y uno no rural), recepción de notificación `FORM_ENTRY_NEW` con `formId` y `folderId`.
  4. Resolución Write-Once mixta (`PATCH /api/v1/forms/entries/:id/resolve`) y consulta de búsqueda global + correlativo de oficios en la tabla abierta (`/t/:shortCode?format=rows`).

---

## 5. Criterios de Verificación

1. `npm test` en `ruralidad/` (`shared` + `plugin` + `web-analista`): **100 % PASS**, incluyendo:
   - Tests Zero-Secret (0 escrituras de credenciales/tokens en `localStorage`, purga de claves heredadas, logout inmediato en `401 SESSION_REVOKED`).
   - Tests de SSE (`Last-Event-ID`, stop en `403`, filtro por `formId`).
   - Tests de `OficioPdfModal` en solicitud mixta: render simultáneo de 2 `<iframe>` en modo `BOTH`, cambio a `RURAL`/`NO_RURAL`, edición de población sin regenerar el PDF Rural, descarga individual y «Descargar ambos PDFs».
2. `npm run test:contract` en `ruralidad/web-analista`: **100 % PASS** contra `monolith-backend` v2 real.
3. `npm run build` en `ruralidad/`: **exit 0** (`shared` + `plugin` + `web-analista`, verificando `/ruralidad/assets/...` en `web-analista/dist/index.html`).
