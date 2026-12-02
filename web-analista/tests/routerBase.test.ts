import { describe, expect, it } from 'vitest';
import {
  computeSubpathRedirect,
  normalizeRouterBasename,
  normalizeViteBase,
} from '../src/config/routerBase';

describe('web-analista/routerBase (subruta /ruralidad)', () => {
  it('normaliza VITE_BASE_PATH con barra inicial y final', () => {
    expect(normalizeViteBase('/ruralidad')).toBe('/ruralidad/');
    expect(normalizeViteBase('ruralidad/')).toBe('/ruralidad/');
    expect(normalizeViteBase('/')).toBe('/');
    expect(normalizeViteBase('')).toBe('/');
  });

  it('normaliza basename para React Router v7 sin barra final', () => {
    expect(normalizeRouterBasename('/ruralidad/')).toBe('/ruralidad');
    expect(normalizeRouterBasename('/ruralidad')).toBe('/ruralidad');
    expect(normalizeRouterBasename('/')).toBeUndefined();
  });

  it('calcula redirección 302 de /ruralidad -> /ruralidad/ preservando querystring', () => {
    expect(computeSubpathRedirect('/ruralidad', '/ruralidad/')).toBe('/ruralidad/');
    expect(computeSubpathRedirect('/ruralidad?tab=VALID', '/ruralidad/')).toBe('/ruralidad/?tab=VALID');
    expect(computeSubpathRedirect('/ruralidad/', '/ruralidad/')).toBeNull();
    expect(computeSubpathRedirect('/ruralidad/login', '/ruralidad/')).toBeNull();
  });
});
