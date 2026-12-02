# Diseño Técnico — Perfil de Analistas (`analistas-oficio.json`), Onboarding Único y Modal PDF de Solo Lectura

**Fecha:** 2026-12-02  
**Alcance:** `ruralidad/shared` (tipos/normalizadores del catálogo de analistas) + `ruralidad/web-analista` (onboarding obligatorio para `COLLABORATOR`, gestión de analistas para `ADMIN`/`MANAGER`, ocultamiento del botón «Gerencias» para colaboradores y simplificación de `OficioPdfModal`).  
**Backend:** 0 cambios requeridos en `monolith-backend` v2 (reutiliza `POST /api/v1/tables`, `PUT /api/v1/tables/:id` y `GET /t/:shortCode?format=rows`).

---

## 1. Intención y Porqué

1. **Evitar alteración de iniciales o estado de origen al emitir oficios:** hoy cualquier analista puede cambiar libremente la gerencia emisora y sus iniciales dentro del modal de vista previa PDF, y además ve el botón «Gerencias» en la cabecera.
2. **Capturar datos reales del colaborador en su primer ingreso:** cuando un `MANAGER`/`ADMIN` crea un colaborador y le da acceso a la carpeta `solicitudes`, al ingresar por primera vez el colaborador debe registrar una única vez su **nombre completo**, **iniciales** y **estado/gerencia de origen** antes de poder revisar o dictaminar solicitudes.
3. **Mantener al `MANAGER`/`ADMIN` fuera del onboarding y del listado de analistas:** `ADMIN`/`MANAGER` administran gerencias y pueden corregir perfiles de colaboradores si hubo un error, pero no se les pide onboarding ni se les muestran controles editables en el modal PDF.

---

## 2. Enfoques Evaluados

| Enfoque | Descripción | Trade-offs | Decisión |
| :--- | :--- | :--- | :--- |
| **A — Tabla JSON `analistas-oficio.json` en carpeta `solicitudes` (mismo patrón que `gerencias-oficio.json`)** | Reutiliza `POST`/`PUT /api/v1/tables` y `GET /t/:shortCode?format=rows` sin tocar `monolith-backend` ni Prisma. Relee el catálogo justo antes de guardar (Hot-Swap) para evitar colisiones. | 0 migraciones de BD, 100 % visible/respaldable en `gestor-multimedia` junto a `gerencias-oficio.json`, mismo patrón probado. | **Elegido** |
| **B — Nuevo módulo/tabla Prisma en `monolith-backend`** | Agregar columnas o tabla `AnalystProfile` en `monolith-backend`. | Acopla el backend genérico a campos específicos de Ruralidad y exige migración Prisma. | Descartado |

---

## 3. Diseño Detallado

### 3.1 Contrato de `analistas-oficio.json` (`@ruralidad/shared`)
Nuevo archivo `shared/src/analistasOficio.ts` exportado en `shared/src/index.ts`:
- `DEFAULT_ANALISTAS_CONFIG_TABLE_NAME = 'analistas-oficio.json'`
- `AnalistaOficioRecord`:
  ```ts
  export interface AnalistaOficioRecord {
    user_id: string;
    username: string;
    nombre_completo: string;
    iniciales: string;       // 2-4 letras minúsculas (ej. "mp")
    codigo_entidad: string;  // Código INE "01".."25"
    registrado_en: string;   // ISO 8601
  }
  ```
- Helpers puros:
  - `normalizeAnalistasCatalog(rows)`: sanitiza, deduplica por `user_id`/`username` (case-insensitive) y valida códigos INE `01`..`25`.
  - `findAnalistaProfile(records, { userId, username })`: busca el perfil exacto del analista.
  - `deriveInitialsFromFullName(fullName, fallbackUsername)`: sugiere iniciales desde el nombre y apellido (ej. `"María Pérez"` → `"mp"`).

### 3.2 Servicio y Queries (`web-analista`)
- **`src/services/analistasService.ts`** (espejo de `gerenciasService.ts`):
  - `findConfigTable(folderId)`: busca `analistas-oficio.json` por `VITE_ANALISTAS_CONFIG_SHORT_CODE` o `tableName` en `folderId`.
  - `loadCatalog(folderId)`: carga los registros vía `GET /t/:shortCode?format=rows&limit=500&_ts=...`.
  - `upsertAnalistaProfile({ folderId, tableId, record })`: relee el catálogo más reciente antes de escribir para evitar perder otros registros concurrentes, inserta o actualiza el registro y persiste con `POST /api/v1/tables` o `PUT /api/v1/tables/:id`.
