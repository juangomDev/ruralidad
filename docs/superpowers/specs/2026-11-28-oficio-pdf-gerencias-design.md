# Diseño Técnico y Funcional — Fase 2 `ruralidad`: Generador de Oficio PDF (1:1 con `pdf-v2`) y Tabla de Gerencias por Entidad

**Fecha:** 2026-11-28  
**Estado:** Listo para aprobación (revisado con Builder Check)  
**Ubicación del proyecto:** `c:\Users\Windows 11\Documents\pro-n\E\ruralidad`  
**Alcance:** `ruralidad/shared`, `ruralidad/web-analista` y `ruralidad/scripts` (**cero cambios en `monolith-backend`, `gestor-multimedia` ni `ruralidad/plugin`**)

---

## 1. Intención y el Porqué

Los analistas del INE ya reciben, buscan y sellan (`VALID` / `INVALID`) las solicitudes de **Constancia de Ruralidad** en `ruralidad/web-analista`, pero aún necesitan emitir y reimprimir el **Oficio PDF oficial** que anteriormente se generaba de forma manual en `pdf-v2/`.

Esta Fase 2 cierra el ciclo operativo completo con dos requisitos clave definidos por el usuario:
1. **Paridad visual estricta del PDF:** el documento PDF generado debe verse **igual que el de `pdf-v2`** (membrete, marca de agua, márgenes, tipografías, textos legales, tabla de 6 columnas, firma y pie de página). La interfaz de `web-analista` **no** imita la UI antigua de `pdf-v2`; conserva su estética actual *Archivo Editorial* (claro/oscuro).
2. **Metadatos del oficio vivos y por Entidad Federal:** en el INE, el firmante, su cargo, la ciudad y el pie de página cambian según la Gerencia Estadal (Distrito Capital/Caracas, Miranda, Lara, etc.) y pueden cambiar con el tiempo si se reemplaza al gerente. Por eso **no se congelan en cada `FormEntry`**, sino que se leen en vivo desde una tabla compartida (`gerencias-oficio.json`) en `monolith-backend` usando el código de estado del `N° de Oficio`.

---

## 2. Objetivos, No-Objetivos y Anti-Objetivos

### Objetivos
- **Paridad visual 1:1 del PDF respecto a `pdf-v2`:** portar exactamente el layout `jsPDF` (`letter`, `612×792 pt`, margen `72 pt`, `Helvetica` con incremento `+2 pt`, logo INE superior izquierdo, marca de agua rotada `32°` al `18%`, Página 1 Comunicación Oficial, Página 2 `POBLACIÓN DE CENTROS POBLADOS` con las 6 columnas `Centro Poblado | Entidad | Municipio | Parroquia | Población | Censo`, Nota Censal histórica, Fuente INE, firma y código de archivo).
- **Tabla centralizada `gerencias-oficio.json` en `monolith-backend` (0 cambios de backend):** almacenada en la misma carpeta `solicitudes` (`form.folderId`) aprovechando los endpoints existentes de tablas `.json` (`POST /api/v1/tables`, `GET /api/v1/tables`, `GET /t/:shortCode?format=rows` y Hot-Swap `PUT /api/v1/tables/:id`).
- **Catálogo de las 25 entidades INE (`01`..`25`):**
  - **`01` Distrito Capital** corresponde a **Sede Central / Caracas — Arold Santana** (`AS`, `Gerente de Servicios de Atención al Usuario`, pie oficial Torre Británica) y funciona también como **respaldo oficial** cuando alguna entidad `02`..`25` todavía no tenga firmante cargado.
- **Selección automática por el código de estado del `N° de Oficio` (Regla B):** al abrir o descargar un oficio `CC-NNNNNNN`, se extraen los 2 primeros dígitos `CC` y se busca la fila `codigo_entidad === CC` en `gerencias-oficio.json` (con respaldo automático a `01` si esa fila no tiene firmante configurado, y con selector manual en la vista previa por si se requiere cambiar puntualmente).
- **Código de archivo dinámico (`XX/yy YYYYMMDD`):**
  - `XX` (mayúsculas): iniciales del firmante de la entidad seleccionada (ej. `AS`).
  - `yy` (minúsculas): iniciales del colaborador/analista que genera el PDF y responde la solicitud (ej. `sg`), recordadas por usuario en `localStorage` y editables antes de descargar.
  - `YYYYMMDD`: fecha local del día en que se emite o reimprime el PDF.
