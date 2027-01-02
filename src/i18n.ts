export type Locale = 'id' | 'en' | 'es' | 'ja';

const dictionaries: Record<Locale, Record<string, string>> = {
  id: {
    language: 'Bahasa', status: 'Status', closeStatus: 'Tutup status', objects: 'objek', noSave: 'Belum ada planet tersimpan di perangkat ini.', menu: 'Menu', guide: 'Panduan', walk: 'Modus FPS', gallery: 'Galeri',
    pause: 'Jeda', resume: 'Lanjut', telemetry: 'Telemetri', dna: 'Planet DNA', newPlanet: 'Baru',
    categories: 'Kategori', ecosystem: 'Ekosistem', campaign: 'Kampanye Planet',
    optionalEvents: 'Event Opsional', weather: 'Cuaca', intensity: 'Intensitas', effectsPerTick: 'efek per tick', sunny: 'Cerah', rain: 'Hujan', snow: 'Salju', storm: 'Badai', population: 'Populasi', health: 'Kesehatan', fauna: 'Fauna', agents: 'agen', speciesFound: 'spesies ditemukan', extinct: 'Punah', unlockedAt: 'Terbuka di level', ticksRemaining: 'tick lagi',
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
    language: 'Language', status: 'Status', closeStatus: 'Close status', objects: 'objects', noSave: 'No saved planet on this device.', menu: 'Menu', guide: 'Guide', walk: 'Walk mode', gallery: 'Gallery',
    pause: 'Pause', resume: 'Resume', telemetry: 'Telemetry', dna: 'Planet DNA', newPlanet: 'New',
    categories: 'Categories', ecosystem: 'Ecosystem', campaign: 'Planet Campaign',
    optionalEvents: 'Optional Events', weather: 'Weather', intensity: 'Intensity', effectsPerTick: 'effects per tick', sunny: 'Sunny', rain: 'Rain', snow: 'Snow', storm: 'Storm', population: 'Population', health: 'Health', fauna: 'Wildlife', agents: 'agents', speciesFound: 'species discovered', extinct: 'Extinct', unlockedAt: 'Unlocked at level', ticksRemaining: 'ticks remaining',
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
  es: {
    language: 'Idioma', status: 'Estado', closeStatus: 'Cerrar estado', objects: 'objetos', noSave: 'No hay planetas guardados en este dispositivo.', menu: 'Menú', guide: 'Guía', walk: 'Modo paseo', gallery: 'Galería',
    pause: 'Pausar', resume: 'Continuar', telemetry: 'Telemetría', dna: 'ADN del planeta', newPlanet: 'Nuevo',
    categories: 'Categorías', ecosystem: 'Ecosistema', campaign: 'Campaña planetaria',
    optionalEvents: 'Eventos opcionales', weather: 'Clima', intensity: 'Intensidad', effectsPerTick: 'efectos por tick', sunny: 'Despejado', rain: 'Lluvia', snow: 'Nieve', storm: 'Tormenta', population: 'Población', health: 'Salud', fauna: 'Fauna', agents: 'agentes', speciesFound: 'especies descubiertas', extinct: 'Extintas', unlockedAt: 'Disponible en el nivel', ticksRemaining: 'turnos restantes',
    mission: 'Misión', completed: 'Misión completada', locked: 'Bloqueado',
    stage: 'Etapa', level: 'Nivel', quality: 'Calidad gráfica', low: 'Baja',
    medium: 'Media', high: 'Alta', chooseWorld: 'Elige un mundo',
    continue: 'Continuar', start: 'Empezar a construir', newWorld: 'Nuevo planeta',
    openDna: 'Abrir ADN del planeta', compendium: 'Ecopedía', howTo: 'Cómo jugar',
    backToPlanet: 'Volver al planeta', surface: 'Terreno', terrain: 'Terreno', geography: 'Relieve',
    water: 'Agua', vegetation: 'Vegetación', wildlife: 'Fauna', temperature: 'Temperatura',
    humidity: 'Humedad', oxygen: 'Oxígeno', fertility: 'Fertilidad', biodiversity: 'Biodiversidad',
    energy: 'Energía', stability: 'Estabilidad', grass: 'Hierba', sand: 'Arena', rock: 'Roca',
    hill: 'Colina', mountain: 'Montaña', ocean: 'Océano', lake: 'Lago', tree: 'Árbol',
    bush: 'Arbusto', flower: 'Flor', deer: 'Ciervo', fox: 'Zorro', bird: 'Ave',
    hint: 'Arrastra: girar · Desplazar/pellizcar: zoom · Toca la superficie: colocar objeto · Mantén pulsado: información',
    menuDescription: 'Construye un pequeño mundo. Equilibra el agua, el oxígeno y la fauna para que su ecosistema prospere.',
    selectLanguage: 'Seleccionar idioma', languageChanged: 'Idioma actualizado.',
  },
  ja: {
    language: '言語', status: 'ステータス', closeStatus: '閉じる', objects: '個', noSave: 'この端末には保存された惑星がありません。', menu: 'メニュー', guide: 'ガイド', walk: 'ウォークモード', gallery: 'ギャラリー',
    pause: '一時停止', resume: '再開', telemetry: 'テレメトリー', dna: '惑星DNA', newPlanet: '新規',
    categories: 'カテゴリー', ecosystem: '生態系', campaign: '惑星キャンペーン',
    optionalEvents: 'イベント', weather: '天気', intensity: '強度', effectsPerTick: 'ティックごとの効果', sunny: '晴れ', rain: '雨', snow: '雪', storm: '嵐', population: '個体数', health: '健康度', fauna: '動物相', agents: 'エージェント', speciesFound: '発見した種', extinct: '絶滅', unlockedAt: '解放レベル', ticksRemaining: 'ティック残り',
    mission: 'ミッション', completed: 'ミッション完了', locked: 'ロック中',
    stage: 'ステージ', level: 'レベル', quality: '画質', low: '低', medium: '中', high: '高',
    chooseWorld: '世界を選択', continue: '続ける', start: '建設を始める', newWorld: '新しい惑星',
    openDna: '惑星DNAを開く', compendium: 'エコペディア', howTo: '遊び方',
    backToPlanet: '惑星に戻る', surface: '地形', terrain: '地形', geography: '地形',
    water: '水', vegetation: '植物', wildlife: '野生動物', temperature: '気温',
    humidity: '湿度', oxygen: '酸素', fertility: '肥沃度', biodiversity: '生物多様性',
    energy: 'エネルギー', stability: '安定性', grass: '草', sand: '砂', rock: '岩',
    hill: '丘', mountain: '山', ocean: '海', lake: '湖', tree: '木', bush: '茂み',
    flower: '花', deer: 'シカ', fox: 'キツネ', bird: '鳥',
    hint: 'ドラッグ：回転 · スクロール／ピンチ：ズーム · 地表をタップ：配置 · 長押し：情報',
    menuDescription: '小さな世界を作りましょう。水、酸素、生き物のバランスを整え、生態系を育てます。',
    selectLanguage: '言語を選択', languageChanged: '言語を更新しました。',
  },
};

const STORAGE_KEY = 'tpf.locale.v1';
let current: Locale = (() => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'id' || saved === 'es' || saved === 'ja') return saved;
    const params = new URLSearchParams(location.search);
    if (params.has('debug') || params.has('qa')) return 'id';
    const preferred = navigator.language.toLowerCase();
    if (preferred.startsWith('en')) return 'en';
    if (preferred.startsWith('es')) return 'es';
    if (preferred.startsWith('ja')) return 'ja';
    return 'id';
  } catch { return 'id'; }
})();

