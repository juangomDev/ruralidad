# Diseño Corto — Tema Claro/Oscuro y «Recuérdame» en `web-analista` (Enfoque 1)

**Fecha:** 2026-11-27  
**Estado:** Aprobado (`/goal` — Enfoque 1)  
**Alcance:** Exclusivamente `ruralidad/web-analista` (sin cambios en `monolith-backend` ni en el plugin de WordPress).

## Intención y Por qué
Ofrecer a los analistas de Ruralidad INE la misma comodidad visual (tema claro y oscuro) y continuidad de sesión («Recuérdame») que ya tienen en `gestor-multimedia`, evitando fatiga visual y expulsiones innecesarias al caducar el JWT de 15 minutos en sesiones prolongadas o entornos `localhost`.

## Metas / No-metas
- **Metas:**
  1. Paridad 1:1 del sistema de tema *Archivo Editorial* (`light | dark | system`), paleta **Papel y Caliza** / **Obsidiana Cálida**, script anti-parpadeo en `index.html`, botón de alternancia en `LoginPage` y `AppShell`, y auditoría completa de contraste en todas las vistas/modales/badges/toasts.
  2. Paridad 1:1 de «Recuérdame» en `LoginPage` + almacenamiento híbrido (`localStorage` vs `sessionStorage`), recuerdo del último usuario, botón ver/ocultar contraseña y respaldo *keep-alive* ante fallo de cookie `HttpOnly` en `refreshAccessToken()`, con limpieza total al cerrar sesión (`logout()`).
- **No-metas (descartadas explícitamente por el usuario):**
  - No modificar el indicador SSE «Sin conexión» (se resuelve al redesplegar `monolith-backend` con el fix CORS ya listo).
  - No agregar notificaciones fuera de la página / Web Push (producción corre por `http://`).

## Enfoques Evaluados
1. **Enfoque 1 — Paridad 1:1 con `gestor-multimedia` (Elegido):** Adopta la paleta exacta *Archivo Editorial* (`boveda_theme` compartida en dominio `divulgacion.ine.gob.ve`), `ThemeProvider` con `matchMedia` y caché en memoria, más el mecanismo completo `sessionKeepAliveStorage` (`localStorage`/`sessionStorage`, usuario recordado y re-autenticación silenciosa ante 401 si no existe cookie `HttpOnly`).
2. **Enfoque 2 — Versión ligera sin *keep-alive* (Descartado):** Oscuro derivado del azul actual sin respaldo *keep-alive*; descartado porque rompe la consistencia visual con `gestor-multimedia` y expulsa al analista cada 15 minutos cuando no viaja la cookie de refresh.

## Decisiones Técnicas
- **Claves de almacenamiento:**
  - Tema: `boveda_theme` (compartida con `gestor-multimedia` en el mismo origen `divulgacion.ine.gob.ve`, sincronizada entre pestañas vía evento `storage`).
  - Sesión y «Recuérdame» (aisladas para no mezclar cuentas con `gestor-multimedia`):
    - `ruralidad_analyst_session_v1` (en `localStorage` si «Recuérdame» está activo, o en `sessionStorage` si está desactivado).
    - `ruralidad_remember_me` (`'true'` por defecto / `'false'`).
    - `ruralidad_remembered_username` (último usuario si «Recuérdame» está activo).
    - `ruralidad_keep_alive_auth` (respaldo Base64 UTF-8 en `localStorage`, limpiado en `logout()`, al desmarcar «Recuérdame» o ante `401`/`403` en re-autenticación silenciosa).
- **Tokens CSS (`src/styles/tokens.css`):**
  - Mantiene los nombres semánticos `--ledger-*` / `--ine-*` / `--rural-*` / `--pending-*` / `--reject-*` y añade tokens dedicados de control (`--control-bg`, `--control-bg-focus`, `--control-border`, `--accent-on-solid`, `--ledger-overlay`, bordes semánticos de estado), mapeados a los valores exactos de *Papel y Caliza* (`[data-theme="light"]`) y *Obsidiana Cálida* (`[data-theme="dark"]`).
- **Verificación:** Pruebas unitarias en Vitest para `ThemeContext` / `themeStorage`, `sessionKeepAliveStorage`, `LoginPage` (toggle tema, ver/ocultar contraseña, checkbox «Recuérdame», persistencia `localStorage` vs `sessionStorage`, re-autenticación silenciosa y limpieza en `logout()`), más `npm test` y `npm run build` en verde.
