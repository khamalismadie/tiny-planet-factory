export type Locale = 'id' | 'en';

const dictionaries = {
  id: {
    language: 'Bahasa', objects: 'objek', noSave: 'Belum ada planet tersimpan di perangkat ini.', menu: 'Menu', guide: 'Panduan', walk: 'Modus FPS', gallery: 'Galeri',
    pause: 'Jeda', resume: 'Lanjut', telemetry: 'Telemetri', dna: 'Planet DNA', newPlanet: 'Baru',
    categories: 'Kategori', ecosystem: 'Ekosistem', campaign: 'Kampanye Planet',
    optionalEvents: 'Event Opsional', weather: 'Cuaca', intensity: 'Intensitas',
    mission: 'Misi', completed: 'Misi selesai', locked: 'Terkunci',
    stage: 'Tahap', level: 'Level', quality: 'Kualitas grafis', low: 'Hemat',
    medium: 'Menengah', high: 'Tinggi', chooseWorld: 'Pilih dunia',
    continue: 'Lanjutkan', start: 'Mulai merakit', newWorld: 'Planet baru',
    openDna: 'Buka Planet DNA', compendium: 'Kompendium', howTo: 'Cara pakai UI',
    backToPlanet: 'Kembali ke planet', surface: 'Permukaan', terrain: 'Permukaan', geography: 'Bentuk Bumi',
    water: 'Air', vegetation: 'Tumbuhan', wildlife: 'Satwa', temperature: 'Suhu',
    humidity: 'Kelembapan', oxygen: 'Oksigen', fertility: 'Kesuburan',
    biodiversity: 'Biodiversitas', energy: 'Energi', stability: 'Stabilitas',
    grass: 'Rumput', sand: 'Pasir', rock: 'Batu', hill: 'Bukit', mountain: 'Gunung',
    ocean: 'Laut', lake: 'Danau', tree: 'Pohon', bush: 'Semak', flower: 'Bunga',
    deer: 'Kijang', fox: 'Rubah', bird: 'Burung',
    hint: 'Geser: putar · Scroll/pinch: zoom · Ketuk permukaan: letakkan objek · Tahan lama: info',
    menuDescription: 'Rakit dunia kecil. Atur air, oksigen, dan penghuninya sampai ekosistemnya bisa berjalan sendiri.',
    selectLanguage: 'Pilih bahasa',
    languageChanged: 'Bahasa diperbarui.',
  },
  en: {
    language: 'Language', objects: 'objects', noSave: 'No saved planet on this device.', menu: 'Menu', guide: 'Guide', walk: 'Walk mode', gallery: 'Gallery',
    pause: 'Pause', resume: 'Resume', telemetry: 'Telemetry', dna: 'Planet DNA', newPlanet: 'New',
    categories: 'Categories', ecosystem: 'Ecosystem', campaign: 'Planet Campaign',
    optionalEvents: 'Optional Events', weather: 'Weather', intensity: 'Intensity',
    mission: 'Mission', completed: 'Mission complete', locked: 'Locked',
    stage: 'Stage', level: 'Level', quality: 'Graphics quality', low: 'Low',
    medium: 'Medium', high: 'High', chooseWorld: 'Choose a world',
    continue: 'Continue', start: 'Start building', newWorld: 'New planet',
    openDna: 'Open Planet DNA', compendium: 'Ecopedia', howTo: 'How to play',
    backToPlanet: 'Back to planet', surface: 'Terrain', terrain: 'Terrain', geography: 'Landforms',
    water: 'Water', vegetation: 'Vegetation', wildlife: 'Wildlife', temperature: 'Temperature',
    humidity: 'Humidity', oxygen: 'Oxygen', fertility: 'Fertility',
    biodiversity: 'Biodiversity', energy: 'Energy', stability: 'Stability',
    grass: 'Grass', sand: 'Sand', rock: 'Rock', hill: 'Hill', mountain: 'Mountain',
    ocean: 'Ocean', lake: 'Lake', tree: 'Tree', bush: 'Bush', flower: 'Flower',
    deer: 'Deer', fox: 'Fox', bird: 'Bird',
    hint: 'Drag: rotate · Scroll/pinch: zoom · Tap the surface: place object · Long press: info',
    menuDescription: 'Build a tiny world. Balance water, oxygen, and wildlife until its ecosystem can thrive on its own.',
    selectLanguage: 'Select language',
    languageChanged: 'Language updated.',
  },
} satisfies Record<Locale, Record<string, string>>;

const STORAGE_KEY = 'tpf.locale.v1';
let current: Locale = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'id') return saved;
    return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'id';
  } catch { return 'id'; }
})();

export function locale(): Locale { return current; }
export function t(key: string): string {
  return dictionaries[current][key] ?? dictionaries.id[key] ?? key;
}

const STATIC_TEXT: Record<string, string> = {
  '#menu-btn': 'menu', '#walk-mode-btn': 'walk', '#gallery-btn': 'gallery',
  '#level-label': 'level', '#pause-btn': 'pause', '#telemetry-btn': 'telemetry',
  '#dna-btn': 'dna', '#new-btn': 'newPlanet', '#build-panel h2': 'categories',
  '#stats-panel h2': 'ecosystem', '#campaign-title': 'campaign',
  '#gallery-modal h2': 'gallery', '#telemetry-modal h2': 'telemetry',
  '#menu-quality-label': 'quality', '#menu-world-label': 'chooseWorld',
  '#menu-ecopedia .menu-action-title': 'compendium', '#menu-new .menu-action-title': 'newWorld', '#menu-dna .menu-action-title': 'openDna',
  '#menu-guide .menu-action-title': 'howTo', '#menu-close': 'backToPlanet',
  '#hint': 'hint',
};

export function applyStaticTranslations(): void {
  document.documentElement.lang = current;
  document.title = 'Tiny Planet Factory';
  for (const [selector, key] of Object.entries(STATIC_TEXT)) {
    const element = document.querySelector<HTMLElement>(selector);
    if (element) element.textContent = t(key);
  }
  const lede = document.querySelector<HTMLElement>('.menu-lede');
  if (lede) lede.textContent = t('menuDescription');
  const qualityLabel = document.querySelector<HTMLElement>('.menu-quality > span');
  if (qualityLabel) qualityLabel.textContent = t('quality');
  const planetLabel = document.querySelector<HTMLElement>('.menu-section-head > span');
  if (planetLabel) planetLabel.textContent = t('chooseWorld');
  for (const tier of ['low', 'medium', 'high']) {
    const button = document.querySelector<HTMLElement>('[data-quality="' + tier + '"]');
    if (button) button.textContent = t(tier);
  }
  const selector = document.getElementById('language-select') as HTMLSelectElement | null;
  if (selector) {
    selector.value = current;
    selector.setAttribute('aria-label', t('selectLanguage'));
  }
}

export function setLocale(next: Locale): void {
  current = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* locale remains active for this session */ }
  applyStaticTranslations();
  window.dispatchEvent(new CustomEvent('tpf:localechange', { detail: next }));
}

export function mountLanguagePicker(): void {
  const host = document.querySelector<HTMLElement>('.menu-quality');
  if (!host || document.getElementById('language-select')) return;
  const label = document.createElement('label');
  label.className = 'language-picker';
  label.htmlFor = 'language-select';
  label.textContent = t('language');
  const select = document.createElement('select');
  select.id = 'language-select';
  select.innerHTML = '<option value="id">Bahasa Indonesia</option><option value="en">English</option>';
  select.value = current;
  select.addEventListener('change', () => setLocale(select.value as Locale));
  label.appendChild(select);
  host.appendChild(label);
  applyStaticTranslations();
}
