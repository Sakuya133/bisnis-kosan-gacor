# Rencana Step 4: fitur tambahan

Branch `feat/step4-features` (dari `main` setelah PR #1, berisi Step 2 + Step 3). Satu commit per fase.
Urutan kerja mengikuti dependensi: **F0 → F1 → F2 → F3 → F4 → F7 → F5 → F8 → F6 → F9**
(F5 butuh F2 dan F7; F6 paling berat, dikerjakan terakhir di branch yang sama).

## Yang sudah ada dan dipakai ulang

| Kebutuhan Step 4 | Sudah ada (Step 2/3) | Dipakai di |
|---|---|---|
| Deteksi zona pemain | `render/zones.js` → `zones.here` = `{ kind: 'kamar' \| 'koridor' \| 'tangga' \| 'luar', number, floor }` | F2 kartu kamar, F7 hujan hanya di luar/koridor, F7 audio teredam di kamar |
| Menu utama / jeda / pengaturan / kredit | `ui/menus.js` (layar `menu`, `pause`, `settings`, `credits`; `act()`; `show()`) | F2 "Daftar Kamar", F3 "Mode Pemilik", F4 "Beri Penilaian", F5 "Tur Sinematik"/"Rekam Tur", F6 "Mode Foto Asli", F7 volume |
| Preset kualitas Rendah/Sedang/Tinggi | `config.js › QUALITY.PRESETS`, `render/quality.js` (+ resolusi dinamis) | F1 AO per preset, F6 batas splat, F7 jumlah tetes hujan, F8 HP otomatis Rendah |
| Jam dunia | `lighting/timeOfDay.js` (`time.set({ minutes, speed })`), `lightingSystem.settle()` | F2 `?time=16:30`, F5 lompat jam, F7 langit |
| Status modal & pointer lock | `ui/uiState.js` (`openModal`/`closeModal`/`lockPointer`) | semua panel baru (kartu detail, admin, SUS, tur) |
| Kartu sekali per kamar per tur | pola `timeUI.frame()` (kartu Profil Cahaya) | F2 kartu kamar di mode tur |
| Denah 3D | `ui/denah.js`: `tipExtra`, `refreshTip()`, `doorPose(n)` | F2 harga & status di tooltip, klik → kartu detail |
| Plat nomor pintu | `world/props.js › numberPlateTexture` (CanvasTexture, anak daun pintu, tidak ikut merge) | F2 strip warna status |
| Pengaturan tersimpan | `core/settings.js` (localStorage + event `settings-change`) | F7 volume, F8 sensitivitas sentuh |
| Langit, matahari, hemisphere, kabut | `lighting/skySystem.js` | F7 (turbidity, redup, kilat) |
| Pintu berengsel | `interact/interaction.js` (`world.doors`) | F5 pintu terbuka otomatis |
| Alat uji headless | `tools/selftest.mjs`, `tools/testpage.mjs`, `tools/perf.mjs --cool` | semua fase |

**Belum ada** (dibuat di Step 4): pipeline render terpusat (`core/postfx.js`), flag `FEATURES`, data kamar yang bisa
diedit (JSON + override), semua fitur F1–F8.

**Data harga lama.** `js/data/rooms_info.js` (Fase I) berisi harga contoh 1,2–1,8 juta. Aturan 8 melarang harga
karangan, jadi harga diganti placeholder `[ISI HARGA]` dan data pindah ke `js/data/rooms_info.json`.

## Hasil pemeriksaan library (sebelum vendor)

| Library | Versi | Lisensi | Import | Keputusan |
|---|---|---|---|---|
| N8AO (`dist/N8AO.js`) | 2.1.1 (npm) | File LICENSE = **CC0 1.0** (package.json menulis ISC; keduanya bebas) | `three`, `three/examples/jsm/postprocessing/Pass.js`, **`postprocessing`** (hanya kelas `Pass` untuk `N8AOPostPass`) | Vendor apa adanya. `three/examples/jsm/` dipetakan ke `vendor/three/addons/` lewat importmap. `postprocessing` **tidak** di-vendor: dipetakan ke stub kecil `vendor/n8ao/postprocessing-stub.js` yang hanya mengekspor kelas `Pass` kosong, karena kita memakai `N8AOPass` (three), bukan `N8AOPostPass`. |
| Addon postprocessing three r163 | 0.163.0 (npm, `three.module.js` identik byte-per-byte dengan yang sudah di-vendor) | MIT | hanya `three` dan sesama addon | Vendor `EffectComposer`, `Pass`, `ShaderPass`, `MaskPass`, `OutputPass`, `RenderPass` (tidak dipakai di pipeline, ikut karena kelengkapan), `CopyShader`, `OutputShader`. |
| nipplejs | 1.0.4 (npm) | MIT (teks lisensi dari repo GitHub, paket npm tidak menyertakannya) | tanpa import, ESM `dist/index.mjs` | Vendor `index.mjs` + LICENSE. |
| GaussianSplats3D | 0.4.7 (npm) | MIT | peer `three >= 0.160.0` (r163 masuk rentang) | **Cadangan F6e saja**, di-vendor hanya bila renderer sendiri gagal. |

## Fase

### F0: prasyarat
- Semua prasyarat Step 4 sudah ada (tabel di atas), jadi tidak ada versi minimal yang perlu dibuat.
- `js/core/postfx.js` jadi satu-satunya tempat render layar:
  - `postfx.render()` dipanggil `main.js`;
  - tanpa AO = `renderer.render` langsung (tanpa biaya composer);
  - dengan AO = `EffectComposer`.
- `renderer.info.autoReset = false`; reset di awal `postfx.render()`, supaya draw call yang terbaca = seluruh frame
  (scene + pass AO), bukan hanya pass terakhir.
- `CONFIG.FEATURES` (flag per fitur) dan kunci baru per preset kualitas.

### F1: AO (N8AO)
- Pipeline: `EffectComposer` → `N8AOPass(scene, camera, w, h)` (menggantikan `RenderPass`) → `OutputPass`.
- `gammaCorrection = false` (OutputPass yang mengurus tone mapping + sRGB).
- `aoRadius 0.5`, `distanceFalloff 1.0`, `intensity 2.5`.
- `setQualityMode('Medium')` sekali saat start.
- Per preset: Rendah = mati; Sedang = `halfRes`; Tinggi = full.
- Ukuran ikut resize dan resolusi dinamis: `composer.setPixelRatio` + `setSize` bila berubah.
- Varian shader render-target dikompilasi di balik layar muat (`compile` dengan target AO terpasang).
- Denah: bidang potong tetap berlaku di pass scene N8AO.
- Toggle `F6` + lil-gui. Bukti: `docs/img/ao_before.png` dan `ao_after.png`, uji visual warna (rata-rata luminans
  dengan/tanpa AO) dan jumlah program shader.

### F2: harga, ketersediaan, booking WhatsApp
- `js/data/rooms_info.json` sesuai skema spesifikasi, semua isi nyata = placeholder.
- `js/data/roomStore.js`: muat JSON (fetch) + override localStorage (F3), `normalizeWaNumber()`, `waLink()`,
  pesan dari template di config, plus listener perubahan.
- Kartu kamar (`js/ui/roomCard.js`):
  - **mode tur**: kartu ringkas sekali per kamar per tur; `B` = detail & booking (modal, pointer dilepas);
  - **Denah**: harga + status di tooltip; klik kamar = kartu detail (dengan tombol "Masuk tur di depan pintu");
  - **Daftar Kamar**: menu baru di menu utama dan jeda, tabel bisa diurutkan menurut harga/status.
- Plat pintu diberi strip warna status (CanvasTexture digambar ulang).
- Deep link:
  - `?room=03` dan `?time=16:30` dibaca saat start;
  - "Bagikan kamar ini" menyalin link ke clipboard (cadangan: kotak teks untuk disalin manual bila Clipboard API
    tidak tersedia, mis. lewat IP LAN tanpa HTTPS).
- Unit test `normalizeWaNumber`, `waLink`, dan validasi skema di `test.html`.

### F3: mode pemilik
- Akses lewat `#admin` atau Pengaturan → "Mode Pemilik", dengan PIN dari `CONFIG.ADMIN.PIN`.
- README dan UI menulis jujur bahwa PIN bukan keamanan.
- Form per kamar dengan validasi, pratinjau link WA.
- Ekspor/Impor JSON (validasi skema), Reset.
- Perubahan langsung tampil di kartu, plat pintu, dan denah.
- `docs/OWNER_GUIDE.md` dengan tangkapan layar.

### F4: SUS
- `js/eval/sus.js` (skoring + statistik) + unit test, form "Beri Penilaian", localStorage, ekspor CSV, rekap di mode
  pemilik (impor beberapa CSV).
- 10 butir SUS = placeholder `[ISI DARI SHARFINA & SANTOSO 2016 — butir n]`, dengan teks Inggris Brooke (1996)
  sebagai keterangan.
- `docs/USABILITY_TEST.md`.

### F7: cuaca
- `js/weather/` berisi:
  - state Cerah/Berawan/Hujan/Badai + transisi;
  - hujan GPU (vertex shader, tanpa update CPU);
  - permukaan basah (clone material);
  - awan (kubah CanvasTexture);
  - petir midpoint displacement;
  - audio WebAudio prosedural.
- Kilat hanya menaikkan intensitas yang sudah ada: **tanpa lampu baru, tanpa update peta bayangan**.
- Uji: jumlah lampu dan program shader tetap.

### F5: tur sinematik + rekam
- `js/tour/cinematic.js` + `js/data/tourScript.js`:
  - titik jalur diambil dari dunia (spawn, pintu, kamar, KM, jendela, pintu keluar);
  - Catmull-Rom posisi dan target terpisah, easing per segmen, 75 s;
  - event: pintu, jam, hujan, kartu harga.
- Rekam: `captureStream(60)` + `MediaRecorder` (VP9 → VP8), kanvas 1920×1080, HUD/Stats disembunyikan, unduh
  `tur-kos.webm`.

### F8: kontrol sentuh
- `pointer: coarse` → Rendah, DPR 1, AO & berkas cahaya mati, tanpa pointer lock.
- Kontrol: joystick nipplejs (kiri), geser untuk melihat (kanan), tombol Interaksi/Kamera/Menu + tombol konteks.
- Lain-lain: layar penuh, ajakan landscape, `touch-action: none`.
- Uji: emulasi sentuh lewat DevTools Protocol.
- **HP Android asli tidak tersedia untuk agen**: langkah uji ditulis untuk tim, fps HP dicatat sebagai TODO, tidak
  dikarang.

### F6: Gaussian splat
- `docs/SPLAT_CAPTURE.md`.
- `tools/ply_to_splat.py` (numpy): layout `.splat` diverifikasi terhadap `convert.py` / `main.js`
  antimatter15/splat.
- Renderer sendiri di `js/splat/`:
  - kovarians di `DataTexture`;
  - quad instanced + EWA di vertex shader;
  - counting sort 16-bit di Web Worker.
- Halaman "Mode Foto Asli": orbit/terbang, Bandingkan + slider transparansi, penyelarasan lil-gui → ekspor
  `alignment.json`.
- **Belum ada capture asli.** Untuk menguji pipeline, dibuat PLY sintetis berlabel jelas dari skrip
  (`tools/make_test_ply.mjs`, mengambil sampel permukaan model kamar 01 di browser), bukan foto kamar. Splat asli
  masuk `docs/TODO_DATA.md`.
- F6f (opsional) dikerjakan bila waktu cukup.

### F9: laporan
`docs/STEP4_REPORT.md`, kredit, README, `docs/TODO_DATA.md`, checklist PASS/FAIL 3 preset + HP.

## Cara uji tiap fase
- Server statis jalan, `node tools/selftest.mjs` (semua grup lama + grup baru fase itu), `node tools/testpage.mjs`,
  console 0 error.
- `node tools/perf.mjs --set step3 --jam 12:00 --cool 10000` sebelum/sesudah (fps keadaan tunak + draw call).
  Catatan L8 tetap berlaku: fps headless bukan bukti target ≥ 50 fps; yang dibandingkan adalah selisihnya.
