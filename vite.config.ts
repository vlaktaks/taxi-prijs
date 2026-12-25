import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json';

function injectServiceWorkerPrecache(): Plugin {
  let outDir = 'dist';
  return {
    name: 'inject-sw-precache',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const swPath = path.resolve(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const assetsDir = path.resolve(outDir, 'assets');
      const assetFiles = fs.existsSync(assetsDir)
        ? fs
            .readdirSync(assetsDir)
            .filter((f) => /\.(js|css|woff2|svg|png)$/i.test(f))
            .sort()
            .map((f) => `./assets/${f}`)
        : [];

      const precacheList = [
        './',
        './manifest.webmanifest',
        './icon.svg',
        './icon-192.png',
        './icon-512.png',
        './apple-touch-icon.png',
        ...assetFiles,
      ];

      const rawSw = fs.readFileSync(swPath, 'utf8');
      const updatedSw = rawSw
        .replace(
          "'taxi-prijs-shell-v1'",
          JSON.stringify(`taxi-prijs-shell-v${pkg.version}`),
        )
        .replace(
          /\/\* __PRECACHE_ASSETS__ \*\/ \[[\s\S]*?\]/,
          JSON.stringify(precacheList, null, 2),
        );
      fs.writeFileSync(swPath, updatedSw, 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), injectServiceWorkerPrecache()],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