export function locale(): Locale { return current; }
export function t(key: string): string {
  return dictionaries[current][key] ?? dictionaries.id[key] ?? key;
}

const STATIC_TEXT: Record<string, string> = {
  '#menu-btn': 'menu', '#walk-mode-btn': 'walk', '#gallery-btn': 'gallery',
  '#pause-btn': 'pause', '#telemetry-btn': 'telemetry',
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
  const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (description) description.content = current === 'en' ? 'Build tiny planets, shape ecosystems, and keep them alive.' : current === 'es' ? 'Construye pequeños planetas, crea ecosistemas y mantenlos vivos.' : current === 'ja' ? '小さな惑星を作り、生態系を育てて守りましょう。' : 'Bangun planet mini, atur ekosistem, dan jaga tetap hidup.';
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
  const pickerLabel = document.querySelector<HTMLElement>('.language-picker');
  if (pickerLabel?.firstChild) pickerLabel.firstChild.textContent = t('language');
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
  select.innerHTML = '<option value="id">Bahasa Indonesia</option><option value="en">English</option><option value="es">Español</option><option value="ja">日本語</option>';
  select.value = current;
  select.addEventListener('change', () => setLocale(select.value as Locale));
  label.appendChild(select);
  host.appendChild(label);
  applyStaticTranslations();
}
