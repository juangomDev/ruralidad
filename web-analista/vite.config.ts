import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { computeSubpathRedirect, normalizeViteBase } from './src/config/routerBase.ts';

const viteBase = normalizeViteBase(process.env.VITE_BASE_PATH || '/ruralidad/');

function subpathRedirectPlugin(base: string): Plugin {
  const middleware = (
    req: { url?: string },
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: () => void },
    next: () => void
  ) => {
    const target = computeSubpathRedirect(req.url, base);
    if (target) {
      res.statusCode = 302;
      res.setHeader('Location', target);
      res.end();
      return;
    }
    next();
  };

  return {
    name: 'ruralidad-subpath-redirect',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  base: viteBase,
  plugins: [subpathRedirectPlugin(viteBase), react()],
  server: {
    port: 5174,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './tests/setup.ts',
    exclude: ['node_modules/**', 'dist/**', 'tests/contracts/**'],
  },
});
