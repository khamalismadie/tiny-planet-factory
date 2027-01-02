import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function pwaPrecache() {
  return {
    name: 'pwa-precache',
    apply: 'build' as const,
    closeBundle() {
      const outDir = path.resolve('dist');
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;
      const files = ['', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
      const assetsDir = path.join(outDir, 'assets');
      if (fs.existsSync(assetsDir)) {
        for (const file of fs.readdirSync(assetsDir).sort()) files.push(`assets/${file}`);
      }
      const precache = `const PRECACHE = [\n${files.map((file) => `  ${JSON.stringify(file)},`).join('\n')}\n];`;
      const source = fs.readFileSync(swPath, 'utf8');
      fs.writeFileSync(swPath, source.replace('const PRECACHE = [];', precache));
    },
  };
}

export default defineConfig({
  // Relative asset URLs keep the build portable across LAN root, GitHub Pages
  // subpaths, and any future custom domain without a rebuild.
  base: './',
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  plugins: [pwaPrecache()],
  build: {
    // PixiJS is intentionally split into two cacheable vendor chunks (~540 kB
    // each). Content data (planet configs, objects, missions, species, weather)
    // and the DNA codec share one chunk: separating them creates a circular
    // dna <-> planet-configs chunk that can initialize imports too late.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@pixi/3d')) return 'pixi-3d';
          if (id.includes('node_modules/@pixi') || id.includes('node_modules/pixi.js')) return 'pixi-core';
          if (id.includes('src/ui/icons.ts') || id.includes('src/ui/MainMenu.ts') || id.includes('src/i18n.ts')) return 'ui-shell';
          if (id.includes('src/ui/CivPanel.ts') || id.includes('src/ui/civIcons.ts')) return 'civ-ui';
          if (id.includes('src/sim/civ/') || id.includes('src/content/civilization.ts')) return 'civ-sim';
          if (
            id.includes('src/render/CivRenderer.ts') ||
            id.includes('src/render/civGeometry.ts') ||
            id.includes('src/render/AtmosphereHalo.ts') ||
            id.includes('src/render/DisasterRenderer.ts')
          ) return 'civ-render';
          if (id.includes('src/render/assetGeometry.ts')) return 'asset-geometry';
          if (id.includes('src/render/vegetationDistribution.ts')) return 'vegetation';
          if (
            id.includes('src/render/PlanetMesh.ts') ||
            id.includes('src/render/WeatherFx.ts') ||
            id.includes('src/render/AsteroidBelt.ts')
          ) return 'planet-visuals';
          if (
            id.includes('src/content/') ||
            id.includes('src/sim/eco/factory.ts') ||
            id.includes('src/sim/dna.ts')
          ) return 'planet-configs';
          return undefined;
        },
      },
    },
  },
});
