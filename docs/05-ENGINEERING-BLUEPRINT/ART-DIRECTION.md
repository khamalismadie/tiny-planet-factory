# Art Direction Bible — Tiny Planet Factory

Dokumen ini adalah standar visual sebelum dekorasi atau efek baru ditambahkan. Setiap aset/perubahan harus mengikuti standar ini.

## 1. Identitas visual

**Immersive stylized miniature world.** Planet mini harus terbaca sebagai dunia utuh dari orbit: kontinen, elevasi, pantai, danau, pegunungan, bioma, atmosfer, dan kehidupan saling menyatu. Pertahankan identitas stylized dengan siluet kuat, warna natural yang kaya, facet terkontrol, material matte, dan detail yang meningkat saat kamera mendekat. Hindari photorealism berat dan hindari kesan mainan plastik datar.

## 2. Palet warna

| Peran | Warna | Penggunaan |
|---|---|---|
| Background | `#0d1117` | Canvas/latar, kontras dengan planet |
| Panel | `rgba(16,22,30,.88)` | Overlay UI, selalu di atas world |
| Aksen utama | `#6fd39b` | Status hidup, misi, tombol aktif |
| Peringatan | `#ffb454` | Warning suhu/air, event gagal |
| Teks | `#e8eef6` | Teks utama |
| Teks sekunder | `#9fb0c2` | Label, metadata |
| Planet barren | `#b9a878` → `#d0b985` | Tanah kering sampai kaya |
| Planet hidup | `#6fa05a` → `#3f8f4a` | Vegetasi normal sampai subur |
| Air | `#3f86c4` | Ocean/lake |
| Batu/salju | `#8d8a82` / `#e6eef5` | Gunung, area dingin |

Fauna: kijang `#c99464`, rubah `#e06b3a`, burung `#74c7e8`, ikan `#4fb3d9`, serangga `#f2d24b`. Kelima warna ini memakai flat shading yang sama dengan prop agar agen terbaca sebagai bagian dari dunia mainan, bukan UI marker.

Aturan: warna vegetasi berubah **bertahap** mengikuti `oxygen`/`water`, bukan XOR hitam-putih. Kontras teks terhadap panel minimal 4.5:1.

## 3. Shape language

- Planet: icosphere terdisplasi dengan noise 3D multi-skala berbasis arah; kontinen luas, variasi landform, ridge mask, dan transisi elevasi. Sampling tidak boleh memakai UV agar tidak muncul seam longitude. Gunakan smooth shading/normals yang konsisten dengan facet stylized; hindari noise frekuensi tinggi yang membuat planet tampak berkerikil.
- Terrain palette mengikuti elevasi: deep/shallow water → coast → lowland → vegetated land → upland rock → alpine/snow. Warna harus berubah kontinu pada batas bioma, bukan band keras.
- Mountain silhouette harus menjadi bagian dari landform/ridge system; prop gunung tetap tersedia sebagai landmark yang bisa ditempatkan pemain, tetapi bukan satu-satunya sumber pegunungan.
- Props: **gabungan primitif** (cone, sphere, icosahedron, cylinder) yang di-merge menjadi satu geometri per tipe, bukan satu primitif placeholder. Semua memakai `flatShading: true`.
- Vegetasi: pohon berbatang + 3 lapis kanopi; semak 3 bola; bunga 5 kelopak + titik serbuk; rumput 3 helai.
- Batu/gunung: cluster icosahedron/cone dengan puncak salju untuk gunung; air: cakram tipis + permukaan lebih terang.
- Satwa: siluet majemuk — kijang bertubuh panjang + leher/kepala/kaki/telinga; rubah berekor dan telinga runcing; burung bersayap + paruh; ikan berekor/sirip; serangga bersayap + antena.
- Hindari detail kecil yang hilang pada 390px lebar layar.

## 4. Standar geometri & material

- Semua prop memakai `BatchedMesh3D` dengan geometri/material yang **dibagi** per tipe.
- Radius planet dasar ≈ 1; tinggi prop final mengikuti envelope terukur per varian (gunung ≈ 0,173 radius, bukit ≈ 0,056, pohon ≈ 0,044–0,048). Hierarki wajib: gunung > bukit > pohon > semak > fauna > batu > rumput > burung. Gunung minimal 2,5× tinggi bukit; bukit harus tetap lebih tinggi dari varian pohon tertinggi. Angka `scale` di `OBJECT_DEFS` bukan tinggi akhir; tinggi akhir = rentang geometri lokal × scale dan dikunci `test:scale` untuk seluruh varian.
- **Ground contact wajib**: setiap aset komposit dinormalisasi sehingga local `minY = 0`. Renderer hanya menambahkan `baseLift * scale` (0.004 untuk daratan, 0.012 untuk air) untuk menghindari z-fighting. Tidak ada lagi `GROUND_OFFSET`/`SHAPE_SCALE` per tipe.
- Material: `roughness` 0,85–1,0 untuk benda alami (prop 0,9, fauna 0,85, planet 0,95); tanpa logam mengkilap. Warna per bagian disimpan sebagai **vertex colors** linear, sehingga satu batch tetap satu material, satu draw call.
- Sejak v0.15.9: wajah tidak di-share; warna per-facet + AO vertikal dan bayangan kontak baked ditanam di vertex color. Tanpa tekstur, pass, atau draw call baru. Budget triangle per tipe dan metrik facet sudut unik dikunci `test:scale`.
- `src/render/assetGeometry.ts` adalah satu-satunya sumber bentuk aset. `PropRenderer` dan `WildlifeRenderer` mengonsumsi resolver hasil `createAssetResolvers(seed, planetId)`; `ASSET_GEOMETRY` / `SPECIES_GEOMETRY` tetap sebagai fallback indeks 0.
- Sejak v0.16.0: satu varian aktif per tipe dipilih dari `seed + planetId`. Varian hanya mengubah X/Z, jumlah sudut, dan palet; tinggi `minY = 0`, `maxY` sesuai target lama, `OBJECT_DEFS[type].scale`, `spacingRadius`, tekstur, dan jumlah batch tidak berubah.
- Bias planet mengunci varian kunci (mis. Sakura → Sakura tree, Glaciera → Frozen ocean). Tipe lain tetap deterministik lewat hash. Detail ada di `docs/05-ENGINEERING-BLUEPRINT/ASSET-CATALOG.md`.

