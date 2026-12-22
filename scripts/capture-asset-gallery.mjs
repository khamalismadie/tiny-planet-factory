import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Isolated procedural asset gallery for Phase 0 visual review.
// Usage: npm run capture:asset-gallery -- [output-dir]
const outputDir = resolve(process.argv[2] ?? 'qa-evidence/visual-polish/asset-gallery');
const base = process.env.URL ?? 'http://127.0.0.1:4173/';
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const planets = ['terra', 'dune', 'glaciere', 'inferna', 'aquaria', 'mycelia', 'sakura', 'aurelia', 'cosmos'];
const catalog = [
  { family: 'prop', type: 'grass', labels: ['Meadow', 'Golden', 'Reed'], scale: 1 },
  { family: 'prop', type: 'sand', labels: ['Dune', 'Coastal', 'Volcanic'], scale: 1 },
  { family: 'prop', type: 'rock', labels: ['Granite', 'Sandstone', 'Obsidian'], scale: 0.9 },
  { family: 'prop', type: 'hill', labels: ['Forest', 'Rocky', 'Mossy'], scale: 1 },
  { family: 'prop', type: 'mountain', labels: ['Alpine', 'Volcanic', 'Crystal', 'Limestone', 'Basalt'], scale: 0.5 },
  { family: 'prop', type: 'ocean', labels: ['Tropical', 'Storm', 'Frozen'], scale: 0.9 },
  { family: 'prop', type: 'lake', labels: ['Clear', 'Reef', 'Crystal'], scale: 0.9 },
  { family: 'prop', type: 'tree', labels: ['Oak', 'Pine', 'Sakura'], scale: 1 },
  { family: 'prop', type: 'bush', labels: ['Fern', 'Lavender', 'Cactus'], scale: 1 },
  { family: 'prop', type: 'flower', labels: ['Sunflower', 'Tulip', 'Lotus'], scale: 0.9 },
  { family: 'prop', type: 'deer', labels: ['Kijang', 'Antelope', 'Rusa'], scale: 0.8 },
  { family: 'prop', type: 'fox', labels: ['Rubah', 'Arctic', 'Fennec'], scale: 0.8 },
  { family: 'prop', type: 'bird', labels: ['Burung', 'Parrot', 'Swallow'], scale: 0.8 },
  { family: 'species', type: 'deer', labels: ['Kijang', 'Antelope'], scale: 0.8 },
  { family: 'species', type: 'fox', labels: ['Rubah', 'Arctic'], scale: 0.8 },
  { family: 'species', type: 'bird', labels: ['Burung', 'Parrot'], scale: 0.8 },
  { family: 'species', type: 'fish', labels: ['Reef', 'Koi'], scale: 0.8 },
  { family: 'species', type: 'insect', labels: ['Beetle', 'Butterfly'], scale: 0.8 },
];
const expected = catalog.reduce((sum, item) => sum + item.labels.length, 0);
const keyFor = (family, type, index) => `${family}:${type}:${index}`;
const slug = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true, args: [] });
const report = {
  appVersion: packageJson.version,
  base,
  browser: browser.version(),
  capturedAt: new Date().toISOString(),
  expectedVariants: expected,
  note: 'Isolated preview scale is a debug-only presentation aid; it does not change production object scale or gameplay.',
  assets: [],
  mobileVegetation: [],
};

