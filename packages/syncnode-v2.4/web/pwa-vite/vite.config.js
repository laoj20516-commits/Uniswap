import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
/** PWA-V05: prefer staging via SYNCNODE_PWA_DIST_OUT (set by pwa-vite-build-safe.mjs). */
const distDir = path.resolve(
  root,
  process.env.SYNCNODE_PWA_DIST_OUT || '../pwa-dist',
);

/**
 * Mode A: Vite packs shell + Workbox SW; business ESM stays in public/ (synced from web/pwa).
 * Output SW as service-worker.js so onboarding-app.js register path stays unchanged.
 * @see automation/r535/docs/R5.47-ARCHITECTURE-MODE-A-FREEZE.zh.md
 * @see automation/r535/docs/R5.47-PWA-V01-V08-ACCEPTANCE.zh.md
 */
export default defineConfig({
  root,
  base: '/pwa/',
  publicDir: 'public',
  build: {
    outDir: distDir,
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: path.resolve(root, 'index.html'),
    },
  },
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: true,
        secure: false,
      },
      '/workflow': {
        target: 'https://127.0.0.1:8443',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  preview: {
    port: 5181,
    strictPort: true,
  },
  plugins: [
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'service-worker.js',
      injectRegister: false,
      injectManifest: {
        injectionPoint: 'self.__WB_MANIFEST',
        globPatterns: ['**/*.{js,css,html,png,json,svg,ico,webp,txt}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
      manifest: false,
      devOptions: {
        enabled: true,
        type: 'module',
        navigateFallback: undefined,
      },
    }),
    {
      name: 'syncnode-write-pwa-dist-marker',
      closeBundle() {
        // No leading dot — express.static uses dotfiles:'deny'
        fs.writeFileSync(
          path.join(distDir, 'syncnode-pwa-vite.json'),
          `${JSON.stringify(
            {
              mode: 'A',
              VUE_ROLE: 'SHELL_ONLY',
              BUSINESS_REWRITE: false,
              builtAt: new Date().toISOString(),
              PRODUCTION_E2E_SUCCESS: false,
            },
            null,
            2,
          )}\n`,
          'utf8',
        );
      },
    },
  ],
});