- **Fechas reales y vivas:**
  - `fechaSolicitud`: fecha real de envío de la solicitud (`entry.createdAt`), formateada en español (`28 de noviembre de 2026`).
  - `fechaEmision`: fecha actual del día de emisión o reimpresión, formateada en español.
- **Todos los períodos aprobados (igual que `pdf-v2`):** el cuadro de Página 2 imprime todas las filas de `mergedPayload.periodos` de la solicitud aprobada (`VALID`), independientemente de si `es_rural` fue `true` o `false`.
- **Editor de Gerencias y Firmantes en `web-analista`:** modal accesible desde `AppShell` (`MANAGER` y `ADMIN` pueden editar y guardar vía Hot-Swap; `COLLABORATOR` visualiza en solo lectura). También se entrega script idempotente `scripts/setup-oficio-config.mjs`.
- **Comparación visual verificable:** generar un PDF de muestra con el código original de `pdf-v2` y otro con el nuevo motor de `ruralidad` usando exactamente los mismos datos de prueba, y comparar ambos página por página antes de cerrar la implementación.

### No-Objetivos
- Modificar `monolith-backend`, `gestor-multimedia` o `ruralidad/plugin`.
- Replicar el wizard antiguo o el importador de WhatsApp de `pdf-v2`.
- Generar PDF para solicitudes en estado `NEW` o `INVALID` (solo `VALID`).
- Guardar cada PDF generado como archivo en `PdfRegistry` de `monolith-backend` (los PDFs se componen bajo demanda para reflejar siempre el firmante y fecha vigentes).
- Gestionar un directorio global de perfiles de colaboradores en PostgreSQL (las iniciales `yy` del analista se gestionan por usuario en el navegador y son editables en el modal de emisión).

### Anti-Objetivos
- **Inflar el bundle inicial:** `jspdf` y los assets Base64 del INE **no** deben cargarse en el arranque de `web-analista`; se cargan mediante `import()` dinámico únicamente al previsualizar o descargar un PDF.
- **Cortar filas en solicitudes largas:** en `pdf-v2`, si una solicitud tuviera muchas filas en la tabla de Página 2, no existía salto de página dentro de la tabla. En `ruralidad`, la tabla debe paginar limpiamente cuando exceda el margen inferior, manteniendo intactas las coordenadas exactas cuando las filas caben en Página 2.
- **Fugas de memoria por `Blob URL`:** toda vista previa en `<iframe>` debe revocar su `ObjectURL` anterior al actualizar o cerrar el modal.
- **Congelar metadatos en `FormEntry`:** nunca modificar `entryPayload` ni `resolutionPayload` al emitir o reimprimir un PDF.

---

## 3. Enfoques Considerados

### Enfoque 1 — Motor `jsPDF` en `web-analista` (carga diferida) + tabla `gerencias-oficio.json` en `monolith-backend` *(Elegido)*
- Empaqueta `jspdf` (`^2.5.2`) en `ruralidad/web-analista` dentro de un chunk diferido (`import()`), portando 1:1 las coordenadas, fuentes, logos y tabla de `pdf-v2/app.js`.
- Almacena las 25 gerencias en una tabla `.json` (`gerencias-oficio.json`) dentro de la carpeta `solicitudes` en `monolith-backend` utilizando los endpoints existentes (`POST /api/v1/tables`, `GET /api/v1/tables`, `GET /t/:shortCode?format=rows`, `PUT /api/v1/tables/:id`).
- **Trade-offs:** Cero cambios/migraciones en backend, vista previa instantánea (~40 ms), funcionamiento 100% offline sin CDN y paridad visual garantizada con `pdf-v2`. A cambio, el control de permisos de escritura sobre `gerencias-oficio.json` frente a un `COLLABORATOR` con permiso `EDIT` en la carpeta `solicitudes` se refuerza a nivel de UI (`MANAGER`/`ADMIN`), ya que en `monolith-backend` `PUT /api/v1/tables/:id` acepta cualquier usuario con `EDIT` en la carpeta.

