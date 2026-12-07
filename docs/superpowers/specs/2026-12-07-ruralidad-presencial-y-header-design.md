# Diseño: Formulario Presencial y Cabecera Institucional en `web-analista`

**Fecha:** 2026-12-07
**Ámbito:** `ruralidad/web-analista` (cambio acotado, sin modificaciones al backend)

---

## 1. Propósito y contexto

Los analistas del INE necesitan registrar directamente desde el panel de analistas (`web-analista`) solicitudes de constancia de ruralidad cuando un solicitante acude de forma presencial (y como alternativa operativa mientras WordPress rechace la conexión HTTP hacia el backend). Además, se busca alinear la cabecera y navegación del panel con la identidad visual de `dashboard` (banner institucional superior con logo oficial + barra horizontal sticky de navegación).

## 2. Objetivos, no-objetivos y anti-objetivos

- **Objetivos:**
  - Incorporar una vista protegida (`/nueva-solicitud`) accesible desde el menú principal del panel para registrar solicitudes presenciales con **exactamente los mismos campos, validaciones y payload** que el plugin original (`@ruralidad/shared`).
  - Renovar `AppShell` con un banner superior blanco institucional mostrando `http://divulgacion.ine.gob.ve/api/v1/i/BTLfgJ23Tt` (configurable por env con ese valor por defecto) y debajo una barra sticky horizontal azul institucional estilo `dashboard` con pestañas de navegación (`Bandeja de Solicitudes`, `Nueva Solicitud`).
  - Mantener intactos los controles actuales del analista (indicador SSE, toggle de alertas, modal de Gerencias para `ADMIN`/`MANAGER`, chip de usuario, alternador de tema claro/oscuro y botón Salir) y la compatibilidad con los `data-testid` existentes (`shell-theme-toggle`, `open-gerencias-btn`).
  - Al registrar una solicitud presencial, invalidar las consultas de la bandeja y mostrar confirmación con código de referencia y dos acciones inmediatas: **«Revisar solicitud ahora»** (`/solicitudes/:id`) o **«Registrar otra solicitud»**.
- **No-objetivos:**
  - No exponer una ruta pública sin autenticación en `web-analista` (decisión del usuario: **solo analistas, protegido**).
  - No modificar endpoints de `monolith-backend` ni el plugin de WordPress.
  - No redirigir a Telegram tras enviar (eso sacaría al analista del panel).
- **Anti-objetivos:**
  - No romper el contraste del logo institucional en modo oscuro (el banner superior permanece con fondo `#FFFFFF`, igual que en `dashboard`).
  - No duplicar reglas de validación ni contratos de payload fuera de `@ruralidad/shared`.

## 3. Enfoques considerados

1. **Enfoque A — Página `/nueva-solicitud` en vista única continua (Seleccionado):**
   Dos secciones bien jerarquizadas en la misma pantalla (*1. Datos del Solicitante* y *2. Períodos y Ubicación Geográfica* con subformulario DPT + tabla editable de períodos).
   - *Trade-off:* pantalla ligeramente más larga en vertical, pero optimizada para transcripción ágil en taquilla: el analista ve y corrige todo sin saltar entre pasos.
2. **Enfoque B — Asistente en 2 pasos (paridad paso a paso con el plugin):**
   Replica el stepper Paso 1 → Paso 2. Descartado frente al Enfoque A porque agrega clics repetitivos y fricción al corregir datos frente al ciudadano.
3. **Enfoque C — Modal/Drawer sobre la Bandeja:**
   Descartado porque resta espacio a la tabla de períodos y desaprovecha la nueva barra de menú tipo `dashboard`.

## 4. Diseño de interfaz y arquitectura

