#!/usr/bin/env node
/**
 * Script idempotente para crear o verificar la tabla `gerencias-oficio.json`
 * (25 entidades INE con 01 Distrito Capital / Caracas — Arold Santana como Sede Central)
 * dentro de la carpeta `solicitudes` en monolith-backend.
 *
 * IMPORTANTE: Requiere autenticación JWT (`AUTH_TOKEN` o `ADMIN_USERNAME` + `ADMIN_PASSWORD`),
 * NO `API_KEY`, porque `GET /api/v1/tables` filtra carpetas privadas (`isPrivate: true`)
 * cuando solo se envía `X-API-Key`.
 *
 * Uso:
 *   1. Configure `scripts/.env` con `API_BASE_URL`, `TABLE_FOLDER_ID` y JWT (`ADMIN_USERNAME` + `ADMIN_PASSWORD` o `AUTH_TOKEN`).
 *   2. Ejecute `npm run build:shared && npm run setup:oficio` desde `ruralidad/`.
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

const {
  createDefaultGerenciasCatalog,
  DEFAULT_OFICIO_CONFIG_TABLE_NAME,
  normalizeApiBaseUrl,
} = await import('../shared/dist/index.js');

const apiBaseUrl = normalizeApiBaseUrl(process.env.API_BASE_URL || '');
const tableFolderId = (process.env.TABLE_FOLDER_ID || '').trim();
const tableName = (process.env.OFICIO_CONFIG_TABLE_NAME || DEFAULT_OFICIO_CONFIG_TABLE_NAME).trim();

if (!apiBaseUrl) {
  console.error('❌ Falta API_BASE_URL en scripts/.env');
  process.exit(1);
}
if (!tableFolderId) {
  console.error('❌ Falta TABLE_FOLDER_ID (UUID de la carpeta solicitudes) en scripts/.env');
  process.exit(1);
}

async function resolveJwtHeaders() {
  if (process.env.AUTH_TOKEN?.trim()) {
    const raw = process.env.AUTH_TOKEN.trim();
    return { Authorization: raw.startsWith('Bearer ') ? raw : `Bearer ${raw}` };
  }

  const username = process.env.ADMIN_USERNAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (username && password) {
    const loginRes = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const loginData = await loginRes.json().catch(() => ({}));
    const token = loginData.token || loginData.accessToken;
    if (!loginRes.ok || !token) {
      console.error(`❌ Error de login (HTTP ${loginRes.status}):`, loginData.detail || loginData);
      process.exit(1);
    }
    return { Authorization: `Bearer ${token}` };
  }

  if (process.env.API_KEY?.trim()) {
    console.error(
      '❌ setup-oficio-config requiere AUTH_TOKEN o ADMIN_USERNAME + ADMIN_PASSWORD (JWT), no solo API_KEY, para garantizar idempotencia sobre carpetas privadas.'
    );
    process.exit(1);
  }

  console.error('❌ Configure AUTH_TOKEN o ADMIN_USERNAME + ADMIN_PASSWORD en scripts/.env');
  process.exit(1);
}

const authHeaders = await resolveJwtHeaders();
const searchTerm = tableName.replace(/\.json$/i, '');

const checkUrl = `${apiBaseUrl}/api/v1/tables?folderId=${encodeURIComponent(tableFolderId)}&search=${encodeURIComponent(searchTerm)}&limit=20`;
const checkRes = await fetch(checkUrl, {
  headers: { ...authHeaders, Accept: 'application/json' },
});
const checkData = await checkRes.json().catch(() => ({}));

if (!checkRes.ok) {
  console.error(`❌ Error al consultar tablas (HTTP ${checkRes.status}):`, checkData);
  process.exit(1);
}

const existing = (Array.isArray(checkData.tables) ? checkData.tables : []).find(
  (t) => String(t.tableName || '').trim().toLowerCase() === tableName.toLowerCase()
);

if (existing) {
  console.log('✅ La tabla de gerencias ya existe en monolith-backend (no se duplicó):');
  console.log(
    JSON.stringify(
      {
        id: existing.id,
        shortCode: existing.shortCode,
        tableName: existing.tableName,
        folderId: existing.folderId ?? tableFolderId,
      },
      null,
      2
    )
  );
  process.exit(0);
}

const seedRows = createDefaultGerenciasCatalog();
const formData = new FormData();
formData.append('folderId', tableFolderId);
formData.append(
  'file',
  new Blob([JSON.stringify(seedRows, null, 2)], { type: 'application/json' }),
  tableName
);

const createRes = await fetch(`${apiBaseUrl}/api/v1/tables`, {
  method: 'POST',
  headers: { ...authHeaders, Accept: 'application/json' },
  body: formData,
});
const createdRaw = await createRes.json().catch(() => ({}));
const created = createdRaw.table || createdRaw;

if (!createRes.ok) {
  console.error(`❌ No se pudo crear ${tableName} (HTTP ${createRes.status}):`, createdRaw);
  process.exit(1);
}

console.log(`🎉 Tabla ${tableName} creada con 25 entidades INE (01 Sede Central Caracas lista):`);
console.log(
  JSON.stringify(
    {
      id: created.id,
      shortCode: created.shortCode,
      tableName: created.tableName,
      folderId: created.folderId ?? tableFolderId,
    },
    null,
    2
  )
);
