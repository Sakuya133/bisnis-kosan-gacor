# Laporan Step 3: siklus waktu & pencahayaan siang–malam

Branch `feat/step3-lighting` (dari `feat/step2-game`). Rencana: `docs/STEP3_PLAN.md`.

## Cara mengukur

- **Perangkat**: Chrome headless lewat `tools/cdp.mjs` dengan GPU asli (NVIDIA GeForce RTX 4060 Laptop, ANGLE/Vulkan),
  1920×1080 @ DPR 1,25.
- **Perintah**: `node tools/perf.mjs --set step3 --jam 07:00,12:00,16:30,20:00 --quality sedang`.
  - Pose: koridor-spawn, kamar-01, Denah 3D lantai 1.
  - `--jam` melompatkan jam lewat `window.__kos.time` lalu memaksa env map & peta bayangan diperbarui.
- **Metrik**:
  - fps rAF headless dibatasi kompositor, jadi pembanding utamanya adalah render ms (render + `gl.finish`, median/p90),
    draw call, dan segitiga.
  - `renderer.info` di three r163 di-reset setelah pass bayangan, jadi draw call hanya menghitung pass utama.
- **Uji**: `node tools/selftest.mjs` (semua grup Step 2 + grup Step 3). Uji L1 juga bisa dijalankan di browser lewat
  `test.html`.

## Fase L0 — Prasyarat — PASS

Keempat fitur Step 2 yang dibutuhkan sudah ada, jadi tidak ada yang perlu dibuat ulang. Diperiksa saat runtime di
halaman yang sudah dimuat (preset Sedang):

| Prasyarat | Letak | Hasil cek |
|---|---|---|
| Deteksi zona pemain | `js/render/zones.js` (`zones.update(cam, head)`, `zones.zone`) | 8 kotak kamar, 2 koridor, kotak tangga; zona saat spawn "luar lt 1 + koridor lt 1" |
| Pool PointLight tetap | `js/world/lighting.js` (`createLightPool`) | 4 PointLight (= preset Sedang), dipasang ulang tiap 0,25 s ke lampu menyala terdekat |
| `shadowMap.autoUpdate = false` | `js/render/shadows.js` (`initShadows`, `requestShadowUpdate`) | `autoUpdate: false`, PCFSoft, 1 permintaan render bayangan sejak muat |
| `ARCH_SCALE` | `CONFIG.ARCH.SCALE` | 1,35; shell kamar diskala (1,35; 1; 1,35) |

**Lampu di scene setelah muat**: 1 HemisphereLight, 1 DirectionalLight, 4 PointLight.

**Alat baru**: `tools/perf.mjs --jam` dan `--set step3`. Karena sistem waktu belum ada, tiap pose di L0 diukur sekali
(kolom jam "—"). Angka ini menjadi baseline Step 3:

| Pose | jam | fps | render ms (med/p90) | draw call | segitiga | lampu total |
|---|---|---|---|---|---|---|
| koridor-spawn | — | 46,9 | 1,1 / 1,2 | 285 | 2.826.758 | 6 |
| kamar-01 | — | 50,0 | 1,0 / 1,3 | 186 | 912.176 | 6 |
| denah-lt1 | — | 52,9 | 1,4 / 1,6 | 408 | 5.001.522 | 6 |

Uji: `node tools/selftest.mjs` 118/118 lolos, console 0 error.

## Fase L1 — Model waktu (`js/lighting/timeOfDay.js`) — PASS

### Pustaka

- SunCalc **v2.1.4** di-vendor apa adanya ke `vendor/suncalc/suncalc.js`, dengan `LICENSE` (BSD-2-Clause) dan
  `README.md` (sumber, sha256). Dimuat lewat importmap `"suncalc"` di `index.html` dan `test.html`, lalu dicatat di
  Kredit.
- Sebelum disalin, isinya diperiksa: ES module murni (hanya matematika), tanpa impor, jaringan, atau `eval`.
- Addon three r163 `objects/Sky.js` dan `lights/RectAreaLightUniformsLib.js` di-vendor sekalian untuk L2/L4. Keduanya
  hanya mengimpor `'three'`.

### Adapter dua konvensi

| | SunCalc v1 (≤ 1.9) | SunCalc v2 (vendor) | Hasil adapter |
|---|---|---|---|
| Satuan | radian | derajat | radian |
| Azimuth | dari selatan ke barat | searah jarum jam dari utara | searah jarum jam dari utara, [0, 2π) |
| Ketinggian matahari | geometris | apparent (+ refraksi) | `altitude` geometris **dan** `apparentAltitude` |