### Enfoque 2 — Renderizado del PDF en servidor (`monolith-backend`) + tabla Prisma nueva *(Descartado)*
- Nuevo endpoint `GET /api/v1/forms/entries/:id/pdf` y nueva tabla Prisma para gerencias.
- **Trade-offs:** Centraliza el PDF en backend, pero exige migración SQL, redespliegue del servidor ante cualquier ajuste visual, latencia de red en cada vista previa y reescribir desde cero el trazado `jsPDF` ya validado en `pdf-v2`.

---

## 4. Modelo de Datos y Contratos con `monolith-backend`

### 4.1. Tabla `gerencias-oficio.json` (en carpeta `solicitudes`)
Archivo JSON estándar (arreglo de 25 objetos planos), soportado nativamente por `tables.json-parser.ts` de `monolith-backend` (preserva saltos de línea `\n` en `pie_pagina`).

**Nombre canónico del archivo/tabla:** `gerencias-oficio.json`  
**Variable de entorno opcional en `web-analista`:** `VITE_OFICIO_CONFIG_TABLE_NAME` (por defecto `gerencias-oficio.json`) y `VITE_OFICIO_CONFIG_SHORT_CODE` (opcional, acelera lectura directa si se define).

**Columnas exactas (7):**
| Columna | Tipo | Ejemplo (`01`) | Regla / Respaldo |
|---|---|---|---|
| `codigo_entidad` | `string` (`"01"`..`"25"`) | `"01"` | Clave única de 2 dígitos INE (`INE_STATES`) |
| `entidad` | `string` | `"Distrito Capital"` | Nombre oficial del catálogo `INE_STATES` |
| `ciudad` | `string` | `"Caracas"` | Ciudad que precede a la fecha (`Caracas, 28 de noviembre de 2026`); capital por defecto en la semilla inicial |
| `firmante_nombre` | `string` | `"Arold Santana"` | Nombre completo del firmante; vacío `""` en `02`..`25` hasta configurarse |
| `firmante_iniciales` | `string` | `"AS"` | 2–4 letras MAYÚSCULAS; si está vacío y hay `firmante_nombre`, se derivan automáticamente de 1er nombre + 1er apellido |
| `firmante_cargo` | `string` | `"Gerente de Servicios de Atención al Usuario"` | Cargo institucional debajo de la firma |
| `pie_pagina` | `string` (multilínea `\n`) | `"Av. José Félix Sosa, entre Av. Sur Altamira y Av. del Ávila, Torre Británica, Mezzanina 2,\nOficina Servicio de Atención al Usuario. Altamira, Caracas - Distrito Capital.\n(0212)201-02-74 / 02-75 / 02-16"` | Dirección y teléfonos oficiales (separados por `\n`) |

**Semilla inicial por defecto (`01`..`25`):**
- Fila `01` (`Distrito Capital`): completamente poblada con **Caracas**, **Arold Santana**, **AS**, **Gerente de Servicios de Atención al Usuario** y las 3 líneas oficiales de Torre Británica idénticas a `pdf-v2`.
- Filas `02`..`25`: pre-pobladas con su `codigo_entidad`, `entidad` y su capital oficial como `ciudad` (ej. `13` Lara → `Barquisimeto`, `15` Miranda → `Los Teques`, `23` Zulia → `Maracaibo`, `24` La Guaira → `La Guaira`, `25` Dependencias → `Caracas`), dejando `firmante_nombre`, `firmante_iniciales`, `firmante_cargo` y `pie_pagina` vacíos (`""`) hasta que el `MANAGER`/`ADMIN` los cargue.

