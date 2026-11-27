# Ruralidad — Solicitudes de Constancia de Ruralidad (INE)

Proyecto frontend independiente dividido en dos aplicaciones conectadas a `monolith-backend`:

1. **`plugin/` (`ruralidad-solicitud`):** Plugin de WordPress para ciudadanos/solicitantes. Expone el shortcode `[ruralidad_solicitud]` y página de ajustes en **Ajustes → Solicitud de Ruralidad**. Montado en Shadow DOM para aislar el diseño del tema de WordPress.
2. **`web-analista/`:** Aplicación web independiente para trabajadores/analistas desplegable en `http://divulgacion.ine.gob.ve/ruralidad` (y `http://localhost:5174/ruralidad/` en desarrollo), sin proxy `/api`.
3. **`shared/` (`@ruralidad/shared`):** Contrato único de tipos, esquema oficial del formulario, validaciones venezolanas, catálogo INE de los 25 estados (`01`..`25`), cliente de cascada DPT y calculador de correlativo secuencial de oficio.
4. **`scripts/`:**
   - `setup-form.mjs`: crea o verifica de forma idempotente el formulario en `monolith-backend`.
   - `package-plugin.mjs`: empaqueta `dist/ruralidad-solicitud.zip` con rutas POSIX (`/`) listo para subir a WordPress.

---

## Instalación y Comandos

```bash
# Desde la carpeta ruralidad/
npm install

# Ejecutar todas las pruebas (shared + plugin + web-analista)
npm test

# Desarrollo local
npm run dev:plugin      # Vista previa del widget de WordPress
npm run dev:analista    # Panel de analista en http://localhost:5174/ruralidad/

# Compilar ambos proyectos y generar el ZIP instalable de WordPress
npm run build
npm run package:plugin  # Genera dist/ruralidad-solicitud.zip
```

---

## Instalación del Plugin en WordPress

1. Ejecute `npm run package:plugin` para generar `dist/ruralidad-solicitud.zip`.
2. En WordPress vaya a **Plugins → Añadir nuevo → Subir plugin**, seleccione `ruralidad-solicitud.zip` y active el plugin.
3. Vaya a **Ajustes → Solicitud de Ruralidad** y verifique:
   - **URL Base del Backend:** `http://divulgacion.ine.gob.ve/api/v1` *(conserve `/api/v1`)*
   - **Slug del Formulario:** `solicitud-ruralidad`
   - **ShortCode Tabla DPT:** `LbSczxHwXc`
   - **ID Raíz DPT:** `entity-c65f62ac-40ec-48fc-a6af-ec667b2bd48d`
4. Inserte el shortcode `[ruralidad_solicitud]` en la página pública deseada.

---

## Despliegue de la Web de Analista (`/ruralidad`)

Copie `web-analista/.env.example` a `web-analista/.env` (para local) o pase los `ARG` de Docker en Dokploy:

```bash
docker build -f web-analista/Dockerfile -t ruralidad-web-analista .
```

> **Importante sobre producción:** recuerde desplegar también el micro-fix aplicado en `monolith-backend` (`forms.schemas.ts` y `notifications.sse.ts`) para que el listado de la bandeja devuelva `entryPayload`/`resolutionPayload` completos y el stream SSE funcione cross-origin.
