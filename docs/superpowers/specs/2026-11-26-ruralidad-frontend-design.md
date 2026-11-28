# Diseño Técnico y Funcional — Proyecto Frontend `ruralidad` (Fase 1: Formularios y Persistencia)

**Fecha:** 2026-11-26  
**Estado:** Listo para aprobación  
**Ubicación objetivo del proyecto:** `c:\Users\Windows 11\Documents\pro-n\E\ruralidad` (proyecto independiente)  
**Backend consumido:** `monolith-backend` (Fastify 5 + Prisma + PostgreSQL, Módulo Forms Fase 28, Módulo Tables DPT y Notificaciones SSE)

---

## 1. Intención y el Porqué

El proceso de solicitud y certificación de **Constancias de Ruralidad** (períodos laborales en centros poblados e instituciones educativas) necesita separar dos audiencias distintas dentro de un proyecto independiente (`ruralidad/`), reutilizando la infraestructura existente de `monolith-backend`:

1. **`plugin` (WordPress — usuarios/solicitantes):** Vive embebido dentro del sitio web institucional en WordPress para que cualquier ciudadano/docente envíe sus datos personales y todos sus períodos laborales/ubicaciones geográficas en una sola solicitud pública sin registro ni login.
2. **`web de analista` (aplicación web independiente — trabajadores):** Desplegada en `https://<subdominio>.gob.ve/ruralidad` (y probado en `http://localhost:<puerto>/ruralidad`, sin proxy Nginx), permite a los analistas autenticados recibir solicitudes en vivo, buscar por cédula en todo el historial, revisar los datos del solicitante en solo lectura, dictaminar cada período (`es_rural`, `poblacion`, `censo`) y sellar de forma definitiva (`VALID` con número de oficio secuencial por estado, o `INVALID` con motivo en `observaciones`), además de exportar a Excel multi-hoja.

### Estrategia por Fases
- **Fase 1 (alcance de este documento):** Micro-ajuste quirúrgico autorizado en `monolith-backend` (2 correcciones puntuales), creación y vinculación del formulario maestro-detalle vía script, desarrollo completo del **`plugin`** de WordPress y de la **`web de analista`**, guardado, búsqueda por cédula, resolución Write-Once y exportación Excel.
- **Fase 2 (posterior, fuera de alcance actual):** Plantilla oficial y generación/descarga del oficio PDF. Regla de negocio invariable ya definida: **firmante/gerente, cargo, iniciales del gerente y analista, pie de página y fecha (`YYYYMMDD`) siempre toman los valores vigentes al momento de emitir o reimprimir el PDF**, por lo que **no** se congelan en la base de datos por solicitud.

---

## 2. Objetivos, No-Objetivos y Anti-Objetivos

### Objetivos (Fase 1)
- Mantener `ruralidad/` independiente de `gestor-multimedia` y limitar los cambios en `monolith-backend` exclusivamente al micro-fix autorizado de 2 bugs reales (Sección 3.1).
- Reproducir fielmente en el **`plugin`** los 2 pasos, campos, iconos, placeholders, colores y flujo de las capturas de referencia:
  - Paso 1: 6 campos obligatorios de Datos Personales (prefijo cédula `V-`/`E-`, Entidad Federal desde DPT, operadora celular venezolana + 7 dígitos).
  - Paso 2: Subformulario para añadir 1..N períodos laborales con cascada DPT (`Estado → Municipio → Parroquia`), `Centro poblado / Sector / Caserío` e `Institución educativa donde trabaja`, tabla dinámica editable/eliminable y envío único a `POST /api/v1/public/forms/:slug/entries`.
- Proveer la **`web de analista`** bajo el subpath `/ruralidad` (sin proxy `/api`) con:
  - Login contra `monolith-backend` (JWT + cookie `SameSite=Strict` + auto-refresh 401 + logout).
  - Bandeja paginada filtrable por estado (`NEW`, `VALID`, `INVALID`) y mes (`YYYY-MM`), más **búsqueda global por cédula** (y nombre/oficio) en todo el historial aprovechando el filtrado dinámico de columnas de la Tabla Abierta vinculada (`GET /t/:shortCode`).
  - Alertas en tiempo real vía SSE (`GET /api/v1/notifications/stream`) con suscripción al formulario.
  - Vista de detalle con datos del solicitante y períodos en **solo lectura**, copiado rápido de correo y teléfono para aviso externo, dictamen por período (`es_rural`, `poblacion`, `censo`) y sellado Write-Once con confirmación explícita:
    - **Aprobar (`VALID`):** genera automáticamente el `numero_oficio` en formato `<CC>-<0000001>` (código INE de 2 dígitos del estado + correlativo secuencial de 7 dígitos en orden), guarda `es_rural`, `poblacion`, `censo` por período y `observaciones` opcionales.
    - **Descartar (`INVALID`):** exige `observaciones` con el motivo del rechazo, no asigna `numero_oficio` ni valores por período; el analista notifica manualmente al solicitante.
  - Descarga Excel multi-hoja (`.xlsx`) desde `GET /api/v1/forms/:id/export`.
