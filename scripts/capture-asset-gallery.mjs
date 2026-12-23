import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Isolated procedural asset gallery for Phase 0 visual review.
// Usage: npm run capture:asset-gallery -- [output-dir]
const outputDir = resolve(process.argv[2] ?? 'qa-evidence/visual-polish/asset-gallery');
const base = process.env.URL ?? 'http://127.0.0.1:4173/';
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const planets = ['terra', 'dune', 'glaciere', 'inferna', 'aquaria', 'mycelia', 'sakura', 'aurelia', 'cosmos'];
const fullCatalog = [
  // Production scales are retained in the catalog for scale-lineup QA.
  // Isolated silhouette views use normalized preview scale so details remain inspectable.
  { family: 'prop', type: 'grass', labels: ['Meadow', 'Golden', 'Reed'], scale: 0.045 },
  { family: 'prop', type: 'sand', labels: ['Dune', 'Coastal', 'Volcanic'], scale: 0.08 },
  { family: 'prop', type: 'rock', labels: ['Granite', 'Sandstone', 'Obsidian'], scale: 0.0735 },
  { family: 'prop', type: 'hill', labels: ['Forest', 'Rocky', 'Mossy'], scale: 0.351 },
  { family: 'prop', type: 'mountain', labels: ['Alpine', 'Stratovolcano', 'Shield', 'Cinder Cone', 'Lava Dome', 'Caldera Rim', 'Folded Ridge', 'Fault Block', 'Mesa', 'Horn Peak', 'Arete Ridge', 'Twin Peaks', 'Triple Summit', 'Pinnacle', 'Basalt Spires', 'Glacier Crown', 'Eroded Massif', 'Layered Butte', 'Crater Peak', 'Crystal Spire'], scale: 0.228 },
  { family: 'prop', type: 'ocean', labels: ['Tropical', 'Storm', 'Frozen'], scale: 0.22 },
  { family: 'prop', type: 'lake', labels: ['Clear', 'Reef', 'Crystal'], scale: 0.13 },
  { family: 'prop', type: 'tree', labels: ['Oak', 'Pine', 'Sakura'], scale: 0.12 },
  { family: 'prop', type: 'bush', labels: ['Fern', 'Lavender', 'Cactus'], scale: 0.09 },
  { family: 'prop', type: 'flower', labels: ['Sunflower', 'Tulip', 'Lotus'], scale: 0.045 },
  { family: 'prop', type: 'deer', labels: ['Kijang', 'Antelope', 'Rusa'], scale: 0.0715 },
  { family: 'prop', type: 'fox', labels: ['Rubah', 'Arctic', 'Fennec'], scale: 0.065 },
  { family: 'prop', type: 'bird', labels: ['Burung', 'Parrot', 'Swallow'], scale: 0.0516 },
  { family: 'species', type: 'deer', labels: ['Kijang', 'Antelope'], scale: null },
  { family: 'species', type: 'fox', labels: ['Rubah', 'Arctic'], scale: null },
  { family: 'species', type: 'bird', labels: ['Burung', 'Parrot'], scale: null },
  { family: 'species', type: 'fish', labels: ['Reef', 'Koi'], scale: null },
  { family: 'species', type: 'insect', labels: ['Beetle', 'Butterfly'], scale: null },
];
const batch = process.argv[3] ?? process.env.ASSET_BATCH ?? 'all';
const batchTypes = {
  landforms: new Set(['grass', 'sand', 'rock', 'hill', 'mountain', 'ocean', 'lake']),
  vegetation: new Set(['grass', 'tree', 'bush', 'flower']),
  fauna: new Set(['deer', 'fox', 'bird', 'fish', 'insect']),
};
if (batch !== 'all' && !batchTypes[batch]) throw new Error(`Unknown asset batch: ${batch}`);
const catalog = batch === 'all'
  ? fullCatalog
  : fullCatalog.filter((item) => batchTypes[batch].has(item.type));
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
  batch,
  expectedVariants: expected,
  note: 'Isolated asset views use normalized QA preview scale for silhouette inspection; scale-lineup captures use the original production hierarchy.',
  assets: [],
  mobileVegetation: [],
  reviewAngles: ['front', 'three-quarter', 'side'],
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
  await page.waitForFunction(() => !!window.__game && typeof window.__game.previewProp === 'function' && typeof window.__game.previewSpecies === 'function' && typeof window.__game.findVariantSeed === 'function' && typeof window.__game.setCameraAngles === 'function', { timeout: 30_000 });
  await page.addStyleTag({ content: '#topbar, #objective-strip, #build-panel, #stats-panel, #inventory, #hint, #perf, #toast { display: none !important; }' });

  const isolatedPreviewScale = 1.0;
  const candidates = await page.evaluate(({ catalog }) => {
    const found = {};
    for (const item of catalog) {
      for (let index = 0; index < item.labels.length; index++) {
        const key = `${item.family}:${item.type}:${index}`;
        const match = window.__game.findVariantSeed(item.family, item.type, index);
        if (match) found[key] = match;
      }
    }
    return found;
  }, { catalog });

  if (Object.keys(candidates).length !== expected) {
    throw new Error(`Variant resolver exposed ${Object.keys(candidates).length}/${expected} selectable slots to the gallery`);
  }

  await page.evaluate(() => window.__game.setCameraMinDistance(0.15));
  await page.waitForTimeout(350);

  for (const item of catalog) {
    for (let index = 0; index < item.labels.length; index++) {
      const key = keyFor(item.family, item.type, index);
      const selected = candidates[key];
      const state = await page.evaluate(({ item, index, selected, isolatedPreviewScale }) => {
        window.__game.setPlanet(selected.planet, selected.seed);
        const variants = window.__game.variants();
        const actualIndex = item.family === 'prop'
          ? variants.indices.props[item.type]
          : variants.indices.species[item.type];
        if (actualIndex !== index) throw new Error(`Resolver mismatch for ${item.family}/${item.type}/${index}`);
        if (item.family === 'prop') {
          window.__game.previewProp(item.type, [0, 1, 0], isolatedPreviewScale, item.type === 'mountain' ? index : null);
        } else {
          window.__game.previewSpecies(item.type, isolatedPreviewScale);
        }
        return {
          planet: selected.planet,
          seed: selected.seed,
          index: actualIndex,
          label: variants.labels[item.family === 'prop' ? 'props' : 'species'][item.type],
          metrics: window.__game.metrics(),
        };
      }, { item, index, selected, isolatedPreviewScale });
      // OrbitControl's gesture API applies horizontal drag in the opposite
      // direction from the exposed azimuth angle. The gallery uses a stable
      // elevated polar angle above the controller's lower clamp.
      const cameraDistance = item.type === 'mountain' ? 1.25
        : item.type === 'hill' ? 1.15
          : ['ocean', 'lake'].includes(item.type) ? 1.15
            : ['rock', 'sand'].includes(item.type) ? 0.95
              : item.type === 'tree' ? 1.05
                : item.type === 'bush' ? 0.9
                  : ['flower', 'grass'].includes(item.type) ? 0.85
                    : ['deer', 'fox', 'bird', 'fish', 'insect'].includes(item.type) ? 0.95
                      : 1.0;
      const angles = [
        // Preview at the north pole so the camera's low polar angle is tangent
        // to the asset's local up axis; this exposes silhouette instead of its top.
        { name: 'front', azimuth: 0, polar: 1.22 },
        { name: 'three-quarter', azimuth: -0.65, polar: 1.22 },
        { name: 'side', azimuth: -1.2, polar: 1.22 },
      ];
      for (const angle of angles) {
        await page.evaluate(({ item, index, angle, scale, cameraDistance }) => {
          // Keep the preview asset at the north pole. Camera angles are
          // world-space orbit angles; deriving the asset normal from those same
          // angles puts the camera directly above the asset (top-down), hiding
          // vertical silhouettes. With a north-pole normal, polar 1.22 is a
          // near-tangent view that exposes the asset's local Y axis.
          const dir = [0, 1, 0];
          if (item.family === 'prop') window.__game.previewProp(item.type, dir, scale, item.type === 'mountain' ? index : null);
          else window.__game.previewSpecies(item.type, scale, dir);
          const focusOffset = item.type === 'mountain' ? 0.28
            : item.type === 'tree' ? 0.16
              : item.type === 'hill' ? 0.04
                : item.type === 'bush' ? 0.035
                  : item.type === 'flower' || item.type === 'grass' ? 0.025
                    : item.family === 'species' ? 0.045
                      : 0.02;
          window.__game.focusPreview(dir, focusOffset);
          window.__game.setCameraAngles(angle.azimuth, angle.polar, cameraDistance);
        }, { item, index, angle, scale: isolatedPreviewScale, cameraDistance });
        try {
          await page.waitForFunction(({ azimuth, polar, cameraDistance }) => {
            const camera = window.__game.camera();
            const angleDelta = Math.atan2(Math.sin(camera.azimuth - azimuth), Math.cos(camera.azimuth - azimuth));
            return Math.abs(angleDelta) <= 0.02 && Math.abs(camera.polar - polar) <= 0.08 && Math.abs(camera.distance - cameraDistance) <= 0.12;
          }, { azimuth: angle.azimuth, polar: angle.polar, cameraDistance }, { timeout: 30_000, polling: 100 });
        } catch (error) {
          const actual = await page.evaluate(() => window.__game.camera());
          throw new Error(`Camera did not converge for ${item.family}/${item.type}/${index}/${angle.name}; target=${JSON.stringify({ ...angle, distance: cameraDistance })}, actual=${JSON.stringify(actual)}; ${error instanceof Error ? error.message : String(error)}`);
        }
        const camera = await page.evaluate(() => window.__game.camera());
        if (Math.abs(camera.azimuth - angle.azimuth) > 0.02 || Math.abs(camera.polar - angle.polar) > 0.08) {
          throw new Error(`Camera angle mismatch for ${item.family}/${item.type}/${index}/${angle.name}: ${JSON.stringify(camera)}`);
        }
        const file = join(outputDir, `${item.family}-${item.type}-${index}-${slug(item.labels[index])}-${angle.name}.png`);
        await page.locator('canvas').screenshot({ path: file });
        report.assets.push({
          family: item.family,
          type: item.type,
          index,
          label: item.labels[index],
          angle: angle.name,
          camera,
          planet: state.planet,
          seed: state.seed,
          previewScale: isolatedPreviewScale,
          productionScale: item.scale,
          captureDistance: cameraDistance,
          screenshot: file,
        });
      }
      console.log(`Captured ${item.family} ${item.type}: ${item.labels[index]} (3 angles)`);
    }
  }
  // Same-camera scale comparisons: actual production scales, shared planet and lighting.
  const scaleLineups = [
    { id: 'major-landforms', types: ['mountain', 'hill', 'tree', 'bush'] },
    { id: 'small-elements', types: ['deer', 'fox', 'rock', 'bird'] },
  ];
  // Scale lineups must use a close, repeatable camera distance as well as
  // matching angles; otherwise production-size objects become too small to compare.
  if (batch === 'all' || batch === 'landforms') for (const lineup of scaleLineups) {
    await page.evaluate(({ types, lineupId }) => {
      window.__game.previewPropLineup(types);
      window.__game.setCameraAngles(0, 1.09, lineupId === 'major-landforms' ? 2.8 : 2.0);
    }, { types: lineup.types, lineupId: lineup.id });
    await page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    try {
      await page.waitForFunction(({ lineupId }) => {
        const camera = window.__game.camera();
        const azimuthDelta = Math.atan2(Math.sin(camera.azimuth), Math.cos(camera.azimuth));
        return Math.abs(azimuthDelta) <= 0.02 && Math.abs(camera.polar - 1.09) <= 0.08 && Math.abs(camera.distance - (lineupId === 'major-landforms' ? 2.8 : 2.0)) <= 0.12;
      }, { lineupId: lineup.id }, { timeout: 30_000, polling: 100 });
    } catch (error) {
      const actual = await page.evaluate(() => window.__game.camera());
      throw new Error(`Scale lineup camera did not converge for ${lineup.id}; target=${JSON.stringify({ azimuth: 0, polar: 1.09, distance: lineup.id === 'major-landforms' ? 2.8 : 2.0 })}, actual=${JSON.stringify(actual)}; ${error instanceof Error ? error.message : String(error)}`);
    }
    const file = join(outputDir, 'scale-lineup-' + lineup.id + '.png');
    await page.locator('canvas').screenshot({ path: file });
    report.scaleLineups ??= [];
    report.scaleLineups.push({ ...lineup, camera: await page.evaluate(() => window.__game.camera()), screenshot: file });
  }

  report.pageErrors = pageErrors;
  await context.close();

  // Additional mobile close-up set for the 12 vegetation variants.
  if (batch === 'all' || batch === 'vegetation') {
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
  await mobilePage.waitForFunction(() => !!window.__game && typeof window.__game.previewProp === 'function', { timeout: 30_000 });
  await mobilePage.addStyleTag({ content: '#topbar, #objective-strip, #build-panel, #stats-panel, #inventory, #hint, #perf, #toast { display: none !important; }' });
  await mobilePage.evaluate(() => window.__game.setCameraMinDistance(0.15));
  for (const item of catalog.filter((entry) => ['grass', 'tree', 'bush', 'flower'].includes(entry.type) && entry.family === 'prop')) {
    for (let index = 0; index < item.labels.length; index++) {
      const selected = candidates[keyFor(item.family, item.type, index)];
      await mobilePage.evaluate(({ item, index, selected, isolatedPreviewScale }) => {
        window.__game.setPlanet(selected.planet, selected.seed);
        // Keep the asset's local up axis aligned with world up, matching
        // the desktop gallery. Reusing the orbit direction here makes the
        // camera look almost directly down the asset normal (top-down).
        const dir = [0, 1, 0];
        window.__game.previewProp(item.type, dir, isolatedPreviewScale);
        const focusOffset = item.type === 'tree' ? 0.16
          : item.type === 'bush' ? 0.035
            : item.type === 'flower' || item.type === 'grass' ? 0.025
              : 0.02;
        window.__game.focusPreview(dir, focusOffset);
      }, { item, index, selected, isolatedPreviewScale });
      const cameraDistance = item.type === 'tree' ? 1.05
        : item.type === 'bush' ? 0.9
          : ['flower', 'grass'].includes(item.type) ? 0.85
            : 1.0;
      await mobilePage.evaluate(({ cameraDistance }) => {
        window.__game.setCameraAngles(0, 1.22, cameraDistance);
      }, { cameraDistance });
      await mobilePage.waitForFunction(({ cameraDistance }) => {
        const camera = window.__game.camera();
        return Math.abs(camera.azimuth) <= 0.02
          && Math.abs(camera.polar - 1.22) <= 0.08
          && Math.abs(camera.distance - cameraDistance) <= 0.08;
      }, { cameraDistance }, { timeout: 30_000, polling: 100 });
      await mobilePage.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await mobilePage.waitForTimeout(250);
      const previewState = await mobilePage.evaluate(() => window.__game.state());
      if (!previewState.objects.some((object) => object.id === 'qa-asset-preview')) {
        throw new Error(`Mobile preview object missing for ${item.type}/${index}`);
      }
      const file = join(outputDir, `mobile-${item.type}-${index}-${slug(item.labels[index])}.png`);
      await mobilePage.locator('canvas').screenshot({ path: file });
      report.mobileVegetation.push({
        type: item.type,
        index,
        label: item.labels[index],
        planet: selected.planet,
        seed: selected.seed,
        screenshot: file,
        cameraDistance,
        previewScale: isolatedPreviewScale,
        productionScale: item.scale,
        camera: await mobilePage.evaluate(() => window.__game.camera()),
      });
    }
  }
  report.pageErrors = pageErrors;
  await mobileContext.close();
  }
} finally {
  await browser.close();
}

const reportPath = join(outputDir, 'asset-gallery-manifest.json');
await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  report: reportPath,
  expectedVariants: expected,
  capturedAngleViews: report.assets.length,
  uniqueVariants: new Set(report.assets.map((asset) => `${asset.family}:${asset.type}:${asset.index}`)).size,
  mobileVegetationCaptures: report.mobileVegetation.length,
  pageErrors: report.pageErrors,
}, null, 2));