- **Deteksi versi** dilakukan sekali, dengan satu titik uji (21 Des 2000 12:00 UTC, 50°LU): ketinggian > π/2 berarti
  derajat, dan azimuth ≈ 180° berarti dihitung dari utara.
- **Konversi apparent → geometris** memakai rumus refraksi yang sama dengan SunCalc (dijepit di h < 0), jadi
  bolak-baliknya eksak (galat < 1e-13 rad).
- **Pembagian pakai**:
  - `altitude` (geometris) dipakai untuk ambang: senja, lampu otomatis < −2°, dan pergantian ke cahaya bulan
    < −4°.
  - `apparentAltitude` dipakai untuk arah cahaya dan langit.
- **Arah scene**: `dir = (cos alt · sin az', sin alt, −cos alt · cos az')`, dengan `az' = az − BUILDING_ROTATION_DEG`.
  Utara = −Z, timur = +X.
- **Jam lokal**: `localToDate(y, m, d, menit) = Date.UTC(y, m − 1, d) + (menit − 420) menit`, setara dengan
  `Date.UTC(y, m, d, jam − 7, menit)`. Tanggal "hari ini" juga dihitung di WIB, bukan zona waktu browser.
- **Status waktu**: `{ date, minutes, speed, paused }`.
  - Default 07:00 hari ini. Kecepatan 0×, 1× (1 jam game = 60 s), dan 10×.
  - Lewat 24:00 jam kembali ke 00:00 di tanggal yang sama, supaya banding 21 Juni vs 21 Desember tidak bergeser.
  - `timechange` dikirim saat `set` dan saat jam bergeser ≥ 0,25 menit.
  - Jam berjalan di tur, menu utama, dan Denah 3D, dan berhenti di menu jeda.
- **Bulan**: `getMoonPosition` dan `getMoonIllumination` (fraksi, fase, sudut, membesar/mengecil). Iluminasi dihitung
  ulang tiap 10 menit game.

### Hasil uji (`test.html`, `node tools/testpage.mjs`, juga grup `waktu` di selftest)

| Uji | Hasil |
|---|---|
| Ketinggian di `solarNoon` = maksimum harian (sampel tiap menit) | 20/3 82,91° (11:36) · 21/6 59,30° (11:30) · 23/9 82,81° (11:21) · 21/12 73,82° (11:26): semua = maks sampel |
| Ketinggian geometris saat terbit/terbenam ≈ −0,83° | −0,833° di 4 tanggal (apparent −0,35°) |
| 21 Des 12:00 WIB | 71,98°, azimuth 205,2° (sedikit di selatan zenit, arah +Z scene) |
| 21 Jun 12:00 WIB | 58,48°, azimuth 347,1° (di utara, arah −Z scene) |
| Adapter v2 vs tiruan v1 | dikenali v2 / v1; selisih posisi ≤ 3e-17 rad, waktu terbit/terbenam identik |
| Refraksi bolak-balik −10°…90° | galat maks 1,9e-14 rad; R(0) = 0,484° |
| Sumbu & rotasi gedung | az 0/90/180/270 → −Z/+X/+Z/−X; rotasi 90° memutar di sumbu Y |
| WIB → UTC | 12:00 WIB 21/12 = 05:00Z; 00:00 WIB = 17:00Z hari sebelumnya |
| Bulan | jarak 350–410 rb km, fraksi & fase 0–1 |
| Status | 1× / 10× / 0× / jeda / bungkus 24:00 / ganti tanggal / ambang event |
| Jam di halaman berjalan | 10× = +10,2 menit game per 1 s nyata; 0× diam |

- `test.html`: 9/9 lolos dalam 12 ms.
- Selftest: **128/128** (118 Step 2 + 10 `waktu`), console 0 error.
- Catatan: soal menyebut "≈ 70°+" untuk 21 Des 12:00. Jam 12:00 WIB sudah lewat siang surya (11:26), jadi hasilnya
  71,98°. Puncaknya 73,82°, tepat di siang surya.

### Perf L1 (Sedang)

Jam sudah bisa diatur, tetapi belum ada yang membacanya, jadi draw call sama di semua jam. Angka ini menjadi baseline
sebelum L2.

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn: render ms / draw call | 1,1 / 285 | 1,0 / 285 | 1,1 / 285 | 1,0 / 285 |
| kamar-01 | 0,8 / 186 | 0,9 / 186 | 0,8 / 186 | 0,8 / 186 |
| denah-lt1 | 1,4 / 408 | 1,3 / 408 | 1,4 / 408 | 1,3 / 408 |