- Proveer el script idempotente `scripts/setup-form.mjs` para crear/verificar el `FormDefinition` en `monolith-backend` vía `.env`.
- Empaquetar el **`plugin`** en un `.zip` estándar de WordPress con página de ajustes en WP Admin y shortcode `[ruralidad_solicitud]`.

### No-Objetivos (Fase 1)
- Diseño, maquetación y generación del oficio PDF final (Fase 2).
- Envío automático de correos o mensajes de WhatsApp al ciudadano.
- Edición de los datos del solicitante desde la **`web de analista`** (datos erróneos → descartar como `INVALID`).
- Carga manual de solicitudes o pegado de texto desde WhatsApp.
- Portal público de consulta de estatus por parte del ciudadano.

### Anti-Objetivos
- **Fuga de CSS en WordPress:** que el tema activo rompa tipografía, inputs, colores o tablas del **`plugin`**.
- **Proxy PHP en WordPress:** colapsaría el límite de 60 req/min por IP del backend detrás de la IP única del servidor WordPress.
- **Sellado accidental sin confirmación:** `PATCH /resolve` es estrictamente Write-Once (`409 ENTRY_ALREADY_RESOLVED`); un clic sin confirmación es irreversible.
- **Bloquear rechazos por esquema rígido:** declarar `numero_oficio` como `required: true` en el esquema del backend bloquearía las resoluciones `INVALID`.
- **Romper rutas bajo `/ruralidad`:** hardcodear rutas en `/` provocaría 404 en assets o navegación SPA al desplegar en `*.gob.ve/ruralidad`.
- **Congelar metadatos del PDF en BD:** gerente, analista, cargo, pie de página y fecha deben quedar libres para reflejar siempre los datos actuales en Fase 2.

---

## 3. Restricciones, Micro-Fix Autorizado y Contratos de `monolith-backend`

### 3.1. Micro-Fix Quirúrgico Autorizado en `monolith-backend` (Opción B)
Durante la auditoría técnica se verificaron 2 bugs reales en `monolith-backend` que impedían el listado completo y el SSE cross-origin; el usuario autorizó corregir únicamente estos dos archivos respetando estrictamente `monolith-backend/AGENTS.md` (sin alterar tests congelados, añadiendo tests nuevos para ambos fixes, corriendo `npm test`, `npm run build`, `npm audit` y `npm run openapi:export`):

