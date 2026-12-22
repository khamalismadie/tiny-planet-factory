import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Phase 0: deterministic overview evidence for every supported planet.
// Usage: npm run capture:art-baseline -- [output-dir] [seed]
// Optional: URL=http://127.0.0.1:4173/
const outputDir = resolve(process.argv[2] ?? 'qa-evidence/visual-polish/baseline');
const seed = Number(process.argv[3] ?? 1337);
const base = process.env.URL ?? 'http://127.0.0.1:4173/';
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const planets = [
  'terra', 'dune', 'glaciere', 'inferna', 'aquaria',
  'mycelia', 'sakura', 'aurelia', 'cosmos',
];
const viewports = [
  { name: 'desktop', width: 1280, height: 800, deviceScaleFactor: 1 },
  { name: 'mobile', width: 390, height: 844, deviceScaleFactor: 2 },
];

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true, args: [] });
const report = {
  appVersion: packageJson.version,
  seed,
  base,
  browser: browser.version(),
  capturedAt: new Date().toISOString(),
  note: 'Overview captures only. This does not claim isolated coverage of every selectable asset variant.',
  planets: [],
};

try {
  for (const planet of planets) {
    const planetResult = { id: planet, views: [], variants: null, metrics: null };
    for (const viewport of viewports) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.deviceScaleFactor,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      const target = new URL(base);
      target.searchParams.set('debug', '1');
      target.searchParams.set('menu', '0');
      target.searchParams.set('quality', 'medium');
      target.searchParams.set('planet', planet);
      target.searchParams.set('seed', String(seed));
      await page.goto(target.toString(), { waitUntil: 'networkidle' });
      await page.waitForFunction(() => !!window.__game, { timeout: 30_000 });
      await page.waitForTimeout(900);

      const sceneSetup = await page.evaluate(() => {
        const placements = [
          ['tree', [-0.56, 0.12, 0.82]],
          ['bush', [-0.22, -0.48, 0.85]],
          ['flower', [0.22, 0.48, 0.85]],
          ['grass', [0.58, -0.18, 0.79]],
          ['rock', [0.72, 0.34, 0.61]],
          ['hill', [-0.72, -0.28, 0.63]],
          ['mountain', [-0.08, -0.72, 0.69]],
          ['ocean', [0.12, -0.22, 0.97]],
          ['lake', [-0.38, 0.62, 0.69]],
          ['deer', [0.42, 0.12, 0.90]],
          ['fox', [-0.42, 0.22, 0.88]],
          ['bird', [0.38, -0.58, 0.72]],
          ['sand', [0.76, -0.12, 0.63]],
        ];
        for (const [type, direction] of placements) window.__game.place(type, direction);
        const state = window.__game.state();
        return {
          requestedObjects: placements.length,
          placedObjects: state.objects.length,
          types: state.objects.map((object) => object.type),
        };
      });
      await page.evaluate(() => {
        if (typeof window.__game.setCameraMinDistance === 'function') window.__game.setCameraMinDistance(1.45);
      });
      await page.mouse.move(viewport.width / 2, viewport.height / 2);
      await page.mouse.wheel(0, -300);
      // Let camera damping and the short placement pulse animation expire.
      await page.waitForTimeout(1_200);
      const diagnostics = await page.evaluate(() => ({
        variants: typeof window.__game.variants === 'function' ? window.__game.variants() : null,
        metrics: typeof window.__game.metrics === 'function' ? window.__game.metrics() : null,
        camera: typeof window.__game.camera === 'function' ? window.__game.camera() : null,
      }));
      if (!diagnostics.variants || !diagnostics.metrics) {
        throw new Error(`Debug diagnostics unavailable for ${planet}/${viewport.name}`);
      }
      if (sceneSetup.placedObjects < 9) {
        throw new Error(`Only ${sceneSetup.placedObjects}/${sceneSetup.requestedObjects} baseline objects placed for ${planet}`);
      }
      const file = join(outputDir, `${planet}-${viewport.name}-seed-${seed}.png`);
      await page.screenshot({ path: file });
      planetResult.views.push({
        viewport: viewport.name,
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.deviceScaleFactor,
        screenshot: file,
        sceneSetup,
        pageErrors,
      });
      if (viewport.name === 'desktop') {
        planetResult.variants = diagnostics.variants;
        planetResult.metrics = diagnostics.metrics;
        planetResult.camera = diagnostics.camera;
      }
      await context.close();
    }
    report.planets.push(planetResult);
    console.log(`Captured ${planet}: ${planetResult.views.length} views`);
  }
} finally {
  await browser.close();
}

const reportPath = join(outputDir, `manifest-seed-${seed}.json`);
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  report: reportPath,
  planetCount: report.planets.length,
  screenshotCount: report.planets.reduce((sum, planet) => sum + planet.views.length, 0),
  pageErrors: report.planets.flatMap((planet) => planet.views.flatMap((view) =>
    view.pageErrors.map((message) => ({ planet: planet.id, viewport: view.viewport, message })))),
}, null, 2));
