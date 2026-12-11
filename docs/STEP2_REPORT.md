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

## Fase B — Perbaiki collision — PASS

### Yang diubah

- **`js/world/colliders.js`** (baru): aturan sumber collider di satu tempat.
  - Collider kit arsitektur `col_room_*`, `col_bath_*`, `col_r01_*`, `col_ext_*` (batas peta kini ikut; Step 1 mengecualikannya).
  - Mesh visual tanpa collider dipakai langsung: lantai/plafon kamar, KM, koridor; dinding & ujung koridor; **`ext_ground`,
    `ext_gravel`** (halaman tidak lagi bolong); planter, pagar, gerbang, batang pohon; kotak meteran & unit AC luar.
  - **Collider perabot dibangun ulang dari Box3 mesh visual** dalam ruang lokal aset (`col_gen_<aset>`, child aset, ikut
    posisi/rotasi). `col_*` bawaan perabot tidak dipakai. Yang ukurannya > 1,5× bbox visual dicatat (`world.brokenColliders`,
    lihat `docs/BLENDER_ISSUES.md` #4: 8 dari 16 collider katalog rusak).
  - **`door_exit`**: kotak collider dari bbox daun pintu, child daun (ikut berputar), masuk `doorOctree` saat tertutup.
- **`js/world/collision.js`**: tiga octree. `staticOctree` arsitektur dibangun sekali, `furnitureOctree` dibangun ulang saat
  **R** (±5 ms, sebelumnya seluruh octree statis ±1,5 s), dan `doorOctree`.
- **`js/core/player.js`**: resolusi tumbukan **per segitiga** dengan `getCapsuleTriangles` + `triangleCapsuleIntersect`
  (API publik Octree). Kontak lantai (normal.y ≥ 0,15) dan dinding dibedakan per kontak, bukan dari normal gabungan, sehingga
  berdiri sambil menekan sudut tidak bergetar. Maksimal **3 iterasi per substep**, **5 substep** dengan delta frame dibatasi
  0,05 s, **ground-snap** ≤ 0,25 m (turun ramp tanpa melayang), respawn ke `spawn_player` bila kaki < **−5 m**. Arah gerak
  dari yaw (bukan posisi kamera) dan input diagonal dinormalisasi. Kapsul kini r 0,3 m × tinggi 1,7 m.
- **`js/physics/physics.js`**: pool 20 bola. Hanya bola yang dilempar yang disimulasikan (Step 1: 100 bola tiap substep,
  ±0,7 ms/frame). Lempar bola saat klik dilepas (pola games_fps) kini benar-benar ada, sesuai README.
- **`js/interact/interaction.js`**: raycast ke proxy ringan (kotak collider perabot, daun pintu, saklar) dengan dinding
  sebagai penghalang. Sinar mulai dari titik garis pandang yang terdekat ke kepala pemain, jadi **E berfungsi juga di third
  person** (Step 1: jangkauan 2 m dari kamera yang berada 6 m di belakang).
- **F4** kini bergiliran: collider dekat (≤ 8 m) → semua + OctreeHelper → mati.

### Bug yang ditemukan saat uji: pintu kamar bisa ditembus

Uji otomatis pertama: 4 pintu kamar (sisi koridor) bisa ditembus walau tertutup. Penyebabnya ada di three.js:
`Octree.calcBox()` hanya memberi margin 0,01 di sisi **min** kotak akar. Muka timur semua pintu kamar tepat berada di
bidang **max-x** kotak akar `doorOctree`, dan `Box3.intersectsTriangle` menolaknya karena galat pembulatan, jadi segitiga
itu hilang dari semua sub-oktan. Perbaikan di `collision.js` (tanpa mengubah file vendor): sisi max juga diberi margin
(`COLLISION.OCTREE_MAX_PAD = 0,0173`, angka ganjil supaya bidang belah tidak jatuh di koordinat bulat).

### Uji (`node tools/selftest.mjs`) — 30/30 lolos, console 0 error

| Kriteria | Uji | Hasil |
|---|---|---|
| Tidak tembus dinding saat lari menabrak sudut 20 s | 4 kamar + 4 KM + koridor, Shift+W ke sudut/dinding acak, 20 s simulasi tiap ruang | penetrasi maks 0,1 cm (batas 15 cm) |
| Tidak jatuh menembus lantai koridor | lari ujung ke ujung koridor | y minimum 0,000 m |
| Pintu tertutup menahan | 4 pintu kamar, 4 pintu KM, pintu keluar: dorong 3 s | semua tertahan |
| Pintu terbuka bisa dilewati | pintu yang sama dibuka | semua lewat |
| Halaman | berdiri di kerikil 2 s | y = 0, `onFloor` |
| Respawn | kaki di y = −10 | kembali ke `spawn_player` |

Rencana cadangan `three-mesh-bvh` **tidak dikerjakan** karena Octree sudah lolos semua kriteria.

### Performa sesudah Fase B (1920×1080 @ 1,25)

| Pose | fps | render ms | draw call | segitiga | PointLight | CPU ms/frame |
|---|---|---|---|---|---|---|
| koridor-spawn | 46,3 | 2,8 / 3,1 | 543 | 3.264.024 | 12 | pemain 0,46 · bola 0,01 · interaksi 0,11 · render 4,21 |
| kamar-02 | 48,5 | 2,4 / 2,8 | 480 | 2.961.476 | 12 | pemain 0,20 · bola 0,00 · interaksi 0,08 · render 4,10 |
| halaman-depan | 50,4 | 2,6 / 2,8 | 543 | 3.264.024 | 12 | pemain 0,35 · bola 0,00 · interaksi 0,09 · render 4,23 |

Bola −0,7 ms dan interaksi −0,15 ms per frame. Waktu render belum berubah (itu bagian Fase F). Octree: statis
89 mesh / 4.948 segitiga / 0,54 s (sekali), perabot 37 kotak / 444 segitiga / 5 ms, pintu 108 segitiga.
