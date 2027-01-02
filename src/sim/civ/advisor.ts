import { ERA_LABELS, SEASON_LABELS } from '../../content/civilization';
import type { PlanetState } from '../types';
import type { AdvisorReport } from './types';

function activeCrisesText(planet: PlanetState): string {
  const civ = planet.civ;
  const list: string[] = [];
  if (civ.lakeFrozen) list.push('Danau Beku');
  if (civ.resources.waterStored < 12) list.push('Krisis Air');
  if (civ.resources.food < 10) list.push('Krisis Pangan');
  if (civ.plagueLevel > 22) list.push('Wabah Miasma');
  if (civ.threats.some((t) => t.kind === 'fire')) list.push('Kebakaran');
  if (civ.threats.some((t) => t.kind === 'beast' || t.kind === 'rebel')) list.push('Ancaman Luar');
  if (civ.forestStock < 28) list.push('Hutan Kritis');
  if (!civ.courierRatioOk) list.push('Macet Kurir');
  if (civ.unrest > 40) list.push('Keraguan/Pembangkang');
  if ((civ.equilibrium?.co2Ppm ?? 0) > 60) list.push('CO₂ Tinggi');
  if ((civ.equilibrium?.floodedCells ?? 0) > 0) list.push(`Pesisir Terendam (${civ.equilibrium!.floodedCells})`);
  if (civ.director?.activeCrisis) list.push(`Krisis: ${civ.director.activeCrisis}`);
  if ((civ.disasters?.meteors.length ?? 0) > 0) list.push(`Meteor (${civ.disasters!.meteors.length})`);
  if ((civ.disasters?.fires.length ?? 0) > 0) list.push(`Titik Api (${civ.disasters!.fires.length})`);
  if ((civ.disasters?.tsunamis.length ?? 0) > 0) list.push(`Tsunami (${civ.disasters!.tsunamis.length})`);
  return list.length ? list.join(', ') : 'Tidak ada';
}

/**
 * Mesin Penasihat 4-Langkah deterministik (tanpa AI/LLM eksternal).
 * Mendiagnosa akar penyebab paling kritis dari state simulasi saat ini.
 */
