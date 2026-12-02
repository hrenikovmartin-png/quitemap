import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'quietwalk-runtime-assets',
    async generateBundle() {
      // These URLs are computed at runtime and Vite cannot discover them.
      for (const fileName of ['sw.js', 'krasnodar-service-area.geojson', 'manifest.webmanifest', 'quietwalk.svg']) {
        const source = await readFile(new URL(fileName, import.meta.url));
        this.emitFile({ type: 'asset', fileName, source });
      }
    }
  }]
});
