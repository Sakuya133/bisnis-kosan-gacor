# STEP 2 — Rencana: Game Kos Lengkap

**Branch:** `feat/step2-game` · **Mulai:** 2026-12-11 · Dasar: Step 1 (`docs/STEP1_REPORT.md`)

## Rangkuman arsitektur (kondisi awal Step 2)

1. App statis Three.js r163 (ES modules + importmap ke `vendor/three/`), tanpa bundler/CDN; `main.js` mengorkestrasi pipeline.
2. Dunia dirakit dari **kit Blender** read-only di `export/`: `shell_room.glb` (kamar 3×4 m + KM 1,5×2 m, tinggi 4,0/2,8 m), `r01_extras.glb`, `corridor.glb` (lebar 1,0 m), `exterior.glb`, `catalog/*.glb`.
3. `assembleKos.js` memuat shell 4× di offset `z=-4k`, lalu mengisi slot (`slots.json`) dari preset (`layouts.json`) atau RNG `mulberry32`.
4. Model bertekstur di `assets/bedroom|bathroom/` menimpa aset katalog lewat `MODEL_OVERRIDES` dengan skala 0,8 + offset manual per aset.
5. `kitLoader.js` memakai cache + `clone(true)`: geometri/material **dibagi** antar-klon, jadi tidak boleh di-dispose atau diubah langsung.
6. `materials.js` memasang `MeshStandardMaterial` berdasarkan pola nama mesh (kit tidak punya material); aset bertekstur ditandai `preserveMaterials`.
7. `collision.js`: dua Octree (`staticOctree` = `col_*` + lantai/dinding koridor berdasarkan nama; `doorOctree` = pintu tertutup). Collider katalog raksasa (20–35 m) dilewati.
8. `player.js`: kapsul (r 0,35, tinggi 1,35 m), 5 substep, kamera follow-lookAt first/third person, karakter `Soldier.glb`.
9. `lighting.js`: Hemisphere + 1 Directional (VSM 2048) + **1 PointLight per lampu** (12), semua aktif terus.
10. `interaction.js`: raycast tiap frame dari kamera (≤2 m) ke semua objek interaktif (pintu/perabot/saklar), menelusuri seluruh scene graph setiap frame.

## Temuan awal (sebelum menulis kode)

- **Baseline** (Chrome headless, RTX 4060 Laptop via ANGLE/Vulkan, 1920×1080 @ DPR 1,25): **45–48 fps**, 499–543 draw call,
  **3,2 juta segitiga**, 12 PointLight. Rincian per frame: JS ±5 ms (terbesar: panggilan `renderer.render` sisi CPU ±3,8 ms
  untuk 500+ draw call), GPU (render+`gl.finish`) ±2,7 ms. Sisa waktu frame adalah overhead presentasi Chrome headless
  (±14 ms pada kanvas 2400×1350; halaman WebGL kosong pun berhenti di ±59 fps), jadi fps headless dilaporkan bersama ms JS/GPU.
- Model bertekstur sangat berat: `chair.glb` 264 rb segitiga, `double_bed.glb` 478 rb, `shower1.glb` 270 rb,
  `wardrobe2.glb` 203 rb, `air_conditioner.glb` 122 rb. Di GPU desktop ini masih ringan (±2,7 ms), tetapi menjadi beban
  utama untuk preset "Rendah" (GPU terintegrasi) dan memperlambat render bayangan.
- Halaman depan **tidak punya collider lantai** (`ext_*` dikecualikan Step 1): pemain jatuh lalu respawn.
- Saklar dinding dipasang di `(1.47, 1.1, 1.3)`, yaitu **di dalam bukaan pintu kamar** (pintu z 1,0–1,85).
- Interaksi `E` memakai jangkauan 2 m dari **kamera**; di third person (kamera 6 m di belakang) interaksi praktis mati.
- "Lempar bola" di README belum terimplementasi, tetapi 100 bola tetap disimulasikan setiap substep.
- `assets/bedroom/wardrobe1.glb` isinya identik dengan `chair.glb` (salah export). `export/catalog/{bed_single,chair,desk}.glb`
  sudah ditimpa model bertekstur pada commit `02af94b` (padahal `export/` mestinya read-only).

