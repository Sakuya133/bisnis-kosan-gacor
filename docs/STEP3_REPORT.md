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
