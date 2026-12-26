import { chromium } from 'playwright';

const base = process.env.URL ?? 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ headless: true, args: [] });
const failures = [];
const check = (name, value) => {
  if (!value) failures.push(name);
};

for (const c of [
  { name: 'desktop', viewport: { width: 1280, height: 800 }, mobile: false },
  { name: 'mobile', viewport: { width: 390, height: 844 }, mobile: true },
]) {
  const context = await browser.newContext({ viewport: c.viewport, deviceScaleFactor: 1, hasTouch: c.mobile, isMobile: c.mobile });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('tpf.locale.v1', 'id'));
  const errors = [];
  const navigations = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  await page.goto(`${base}${base.includes('?') ? '&' : '?'}quality=low`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#main-menu:not(.hidden)', { timeout: 30_000 });
  await page.waitForTimeout(500);
  check(`${c.name}: first load not reloaded by SW`, navigations.length === 1);

  const menu = await page.evaluate(() => {
    const sheet = document.querySelector('.menu-sheet').getBoundingClientRect();
    const menuSheet = document.querySelector('.menu-sheet');
    const buttons = [...menuSheet.querySelectorAll('.planet-chip, .menu-actions button, .menu-close')];
    // offsetLeft is relative to offsetParent, not necessarily parentElement.
    // Compare viewport-space rectangles so nested grid/flex layouts are measured correctly.
    const buttonsInside = buttons.every((button) => {
      const rect = button.getBoundingClientRect();
      return rect.left >= sheet.left - 1
        && rect.top >= sheet.top - 1
        && rect.right <= sheet.right + 1
        && rect.bottom <= sheet.bottom + 1;
    });
    return {
      fits: sheet.top >= 0 && sheet.bottom <= innerHeight && sheet.left >= 0 && sheet.right <= innerWidth,
      buttonsInside,
      focused: document.activeElement?.id,
      bodyLocked: document.body.classList.contains('menu-open'),
    };
  });
  check(`${c.name}: menu fits viewport`, menu.fits);
  check(`${c.name}: menu buttons inside sheet`, menu.buttonsInside);
  check(`${c.name}: continue focused`, menu.focused === 'menu-continue');
  check(`${c.name}: body locked`, menu.bodyLocked);

  const languageOptions = await page.locator('#language-select option').evaluateAll((options) => options.map((option) => option.value));
  check(`${c.name}: four language options`, ['id', 'en', 'es', 'ja'].every((locale) => languageOptions.includes(locale)));
  for (const [locale, expected] of [['en', 'Walk mode'], ['es', 'Modo paseo'], ['ja', 'ウォークモード'], ['id', 'Modus FPS']]) {
    await page.selectOption('#language-select', locale);
    const languageState = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      label: document.getElementById('walk-mode-btn')?.textContent ?? '',
      saved: localStorage.getItem('tpf.locale.v1'),
    }));
    check(`${c.name}: ${locale} language label`, languageState.lang === locale && languageState.label === expected);
    check(`${c.name}: ${locale} language persists`, languageState.saved === locale);
  }

  const planets = await page.evaluate(() => ({
    count: document.querySelectorAll('.planet-chip').length,
    active: document.querySelector('.planet-chip.active')?.dataset.planet,
    caption: document.getElementById('menu-planet-caption')?.textContent ?? '',
  }));
  check(`${c.name}: nine planets`, planets.count === 9);
  check(`${c.name}: active planet`, planets.active === 'terra');
  check(`${c.name}: planet caption`, planets.caption.includes('Terra'));

  await page.click('.planet-chip[data-planet="dune"]');
  const switched = await page.evaluate(() => ({
    active: document.querySelector('.planet-chip.active')?.dataset.planet,
    caption: document.getElementById('menu-planet-caption')?.textContent ?? '',
  }));
  check(`${c.name}: planet chip switches`, switched.active === 'dune');
  check(`${c.name}: planet caption updates`, switched.caption.includes('pasir'));
  await page.click('.planet-chip[data-planet="terra"]');
  await page.waitForSelector('#menu-guide', { state: 'visible' });
  await page.waitForTimeout(150);

  await page.click('#menu-guide');
  const guide = await page.evaluate(() => ({
    open: !document.getElementById('guide-modal').classList.contains('hidden'),
    steps: document.querySelectorAll('.guide-steps li').length,
    focused: document.activeElement?.id,
  }));
  check(`${c.name}: guide opens`, guide.open);
  check(`${c.name}: guide has four steps`, guide.steps === 4);
  check(`${c.name}: guide focused`, guide.focused === 'guide-close');
  await page.click('#guide-close');
  check(`${c.name}: guide closes`, await page.evaluate(() => document.getElementById('guide-modal').classList.contains('hidden')));

  await page.click('[data-quality="high"]');
  const quality = await page.evaluate(() => ({
    note: document.getElementById('menu-quality-note').textContent,
    active: document.querySelector('[data-quality="high"]').classList.contains('active'),
  }));
  check(`${c.name}: quality note`, quality.note === 'Tinggi');
  check(`${c.name}: quality active`, quality.active);

  await page.keyboard.press('Escape');
  check(`${c.name}: escape closes menu`, await page.evaluate(() => document.getElementById('main-menu').classList.contains('hidden')));
  await page.click('#menu-btn');
  check(`${c.name}: menu button reopens`, await page.evaluate(() => !document.getElementById('main-menu').classList.contains('hidden')));

  await page.click('#menu-continue');
  await page.waitForFunction(() => document.getElementById('main-menu').classList.contains('hidden'));
  await page.waitForTimeout(350);
  const game = await page.evaluate(() => ({
    topbarOverflow: (() => {
      const rail = document.querySelector('#topbar .actions');
      const rect = rail.getBoundingClientRect();
      return rect.left < -1 || rect.right > innerWidth + 1;
    })(),
    bodyUnlocked: !document.body.classList.contains('menu-open'),
    levelLabel: document.getElementById('level-label')?.textContent ?? '',
    campaignHidden: document.getElementById('campaign-modal')?.classList.contains('hidden'),
  }));
  check(`${c.name}: no topbar overflow`, !game.topbarOverflow);
  check(`${c.name}: body unlocked`, game.bodyUnlocked);
  check(`${c.name}: level scale shows 100`, /\/100/.test(game.levelLabel));
  check(`${c.name}: campaign panel hidden by default`, game.campaignHidden);

  await page.click('#pause-btn');
  await page.click('#menu-btn');
  await page.click('#menu-close');
  check(`${c.name}: pause preserved`, (await page.textContent('#pause-btn')) === 'Lanjut');

  await page.click('#menu-btn');
  await page.click('#menu-dna');
  const dna = await page.evaluate(() => ({
    menuHidden: document.getElementById('main-menu').classList.contains('hidden'),
    modalVisible: !document.getElementById('dna-modal').classList.contains('hidden'),
  }));
  check(`${c.name}: DNA opens from menu`, dna.menuHidden && dna.modalVisible);

  await page.click('#dna-close');
  await page.click('#menu-btn');
  await page.click('#menu-guide');
  const replayVisible = await page.evaluate(() => {
    const button = document.getElementById('guide-replay');
    return !!button && button.getBoundingClientRect().width > 0;
  });
  check(`${c.name}: guide replay button visible`, replayVisible);
  await page.click('#guide-replay');
  const replayed = await page.evaluate(() => ({
    guideHidden: document.getElementById('guide-modal').classList.contains('hidden'),
    menuHidden: document.getElementById('main-menu').classList.contains('hidden'),
    objective: document.getElementById('objective-strip')?.textContent ?? '',
  }));
  check(`${c.name}: replay closes guide and menu`, replayed.guideHidden && replayed.menuHidden);
  check(`${c.name}: replay starts tutorial`, replayed.objective.includes('Panduan 1/3'));
  check(`${c.name}: no page errors`, errors.length === 0);
  await context.close();
}

await browser.close();
if (failures.length) {
  console.error('FAIL: menu check');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log('PASS: menu check');
}