export function buildAdvisorReport(planet: PlanetState): AdvisorReport {
  const civ = planet.civ;
  const pop = civ.citizens.length;
  const done = civ.buildings.filter((b) => b.progress >= 1 && !b.paused);
  const count = (t: string) => done.filter((b) => b.type === t).length;
  const telemetry = {
    era: ERA_LABELS[civ.era],
    citizens: pop,
    crises: activeCrisesText(planet),
    biome: `${planet.planetId.toUpperCase()} · ${SEASON_LABELS[civ.season]}`,
  };

  // 1. Darurat Kebakaran
  if (civ.threats.some((t) => t.kind === 'fire')) {
    return {
      severity: 'critical',
      code: 'fire',
      headline: 'Kebakaran Aktif di Permukiman',
      telemetry,
      diagnosis: 'Suhu tinggi memicu api di area padat yang menguras stok Kayu setiap tick.',
      triage: [
        'Aktifkan kuasa Turunkan Hujan (12 Poin Cipta) langsung di titik api.',
        'Jeda sementara proyek non-kritis di tab Antrean jika Poin Cipta tipis.',
      ],
      structural: [
        'Jaga jarak antar gedung dan tempatkan Sumur/Waduk di dekat klaster rumah.',
        'Gunakan Koridor Hutan untuk memutus rambatan panas di musim Panas.',
      ],
      nextEra: 'Setelah api padam, periksa stok air sebelum musim Dingin tiba.',
      quickAction: { label: 'Pilih Turunkan Hujan', kind: 'select-power', target: 'rain' },
    };
  }

  // 2. Krisis Air / Danau Beku Musim Dingin
  if (civ.resources.waterStored < 14 || (civ.lakeFrozen && count('well') === 0)) {
    return {
      severity: civ.resources.waterStored < 8 ? 'critical' : 'warn',
      code: 'water-freeze',
      headline: civ.lakeFrozen ? 'Danau Membeku: Debit Pompa Terhenti' : 'Cadangan Air Menipis',
      telemetry,
      diagnosis: civ.lakeFrozen
        ? 'Pompa Air bergantung pada air permukaan yang membeku saat musim Dingin. Tanpa Sumur atau penyangga Waduk, Warga cepat dehidrasi.'
        : 'Konsumsi air Warga melebihi laju pengisian Sumur/Pompa saat ini.',
      triage: [
        'Gunakan kuasa Turunkan Hujan untuk mengisi +28 air ke Waduk segera.',
        'Buka tab Antrean dan naikkan Sumur atau Waduk ke urutan #1.',
      ],
      structural: [
        'Terapkan rasio 1 Sumur per 12 Warga (kebal beku sepanjang tahun).',
        'Riset Saluran Air lalu bangun minimal 1 Waduk (+90 air) sebagai penyangga 2 musim.',
      ],
      nextEra: 'Begitu pasokan air aman, kelahiran Warga meningkat — siapkan Pondok Ikan & Pemakaman.',
      quickAction: { label: 'Bangun Sumur', kind: 'select-building', target: 'well' },
    };
  }

  // 3. Wabah Miasma / Jenazah menumpuk
  if (civ.plagueLevel > 22 || civ.corpsesPending >= 2) {
    return {
      severity: civ.plagueLevel > 45 ? 'critical' : 'warn',
      code: 'plague',
      headline: 'Wabah Miasma Mengancam Warga',
      telemetry,
      diagnosis: `${Math.ceil(civ.corpsesPending)} jenazah belum terurus atau sanitasi rendah menaikkan level wabah menjadi ${Math.round(civ.plagueLevel)}%.`,
      triage: [
        'Prioritaskan pembangunan Pemakaman di urutan teratas tab Antrean.',
        'Riset Ilmu Obat jika belum terbuka, lalu dirikan Pondok Obat.',
      ],
      structural: [
        'Pasangkan setiap gelombang pertumbuhan dengan 1 Pemakaman + 1 Pondok Obat per 25 Warga.',
        'Jaga jarak komuter pendek lewat Tanah Suci agar Warga sakit tidak kehilangan stamina.',
      ],
      nextEra: 'Setelah wabah turun, stabilitas populasi membaik — pantau stok pangan agar tidak defisit.',
      quickAction: { label: 'Bangun Pemakaman', kind: 'select-building', target: 'cemetery' },
    };
  }

  // 3b. Keseimbangan Iklim (CO₂ Tinggi / Hujan Asam / Permukaan Laut Naik)
  const eq = civ.equilibrium;
  if (eq && (eq.co2Ppm > 55 || eq.floodedCells > 0 || civ.director?.activeCrisis === 'acid_rain')) {
    return {
      severity: eq.co2Ppm > 70 || civ.director?.activeCrisis === 'acid_rain' ? 'critical' : 'warn',
      code: 'climate-co2',
      headline: civ.director?.activeCrisis === 'acid_rain'
        ? 'Hujan Asam Melanda Planet'
        : eq.floodedCells > 0
          ? 'Permukaan Laut Naik: Pesisir Terendam'
          : 'Emisi CO₂ Melebihi Serapan Hutan',
      telemetry,
      diagnosis: `Kadar CO₂ mencapai ${Math.round(eq.co2Ppm)} ppm (Δ ${eq.lastEmissionDelta >= 0 ? '+' : ''}${eq.lastEmissionDelta}/tick), suhu global ${eq.globalTempC.toFixed(1)}°C, dan ${eq.floodedCells} sel pesisir terendam.`,
      triage: [
        'Aktifkan kuasa Pulihkan Alam untuk mendongkrak kesehatan hutan dan serapan karbon.',
        'Jeda sementara Pabrik Bata / Penggergajian di tab Antrean bila emisi melonjak.',
      ],
      structural: [
        'Tambah Pondok Rimba di sel Hutan (+30% sinergi) untuk menutup defisit penyerapan CO₂.',
        'Raih Skor Harmoni untuk memilih kartu artefak Fotosintesis Turbo atau Inti Panas Bumi.',
      ],
      nextEra: 'Bila suhu melampaui 22°C terlalu lama, lebih banyak bangunan pesisir akan terdampak banjir laut.',
      quickAction: { label: 'Bangun Pondok Rimba', kind: 'select-building', target: 'forester' },
    };
  }

  // 4. Ancaman Satwa Buas / Pembangkang & Ketidakstabilan Iman
  if (civ.threats.some((t) => t.kind === 'beast' || t.kind === 'rebel') || civ.unrest > 40) {
    return {
      severity: civ.threats.length > 0 ? 'critical' : 'warn',
      code: 'threat-unrest',
      headline: civ.unrest > 40 ? 'Keraguan & Risiko Pembangkang Meningkat' : 'Ancaman Satwa Buas / Pembangkang',
      telemetry,
      diagnosis: civ.unrest > 40
        ? `Rasa Takut (${Math.round(civ.fear)}%) terlalu tinggi dibanding Iman (${Math.round(civ.faith)}%). Kuasa Murka berlebih memicu pembangkangan.`
        : 'Tidak ada cakupan Menara Jaga di sekitar permukiman saat ancaman muncul.',
      triage: [
        'Sambar ancaman aktif memakai kuasa Petir hanya bila benar-benar mendesak.',
        'Pulihkan keseimbangan dengan Pulihkan Alam atau bangun Kuil untuk meredam Takut.',
      ],
      structural: [
        'Target rasio 1 Kuil per 30 Warga untuk menopang Poin Cipta & meredam keraguan.',
        'Riset Benteng Jaga lalu dirikan Menara Jaga di tepi Tanah Suci.',
      ],
      nextEra: 'Pada Zaman Pertengahan, kepadatan tinggi mempercepat keresahan bila tanpa Kuil & keamanan.',
      quickAction: civ.unrest > 40
        ? { label: 'Bangun Kuil', kind: 'select-building', target: 'temple' }
        : { label: 'Pakai Kuasa Petir', kind: 'select-power', target: 'lightning' },
    };
  }

  // 5. Macet Logistik Kurir (Papan/Bata menumpuk di buffer)
  if (!civ.courierRatioOk) {
    return {
      severity: 'warn',
      code: 'courier',
      headline: 'Hambatan Logistik: Gudang Keluaran Penuh',
      telemetry,
      diagnosis: 'Penggergajian/Pabrik Bata tidak kekurangan bahan mentah; rasio Pos Kurir terlalu rendah sehingga bahan olahan macet di buffer keluaran.',
      triage: [
        'Gunakan kuasa Pindah Cepat (10 Poin Cipta) untuk mengantar langsung seluruh bahan yang tertahan.',
        'Jeda sementara satu pabrik olahan di tab Antrean bila bahan mentah menipis.',
      ],
      structural: [
        'Pertahankan rasio 1 Pos Kurir per 2 bangunan olahan (Papan/Bata).',
        'Tempatkan Gudang di tengah klaster Tanah Suci untuk memangkas jarak jalan.',
      ],
      nextEra: 'Menjelang era berikutnya, efisiensi kurir menentukan kecepatan pembangunan rumah bata & pertahanan.',
      quickAction: { label: 'Bangun Pos Kurir', kind: 'select-building', target: 'courier_post' },
    };
  }

  // 6. Hutan atau Satwa lokal terkuras
  if (civ.forestStock < 35 || civ.wildlifeStock < 35) {
    return {
      severity: 'warn',
      code: 'ecology-depletion',
      headline: 'Cadangan Hutan / Satwa Lokal Menipis',
      telemetry,
      diagnosis: `Eksploitasi kayu atau perburuan menekan stok alam (Hutan ${Math.round(civ.forestStock)}%, Satwa ${Math.round(civ.wildlifeStock)}%).`,
      triage: [
        'Gunakan kuasa Pulihkan Alam untuk memulihkan vegetasi dan satwa instan.',
        'Jeda sementara salah satu Pondok Buru/Ikan jika stok satwa di bawah 30%.',
      ],
      structural: [
        'Pasangkan minimal 1 Pondok Rimba per 1–2 Pondok Buru/Ikan untuk siklus tertutup.',
        'Lindungi area hijau memakai zona Koridor Hutan agar tidak digusur rumah liar.',
      ],
      nextEra: 'Menjaga hutan tetap di atas 50% mencegah krisis bahan baku saat masuk Zaman Pertengahan.',
      quickAction: { label: 'Bangun Pondok Rimba', kind: 'select-building', target: 'forester' },
    };
  }

  // 7. Pangan Rendah
  if (civ.resources.food < 18) {
    return {
      severity: 'warn',
      code: 'food',
      headline: 'Stok Pangan Menipis',
      telemetry,
      diagnosis: 'Konsumsi pangan Warga mendekati produksi Pondok Ikan/Buru saat ini.',
      triage: [
        'Tambah Pondok Ikan atau Pondok Buru baru dan naikkan ke urutan #1 di tab Antrean.',
      ],
      structural: [
        'Sebar Pondok Ikan dekat air & Pondok Buru dekat Koridor Hutan dengan Pondok Rimba pendamping.',
      ],
      nextEra: 'Surplus pangan memicu lonjakan Warga — segera siapkan Waduk & Pemakaman cadangan.',
      quickAction: { label: 'Bangun Pondok Ikan', kind: 'select-building', target: 'fishing_hut' },
    };
  }

  // 8. Jarak komuter jauh / Stamina turun
  if (civ.avgCommute > 0.38 || civ.avgStamina < 68) {
    return {
      severity: 'warn',
      code: 'commute',
      headline: 'Jarak Komuter Terlalu Jauh',
      telemetry,
      diagnosis: `Rata-rata jarak jalan Warga (${civ.avgCommute.toFixed(2)} rad) menurunkan Stamina ke ${Math.round(civ.avgStamina)}% dan memperlambat konstruksi.`,
      triage: [
        'Tetapkan Tanah Suci di dekat Balai Awal dan tempat kerja utama untuk memadatkan rumah baru.',
      ],
      structural: [
        'Gunakan tata ruang klaster kompak: rumah di dalam Tanah Suci, Sumur di pusat, produksi di tepi.',
      ],
      nextEra: 'Klaster rapat sejak Zaman Batu menekan beban Pos Kurir saat masuk Zaman Pertengahan.',
      quickAction: { label: 'Tandai Tanah Suci', kind: 'select-zone', target: 'holy' },
    };
  }

  // Kondisi Stabil — bimbing progresi ke langkah/era berikutnya
  const nextTech = !civ.researched.includes('waterworks')
    ? 'waterworks'
    : !civ.researched.includes('forestry')
      ? 'forestry'
      : !civ.researched.includes('medicine')
        ? 'medicine'
        : !civ.researched.includes('masonry')
          ? 'masonry'
          : !civ.researched.includes('logistics')
            ? 'logistics'
            : null;

  return {
    severity: 'ok',
    code: 'steady',
    headline: civ.era === 'medieval' ? 'Zaman Pertengahan Stabil' : 'Fondasi Peradaban Berjalan Baik',
    telemetry,
    diagnosis: `Air (${Math.round(civ.resources.waterStored)}/${civ.waterCapacity}), Pangan (${Math.round(civ.resources.food)}), Iman (${Math.round(civ.faith)}%), dan Stamina (${Math.round(civ.avgStamina)}%) dalam kondisi sehat.`,
    triage: [
      'Pertahankan laju Poin Cipta dengan menjaga Kuil tetap aktif.',
      'Tinjau tab Antrean agar proyek prioritas selalu teratas.',
    ],
    structural: [
      'Tandai Tanah Suci untuk mengarahkan pertumbuhan rumah Warga berikutnya.',
      nextTech ? `Lanjutkan riset berikutnya di tab Antrean untuk membuka teknologi baru.` : 'Lengkapi rasio Kurir, Gudang, dan Menara Jaga untuk menghadapi ekspansi.',
    ],
    nextEra: civ.era === 'stone'
      ? 'Proyeksi: Setelah riset Saluran Air & Tata Rimba plus 12 Warga, planet siap memasuki Zaman Pertengahan.'
      : 'Proyeksi: Tahap Industri kelak akan menguji polusi udara, rasio Kurir tinggi, dan energi terbarukan.',
    quickAction: nextTech
      ? { label: 'Buka Tab Antrean / Riset', kind: 'open-queue', target: nextTech }
      : { label: 'Tandai Tanah Suci', kind: 'select-zone', target: 'holy' },
  };
}
