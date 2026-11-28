import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const sharedDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('shared/dist ESM compatibility for Node CLI scripts', () => {
  it('permite importar ./dist/index.js directamente desde Node.js ESM sin ERR_MODULE_NOT_FOUND', () => {
    const output = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "import { createDefaultGerenciasCatalog, buildCreateRuralidadFormPayload } from './dist/index.js'; const cat = createDefaultGerenciasCatalog(); const form = buildCreateRuralidadFormPayload({ folderId: 'f-1' }); console.log(JSON.stringify({ count: cat.length, slug: form.slug }));",
      ],
      { cwd: sharedDir, encoding: 'utf8' }
    );

    expect(JSON.parse(output.trim())).toEqual({
      count: 25,
      slug: 'solicitud-ruralidad',
    });
  });
});