try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const target = new URL(base);
  target.searchParams.set('debug', '1');
  target.searchParams.set('menu', '0');
  target.searchParams.set('quality', 'high');
  target.searchParams.set('planet', 'terra');
  target.searchParams.set('seed', '1');
  await page.goto(target.toString(), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__game && typeof window.__game.setPropPreviewScale === 'function' && typeof window.__game.previewSpecies === 'function', { timeout: 30_000 });

  const candidates = await page.evaluate(({ planets, catalog, expected }) => {
    const found = {};
    search:
    for (const planet of planets) {
      for (let seed = 1; seed <= 32; seed++) {
        window.__game.setPlanet(planet, seed);
        const variants = window.__game.variants();
        for (const item of catalog) {
          const indices = item.family === 'prop' ? variants.indices.props : variants.indices.species;
          const index = indices[item.type];
          const key = `${item.family}:${item.type}:${index}`;
          if (!(key in found)) found[key] = { planet, seed };
        }
        if (Object.keys(found).length >= expected) break search;
      }
    }
    return found;
  }, { planets, catalog, expected });

  if (Object.keys(candidates).length !== expected) {
    throw new Error(`Variant resolver exposed ${Object.keys(candidates).length}/${expected} selectable slots to the gallery`);
  }

  await page.evaluate(() => {
    window.__game.setCameraMinDistance(1.45);
  });
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(500);

  for (const item of catalog) {
    for (let index = 0; index < item.labels.length; index++) {
      const key = keyFor(item.family, item.type, index);
      const selected = candidates[key];
      const state = await page.evaluate(({ item, index, selected }) => {
        window.__game.setPlanet(selected.planet, selected.seed);
        const variants = window.__game.variants();
        const actualIndex = item.family === 'prop'
          ? variants.indices.props[item.type]
          : variants.indices.species[item.type];
        if (actualIndex !== index) throw new Error(`Resolver mismatch for ${item.family}/${item.type}/${index}`);
        if (item.family === 'prop') {
          window.__game.setPropPreviewScale(item.type, item.scale);
          window.__game.place(item.type, [0, 0.38, 0.92]);
        } else {
          window.__game.previewSpecies(item.type, item.scale);
        }
        return {
          planet: selected.planet,
          seed: selected.seed,
          index: actualIndex,
          label: variants.labels[item.family === 'prop' ? 'props' : 'species'][item.type],
          metrics: window.__game.metrics(),
        };
      }, { item, index, selected });
      await page.waitForTimeout(850);
      const file = join(outputDir, `${item.family}-${item.type}-${index}-${slug(item.labels[index])}.png`);
      await page.locator('canvas').screenshot({ path: file });
      report.assets.push({
        family: item.family,
        type: item.type,
        index,
        label: item.labels[index],
        planet: state.planet,
        seed: state.seed,
        previewScale: item.scale,
        screenshot: file,
      });
      console.log(`Captured ${item.family} ${item.type}: ${item.labels[index]}`);
    }
  }
  report.pageErrors = pageErrors;
  await context.close();

  // Additional mobile close-up set for the 12 vegetation variants.
  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mobilePage = await mobileContext.newPage();
  mobilePage.on('pageerror', (error) => pageErrors.push(error.message));
  const mobileUrl = new URL(base);
  mobileUrl.searchParams.set('debug', '1');
  mobileUrl.searchParams.set('menu', '0');
  mobileUrl.searchParams.set('quality', 'high');
  mobileUrl.searchParams.set('planet', 'terra');
  mobileUrl.searchParams.set('seed', '1');
  await mobilePage.goto(mobileUrl.toString(), { waitUntil: 'networkidle' });
  await mobilePage.waitForFunction(() => !!window.__game && typeof window.__game.setPropPreviewScale === 'function', { timeout: 30_000 });
  await mobilePage.evaluate(() => window.__game.setCameraMinDistance(1.45));
  await mobilePage.mouse.move(195, 422);
  await mobilePage.mouse.wheel(0, -900);
  for (const item of catalog.filter((entry) => ['grass', 'tree', 'bush', 'flower'].includes(entry.type) && entry.family === 'prop')) {
    for (let index = 0; index < item.labels.length; index++) {
      const selected = candidates[keyFor(item.family, item.type, index)];
      await mobilePage.evaluate(({ item, index, selected }) => {
        window.__game.setPlanet(selected.planet, selected.seed);
        window.__game.setPropPreviewScale(item.type, item.scale);
        window.__game.place(item.type, [0, 0.38, 0.92]);
      }, { item, index, selected });
      await mobilePage.waitForTimeout(850);
      const file = join(outputDir, `mobile-${item.type}-${index}-${slug(item.labels[index])}.png`);
      await mobilePage.locator('canvas').screenshot({ path: file });
      report.mobileVegetation.push({
        type: item.type,
        index,
        label: item.labels[index],
        planet: selected.planet,
        seed: selected.seed,
        screenshot: file,
      });
    }
  }
  report.pageErrors = pageErrors;
  await mobileContext.close();
} finally {
  await browser.close();
}

const reportPath = join(outputDir, 'asset-gallery-manifest.json');
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  report: reportPath,
  expectedVariants: expected,
  capturedVariants: report.assets.length,
  mobileVegetationCaptures: report.mobileVegetation.length,
  pageErrors: report.pageErrors,
}, null, 2));