1. **[forms.schemas.ts](file:///c:/Users/Windows%2011/Documents/pro-n/E/monolith-backend/src/modules/forms/forms.schemas.ts#L253-L266) (`listEntriesRouteSchema`):** añadir `additionalProperties: true` en `entryPayload`, `resolutionPayload` y en `items` (e incluir `resolvedBy`), igual que ya lo tiene `getEntryRouteSchema`, para evitar que `fast-json-stringify` de Fastify 5 vacíe los payloads a `{}` en el listado.
2. **[notifications.sse.ts](file:///c:/Users/Windows%2011/Documents/pro-n/E/monolith-backend/src/modules/notifications/notifications.sse.ts#L17-L22) (`registerClient`):** copiar las cabeceras preparadas por `@fastify/cors` desde `reply.getHeaders()` hacia `reply.raw.setHeader(...)` antes de llamar a `reply.raw.flushHeaders()`, habilitando SSE cross-origin directo sin proxy.

### 3.2. Restricciones Operativas, Entorno Verificado en Producción y Seguridad
- **Entorno en vivo verificado (`divulgacion.ine.gob.ve`):**
  - `API_BASE_URL` = **`http://divulgacion.ine.gob.ve/api/v1`** (el proxy inverso del servidor monta todo `monolith-backend` bajo `/api/v1`; **NUNCA** se debe recortar `/api/v1` al normalizar `baseUrl`, igual que hace `gestor-multimedia`). Ejemplo: login es `${baseUrl}/api/v1/auth/login` y tabla DPT es `${baseUrl}/t/LbSczxHwXc`.
  - **Carpeta creada:** `Arold` (`21dab2ab-b804-4297-976d-9e1880505611`) → **`solicitudes`** (`dacbe08a-3689-41e9-ac0e-727a5b40a14e`, tipo `TABLE`, `isPrivate: true`).
  - **Formulario creado y vinculado:** `Solicitud de Constancia de Ruralidad` — `id: a8bdc1f6-2078-48c5-8d11-24f4a079fdc7`, `slug: solicitud-ruralidad`, `linkedTableId: 0aa94e31-564c-4793-a857-a7027a9da48c` (`linkedTable.shortCode: YA1Dnd6z8o`, 24 columnas verificadas).
  - **Tabla DPT verificada:** `shortCode: LbSczxHwXc`, `rootId: entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d`, columnas `id`, `name`, `code` (`01`..`25`, con `24 = La Guaira` y `25 = Dependencias`), `father`.
- **Nota de sesión en HTTP (`http://divulgacion.ine.gob.ve`):** el backend actual corre con `NODE_ENV=production` y fija `Secure: true` en la cookie `refreshToken` ([users.routes.ts](file:///c:/Users/Windows%2011/Documents/pro-n/E/monolith-backend/src/modules/users/users.routes.ts#L49)). Mientras el dominio opere por `http://` sin TLS, los navegadores no envían cookies `Secure` en HTTP; en cuanto pase a `https://` funcionará el refresh automático por cookie, y mientras tanto la **`web de analista`** manejará limpiamente un `401` redirigiendo al login sin loops infinitos.
- **CORS y dominio:** el sitio WordPress y `divulgacion.ine.gob.ve/ruralidad` (y `localhost` en pruebas) se conectan directo a `API_BASE_URL` sin proxy Nginx.
- **Permisos RBAC:** los analistas con rol `COLLABORATOR` requieren permiso `EDIT` explícito sobre la carpeta `solicitudes` (`dacbe08a-3689-41e9-ac0e-727a5b40a14e`) para poder resolver (`PATCH /resolve`); `Arold` (`MANAGER` propietario) y `ADMIN` ya lo poseen.
- **Validación estricta de `resolutionPayload`:** `forms.validator.ts` descarta cualquier clave top-level que no esté en `resolutionFieldsSchema`.
- **Nota de privacidad sobre Tabla Abierta (`/t/:shortCode`):** el `shortCode` de la tabla de respuestas se obtiene dinámicamente tras autenticarse (`form.linkedTable.shortCode`) y **nunca** se expone en el **`plugin`** público ni se hardcodea en código fuente.

### 3.3. Contratos HTTP Consumidos
| Uso | Método y Ruta | Auth | Parámetros / Body clave | Respuesta verificada |
|---|---|---|---|---|
| Tabla DPT (cascada + código INE) | `GET /t/:dptShortCode` | Pública | `?father=<id\|null>&format=rows&limit=250` | `Array<{ id, name, code?, father, ... }>` |
| Envío público (**`plugin`**) | `POST /api/v1/public/forms/:slug/entries` | Pública (60/min IP) | JSON acorde a `entryFieldsSchema` | `201`: `{ id, status: "NEW", createdAt }` |
| Alta de formulario (`setup-form`) | `POST /api/v1/forms` | JWT o `X-API-Key` | `{ slug, title, folderId, entryFieldsSchema, resolutionFieldsSchema, allowedResolutionStates }` | `201`: `FormDefinition` con `id`, `slug`, `linkedTable` |
| Resolver formulario por slug | `GET /api/v1/forms/:slug` | Bearer JWT | — | `200`: `FormDefinition` (incluye `id` y `linkedTable.shortCode`) |
| Login analista | `POST /api/v1/auth/login` | Pública (5/min) | `{ username, password }` | `200`: `{ token, user }` + cookie `refreshToken` |
| Renovar JWT | `POST /api/v1/auth/refresh` | Cookie `refreshToken` | `credentials: 'include'` | `200`: `{ token, user }` |
| Perfil activo | `GET /api/v1/auth/me` | Bearer JWT | — | `200`: `{ user }` |
| Cerrar sesión | `POST /api/v1/auth/logout` | Bearer JWT | `credentials: 'include'` | `200`: `{ message }` |
| Bandeja paginada | `GET /api/v1/forms/:formId/entries` | Bearer JWT | `?status=NEW\|VALID\|INVALID&month=YYYY-MM&page=1&limit=25` | `200`: `{ entries, total, page, limit, totalPages, meta }` con `entryPayload`, `resolutionPayload` y `resolvedBy` completos |
| Búsqueda global por cédula / oficio y correlativo | `GET /t/:linkedTableShortCode` | Capability URL (obtenida tras login) | `?search=<texto>&status=&format=rows&limit=5000` o `?cedula=<exact>&format=rows` o `?status=VALID&select=entryId,numero_oficio&format=rows&limit=5000` | `200`: `Array<Record<string, unknown>>` filtrado en servidor (~2 ms) |
| Detalle individual | `GET /api/v1/forms/entries/:entryId` | Bearer JWT | — | `200`: entrada completa + `mergedPayload` + `resolvedBy` |
| Resolver (Write-Once) | `PATCH /api/v1/forms/entries/:entryId/resolve` | Bearer JWT (`EDIT`) | `{ status: "VALID"\|"INVALID", resolutionPayload }` | `200`: entrada sellada + `mergedPayload`; `409` si ya resuelta |
| Exportar Excel / CSV | `GET /api/v1/forms/:formId/export` | Bearer JWT | `?format=xlsx&month=YYYY-MM&status=` | `200`: binario `.xlsx` (2 hojas: `Solicitudes` y `Detalle_periodos`) |
| Alertas en vivo (SSE) | `GET /api/v1/notifications/stream` | Bearer JWT (vía `fetch`) | `text/event-stream` | Eventos `notification` (`FORM_ENTRY_NEW`, `FORM_ENTRY_RESOLVED`) |
| Suscripción a alertas | `GET / POST / DELETE /api/v1/forms/:formId/subscribe(subscription)` | Bearer JWT | `{ notifyOnNewEntry: true, notifyOnResolution: true }` | `200`: estado de suscripción |

---

## 4. Enfoques Considerados

Se descartó de entrada usar un proxy PHP en WordPress (porque CORS está resuelto y agruparía todas las peticiones públicas bajo la misma IP rompiendo el rate limit de 60/min), quedando dos enfoques reales:

### Enfoque A (Elegido por el usuario): Monorepo ligero en `ruralidad/` con `shared/` + React/Vite para ambos
```plaintext
ruralidad/
├── package.json              # npm workspaces: shared, plugin/frontend, web-analista
├── shared/                   # Contratos TS, esquema del form, validadores, catálogo códigos INE, cliente DPT, cálculo de correlativo de oficio
├── plugin/                   # Plugin WordPress (PHP + ajustes WP Admin + shortcode + assets compilados + script .zip)
│   └── frontend/             # App React + TypeScript + Vite (compila bundle IIFE aislado -> plugin/assets/)
├── web-analista/             # App SPA React + TypeScript + Vite + TanStack Query (base: /ruralidad/) + Dockerfile/Nginx
└── scripts/
    └── setup-form.mjs        # Script idempotente para crear/verificar FormDefinition en monolith-backend
```
- **Trade-offs:** Requiere `npm run build:plugin` / `npm run package:plugin` para empaquetar el `.zip` (~55 KB gzip), a cambio de contrato único compartido, pruebas unificadas con Vitest, aislamiento visual total en WordPress y mismo stack que `gestor-multimedia`.

### Enfoque B (Descartado): `plugin` en PHP + JS/CSS vanilla sin compilación + `web-analista` en React/Vite
- **Trade-offs:** ~15 KB y editable directo en texto plano en WordPress, pero duplica el contrato de columnas, validaciones y cascada DPT entre JS vanilla y TypeScript, dificultando mantenimiento y pruebas.

---

## 5. Modelo de Datos, Tablas y Numeración de Oficios

### Cantidad de tablas en `monolith-backend`
1. **1 Tabla Abierta nueva (automática):** generada por `monolith-backend` al registrar el `FormDefinition` dentro de la carpeta `TABLE`. Expande automáticamente cada período en una fila (`entryId` + `itemIndex`) y al exportar a `.xlsx` genera **2 hojas** (`Solicitudes` y `Detalle_periodos`).
2. **1 Tabla existente (solo lectura):** tabla **DPT** (`/t/:dptShortCode`) para Entidad Federal, Estado, Municipio, Parroquia y código INE de estado (`code`).
3. **0 tablas adicionales** para metadatos variables del PDF (gerente, analista, pie de página, fecha).

### Esquema oficial del formulario (`POST /api/v1/forms`)
- `slug`: `"solicitud-ruralidad"` (configurable)
- `title`: `"Solicitud de Constancia de Ruralidad"`
- `allowedResolutionStates`: `["VALID", "INVALID"]`

#### `entryFieldsSchema` (llenado por el usuario en el `plugin`)
| `name` | `label` | `type` | `required` | Reglas de validación |
|---|---|---|---|---|
| `nombres_apellidos` | Nombres y Apellidos | `string` | `true` | Mínimo 3 caracteres (trim) |
| `cedula` | Cédula de Identidad | `string` | `true` | Formato `^(V\|E)-\d{6,9}$` (prefijo + dígitos) |
| `correo` | Correo Electrónico | `string` | `true` | Formato email válido |
| `entidad_federal` | Entidad Federal | `string` | `true` | Nombre seleccionado desde Estados DPT |
| `telefono` | Teléfono celular | `string` | `true` | Formato `^(0412\|0414\|0416\|0424\|0426)-\d{7}$` (`string` para no perder el `0`) |
| `direccion` | Dirección de Habitación | `string` | `true` | Mínimo 5 caracteres (trim) |
| `periodos` | Períodos y Ubicaciones Geográficas | `array` | `true` | Mínimo 1 elemento |

#### `periodos.itemsSchema` (subcampos del usuario en el `plugin`)
| `name` | `label` | `type` | `required` | Reglas |
|---|---|---|---|---|
| `anio_inicio` | Año de inicio | `number` | `true` | Entero 4 dígitos (`1950 <= anio_inicio <= añoActual`) |
| `anio_culminacion` | Año de culminación | `number` | `true` | Entero 4 dígitos (`anio_culminacion >= anio_inicio` y `<= añoActual + 1`) |
| `estado` | Estado | `string` | `true` | Cascada DPT |
| `municipio` | Municipio | `string` | `true` | Cascada DPT |
| `parroquia` | Parroquia | `string` | `true` | Cascada DPT |
| `centro_poblado` | Centro poblado / Sector / Caserío | `string` | `true` | Mínimo 2 caracteres |
| `institucion_educativa` | Institución educativa donde trabaja | `string` | `true` | Mínimo 3 caracteres |

#### `periodos.resolutionItemsSchema` (subcampos del analista en la `web de analista`)
| `name` | `label` | `type` | `required` | Reglas |
|---|---|---|---|---|
| `es_rural` | Es Rural | `boolean` | `true` | `true` (Sí) / `false` (No) — selección explícita obligatoria en UI |
| `poblacion` | Población | `number` | `true` | Entero `>= 0` |
| `censo` | Censo | `string` | `true` | `options: ["2001", "2011"]` — restringido a `"2001"` o `"2011"` |

#### `resolutionFieldsSchema` (generales del analista)
| `name` | `label` | `type` | `required` | Reglas |
|---|---|---|---|---|
| `numero_oficio` | N° de Oficio | `string` | `false` (en backend) | **Obligatorio en UI al aprobar (`VALID`)**, formato `^\d{2}-\d{7}$`; `null` al descartar (`INVALID`) |
| `observaciones` | Observaciones / Motivo | `string` | `false` (en backend) | Opcional al aprobar (`VALID`); **obligatorio en UI al descartar (`INVALID`)** (mínimo 5 caracteres) |

### Regla de generación de `numero_oficio` (`<CC>-<0000001>`)
- **Prefijo `<CC>` (código INE de 2 dígitos del estado):** `01` = Distrito Capital, `02` = Amazonas, `03` = Anzoátegui, `04` = Apure, `05` = Aragua, `06` = Barinas, `07` = Bolívar, `08` = Carabobo, `09` = Cojedes, `10` = Delta Amacuro, `11` = Falcón, `12` = Guárico, `13` = Lara, `14` = Mérida, `15` = Miranda, `16` = Monagas, `17` = Nueva Esparta, `18` = Portuguesa, `19` = Sucre, `20` = Táchira, `21` = Trujillo, `22` = Yaracuy, `23` = Zulia, `24` = La Guaira (Vargas), `25` = Dependencias (Dependencias Federales).
  - Se intenta leer el campo `code` de la tabla DPT y se respalda con este mapa oficial completo en `shared/` (normalizado sin acentos ni mayúsculas).
  - **Regla vigente (corregida vía RCA 2026-11-28):** el estado por defecto para `<CC>` se toma de la **Entidad Federal de residencia del solicitante (`entidad_federal`)** (con fallback a `periodos[0].estado` y finalmente `'01'`), y en el modal de confirmación se muestra la residencia esperada junto con una advertencia si el prefijo elegido difiere de ella.
- **Correlativo secuencial (`0000001`, `0000002`, ...):**
  - Al abrir el modal de aprobación (y justo antes de enviar `PATCH /resolve`), la **`web de analista`** consulta `GET /t/:linkedTable.shortCode?status=VALID&select=entryId,numero_oficio&format=rows&limit=5000`, filtra los oficios con el prefijo `<CC>-`, extrae el máximo correlativo existente y calcula `max + 1` con 7 dígitos rellenos con ceros (arrancando en `<CC>-0000001` si es el primero de ese estado).
  - **Decisión propuesta:** el correlativo es **independiente por estado** (`01-0000001`, `15-0000001`, ...) y en el modal de confirmación se permite ajustar manualmente el número inicial si el departamento necesita continuar desde un libro físico existente (ej. `15-0039641`), validando `^\d{2}-\d{7}$` y advirtiendo si el código ya existe en la tabla.
  - *Nota técnica:* sin un contador atómico nuevo en PostgreSQL, existe una ventana mínima de carrera si dos analistas aprueban para el mismo estado en el mismo segundo; re-consultar justo antes de enviar reduce drásticamente esa probabilidad dentro del alcance sin tablas extra.

### Payloads exactos de resolución
- **Aprobación (`VALID`):**
  ```json
  {
    "status": "VALID",
    "resolutionPayload": {
      "numero_oficio": "15-0000001",
      "observaciones": "",
      "periodos": [
        { "es_rural": true, "poblacion": 850, "censo": "2011" }
      ]
    }
  }
  ```
- **Descarte (`INVALID`):**
  ```json
  {
    "status": "INVALID",
    "resolutionPayload": {
      "numero_oficio": null,
      "observaciones": "Centro poblado no corresponde a la parroquia indicada.",
      "periodos": []
    }
  }
  ```
  (Verificado en `forms.validator.ts`: `periodos: []` es aceptado y `mergeEntryAndResolutionPayload` conserva los períodos originales intactos.)

---

## 6. Diseño del `plugin` (WordPress — Usuario Final)

### Referencias visuales oficiales (Capturas 1 y 2)
````carousel
![Captura 1 — Paso 1: Datos Personales](C:/Users/Windows 11/.gemini/antigravity/brain/430d9ac7-af4b-4f91-9edc-26c300f64461/.user_uploaded/media_1795745045385_923cc3f0.png)
<!-- slide -->
![Captura 2 — Paso 2: Períodos y Ubicación Geográfica](C:/Users/Windows 11/.gemini/antigravity/brain/430d9ac7-af4b-4f91-9edc-26c300f64461/.user_uploaded/media_1795745104798_cc38722d.jpg)
````

### Especificación visual y textual exacta (auto-contenida)
- **Paleta y estilo:** Tarjeta blanca (`#ffffff`) con borde sutil (`#e2e8f0`), sombra suave y línea superior azul institucional; primario azul (`#1d4ed8` / `#2563eb` con degradado en CTA), éxito/acción añadir en verde (`#059669` / `#10b981`), texto principal oscuro (`#0f172a`), subtítulos y placeholders en gris (`#64748b` / `#94a3b8`), asterisco obligatorio en rojo (`#ef4444`).
- **Stepper superior de 2 columnas:**
  - `1 Datos Personales` (círculo azul en paso 1; círculo verde al pasar al paso 2) | `2 Períodos y Ubicación` (círculo gris en paso 1; círculo azul + borde inferior azul en paso 2).
- **Paso 1 — «Paso 1: Información del Solicitante»** (*"Ingrese los datos de identificación de quien solicita la certificación."*):
  - Fila 1 (2 cols): `Nombres y Apellidos *` (`Ej. Juan Carlos Pérez`, ícono usuario) | `Cédula de Identidad *` (select prefijo `V-` / `E-` unido a input `12345678`, ícono credencial).
  - Fila 2 (2 cols): `Correo Electrónico *` (`ejemplo@correo.com`, ícono sobre) | `Entidad Federal (Estado de Residencia) *` (`Seleccione su entidad federal...`, ícono mapa, select alimentado por DPT).
  - Fila 3 (ancho completo): `Teléfono celular *` (select prefijo `0412` / `0414` / `0416` / `0424` / `0426` unido a input `1234567`).
  - Fila 4 (ancho completo): `Dirección de Habitación *` (textarea: `Indique sector, calle, número o punto de referencia...`).
  - Pie alineado a la derecha: botón primario azul `Continuar a períodos y ubicación >`.
- **Paso 2 — «Paso 2: Períodos y Ubicación Geográfica»** (*"Llene los datos de período y ubicación y haga clic en «Añadir Otro Lugar de Trabajo». Puede registrar uno o varios lugares."*):
  - Recuadro punteado interno con cabecera `+ Periodo de Trabajos` a la izquierda y botón verde `+ Añadir Otro Lugar de Trabajo` a la derecha:
    - Fila 1 (2 cols): `Año de inicio *` (`Ej. 2016`, ícono reloj) | `Año de culminación *` (`Ej. 2026`, ícono reloj).
    - Fila 2 (2 cols): `Estado *` (`Seleccione el estado...`) | `Municipio *` (`Seleccione primero un estado...`, deshabilitado hasta elegir estado).
    - Fila 3 (2 cols): `Parroquia *` (`Seleccione primero un municipio...`, deshabilitado hasta elegir municipio) | `Centro poblado / Sector / Caserío *` (`Ej. El Castrero / Caserío Las Flores`, ícono pin).
    - Fila 4 (ancho completo): `Institución educativa donde trabaja *` (`Ej. Escuela Básica Rural...`).
  - Sección tabla: título `Períodos y Ubicaciones Registradas` + pill contador `0 registros`.
    - Columnas: `#`, `PERÍODO`, `ESTADO`, `MUNICIPIO`, `PARROQUIA`, `CENTRO POBLADO`, `INSTITUCIÓN EDUCATIVA`, `ACCIONES` (editar / eliminar).
    - Estado vacío: ícono calendario + *"No ha añadido ningún período geográfico aún."* + *"Complete los campos de arriba y presione «Añadir Otro Lugar de Trabajo»."*
  - Pie (izquierda y derecha): botón secundario `< Volver al Paso 1` y botón primario azul `Enviar Solicitud de Ruralidad` (ícono avión de papel).
- **Pantalla post-envío:** tarjeta de confirmación con el código de solicitud (`id`), fecha de envío, resumen de solicitante y períodos registrados, botón copiar código y botón `Registrar nueva solicitud`.
- **Resguardo UX:** si el usuario tiene campos del subformulario de período parcialmente llenos al pulsar `Enviar Solicitud de Ruralidad`, mostrar aviso recordándole pulsar `+ Añadir Otro Lugar de Trabajo` antes de enviar para evitar pérdida de datos.

### Integración WordPress (`ruralidad/plugin/`)
- Carpeta instalable: `ruralidad-solicitud/` (generada en `dist/ruralidad-solicitud.zip` vía script Node multiplataforma `npm run package:plugin`).
- **Ajustes en WP Admin (*Ajustes → Solicitud de Ruralidad*):** URL base del backend, slug del formulario (`solicitud-ruralidad`), shortCode tabla DPT (`LbSczxHwXc`), ID raíz DPT (`entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d`, vacío → `father=null`).
- **Shortcode:** `[ruralidad_solicitud]` (atributos opcionales `slug`, `api`, `dpt`, `dpt_root`). Encola `assets/ruralidad-solicitud.js` y `assets/ruralidad-solicitud.css` **solo** en páginas que incluyan el shortcode.
- **Aislamiento visual *(Decisión propuesta)*:** montar React en un **Shadow DOM** abierto inyectando la hoja de estilos compilada dentro del Shadow Root para blindar la UI ante cualquier tema de WordPress.

---

## 7. Diseño de la `web de analista` (`*.gob.ve/ruralidad`)

### Enrutamiento, Base Path y Despliegue (Sin Proxy)
- `vite.config.ts`: `base: process.env.VITE_BASE_PATH || '/ruralidad/'`.
- React Router: `basename={import.meta.env.BASE_URL}` con rutas:
  - `/ruralidad/login`
  - `/ruralidad/` (bandeja de solicitudes)
  - `/ruralidad/solicitudes/:entryId` (detalle y dictamen Write-Once)
- Variables de entorno (`.env.example`):
  - `VITE_API_BASE_URL` (ej. `http://divulgacion.ine.gob.ve/api/v1` o `http://localhost:8080`)
  - `VITE_FORM_SLUG` (`solicitud-ruralidad`)
  - `VITE_DPT_SHORT_CODE` (`LbSczxHwXc`)
  - `VITE_DPT_ROOT_ID` (`entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d`)
  - `VITE_BASE_PATH` (`/ruralidad/`)
- `Dockerfile` (multi-stage Node → Nginx Alpine) + `nginx.conf` sirviendo estáticos bajo `/ruralidad/` con fallback SPA a `/ruralidad/index.html` (sin `proxy_pass` hacia `/api`).

### Sesión, Resolución del Formulario y Alertas SSE
- Cliente HTTP con `Bearer JWT` + `credentials: 'include'`, cola única de refresh `401 → POST /api/v1/auth/refresh`, decodificación RFC 7807 y logout (`POST /api/v1/auth/logout`).
- Al autenticar, consulta `GET /api/v1/forms/:slug` para obtener `formId` (UUID) y `linkedTable.shortCode`. Si responde `404` o `403`, muestra vista de diagnóstico clara.
- Conexión SSE directa (`fetch` + `ReadableStream` con `Authorization: Bearer`) a `GET /api/v1/notifications/stream` + control de suscripción al formulario (`POST/DELETE /api/v1/forms/:id/subscribe`). Al recibir `FORM_ENTRY_NEW` o `FORM_ENTRY_RESOLVED`, invalida caché de TanStack Query y muestra notificación sutil.

### Bandeja de Solicitudes y Búsqueda Global por Cédula
- Pestañas de estado: **Pendientes (`NEW`)** (inicial), **Aprobadas (`VALID`)**, **Descartadas (`INVALID`)**, **Todas**.
- Filtros:
  - **Buscador global por cédula** (acepta dígitos `24087712` o completa `V-24087712`, y también coincide con nombre o número de oficio): cuando el buscador tiene texto, consulta en vivo `GET /t/:linkedTable.shortCode?search=<q>&status=<si no es Todas>&format=rows&limit=5000`, reagrupa las filas de períodos por `entryId` en solicitudes únicas (respetando el filtro de mes si está activo) y muestra resultados de **todo el historial** sin importar la página.
  - **Sin texto de búsqueda:** usa `GET /api/v1/forms/:formId/entries?status=&month=&page=&limit=25` con paginación real del backend.
  - Selector de mes (`YYYY-MM`), botón recargar y botón **Exportar Excel (`.xlsx`)** (descarga multi-hoja respetando estado y mes activos).

### Vista de Detalle y Resolución Write-Once
- Carga `GET /api/v1/forms/entries/:entryId` (`entryPayload`, `resolutionPayload`, `mergedPayload`, `status`, `resolvedBy`).
- **Bloque 1 — Solicitante (solo lectura):** los 6 campos personales + botón de **copiar en 1 clic** junto a `Correo Electrónico` y `Teléfono celular`.
- **Bloque 2 — Períodos (solo lectura) + Dictamen del Analista:**
  - Columnas solicitante (solo lectura): `#`, `Período`, `Estado`, `Municipio`, `Parroquia`, `Centro Poblado`, `Institución Educativa`.
  - Columnas analista (editables solo si `status === "NEW"`):
    - `Es Rural`: selección explícita `Sí` / `No` (sin valor preseleccionado por defecto para evitar sellados accidentales).
    - `Población`: input numérico entero `>= 0`.
    - `Censo`: selector `"2001"` | `"2011"` (por defecto `"2011"`).
- **Bloque 3 — Decisión Write-Once (solo si `status === "NEW"`):**
  - Campo `Observaciones` (opcional al aprobar; obligatorio al descartar).
  - **Aprobar (`VALID`):** valida todos los períodos, calcula el siguiente correlativo `<CC>-<0000001>` según el estado, y abre **modal de confirmación Write-Once** (mostrando el `numero_oficio` calculado —con opción de ajustar código de estado o número inicial si hace falta—, resumen por fila y advertencia de irreversibilidad). Antes de enviar revalida el último correlativo y ejecuta `PATCH /api/v1/forms/entries/:id/resolve`.
  - **Descartar (`INVALID`):** exige `observaciones`, abre **modal de confirmación Write-Once** recordando notificar al solicitante (mostrando su correo/teléfono) y envía `{ status: "INVALID", resolutionPayload: { numero_oficio: null, observaciones, periodos: [] } }`.
  - Manejo explícito de `409 ENTRY_ALREADY_RESOLVED`: recarga la entrada e informa que otro analista ya la selló.
- **Bloque 4 — Solicitud Sellada (`VALID` / `INVALID`):** muestra badge de estado, `numero_oficio` (con botón copiar), `observaciones`, fecha de resolución y `resolvedBy.username`.
- **Preparación Fase 2 (PDF):** se mantiene el tipo `OfficePdfMetadata` (firmante, cargo, iniciales gerente/analista, pie de página y fecha dinámica `YYYYMMDD`, basado en la referencia de metadatos del oficio) listo en `shared/` sin mostrar botones deshabilitados de "próximamente" en la interfaz de Fase 1.

---

## 8. Script de Vinculación (`scripts/setup-form.mjs`)

- Ejecutable con `npm run setup:form` desde `ruralidad/`.
- Lee `API_BASE_URL`, credenciales (`API_KEY`, `AUTH_TOKEN`, o `ADMIN_USERNAME` + `ADMIN_PASSWORD`), `TABLE_FOLDER_ID`, `FORM_SLUG` y `FORM_TITLE` desde `ruralidad/scripts/.env` (ignorado en `.gitignore`, con `.env.example`).
- Idempotente: verifica `GET /api/v1/forms/:slug`; si existe imprime `id`, `slug` y `linkedTable.shortCode`; si responde `404` crea el formulario con `POST /api/v1/forms` usando el esquema oficial de `shared/`.

---

## 9. Resumen de Decisiones Propuestas por el Arquitecto

*(Revisa esta lista antes de aprobar; podemos ajustar cualquiera de estos puntos sin costo ahora.)*

1. **Estado por defecto para el prefijo `<CC>` del `numero_oficio`:** se toma de la Entidad Federal de residencia del solicitante (`entidad_federal`, con fallback a `periodos[0].estado` y luego `'01'`), y el modal de aprobación advierte si se cambia manualmente a un código distinto.
2. **Correlativo por estado con ajuste opcional:** la secuencia `0000001, 0000002, ...` se calcula de forma independiente por prefijo de estado `<CC>` a partir del máximo existente en la Tabla Abierta (y permite editar el número en el modal de confirmación por si necesitan continuar una numeración física previa como `15-0039640`).
3. **Aislamiento CSS del `plugin` con Shadow DOM:** evita que cualquier tema o maquetador de WordPress rompa la estética de las capturas.
4. **Selección explícita de `es_rural` (`Sí`/`No`) sin valor preseleccionado** en la **`web de analista`** (evita errores irreversibles); `censo` sí precargado en `"2011"` y cambiable a `"2001"`.
5. **Sin botones deshabilitados de "PDF próximamente" en Fase 1:** la estructura de datos queda lista internamente para activar Fase 2 sin ensuciar la UI operativa.

---

## 10. Qué Queda a Criterio del Constructor

- Descomposición interna de componentes, hooks y estilos (manteniendo archivos cohesivos `<= 300` líneas).
- Librerías livianas de soporte visual (`lucide-react`, CSS Modules / tokens semánticos, modales accesibles).
- Script Node multiplataforma para empaquetar `ruralidad-solicitud.zip` sin depender de utilidades externas en Windows.
- Suite de pruebas automatizadas (Vitest + Testing Library en `ruralidad/`, y tests unitarios/integrados nuevos en `monolith-backend` para las 2 correcciones de Opción B).
