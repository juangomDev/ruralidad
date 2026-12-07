# Diseño: Monitor Proactivo de Expiración de Sesión y Respaldo de Borrador

**Fecha:** 2026-12-07
**Ámbito:** `ruralidad/web-analista` (cambio acotado, sin modificaciones al backend)

---

## 1. Propósito y contexto

Evitar que un analista trabaje con una sesión ya vencida, llene un formulario (como el registro presencial `/nueva-solicitud`) y al intentar guardar o continuar sea expulsado al `/login` perdiendo todo lo capturado.

## 2. Objetivos, no-objetivos y anti-objetivos

- **Objetivos:**
  - Vigilar activamente el `exp` del JWT almacenado en `sessionStorage` mientras haya sesión activa.
  - Antes de que venza (margen de 60 s) y al regresar a la pestaña (`visibilitychange` / `focus`), intentar renovar silenciosamente el token vía `apiClient.refreshAccessToken()` (`POST /auth/refresh`).
  - Si el token venció y la renovación falla, cerrar la sesión de inmediato, redirigir a `/login` guardando la ruta de origen (`state.from`) y mostrar un aviso claro de sesión expirada.
  - Respaldar automáticamente el borrador del formulario presencial (`personal`, `periodoDraft`, `periodos`) en `sessionStorage` (clave versionada `ruralidad_new_entry_draft_v1`), restaurarlo al volver a entrar y limpiarlo al enviar con éxito o al pulsar «Limpiar formulario».
  - Al iniciar sesión nuevamente, regresar automáticamente a la ruta donde estaba el analista (ej. `/nueva-solicitud`).
- **No-objetivos:**
  - No almacenar credenciales, contraseñas ni `refreshToken` en el navegador (se mantiene la política Zero-Secret).
  - No persistir borradores en `localStorage` entre pestañas cerradas indefinidamente; `sessionStorage` acota el borrador a la pestaña activa.
- **Anti-objetivos:**
  - No generar bucles de `POST /auth/refresh` si el token no es un JWT estándar con `exp` (en ese caso, el monitor solo valida por `visibilitychange` o en llamadas normales sin entrar en loop).
  - No enviar el formulario presencial si la sesión ya expiró sin renovarse.

## 3. Enfoques considerados

1. **Opción A — Monitor proactivo de `exp` + borrador temporal en `sessionStorage` (Seleccionada):**
   Combina renovación silenciosa y cierre inmediato al expirar con respaldo automático del formulario en `sessionStorage` y retorno a la ruta original tras re-autenticarse.
   - *Trade-off:* conserva temporalmente datos del borrador en la pestaña actual hasta el envío o cierre de pestaña, a cambio de cero pérdida de trabajo.
2. **Opción B — Solo monitor proactivo sin borrador:**
   Descartada porque si la sesión expira mientras el analista está a mitad del formulario, igual tendría que volver a escribir todo al regresar.

## 4. Diseño técnico

- **Utilidad pura (`src/services/sessionExpiry.ts`):**
  - `decodeJwtExpMs(token: string): number | null`: decodifica Base64URL del payload JWT y extrae `exp * 1000`.
  - `isTokenExpiringSoon(token: string, skewMs = 60_000, nowMs = Date.now()): boolean`.
- **Monitor en `AuthContext.tsx`:**
  - Estado adicional `sessionExpiredMessage: string | null` (se activa ante `onUnauthorized` o expiración detectada; se limpia en `login` o `logout` manual).
  - Método `ensureFreshSession(): Promise<boolean>`: verifica si el token actual está expirando o expirado; si es así llama a `apiClient.refreshAccessToken()` y devuelve `true`/`false`.
  - Efecto activo cuando `user !== null`: programa `setTimeout` para `expMs - 60_000 - Date.now()` (acotado al máximo seguro de `setTimeout` y reprogramado tras cada refresh exitoso) y escucha `visibilitychange` + `focus` para verificar al instante si el equipo estuvo suspendido o la pestaña inactiva.
- **Retorno a ruta y aviso en `router.tsx` + `LoginPage.tsx`:**
  - `RequireAuth` redirige a `/login` con `state={{ from: location.pathname + location.search }}`.
  - `LoginPage` muestra aviso contextual si `sessionExpiredMessage` existe y, tras autenticar, navega a `from` (validado como ruta interna empezando por `/`).
- **Borrador temporal en `NewEntryPage.tsx`:**
  - Carga inicial desde `sessionStorage` (`ruralidad_new_entry_draft_v1`), mostrando un aviso discreto si se restauró un borrador.
  - Sincroniza cambios del borrador en `sessionStorage` y elimina la clave al registrar con éxito o limpiar manualmente.
  - Antes de ejecutar `submitPublicEntry`, llama a `ensureFreshSession()`; si la sesión expiró, detiene el envío y deja el borrador intacto para cuando vuelva a iniciar sesión.

## 5. Verificación

- Pruebas unitarias en Vitest para:
  - Decodificación de `exp` JWT y detección de vencimiento.
  - Renovación silenciosa antes de vencer y cierre automático con aviso cuando falla `/auth/refresh`.
  - Persistencia, restauración y limpieza del borrador en `NewEntryPage` y verificación de sesión antes de enviar.
- `npm --prefix ruralidad/web-analista test` y `npm --prefix ruralidad/web-analista run build`.
