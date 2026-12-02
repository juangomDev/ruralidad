// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildCreateRuralidadFormPayload,
  classifyEntryOficios,
  computeNextOficioNumber,
} from '@ruralidad/shared';
import { groupOpenTableRowsToEntries, type OpenTableFlatRow } from '../../src/services/ruralidadApi';

interface InjectedResponse {
  statusCode: number;
  body: string;
  json: <T = Record<string, unknown>>() => T;
}

interface BackendApp {
  inject: (opts: {
    method: string;
    url: string;
    headers?: Record<string, string>;
    payload?: unknown;
  }) => Promise<InjectedResponse>;
  close: () => Promise<void>;
}

const BACKEND_DIST = path.resolve(process.cwd(), '..', '..', 'monolith-backend', 'dist');

async function importBackendModule<T>(relPath: string): Promise<T> {
  const fullPath = path.join(BACKEND_DIST, relPath);
  return (await import(/* @vite-ignore */ pathToFileURL(fullPath).href)) as T;
}

describe('Live Contract Tests: ruralidad/web-analista vs monolith-backend v2 (in-memory)', () => {
  let app: BackendApp;
  let tmpDir: string;
  let adminToken: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ruralidad-contract-'));
    const { validateEnv } = await importBackendModule<{
      validateEnv: (overrides: Record<string, string>) => unknown;
    }>('core/config/env.js');
    const { createContainer } = await importBackendModule<{
      createContainer: (env: unknown) => { bootstrap: () => Promise<void> };
    }>('infrastructure/container/create-container.js');
    const { buildApp } = await importBackendModule<{
      buildApp: (container: unknown) => Promise<BackendApp & { ready: () => Promise<void> }>;
    }>('app.js');

    const env = validateEnv({
      NODE_ENV: 'test',
      DB_DRIVER: 'memory',
      STORAGE_DIR: tmpDir,
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'AdminPassword123!',
    });
    const container = createContainer(env);
    await container.bootstrap();
    const fastify = await buildApp(container);
    await fastify.ready();
    app = fastify;

    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { username: 'admin', password: 'AdminPassword123!' },
    });
    expect(loginRes.statusCode).toBe(200);
    adminToken = loginRes.json<{ token: string }>().token;
  });

  afterAll(async () => {
    if (app) await app.close();
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('POST /auth/logout revoca el token de inmediato (401 SESSION_REVOKED)', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { username: 'admin', password: 'AdminPassword123!' },
    });
    expect(loginRes.statusCode).toBe(200);
    const ephemeralToken = loginRes.json<{ token: string }>().token;

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${ephemeralToken}` },
    });
    expect(logoutRes.statusCode).toBe(200);

    const meRes = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${ephemeralToken}` },
    });
    expect(meRes.statusCode).toBe(401);
    expect(meRes.json<{ code?: string }>().code).toBe('SESSION_REVOKED');
  });

  it('Flujo completo ruralidad mixta: formulario oficial, envío público, FORM_ENTRY_NEW con formId, dictamen Write-Once y Tabla Abierta', async () => {
    const freshLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { username: 'admin', password: 'AdminPassword123!' },
    });
    expect(freshLogin.statusCode).toBe(200);
    const activeToken = freshLogin.json<{ token: string }>().token;

    const folderRes = await app.inject({
      method: 'POST',
      url: '/folders',
      headers: { authorization: `Bearer ${activeToken}` },
      payload: { name: 'Solicitudes Ruralidad', type: 'TABLE' },
    });
    expect(folderRes.statusCode).toBe(201);
    const folderId = folderRes.json<{ folder: { id: string } }>().folder.id;

    const formPayload = buildCreateRuralidadFormPayload({
      folderId,
      slug: 'solicitud-ruralidad-v2',
      title: 'Solicitud Ruralidad v2',
    });
    const formRes = await app.inject({
      method: 'POST',
      url: '/forms',
      headers: { authorization: `Bearer ${activeToken}` },
      payload: formPayload,
    });
    expect(formRes.statusCode).toBe(201);
    const createdForm = formRes.json<{ id: string; linkedTable?: { shortCode: string } }>();
    const formId = createdForm.id;
    const linkedShortCode = createdForm.linkedTable?.shortCode;
    expect(linkedShortCode).toBeTruthy();

    await app.inject({
      method: 'POST',
      url: `/forms/${formId}/subscribe`,
      headers: { authorization: `Bearer ${activeToken}` },
      payload: { notifyOnNewEntry: true, notifyOnResolution: true },
    });

    const submitRes = await app.inject({
      method: 'POST',
      url: '/public/forms/solicitud-ruralidad-v2/entries',
      payload: {
        nombres_apellidos: 'MARIA ELENA PEREZ',
        cedula: 'V-15222333',
        correo: 'maria@example.com',
        entidad_federal: 'Miranda',
        telefono: '0414-5551234',
        direccion: 'Los Teques',
        periodos: [
          {
            anio_inicio: 2016,
            anio_culminacion: 2018,
            estado: 'Miranda',
            municipio: 'Pedro Gual',
            parroquia: 'Machurucuto',
            centro_poblado: 'Machurucuto',
            institucion_educativa: 'U.E. Machurucuto',
          },
          {
            anio_inicio: 2019,
            anio_culminacion: 2021,
            estado: 'Miranda',
            municipio: 'Zamora',
            parroquia: 'Guatire',
            centro_poblado: 'Guatire',
            institucion_educativa: 'U.E. Guatire',
          },
        ],
      },
    });
    expect(submitRes.statusCode).toBe(201);
    const entryId =
      submitRes.json<{ id?: string; entry?: { id: string } }>().id ??
      submitRes.json<{ entry: { id: string } }>().entry.id;

    await new Promise((r) => setTimeout(r, 30));

    // Notificación FORM_ENTRY_NEW con formId y folderId
    const notifRes = await app.inject({
      method: 'GET',
      url: '/notifications?page=1&limit=10',
      headers: { authorization: `Bearer ${activeToken}` },
    });
    expect(notifRes.statusCode).toBe(200);
    const notifBody = notifRes.json<{
      notifications?: Array<{ type: string; resourceId?: string; formId?: string; folderId?: string }>;
      data?: Array<{ type: string; resourceId?: string; formId?: string; folderId?: string }>;
    }>();
    const list = notifBody.notifications ?? notifBody.data ?? [];
    const notif = list.find((n) => n.resourceId === entryId);
    expect(notif).toBeDefined();
    expect(notif?.type).toBe('FORM_ENTRY_NEW');
    expect(notif?.formId).toBe(formId);
    expect(notif?.folderId).toBe(folderId);

    // Resolución Write-Once mixta (1 Rural + 1 No Rural)
    const resolveRes = await app.inject({
      method: 'PATCH',
      url: `/forms/entries/${entryId}/resolve`,
      headers: { authorization: `Bearer ${activeToken}` },
      payload: {
        status: 'VALID',
        resolutionPayload: {
          numero_oficio: '15-0000001',
          observaciones: 'Dictamen mixto validado',
          periodos: [
            { es_rural: true, poblacion: 845, censo: '2011' },
            { es_rural: false, poblacion: 45000, censo: '2011' },
          ],
        },
      },
    });
    expect(resolveRes.statusCode).toBe(200);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/forms/entries/${entryId}`,
      headers: { authorization: `Bearer ${activeToken}` },
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = detailRes.json<{
      mergedPayload?: { periodos?: Array<{ es_rural?: boolean | null }> };
      resolutionPayload?: { periodos?: Array<{ es_rural?: boolean | null }> };
    }>();
    const resolvedPeriodos =
      detail.mergedPayload?.periodos ?? detail.resolutionPayload?.periodos ?? [];
    const classification = classifyEntryOficios(resolvedPeriodos as never);
    expect(classification.isMixed).toBe(true);
    expect(classification.ruralPeriodos).toHaveLength(1);
    expect(classification.noRuralPeriodos).toHaveLength(1);

    // Consulta en Tabla Abierta (/t/:shortCode?format=rows) y siguiente correlativo
    const tableRes = await app.inject({
      method: 'GET',
      url: `/t/${encodeURIComponent(linkedShortCode!)}?search=15222333&format=rows&limit=5000`,
    });
    expect(tableRes.statusCode).toBe(200);
    const rows = tableRes.json<OpenTableFlatRow[]>();
    expect(rows.length).toBe(2);
    const grouped = groupOpenTableRowsToEntries(rows);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].entryPayload.periodos).toHaveLength(2);
    expect(computeNextOficioNumber('15', rows)).toBe('15-0000002');
  });

  it('Colaborador con permiso RESOLVE registra su perfil (Write-Once), dictamina solicitud y no puede borrar tablas', async () => {
    const freshLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { username: 'admin', password: 'AdminPassword123!' },
    });
    const activeToken = freshLogin.json<{ token: string }>().token;

    const folderRes = await app.inject({
      method: 'POST',
      url: '/folders',
      headers: { authorization: `Bearer ${activeToken}` },
      payload: { name: 'Solicitudes Resolve Test', type: 'TABLE' },
    });
    const folderId = folderRes.json<{ folder: { id: string } }>().folder.id;

    const formRes = await app.inject({
      method: 'POST',
      url: '/forms',
      headers: { authorization: `Bearer ${activeToken}` },
      payload: buildCreateRuralidadFormPayload({
        folderId,
        slug: 'solicitud-ruralidad-resolve',
        title: 'Solicitud Ruralidad Resolve',
      }),
    });
    const form = formRes.json<{ id: string; linkedTableId?: string }>();

    const colRes = await app.inject({
      method: 'POST',
      url: '/users',
      headers: { authorization: `Bearer ${activeToken}` },
      payload: { username: 'analista_lara', password: 'Password123!', role: 'COLLABORATOR' },
    });
    const colId = colRes.json<{ user: { id: string } }>().user.id;

    // Compartir solo con RESOLVE (NO EDIT)
    const shareRes = await app.inject({
      method: 'POST',
      url: `/folders/${folderId}/shares`,
      headers: { authorization: `Bearer ${activeToken}` },
      payload: { userId: colId, permission: 'RESOLVE' },
    });
    expect(shareRes.statusCode).toBe(201);

    const colLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { username: 'analista_lara', password: 'Password123!' },
    });
    const colToken = colLogin.json<{ token: string }>().token;

    // Onboarding Write-Once
    const profileRes = await app.inject({
      method: 'PATCH',
      url: '/auth/profile',
      headers: { authorization: `Bearer ${colToken}` },
      payload: {
        profile: { fullName: 'Ana Lara', initials: 'al', entityCode: '13' },
      },
    });
    expect(profileRes.statusCode).toBe(200);

    const secondProfile = await app.inject({
      method: 'PATCH',
      url: '/auth/profile',
      headers: { authorization: `Bearer ${colToken}` },
      payload: { profile: { fullName: 'Otro', initials: 'xx', entityCode: '01' } },
    });
    expect(secondProfile.statusCode).toBe(409);

    // Envío ciudadano + resolución por el colaborador con RESOLVE
    const submitRes = await app.inject({
      method: 'POST',
      url: '/public/forms/solicitud-ruralidad-resolve/entries',
      payload: {
        nombres_apellidos: 'JUAN CARLOS ROJAS',
        cedula: 'V-18999000',
        correo: 'juan@example.com',
        entidad_federal: 'Lara',
        telefono: '0412-1112233',
        direccion: 'Barquisimeto',
        periodos: [
          {
            anio_inicio: 2018,
            anio_culminacion: 2020,
            estado: 'Lara',
            municipio: 'Iribarren',
            parroquia: 'Catedral',
            centro_poblado: 'Barquisimeto',
            institucion_educativa: 'U.E. Lara',
          },
        ],
      },
    });
    const entryId = submitRes.json<{ id: string }>().id;

    const resolveRes = await app.inject({
      method: 'PATCH',
      url: `/forms/entries/${entryId}/resolve`,
      headers: { authorization: `Bearer ${colToken}` },
      payload: {
        status: 'VALID',
        resolutionPayload: {
          numero_oficio: '13-0000001',
          observaciones: 'Aprobado con RESOLVE',
          periodos: [{ es_rural: true, poblacion: 500, censo: '2011' }],
        },
      },
    });
    expect(resolveRes.statusCode).toBe(200);
    const resolved = resolveRes.json<{
      resolvedBy?: { username: string; profile?: { initials?: string; entityCode?: string } };
    }>();
    expect(resolved.resolvedBy?.username).toBe('analista_lara');
    expect(resolved.resolvedBy?.profile?.initials).toBe('al');
    expect(resolved.resolvedBy?.profile?.entityCode).toBe('13');

    // No puede borrar la tabla viva vinculada -> 403
    if (form.linkedTableId) {
      const delTable = await app.inject({
        method: 'DELETE',
        url: `/tables/${form.linkedTableId}`,
        headers: { authorization: `Bearer ${colToken}` },
      });
      expect(delTable.statusCode).toBe(403);
    }
  });
});