### 4.2. Regla de Resolución por Código de Estado y Fallback a `01`
Dada una solicitud aprobada con `numero_oficio` (ej. `"15-0000001"`):
1. Extraer prefijo `CC` con `/^(\d{2})-/` (si por algún motivo no coincide, usar `"01"`).
2. Buscar en la tabla `gerencias-oficio.json` la fila `row` con `codigo_entidad === CC` y la fila base `sedeCentral` con `codigo_entidad === "01"` (si la tabla aún no existe en el servidor, usar la semilla local en memoria con `01` Sede Central para nunca bloquear la emisión).
3. Determinar si la entidad `CC` tiene firmante propio configurado: `hasOwnSigner = Boolean(row?.firmante_nombre?.trim())`.
   - **Si `hasOwnSigner` es `true`:** usar `row.firmante_nombre`, `row.firmante_iniciales` (o derivadas de `row.firmante_nombre`), `row.firmante_cargo || sedeCentral.firmante_cargo`, `row.ciudad || sedeCentral.ciudad` y `row.pie_pagina || sedeCentral.pie_pagina`.
   - **Si `hasOwnSigner` es `false` (entidad aún sin configurar):** heredar **el bloque completo de `01` (Sede Central — Caracas, Arold Santana)** (`usedFallback = true`) y mostrar un aviso sutil en la barra del modal: *«Entidad 15 (Miranda) sin firmante configurado · usando respaldo 01 (Sede Central)»*.
4. **Anulación puntual en vista previa:** el analista puede seleccionar otra entidad en el desplegable del modal (por ejemplo forzar `01` aunque `15` ya esté configurada, o viceversa) sin alterar la tabla guardada.

### 4.3. Regla de Iniciales del Analista y Código de Archivo (`XX/yy YYYYMMDD`)
- **`XX` (Firmante — MAYÚSCULAS):** `firmante_iniciales.trim().toUpperCase()` o, si está vacío, primera letra del primer token + primera letra del segundo token (o dos primeras letras) del `firmante_nombre`, normalizado sin acentos (fallback `"AS"`).
- **`yy` (Analista — minúsculas):** iniciales del colaborador autenticado (`user.username`) que genera el PDF / responde la solicitud:
  - Se guardan en `localStorage` bajo la clave `ruralidad_analyst_initials_v1` como diccionario `{ [usernameLower]: string }`.
  - Si el usuario aún no configuró sus iniciales, se sugiere automáticamente un valor por defecto tomando hasta 2 letras alfabéticas en minúscula de `user.username` (ej. si `username` tiene separadores `s.gomez` / `s_gomez` / `s gomez` → `sg`; si es una sola palabra como `Arold` → `ar`; si no tuviera letras → `an`).
  - El input en el modal acepta 2 a 4 letras minúsculas (`a-z`), actualiza la vista previa en vivo y persiste automáticamente para ese `username`.
- **`YYYYMMDD`:** fecha local actual del sistema (`year + pad2(month+1) + pad2(day)`).
- **Cadena final:** `${XX}/${yy} ${YYYYMMDD}` (ej. `AS/sg 20261128`).

### 4.4. Endpoints Existentes de `monolith-backend` Consumidos
| Operación | Método y Ruta | Auth | Notas |
|---|---|---|---|
| Descubrir tabla de gerencias | `GET /api/v1/tables?folderId=<form.folderId>&search=gerencias-oficio&limit=20` | Bearer JWT | Busca coincidencia exacta por `tableName === 'gerencias-oficio.json'` |
| Leer filas de gerencias | `GET /t/<shortCode>?format=rows&limit=100` | Pública (`skipAuth: true`) | Lee las 25 filas (2 ms). Se añade `&_ts=` o `cache: 'no-store'` tras Hot-Swap para evitar caché vieja del navegador |
| Crear tabla (1ª vez) | `POST /api/v1/tables` | Bearer JWT (`MANAGER`/`ADMIN`) | `FormData` con `folderId` y `file` (`gerencias-oficio.json`, `application/json`) |
| Actualizar tabla (Hot-Swap) | `PUT /api/v1/tables/<tableId>` | Bearer JWT (`MANAGER`/`ADMIN`) | `FormData` con `file` (`gerencias-oficio.json`, `application/json`), conserva `id` y `shortCode` |
| Obtener detalle completo (si se abre desde `InboxTable`) | `GET /api/v1/forms/entries/<entryId>` | Bearer JWT | Garantiza `mergedPayload.periodos` completos |

