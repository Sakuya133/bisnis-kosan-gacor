# STEP 2 — Laporan: Game Kos Lengkap

**Branch:** `feat/step2-game` · **Rencana:** `docs/STEP2_PLAN.md` · **Temuan data kit:** `docs/BLENDER_ISSUES.md`

> Laporan ini diisi per fase. Setiap angka performa diukur dengan `tools/perf.mjs` (Chrome headless + GPU asli,
> RTX 4060 Laptop lewat ANGLE/Vulkan) kecuali disebut lain.

## Cara mengukur

```bash
python3 -m http.server 8123 --bind 127.0.0.1 &
node tools/perf.mjs --label nama [--w 1920 --h 1080 --dpr 1.25] [--shots dir]
```

Untuk tiap pose (koridor dekat spawn, tengah kamar 02, halaman depan), alat ini mencatat:

- **fps (rAF)**: jumlah `requestAnimationFrame` per detik selama 3 detik.
- **render ms**: `renderer.render()` + `gl.finish()` (median/p90 dari 30 kali). Ini waktu CPU-submit + GPU tanpa batas vsync.
- **draw call / segitiga**: `renderer.info.render` frame terakhir. **PointLight aktif**: hasil traversal scene.
- **CPU ms/frame**: rincian dari `perfProbe` (pemain, bola, interaksi, panggilan render).

**Catatan penting tentang fps headless.** Chrome headless menambah overhead presentasi yang sebanding dengan jumlah piksel
(±14 ms pada kanvas 2400×1350). Halaman WebGL kosong pun hanya ±59 fps di resolusi itu. Karena itu fps headless
1080p **meremehkan** fps di jendela Chrome sungguhan. Angka yang paling bisa dibandingkan antar-fase adalah
draw call, segitiga, render ms, dan CPU ms.

## Fase A — Baseline & alat ukur — PASS

Dibuat:

- `js/config.js`: tempat semua angka tuning (fisika, pemain, kamera, interaksi, lampu, debug). Angka yang sebelumnya
  tersebar di `player.js`/`physics.js`/`main.js` dipindah ke sini.
- `js/debug/perfProbe.js` (**F3**): panel Stats + sampel tiap 2 detik (fps rata-rata, frame terburuk, draw call, segitiga,
  PointLight aktif, pixel ratio, rincian CPU per bagian, jumlah geometri/tekstur/program). Riwayat di `window.__kos.probe.history`.
- `js/debug/colliderView.js` (**F4**): `OctreeHelper` (pola games_fps) untuk `staticOctree` dan `doorOctree`, ditambah
  wireframe segitiga collider yang benar-benar masuk octree (cyan = statis, magenta = pintu tertutup).
- `window.__kos`: pegangan debug (renderer, scene, world, collision, probe, `setPose`) untuk alat uji headless.
- `tools/cdp.mjs` + `tools/perf.mjs`: driver Chrome DevTools Protocol tanpa npm (WebSocket bawaan Node 22).
- `index.html`: favicon kosong supaya tidak ada error 404 di console.

### Baseline (kode Step 1, sebelum perubahan apa pun)

1920×1080 @ DPR 1,25 (kanvas 2400×1350), kamera third person:

| Pose | fps (rAF) | render ms (med/p90) | draw call | segitiga | PointLight aktif | CPU ms/frame |
|---|---|---|---|---|---|---|
| koridor-spawn | 44,8 | 2,7 / 3,0 | 543 | 3.264.024 | 12 | pemain 0,28 · bola 0,70 · interaksi 0,26 · render 3,85 |
| kamar-02 | 45,9 | 2,7 / 2,9 | 499 | 3.214.042 | 12 | pemain 0,20 · bola 0,71 · interaksi 0,27 · render 3,61 |
| halaman-depan* | 48,0 | 2,7 / 3,0 | 543 | 3.264.024 | 12 | pemain 0,26 · bola 0,71 · interaksi 0,22 · render 3,63 |

\* Pose halaman depan **jatuh menembus tanah lalu respawn** di koridor: halaman tidak punya collider lantai di Step 1.

Pembanding: 1280×720 @ DPR 1 → 88–92 fps (draw call/segitiga sama). SwiftShader (render software, tanpa GPU) →
0,3–0,7 fps. Jadi angka "22–27 fps" di Step 1 tidak bisa direproduksi di GPU ini. Kalau di Chrome pengguna masih rendah,
cek `chrome://gpu`: Chrome di Linux kadang jatuh ke render software.

Console: 0 error (setelah favicon kosong ditambahkan; sebelumnya ada 1 error 404 `favicon.ico`).