- **`src/queries/useRuralidadQueries.ts`**:
  - `useAnalistasCatalog(folderId)` y `useSaveAnalistaProfileMutation(folderId)`.

### 3.3 Onboarding Obligatorio (Solo `COLLABORATOR`)
- **`src/features/analistas/AnalystOnboardingModal.tsx`:**
  - Se monta dentro de `AppShell.tsx` cuando:
    - `user?.role === 'COLLABORATOR'`,
    - `folderId` ya cargó,
    - `analistasQuery.isFetched` es `true`, y
    - `findAnalistaProfile(records, { userId: user.id, username: user.username })` es `null`.
  - **Bloqueante:** no se cierra con `Escape` ni haciendo clic en el fondo; obliga a completar **Nombre y apellido**, **Iniciales** (2–4 letras minúsculas, auto-sugeridas) y **Estado / Gerencia de origen (`01`..`25`)** con aviso claro de que estos datos quedarán fijos para sus oficios PDF (solo un gestor puede modificarlos luego).
  - Permite cerrar sesión si el usuario entró con una cuenta equivocada.

### 3.4 Visibilidad de «Gerencias» y Administración de Analistas
- **`AppShell.tsx`:** el botón **«Gerencias»** (en la cabecera) se renderiza **únicamente cuando `user?.role === 'ADMIN' || user?.role === 'MANAGER'`**. Queda oculto para `COLLABORATOR`.
- **`GerenciasConfigModal.tsx`:** añade pestaña secundaria **«Analistas registrados»** (visible para `ADMIN`/`MANAGER`) que lista los colaboradores de `analistas-oficio.json` y permite corregir `nombre_completo`, `iniciales` o `codigo_entidad` en caso de error de carga.

### 3.5 Modal `OficioPdfModal.tsx` Limpio (Para Todos los Roles)
- **Se eliminan del modal:**
  - Selector editable **Gerencia / Entidad emisora** (`pdf-entity-select`)
  - Input editable **Tus iniciales** (`pdf-analyst-initials`)
  - Chip **Código de archivo** (`pdf-ref-code`)
  - Barra de **Firmante / Ciudad** y aviso **sin firmante propio · Configurar** (`pdf-fallback-notice`)
- **Resolución automática de datos del PDF:**
  1. **Prefijo del N° de Oficio:** sigue saliendo de la **entidad de residencia del solicitante** (sin cambios en `ApproveConfirmModal`).
  2. **Gerencia emisora e iniciales del código de archivo:** se busca el perfil en `analistas-oficio.json` por `entry.resolvedBy?.username` (quien dictaminó la solicitud) o, si no coincide, por el usuario autenticado si es `COLLABORATOR`:
     - `codigo_entidad` del perfil → se resuelve contra `gerencias-oficio.json` (con respaldo automático a Sede Central `01` si esa entidad no tiene firmante configurado).
     - `iniciales` del perfil → se usan en `buildArchivoReferenceCode(...)`.
     - Si la solicitud fue dictaminada antes de existir perfil (o por un `MANAGER`/`ADMIN`), usa respaldo automático desde `extractStateCodeFromOficio(numero_oficio)` + iniciales derivadas del username.
- **Lo que permanece en el modal:** título + subtítulo (`N° · Solicitante (Cédula)`), pestañas `Ambos | Solo Rural | Solo No Rural` (si es mixta), botón **Descargar PDF / Descargar ambos PDFs**, panel de población urbana en No Rural y el/los `<iframe>` del PDF.

---

## 4. Criterios de Verificación
1. `COLLABORATOR` sin perfil en `analistas-oficio.json` ve el modal bloqueante al ingresar y al guardar se persiste en `analistas-oficio.json` y desaparece el bloqueo.
2. `COLLABORATOR` **no** ve el botón «Gerencias» en `AppShell`.
3. `MANAGER`/`ADMIN` **no** ven el modal de onboarding, **sí** ven el botón «Gerencias» y pueden editar tanto gerencias como perfiles de analistas.
4. `OficioPdfModal` (para todos los roles) **no** muestra los controles tachados en rojo y genera el PDF usando automáticamente la gerencia emisora e iniciales del perfil del analista.
5. `npm test`, `npm run test:contract` y `npm run build` en `ruralidad/` 100 % PASS.