---

## 5. Especificación Visual 1:1 del Documento PDF (Respecto a `pdf-v2`)

Referencia exacta: [pdf-v2/app.js](file:///c:/Users/Windows%2011/Documents/pro-n/E/pdf-v2/app.js#L878-L1181) y [pdf-v2/assets-images.js](file:///c:/Users/Windows%2011/Documents/pro-n/E/pdf-v2/assets-images.js).

### 5.1. Geometría, Tipografía y Assets
- **Tamaño y unidad:** Letter (`612 pt × 792 pt`), `unit: 'pt'`, margen `72 pt`, ancho útil `468 pt`.
- **Tipografía:** `helvetica` (`normal` / `bold`) con la constante `TAMANIO_PDF_INCREMENTO = 2` (`fontPt(v) = v + 2`).
- **Assets embebidos (chunk lazy `src/pdf/ineAssets.ts`):** los mismos PNG en Base64 de `pdf-v2/assets-images.js`:
  - `LOGO_INE_BASE64`: dibujado en `(72, 55, 130, 36)` en cada página.
  - `MARCA_AGUA_INE_BASE64`: dibujada en cada página con `w = 580`, `h = 300`, `rotacion = 32°`, `opacity = 0.18` (`GState` + `saveGraphicsState`/`restoreGraphicsState` + restauración explícita a `opacity: 1.0`, texto y trazo negro `0,0,0`), posicionada con la fórmula exacta de `pdf-v2`:
    - `centroXRotado = (w * cos(a) - h * sin(a)) / 2`
    - `centroYRotado = h - (w * sin(a) + h * cos(a)) / 2`
    - `xAgua = anchoPagina / 2.2 - centroXRotado`, `yAgua = altoPagina / 2 - centroYRotado`.

### 5.2. Página 1 — Comunicación Oficial
- Encabezado + marca de agua.
- Derecha (`x = 540`, `align: 'right'`, `12 pt` normal):
  - `y = 115`: `N° ${numeroOficio}`
  - `y = 129`: `${ciudad}, ${fechaEmisionTexto}` *(ej. `Caracas, 28 de noviembre de 2026`)*
- Destinatario (`x = 72`):
  - `y = 220` (`12 pt` normal): `Ciudadano(a)`
  - `y = 236` (`12.5 pt` **bold**): `${nombres_apellidos}`
  - `y = 251` (`12 pt` normal): `C.I. N° ${cedulaFormateada}` *(con puntos de miles: `V-24.087.712`)*
  - `y = 275` (`12 pt` normal): `Presente.-`
- Cuerpo (`y = 335`, `12.5 pt` normal, justificado en `468 pt`, avance `lineas * 15`):
  - Párrafo 1: `Tengo el agrado de dirigirme a usted, en la oportunidad de dar respuesta a su solicitud de fecha ${fechaSolicitudTexto}, en la cual requiere información sobre los habitantes de los Centros Poblados del país.` (`+ 5 pt` al final)
  - Párrafo 2: `A este respecto cumplo con remitirle anexo a la presente, un cuadro contentivo de la información por usted solicitada.` (`+ 60 pt` al final)
- Firma centrada (`x = 306`, `align: 'center'`):
  - `13 pt` normal: `Atentamente,`
  - `+ 65 pt`, `13 pt` **bold**: `${firmanteNombre}`
  - `+ 15 pt`, `11.5 pt` normal: `${firmanteCargo}`
- Pie de página (`pieY = altoPagina - 90 = 702`):
  - `x = 72, y = pieY - 20` (`10.5 pt` normal): `${codigoReferencia}`
  - Centrado (`x = 306`, `10 pt` normal, `interlineado = 11`): líneas de `piePagina` con `yInicialPie = pieY + 11 - ((lineas.length - 1) * 11) / 2`.

### 5.3. Página 2 — Cuadro `POBLACIÓN DE CENTROS POBLADOS`
- Nueva página + encabezado + marca de agua.
- Título centrado (`x = 306, y = 130`, `13 pt` **bold**): `POBLACIÓN DE CENTROS POBLADOS`.
- Metadatos derecha (`x = 540`, `11.5 pt` normal):
  - `y = 170`: `N° ${numeroOficio}`
  - `y = 180`: `${ciudad}, ${fechaEmisionTexto}`
  - `y = 230`: `Nombre y Apellido: ${nombres_apellidos}`
  - `y = 245`: `C.I. N° ${cedulaFormateada}`
- Tabla (`x = 72, y = 253, anchoTotal = 468`, `10 pt`, bordes `rgb(140,140,140)` `0.5 pt`, relleno encabezado `rgb(242,244,247)`):
  - 6 columnas exactas: `['Centro Poblado', 'Entidad', 'Municipio', 'Parroquia', 'Población', 'Censo']`.
  - Proporciones exactas: `[0.22, 0.17, 0.18, 0.19, 0.14, 0.10]`.
  - Celda `Población`: entero numérico (ej. `850` o `0`, y `—` si viniera vacío/nulo). Celda `Censo`: `2011` / `2001`.
  - `altoFilaBase = 21`, `margenCelda = 4`, `espacioSuperiorTexto = 14`, `espacioInferiorTexto = 7`.
  - **Paginación segura para solicitudes extensas:** si una fila de datos superaría `altoPagina - 70`, se cierra el borde del bloque actual, se agrega página nueva con encabezado + marca de agua + cabecera de tabla en `y = 130`, y se continúa dibujando sin cortar texto. Si todas las filas caben en Página 2 (caso habitual), las coordenadas son 100% idénticas a `pdf-v2`.
- Bloque de cierre (`ySeccionFinal = yFinTabla + 20`; si `ySeccionFinal + 190 > altoPagina - 50`, salta a nueva página con encabezado + marca de agua en `y = 150`):
  - **Nota Censal** (`10 pt` normal, justificado, avance `lineas * 10 + 12`):
    `Nota: Hasta el XI Censo de Población y Vivienda (1981) se entiende como Población Rural la población residente en centros poblados de menos de 1.000 habitantes, desde el XII Censo de Población y Vivienda (1990), hasta el XIII Censo de Población y Vivienda (2001) la de menos de 2.500 habitantes.`
  - **Fuente** (`10.5 pt` normal, avance `+ 45 pt`):
    `Fuente: Nomenclador de centros poblados y comunidades indígenas, INE.`
  - **Firma centrada:** `Atentamente,` (`13 pt`), `+ 50 pt` `${firmanteNombre}` (`13 pt` bold), `+ 14 pt` `${firmanteCargo}` (`11.5 pt`).
  - **Código de archivo al pie:** `x = 72, y = altoPagina - 55` (`10.5 pt` normal): `${codigoReferencia}`.
- **Nombre de archivo al descargar:** `Oficio_${numeroOficioSanitizado}_CI${cedulaSoloDigitos}.pdf`.

---

## 6. Diseño de Interfaz en `web-analista` (*Archivo Editorial*, Claro/Oscuro)

Toda la nueva UI usa exclusivamente los tokens semánticos de [tokens.css](file:///c:/Users/Windows%2011/Documents/pro-n/E/ruralidad/web-analista/src/styles/tokens.css) (modo claro *Papel y Caliza* y modo oscuro *Obsidiana Cálida*, cero colores fijos).

### 6.1. Emisión y Vista Previa en Solicitudes Aprobadas (`VALID`)
- **En `EntryDetailPage` (sección *Registro Sellado* cuando `entry.status === 'VALID'`):**
  - En la cabecera de la tarjeta sellada: botón secundario **«Vista previa PDF»** y botón primario **«Descargar PDF»** (1 clic usando entidad del `numero_oficio` + iniciales guardadas).
- **En `InboxTable`:**
  - Para filas con `entry.status === 'VALID'`, un botón compacto de ícono/acción **«PDF»** junto a `Ver detalle` que abre directamente el modal de vista previa (cargando el detalle completo si viene de búsqueda en Tabla Abierta).
- **Modal `OficioPdfModal`:**
  - Modal amplio (`max-width: 960px`, `height: 88vh`) con:
    - Cabecera: título *«Oficio Oficial de Ruralidad»*, badge `N° <oficio>`, botón **Descargar PDF** y botón cerrar (`Escape` / click fuera).
    - Barra de parámetros vivos sobre el visor:
      - Select **Gerencia / Entidad** (`01`..`25`, preseleccionada desde el código del oficio; muestra etiqueta sutil si usa respaldo `01`),
      - Input **Iniciales del analista** (`2–4` letras minúsculas, auto-guardado por `username`),
      - Chip de solo lectura en fuente mono con el código resultante (`AS/sg 20261128`) y fecha de emisión de hoy.
    - Visor `<iframe>` mostrando el `Blob URL` del PDF en tiempo real (con estado de carga mientras importa el chunk `jspdf` la primera vez).

### 6.2. Modal de Configuración `GerenciasConfigModal` (en `AppShell`)
- Botón discreto **«Gerencias»** (ícono `Building2`) en la barra superior de `AppShell`.
- Layout maestro-detalle limpio:
  - Columna izquierda: buscador rápido + lista de las 25 entidades (`01 Distrito Capital`, `02 Amazonas`, …, `25 Dependencias`) con punto/etiqueta de estado (`Configurada` vs `Usa respaldo 01`).
  - Columna derecha: formulario de la entidad seleccionada:
    - `Ciudad de emisión` (ej. `Barquisimeto`)
    - `Nombre del Firmante` (ej. `Arold Santana`)
    - `Iniciales del Firmante (MAYÚSCULAS)` (auto-sugerida al escribir el nombre si no se editó manualmente)
    - `Cargo Institucional`
    - `Pie de página oficial` (textarea 3 líneas)
  - Pie del modal:
    - Para `ADMIN` y `MANAGER`: muestra estado de la tabla (`gerencias-oficio.json` vinculada en `solicitudes` o *«Se creará automáticamente al guardar»*), botón **Guardar en servidor** (ejecuta `POST /api/v1/tables` la 1ª vez o Hot-Swap `PUT /api/v1/tables/:id`) y feedback toast.
    - Para `COLLABORATOR`: campos en `readOnly`/`disabled` con nota clara (*«Vista de consulta. Solo el gerente o administrador puede editar las gerencias firmantes.»*).

### 6.3. Script Idempotente (`ruralidad/scripts/setup-oficio-config.mjs`)
- Ejecutable con `npm run setup:oficio` desde `ruralidad/` usando `ruralidad/scripts/.env` (`API_BASE_URL`, `TABLE_FOLDER_ID` y credenciales JWT: `AUTH_TOKEN` o `ADMIN_USERNAME` + `ADMIN_PASSWORD`).
- **Decisión del arquitecto (para preservar 0 cambios en `monolith-backend`):** en `monolith-backend/src/modules/tables/tables.routes.ts`, `GET /api/v1/tables` filtra carpetas privadas (`isPrivate: true`, como `solicitudes`) cuando solo se envía `X-API-Key`. Por ello `setup-oficio-config.mjs` exige autenticación **JWT** (`AUTH_TOKEN` o `ADMIN_USERNAME` + `ADMIN_PASSWORD`) y rechaza con mensaje claro si solo se configuró `API_KEY`, garantizando idempotencia real sin riesgo de crear tablas duplicadas.
- Verifica si `gerencias-oficio.json` ya existe en `TABLE_FOLDER_ID`; si existe, imprime su `id` y `shortCode`; si no existe, sube la semilla oficial de 25 entidades con `01` (Distrito Capital — Caracas, Arold Santana) completo.

---

## 7. Verificación y Comparación Visual (`pdf-v2` vs `ruralidad`)

1. **Pruebas automatizadas (`vitest`):**
   - `shared/`: resolución de gerencia por prefijo `CC` de `numero_oficio`, fallback a `01` Sede Central, derivación de iniciales de firmante y analista, formato de cédula con puntos, código `XX/yy YYYYMMDD` y fecha española.
   - `web-analista/`:
     - `buildOficioPdf`: genera PDF válido (cabecera `%PDF-`), verifica 2 páginas para caso normal y 3+ páginas para solicitudes con muchos períodos (paginación de tabla y firma).
     - `gerenciasService`: descubrimiento, lectura, creación `POST /api/v1/tables` y Hot-Swap `PUT /api/v1/tables/:id`.
     - `OficioPdfModal` y `GerenciasConfigModal`: preselección automática por código de estado del oficio, aviso de respaldo `01`, edición y persistencia de iniciales del analista por usuario, y control RBAC (`MANAGER`/`ADMIN` editable vs `COLLABORATOR` solo lectura).
2. **Comparación visual lado a lado (entregable de validación):**
   - Script de verificación en scratch que genera dos archivos PDF con los **mismos datos de prueba** (`N° 15-0039640`, solicitante, 2 períodos, Arold Santana, `AS/sg`, pie oficial):
     - `pdf-v2-ref.pdf` generado ejecutando la lógica original de `pdf-v2/app.js`.
     - `ruralidad-new.pdf` generado ejecutando el nuevo `buildOficioPdf.ts`.
   - Conversión/inspección visual de las páginas de ambos PDFs para confirmar paridad exacta en membrete, marca de agua, alineación, tamaños, tabla y pie de página.
3. **Build y chequeo de bundle:** `npm test` en todo el monorepo `ruralidad` y `npm run build:analista` verificando que `jspdf` + `ineAssets` queden aislados en un chunk diferido (sin engordar el chunk principal).

---

## 8. Decisiones Propuestas por el Arquitecto y Qué Queda a Criterio del Constructor

### Decisiones propuestas (verificables al aprobar)
1. **Autenticación JWT en `scripts/setup-oficio-config.mjs`:** exige `AUTH_TOKEN` o `ADMIN_USERNAME` + `ADMIN_PASSWORD` (no `API_KEY`) para garantizar idempotencia sobre la carpeta privada `solicitudes` sin modificar `monolith-backend`.
2. **Iniciales del colaborador (`yy`) en `localStorage` por usuario:** se almacenan por `user.username` con sugerencia automática de 2 letras minúsculas, editables antes de emitir y recordadas entre sesiones.
3. **Respaldo automático a `01` (Sede Central — Caracas):** si la entidad `CC` extraída del `N° de Oficio` aún no tiene `firmante_nombre` configurado, se hereda el bloque completo de `01` mostrando un aviso discreto en el modal de vista previa.
4. **Paginación segura en la tabla de Página 2:** si una solicitud tiene muchas filas que exceden el margen inferior, salta a una página nueva repitiendo membrete, marca de agua y encabezados de tabla; en el caso normal conserva exactamente las coordenadas de `pdf-v2`.

### Qué queda a criterio del constructor
- Descomposición interna de módulos y hooks en `ruralidad/shared/src/` y `ruralidad/web-analista/src/` (manteniendo archivos cohesivos).
- Capitales oficiales por defecto en la semilla inicial de las 25 entidades `01`..`25`.
- Detalles de debounce del visor `<iframe>` en el modal y estilos responsivos para pantallas estrechas.
- Configuración de la herramienta auxiliar temporal en `scratch/` para la comparación visual entre `pdf-v2-ref.pdf` y `ruralidad-new.pdf`.
