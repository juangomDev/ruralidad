#!/usr/bin/env node
/**
 * Script idempotente para crear o verificar el formulario maestro-detalle
 * de Solicitud de Constancia de Ruralidad en monolith-backend sin tocar su código.
 *
 * Uso:
 *   1. Copie `scripts/.env.example` a `scripts/.env` y complete sus valores.
 *   2. Ejecute `npm run setup:form` desde la raíz de `ruralidad/`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, '.env');

if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env) || !process.env[key]) {
      process.env[key] = val;
    }
  }
}

const { buildCreateRuralidadFormPayload, DEFAULT_FORM_SLUG, DEFAULT_FORM_TITLE, normalizeApiBaseUrl } =
  await import('../shared/dist/index.js');

const apiBaseUrl = normalizeApiBaseUrl(process.env.API_BASE_URL || '');
const formSlug = (process.env.FORM_SLUG || DEFAULT_FORM_SLUG).trim();
const formTitle = (process.env.FORM_TITLE || DEFAULT_FORM_TITLE).trim();
const tableFolderId = (process.env.TABLE_FOLDER_ID || '').trim();

if (!apiBaseUrl) {
  console.error('❌ Falta API_BASE_URL en scripts/.env');
  process.exit(1);
}

async function resolveAuthHeaders() {
  if (process.env.API_KEY?.trim()) {
    return { 'X-API-Key': process.env.API_KEY.trim() };
  }
  if (process.env.AUTH_TOKEN?.trim()) {
    const raw = process.env.AUTH_TOKEN.trim();
    return { Authorization: raw.startsWith('Bearer ') ? raw : `Bearer ${raw}` };
  }
  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) {
    console.error('❌ Configure API_KEY, AUTH_TOKEN o ADMIN_USERNAME + ADMIN_PASSWORD en scripts/.env');
    process.exit(1);
  }

  const loginRes = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const loginData = await loginRes.json().catch(() => ({}));
  if (!loginRes.ok || !loginData.token) {
    console.error(`❌ Error de login (HTTP ${loginRes.status}):`, loginData.detail || loginData);
    process.exit(1);
  }
  return { Authorization: `Bearer ${loginData.token}` };
}

const authHeaders = await resolveAuthHeaders();

// 1. Verificar si ya existe (idempotencia)
const checkRes = await fetch(`${apiBaseUrl}/api/v1/forms/${encodeURIComponent(formSlug)}`, {
  headers: { ...authHeaders, Accept: 'application/json' },
});

if (checkRes.ok) {
  const existing = await checkRes.json();
  console.log('✅ El formulario ya existe en monolith-backend (no se duplicó):');
  console.log(
    JSON.stringify(
      {
        id: existing.id,
        slug: existing.slug,
        title: existing.title,
        folderId: existing.folderId,
        linkedTableShortCode: existing.linkedTable?.shortCode ?? null,
      },
      null,
      2
    )
  );
  process.exit(0);
}

if (checkRes.status !== 404) {
  const errData = await checkRes.json().catch(() => ({}));
  console.error(`❌ Error al consultar formulario (HTTP ${checkRes.status}):`, errData);
  process.exit(1);
}

if (!tableFolderId) {
  console.error('❌ El formulario no existe y falta TABLE_FOLDER_ID (UUID de la carpeta TABLE) en scripts/.env');
  process.exit(1);
}

// 2. Crear formulario maestro-detalle con el esquema oficial de @ruralidad/shared
const payload = buildCreateRuralidadFormPayload({
  folderId: tableFolderId,
  slug: formSlug,
  title: formTitle,
});

const createRes = await fetch(`${apiBaseUrl}/api/v1/forms`, {
  method: 'POST',
  headers: { ...authHeaders, 'Content-Type': 'application/json', Accept: 'application/json' },
  body: JSON.stringify(payload),
});
const created = await createRes.json().catch(() => ({}));

if (!createRes.ok) {
  console.error(`❌ No se pudo crear el formulario (HTTP ${createRes.status}):`, created);
  process.exit(1);
}

console.log('🎉 Formulario maestro-detalle creado exitosamente:');
console.log(
  JSON.stringify(
    {
      id: created.id,
      slug: created.slug,
      title: created.title,
      folderId: created.folderId,
      linkedTableShortCode: created.linkedTable?.shortCode ?? null,
    },
    null,
    2
  )
);