## Rencana per fase

| Fase | Isi | Keluaran utama | Ketergantungan |
|---|---|---|---|
| A | Alat ukur | `js/config.js`, `js/debug/perfProbe.js` (F3), OctreeHelper + wireframe collider (F4), `window.__kos`, `tools/perf.mjs` | — |
| B | Collision | Collider perabot dari Box3 visual, lantai/dinding/`ext_ground` visual → octree, collider `door_exit`, 3 iterasi/substep, respawn y<−5, ground-snap; uji otomatis `tools/selftest.mjs` | A |
| C | Ruang lega | `ARCH_SCALE=1.35` (skala XZ grup arsitektur), offset kamar `-4k·s`, perabot tidak diskala, kompensasi `repeat`, FOV 75 / near 0,05 | B |
| D | Layout prosedural | `js/world/layoutPlanner.js` (SA Metropolis–Hastings, biaya Merrell/Yu), `roomFeatures.js`, normalisasi aset dari Box3, overlay L, uji Node | C |
| E | 2 lantai | Shell 05–08 di `y=4.1`, koridor L2 + pagar, atap naik, pengisi celah, `js/world/stairs.js` (tangga U + ramp collider) | C, B |
| F | Performa | Culling per zona (isi ruangan), pool 4 PointLight, bayangan on-demand 1024, pixel ratio dinamis, merge statis, Lambert, preset kualitas | E |
| G | Kamera | `js/core/cameraRig.js`: TPS spring-arm (raycast octree), FPS mata 1,6 m + head-bob, transisi 0,3 s | B |
| H | Kustomisasi | Material dinding/sprei di-clone per kamar, CanvasTexture prosedural, panel E/angka 1–4, `localStorage` | D, F |
| I | Menu | Loading bar (LoadingManager), menu utama/jeda, Denah 3D (OrbitControls di-vendor), Pengaturan, Kredit | semua |
| J | Laporan | `docs/STEP2_REPORT.md`, README | semua |

### Keputusan teknis kunci (ringkas)

- **Verifikasi tiap fase** dengan Chrome headless (`tools/cdp.mjs`, tanpa npm): console 0 error, `renderer.info`, fps,
  screenshot; uji collision/planner deterministik dijalankan di halaman lewat `js/debug/selfTest.js`.
- **Collision perabot**: selalu kotak dari Box3 mesh visual (dalam ruang lokal aset, ikut transform induk). `col_*` bawaan
  perabot tidak dipakai; yang > 1,5× bbox visual dicatat di `docs/BLENDER_ISSUES.md`.
- **Normalisasi aset** (`ASSETS` di `config.js`): skala + yaw per model, lalu origin dipindah ke tengah-belakang-bawah dari Box3
  (konvensi HANDOFF: depan = +Z lokal). Ini menggantikan offset manual per aset.
- **Culling (Fase F)**: shell/dinding selalu tampil (penebar bayangan utama, murah setelah merge). Yang disembunyikan adalah
  **isi** kamar/KM (perabot berat, lampu, props), karena bayangan isi ruangan tidak pernah keluar dari ruangannya sendiri.
  Dengan begitu peta bayangan on-demand tetap benar walau culling berubah.
- **Interaksi** di-raycast ke proxy ringan (kotak collider perabot, daun pintu, saklar), bukan ke mesh ratusan ribu segitiga.
- **Tangga**: flight 1 lurus keluar ujung utara koridor, bordes, flight 2 kembali ke selatan di sisi timur, pelat kedatangan
  di `y=4.1` di depan bukaan ujung koridor L2. Batas utara eksterior digeser ke utara tangga.

### Risiko

- Model bertekstur (puluhan MB, ratusan ribu segitiga) membatasi preset "Rendah"; solusi jangka panjang = decimate di Blender
  (dicatat sebagai rekomendasi, aset tim tidak diubah).
- Pointer lock tidak tersedia di headless: uji memakai API debug (`__kos.setPose`, status tombol), bukan mouse asli.
