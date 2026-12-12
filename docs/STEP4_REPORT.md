# Laporan Step 4: fitur tambahan

Branch `feat/step4-features` (dari `main` setelah PR #1). Rencana: `docs/STEP4_PLAN.md`.

## Cara mengukur

- **Perf:** `node tools/perf.mjs --set step3 --jam 12:00 --cool 10000 --quality sedang`, Chrome headless dengan GPU
  asli (NVIDIA AD107M), 1280×720, keadaan tunak.
  - Draw call dan segitiga dihitung per frame layar penuh. Sejak F0 alat ini merender lewat `postfx.render()`, jadi
    pass efek (AO) ikut terhitung.
  - Seperti dicatat di Step 3 L8, fps headless tidak membuktikan target ≥ 50 fps di laptop asli. Yang dibandingkan di
    sini adalah selisih sebelum/sesudah tiap fase.
- **Uji:** `node tools/selftest.mjs` (semua grup Step 2–4) dan `node tools/testpage.mjs` (`test.html`, unit test),
  console 0 error.

## Fase F0 — Prasyarat & pipeline render — PASS

Semua prasyarat sudah ada dari Step 2/3, jadi tidak ada versi minimal yang perlu dibuat (tabel lengkap di
`docs/STEP4_PLAN.md`):

- zona pemain: `zones.here`;
- menu utama, jeda, pengaturan;
- preset Rendah/Sedang/Tinggi;
- jam dunia.

Yang ditambah:

- **`js/core/postfx.js`**, satu-satunya tempat render layar.
  - `main.js` memanggil `postfx.render()`. Tanpa efek aktif isinya tetap `renderer.render(scene, camera)`, jadi tanpa
    biaya tambahan.
  - Saat composer berjalan, `renderer.info.autoReset` dimatikan sementara dan info di-reset sekali per frame. Tanpa
    itu, draw call yang terbaca hanya pass terakhir composer (1).
- **`CONFIG.FEATURES`**: 8 flag (`ao`, `booking`, `admin`, `sus`, `cinematic`, `splat`, `weather`, `touch`).
- **`tools/perf.mjs`**: render-ms dan draw call diukur lewat `postfx.render()`.
- **`js/debug/selfTest4.js`**: modul uji Step 4, digabung ke `TESTS`. Grup `postfx` berisi 2 uji.

**Hasil:**
- selftest 177/177;
- `test.html` 12/12;
- console 0 error.

| Pose (12:00, Sedang) | fps sebelum → sesudah | draw call | segitiga |
|---|---|---|---|
| koridor-spawn | 52,1 → 52,8 | 284 → 284 | 2.827.012 |
| kamar-01 | 53,0 → 53,8 | 186 → 186 | 912.286 |
| denah-lt1 | 52,1 → 52,0 | 406 → 406 | 5.001.728 |