### 4.1 Cabecera y navegación (`AppShell.tsx` + `AppShell.module.css`)
- **Banner institucional superior (`.instBanner`):** fondo `#FFFFFF`, borde inferior sutil, logo `<img src={appEnv.bannerUrl} ... />` (`height: 48px`, `object-fit: contain`) enlazado a `/` a la izquierda, y etiqueta institucional compacta (`Registro de Ruralidad · Panel de Analistas`) a la derecha.
- **Barra de menú sticky (`.navBar`):** `position: sticky; top: 0; z-index: 30;`, fondo azul marino institucional (`#162A52`) coherente con `dashboard`, con:
  - **Izquierda (`.navTabs`):** enlaces `NavLink` con iconos de `lucide-react`:
    - `Bandeja de Solicitudes` (`/` con `end`)
    - `Nueva Solicitud` (`/nueva-solicitud`)
  - **Derecha (`.navControls`):** controles existentes adaptados al cromado azul oscuro (pill SSE `En vivo`, toggle de alertas, botón `Gerencias` si `canManageGerencias`, chip de usuario, botón de tema `data-testid="shell-theme-toggle"` y botón `Salir`).
- **Configuración (`env.ts`):** añadir `bannerUrl` con fallback `'http://divulgacion.ine.gob.ve/api/v1/i/BTLfgJ23Tt'` (`VITE_BANNER_URL`).

### 4.2 Formulario presencial (`/nueva-solicitud` — `NewEntryPage.tsx`)
- **Ruta:** cargada de forma diferida (`React.lazy`) en `router.tsx` dentro de `<RequireAuth>`.
- **Mismos datos y validaciones de `@ruralidad/shared`:**
  - *Sección 1 — Datos del Solicitante:* Nombres y Apellidos, Cédula (`V`/`E` + dígitos), Correo Electrónico, Entidad Federal (select poblado desde DPT), Teléfono celular (operadora `0412/0414/0416/0424/0426` + 7 dígitos), Dirección de Habitación.
  - *Sección 2 — Períodos y Ubicación Geográfica:* Año inicio, Año culminación, Estado → Municipio → Parroquia (cascada DPT vía hook `useDptCascade` con `DptClient` y guardas de secuencia), Centro poblado / Sector / Caserío, Institución educativa; botón **«Añadir lugar de trabajo»** / **«Guardar cambios»**; tabla de períodos registrados con acciones Editar y Eliminar; aviso si queda un borrador parcial sin agregar antes de enviar.
- **Envío y estado de red:**
  - Método `ruralidadApi.submitPublicEntry(slug, payload)` → `POST /public/forms/:slug/entries` con `skipAuth: true` (mismo contrato `RuralidadEntryPayload` → `SubmitEntryResponse`).
  - Al tener éxito: invalida `['ruralidad', 'entries']` y `['ruralidad', 'search']`, muestra toast de éxito y renderiza tarjeta de confirmación con el ID de referencia y botones **«Revisar solicitud ahora»** (`/solicitudes/:id`) y **«Registrar otra solicitud»**.
- **Estética y temas:** tokens semánticos existentes (`--ledger-paper`, `--ledger-ink`, `--control-bg`, `--ine-cobalt`, `--rural-emerald`, `--reject-crimson`, `--pending-amber`) con paridad total entre modo claro y oscuro, números tabulares (`font-variant-numeric: tabular-nums`) en cédula, teléfono y años.

## 5. Qué queda a cargo de la implementación y verificación

- Extraer componentes limpios bajo `web-analista/src/features/new-entry/` (`NewEntryPage.tsx`, `NewEntryPage.module.css`, `useDptCascade.ts`, `PeriodsDraftTable.tsx`).
- Añadir pruebas unitarias/integración con Vitest + Testing Library para:
  - Render del banner institucional y navegación de pestañas en `AppShell`.
  - Validación, cascada DPT, agregar/editar/eliminar períodos y envío exitoso en `NewEntryPage`.
- Ejecutar `npm test` y `npm run build` en `ruralidad/web-analista` para verificar tipos, pruebas y bundle.