## 5. Terrain foundation

- Sumber terrain: `src/render/terrain.ts`; mesh dan vertex color: `src/render/PlanetMesh.ts`.
- Terrain direction-based dan seed-deterministic. Perubahan seed mengubah komposisi, seed sama harus menghasilkan bentuk yang sama.
- Props dan wildlife harus mengambil radius dari fungsi terrain yang sama agar tidak melayang atau menembus permukaan.
- Perubahan terrain tidak boleh mengubah sim state, DNA save format, campaign, atau gameplay progression.
- Detail mesh tetap mengikuti quality tier; jangan menaikkan tessellation global sebelum capture dan profiling perangkat nyata.
- Spesifikasi dan keterbatasan tahap pertama ada di `TERRAIN-FOUNDATION.md`.

## 6. Pencahayaan

- Key light: `DirectionalLight` hangat (`0xfff2dc`), intensity 3 saat cerah.
- Ambient: `0x8090ff`, intensity 0.3 — memberi bayangan dingin di sisi gelap.
- Environment: `skyColor 0xcfe0ff`, `groundColor 0x6b6250`, intensity 0.8.
- Rim light: aksen biru dingin dari arah berlawanan key light untuk memisahkan siluet planet dari background gelap.
- Cuaca mengubah **intensity key light**, bukan mengganti seluruh skema: storm 1.6, snow 2, rain 2.3, sunny 3.
- Tanpa shadow map; kontak visual dijamin geometri (contact patch baked) + vertex color/AO, bukan shadow renderer.

## 7. Kamera & framing

- FOV 45°, near 0.1, far 100.
- Jarak orbit 2.2–9; default ≈4.75.
- Planet tetap menjadi focal point di tengah; panel UI tidak boleh menutupi area tengah.
- Drag = rotasi, pinch/scroll = zoom. Tidak ada camera shake yang mengganggu kontrol.

## 8. VFX & cuaca

- Awan: ellipsoid putih (cerah) / abu (badai), radius 0,045, orbit 1,08 + langkah 0,028, lift 0,2, skala badai 1,32, segmen 10×6; bergerak lambat dan diikat `test:scale`.
- Hujan: silinder biru tipis; salju: bola putih kecil. Keduanya memakai pool `BatchedMesh3D`.
- Budget mengikuti quality tier: low 6 cloud/24 drop, medium 10/48, high 14/80.
- Setiap efek harus bisa dimatikan lewat budget tanpa merusak gameplay.
- **Placement feedback:** saat ketukan berhasil, objek melakukan scale-pop `0.45 → 1.0` selama 0,32 s (ease-out-back), dan cincin aksen hijau `#6fd39b` muncul tepat di titik kontak selama 0,65 s dengan skala `0.55 + sin(progress·π)·0.85`. Cincin memakai satu `BatchedMesh3D` tambahan (draw call +1 saat aktif) — ini pengecualian yang disengaja dari batas +2.
- Reset/new planet/import DNA **tidak** memicu pop massal; hanya `place()` langsung yang memberi feedback.

## 9. UI system

- DOM overlay di atas canvas, bukan world-space text.
- Mobile ≤820px: panel build ringkas di atas, stats di kanan, inventory di bawah.
- **Mobile ≤480px**: brand text dan stage label disembunyikan; tombol topbar harus muat dalam satu baris tanpa overflow. Target sentuh ≥48 dp (min 48×48 px); `test:layout` mengunci 360×640, 390×844, dan 844×390.
- Toast tidak boleh menimpa header; posisi mobile di bawah topbar.
- Semua panel punya `backdrop-filter: blur(8px)` dan border halus untuk hierarchy.

## 10. Acceptance criteria untuk perubahan visual

1. Tidak ada kontrol yang keluar dari viewport pada 360×640, 390×844, 844×390, dan 1280×800.
2. Dasar setiap prop menyentuh permukaan planet (tidak melayang > 0.01 radius).
3. Build, `npm test`, dan smoke tetap lolos setelah perubahan.
4. Draw call tidak naik lebih dari +2 tanpa alasan terukur.
5. Perubahan dibuktikan dengan screenshot sebelum/sesudah pada seed yang sama.
6. `placementFeedbackActive` pada smoke test bernilai `true` setelah `place()` dipanggil.
