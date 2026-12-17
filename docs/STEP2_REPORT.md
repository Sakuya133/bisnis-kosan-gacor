# STEP 2 — Laporan: Game Kos Lengkap

**Branch:** `feat/step2-game` · **Rencana:** `docs/STEP2_PLAN.md` · **Temuan data kit:** `docs/BLENDER_ISSUES.md`

> Laporan ini diisi per fase. Setiap angka performa diukur dengan `tools/perf.mjs` (Chrome headless + GPU asli,
> RTX 4060 Laptop lewat ANGLE/Vulkan) kecuali disebut lain.

## Ringkasan akhir (Fase J)

Semua fase A–J **PASS**; tidak ada fase yang gagal atau dilewati.

- Suite uji akhir: **118/118 lolos, console 0 error** (`node tools/selftest.mjs`, ±18 s).
- `export/` tidak diubah. Data kit yang bermasalah ditangani di `js/` dan dicatat di `docs/BLENDER_ISSUES.md`.
- Semua angka tuning ada di `js/config.js`.
- Pemakaian AI dicatat di `docs/AI_USAGE.md`.

### Status per fase

| Fase | Isi | Status | Uji (kumulatif) | Commit |
|---|---|---|---|---|
| A | Config terpusat, perfProbe (F3), tampilan collider (F4), alat ukur headless | PASS | — | `00475ad` |
| B | Collision: collider perabot dari Box3, halaman, `door_exit`, resolusi per segitiga, ground-snap | PASS | 30/30 | `05dd5a7` |
| C | Ruangan lebih lega: ARCH_SCALE 1,35, tekstur terkompensasi, FOV 75 | PASS | 40/40 | `b07a1ce` |
| D | Tata letak prosedural (simulated annealing) + overlay L | PASS | 48/48 | `91aa051` |
| E | Lantai 2 (kamar 05–08), tangga U, balkon berpagar, pool lampu | PASS | 81/81 | `a020a62` |
| F | Performa: bayangan sesuai permintaan, gabung mesh statis, culling zona, preset kualitas | PASS | 89/89 | `83d3826` |
| G | Kamera: spring arm bahu kanan, first person 1,6 m + head-bob, transisi V 0,3 s | PASS | 95/95 | `2a5439b` |
| H | Kustomisasi kamar: cat/wallpaper dinding dan seprai per kamar, localStorage | PASS | 105/105 | `4ebafca` |
| I | Menu: layar muat, menu utama/jeda, Denah 3D, pengaturan, kredit | PASS | 118/118 | `3db9544` |
| J | Laporan akhir, README (kontrol), perbaikan `tools/plan_shots.mjs` | PASS | 118/118 | commit Fase J |

### Performa: Step 1 → akhir

1920×1080 @ DPR 1,25 (kanvas 2400×1350), Chrome headless, RTX 4060 Laptop lewat ANGLE/Vulkan.

- fps headless dibatasi kompositor (±60 dengan antialias). Bandingkan terutama render ms (render + `gl.finish`, tanpa
  vsync), draw call, dan segitiga.
- Step 1 hanya **1 lantai / 4 kamar**. Versi akhir **2 lantai / 8 kamar** dengan perabot bertekstur, dan pose diskala
  ARCH_SCALE.

| Pose | Step 1: fps | render ms | draw call | segitiga | PointLight | **Akhir (Sedang)**: fps | render ms | draw call | segitiga | PointLight |
|---|---|---|---|---|---|---|---|---|---|---|
| koridor-spawn | 44,8 | 2,7 / 3,0 | 543 | 3.264.024 | 12 | **57,0** | **1,1 / 1,8** | **285** | **2.826.758** | 4 |
| kamar-02 | 45,9 | 2,7 / 2,9 | 499 | 3.214.042 | 12 | **60,7** | **0,7 / 0,9** | **138** | **634.110** | 4 |
| halaman-depan | 48,0* | 2,7 / 3,0 | 543 | 3.264.024 | 12 | **56,0** | **1,0 / 1,3** | **234** | **1.581.714** | 4 |

\* Di Step 1 pose halaman depan jatuh menembus tanah lalu respawn di koridor.

Isi gedung dua kali lipat, tetapi draw call turun 47–72 % dan render ms turun 2,5–3,9×. Penyebab utamanya Fase F
(bayangan sesuai permintaan, 557 → 89 mesh statis, culling perabot per zona, pool 4 lampu).

Akhir, semua preset (6 pose standar + menu dan denah):

| Pose | Rendah: fps | draw call | segitiga | Sedang: fps | draw call | segitiga | Tinggi: fps | draw call | segitiga |
|---|---|---|---|---|---|---|---|---|---|
| koridor-spawn | 129,1 | 233 | 1.545.150 | 57,0 | 285 | 2.826.758 | 54,0 | 285 | 2.826.758 |
| kamar-02 | 141,3 | 138 | 634.110 | 60,7 | 138 | 634.110 | 60,8 | 138 | 634.110 |
| halaman-depan | 137,1 | 202 | 951.854 | 56,0 | 234 | 1.581.714 | 54,8 | 263 | 2.504.054 |
| koridor-lt2 | 122,3 | 201 | 993.838 | 56,2 | 223 | 1.492.846 | 57,8 | 223 | 1.492.846 |
| kamar-06 | 120,5 | 139 | 52.602 | 56,6 | 139 | 52.602 | 59,3 | 139 | 52.602 |
| tangga-bordes | 120,3 | 199 | 389.352 | 55,1 | 294 | 2.864.984 | 56,1 | 294 | 2.864.984 |
| menu utama (orbit) | | | | 57,6 | 300 | 2.866.406 | | | |
| Denah 3D lantai 1 / 2 | | | | 53,2 / 54,8 | 406 / 405 | 4.990.146 / 4.990.102 | | | |

- PointLight aktif: Rendah 2, Sedang 4, Tinggi 6.
- Console 0 error di semua run. Waktu muat ±2,85 s (server lokal).
- **Target ≥ 50 fps di LOQ (RTX 4060 Laptop): tercapai** (Sedang 55–61 fps, dibatasi kompositor; render 0,7–1,1 ms).
  - **Koreksi (Step 3 L8):** fps di tabel ini terdongkrak, karena clock GPU masih naik akibat pengukuran pose
    sebelumnya. Diukur ulang dalam keadaan tunak (`tools/perf.mjs --cool`), kode Step 2 = 43,9–50,8 fps (Sedang:
    koridor-spawn, kamar-01, Denah lt 1). Rinciannya di `docs/STEP3_REPORT.md` → Fase L8.
- **Target ≥ 30 fps di preset Rendah: tercapai di GPU ini** (120–141 fps). Perangkat GPU lemah tidak tersedia; lihat
  "Masalah tersisa".

### Planner tata letak (Fase D)

`js/world/layoutPlanner.js` adalah PCG berbasis pencarian: simulated annealing / Metropolis–Hastings seperti Yu dkk. 2011
*Make it Home*, dengan suku biaya gaya Merrell dkk. 2011. Modulnya murni 2D, jadi bisa diuji dan di-benchmark di Node.

1. **Fitur kamar** dibaca dari mesh shell (tanpa koordinat hardcode): persegi lantai, zona ayunan pintu, ruang bebas
   depan pintu KM/keluar, zona jendela, gorden, saklar, titik masuk, dinding AC.
2. **Grammar** ber-seed (mulberry32) memilih tipe kamar (Twin, Single, Double, SinglePlus) dan perabot wajib/opsional.
   Ukuran perabot diambil dari Box3 aset.
3. **Pencarian**: 4000 iterasi, T0 = 10, T ← 0,999·T. Gerakan:
   - geser;
   - pindah ke dinding;
   - putar / ganti mode;
   - tukar perabot sekelas;
   - kelompok twin (dua ranjang + nakas + panel dipindah bersama).
4. **Biaya**:
   - hard ×1000: tabrakan, keluar lantai, masuk zona terlarang;
   - clearance ×50;
   - tempel dinding ×20;
   - relasi ×10;
   - aksesibilitas ×30: BFS grid 10 cm dari pintu, fraksi titik akses yang tak terjangkau;
   - keseimbangan ×5.

   BFS hanya dihitung bila suku murah masih bisa lolos ambang (*delayed acceptance*, ±35 % BFS terhemat).
5. **Validasi**: hard ≠ 0 atau ada titik akses tak terjangkau → ulang dengan seed+1 (maksimal 5×), lalu fallback ke preset
   slot kit.
   - Benchmark: 800/800 rencana sah, median ±20 ms per kamar, deterministik.
   - **R** mengacak ulang semua kamar. **L** menampilkan overlay denah beserta tabel suku biaya.

Tiga seed kamar 02, dirender ulang dengan build akhir. Kiri: tampak atas 3D, dipotong 2,6 m seperti Denah 3D. Kanan:
overlay L (hijau = area terjangkau dari pintu, garis putus-putus = pita clearance, merah = zona pintu). Totalnya sama
persis dengan Fase D, jadi planner tetap deterministik sepanjang Fase E–I.

| Seed | Tipe | Total biaya | |
|---|---|---|---|
| 21927 | Double | 0,79 | ![seed 21927](img/fase_j_seed_21927.jpg) |
| 14008 | Twin | 0,62 | ![seed 14008](img/fase_j_seed_14008.jpg) |
| 45684 | SinglePlus | 1,52 | ![seed 45684](img/fase_j_seed_45684.jpg) |

### Keputusan utama

- **B**:
  - Tetap memakai Octree three.js dengan resolusi tumbukan **per segitiga**. `three-mesh-bvh` tidak diperlukan karena
    semua kriteria sudah lolos.
  - Tiga octree (statis, perabot, pintu): R hanya membangun ulang octree perabot (±5 ms).
  - Collider perabot dibuat dari Box3 visual karena `col_*` katalog rusak.
- **C**: ARCH_SCALE 1,35 hanya di x/z (tinggi tetap). Repeat tekstur dikompensasi supaya ubin tidak melar. FOV 75.
- **D**: Simulated annealing dengan biaya eksplisit, bukan WFC atau grammar saja, karena butuh skor kualitas yang bisa
  diukur (overlay L) dan jaminan aksesibilitas (BFS).
- **E**: Lantai 2 menyalin kit lantai 1 (seed +100). Tangga U, pagar, dan pelat dibuat prosedural karena kit hanya satu
  lantai. Pool PointLight berjumlah tetap supaya saklar atau pindah ruang tidak mengompilasi ulang shader.
- **F**:
  - PCFSoft sesuai permintaan, bukan VSM tiap frame.
  - Gabung mesh statis per material.
  - Culling perabot per zona.
  - Preset Rendah/Sedang/Tinggi + resolusi dinamis.
  - Blob shadow untuk pemain.
- **G**: Raycast ruas dua sisi sendiri di octree. `Octree.rayIntersect` memakai backface culling dan sinar tak hingga.
  Spring arm memendek seketika dan memanjang pelan.
- **H**: Lapisan cat per kamar menghadap ke dalam, karena material dinding dipakai bersama dan bidang dinding dipakai dua
  kamar. Seprai memakai `material.clone()` per kamar (aturan tetap #3).
- **I**: Clipping plane global untuk Denah 3D, karena mesh sudah digabung. Varian shader disiapkan di layar muat. `?uji`
  untuk alat headless.

### Masalah tersisa

1. **Data dari tim**:
   - peran Gusde, Andra, dan Ami;
   - sumber dan lisensi aset `assets/*.glb` dan `Soldier.glb`;
   - judul referensi "Undersander 2013";
   - harga kamar (`js/data/rooms_info.js` masih contoh).

   Semua ditandai `[isi …]` di kredit, tidak dikarang.
2. **Belum diuji di GPU lemah.** Batas bawah ekstrem (SwiftShader, CPU murni, Rendah 1280×720) 8,7–19,8 fps. Biaya
   terbesar berikutnya adalah segitiga perabot bertekstur (kasur double 478 rb, sampai ±0,9 jt per kamar). Langkah
   lanjutan: LOD atau decimasi aset `assets/`.
3. **Angka fps berasal dari Chrome headless** (dibatasi kompositor). fps di jendela sungguhan, rasa mouse/pointer lock,
   kenyamanan kamera, dan estetika perlu dicoba manusia. Pointer lock hanya diverifikasi lewat input CDP.
4. Opsi Fase D "regenerasi hanya saat kamar tak terlihat" belum dibuat. R meregenerasi semua kamar sekaligus (±0,1 s).
5. Peta bayangan tidak ikut terpotong di Denah 3D (batasan three.js). Isi kamar diterangi hemisphere ×2,2 sebagai
   gantinya.
6. Antialias hanya bisa diganti dengan muat ulang (batasan WebGL); menu Pengaturan menampilkan catatannya.
7. Sisa kode lama: `js/utils/loader.js` masih menyimpan `visibilitySettings` (viewMode, cameraFar) dan loader demo yang
   tidak dipakai, dan aturan CSS `#info` tidak terpakai lagi. Calon dirapikan.
8. Alat uji: Chrome headless (ANGLE/Vulkan) kehilangan dan memulihkan konteks WebGL ±1 s setelah start (Fase I). Alat
   ukur harus menunggu, seperti yang sudah dilakukan `perf.mjs`.

### Temuan untuk tim Blender (`docs/BLENDER_ISSUES.md`)

| # | Temuan | Penanganan di `js/` | Rekomendasi export |
|---|---|---|---|
| 1 | Koridor dan lantai tanpa collider | Collider dari mesh lantai/dinding berdasarkan nama, termasuk `ext_ground` | Tambah `col_corr_*` dan collider lantai/tanah |
| 2 | `door_exit` tanpa collider | Kotak dari bbox daun, ikut berputar | Tambah `col_door_exit` |
| 3 | Visual aset katalog "terparkir" jauh di sumbu X | Origin dinormalisasi dari Box3 | Mesh di origin induk |
| 4 | Collider katalog rusak (20–35 m; `col_headboard_panel` masih 9,3× bbox) | Collider dari Box3 visual; yang rusak diabaikan dan dicatat | Regenerasi `col_<aset>` |
| 5 | `export/catalog/{bed_single,chair,desk}.glb` tertimpa model bertekstur | Model bertekstur dibaca dari `assets/` | Kembalikan kit asli |
| 6 | Atap KM sebidang dengan dinding kamar (z-fighting) | Atap dipendekkan 1 cm | Ujung atap di luar dinding |
| 7 | Kit hanya satu lantai | Tangga, pagar, dan pelat prosedural | Modul `stairs_u.glb`, `corridor_upper.glb` |
| 8 | Dinding tanpa tebal, dipakai bersama dua ruang | `WALL_GAP`, sabuk pengisi, lapisan cat per kamar | Dinding bertebal, satu mesh per ruang |
| 9 | ±557 mesh statis kecil | Digabung per material saat runtime (→ 89) | Join per material saat export |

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

## Fase C — Ruangan lebih lega — PASS

### Yang diubah

- `CONFIG.ARCH.SCALE = 1.35`. Grup arsitektur (shell kamar, `r01_extras`, koridor, eksterior) diberi `scale (S, 1, S)`,
  dan offset kamar menjadi z = −4·k·S. Hasilnya setara dengan skala terhadap titik asal dunia; tinggi tidak berubah.
  Daun pintu berputar di sumbu Y, dan skala XZ yang seragam komutatif dengan rotasi Y, jadi pintu tidak terdistorsi saat
  membuka.
- **Perabot tidak diskala.** Posisi slot menjadi (x·S, y, z·S). Koreksi pivot per model dari tim di Step 1 tidak diskala,
  karena itu koreksi model, bukan jarak ruangan. Perabot tetap menempel di dinding yang sama.
- Benda yang ikut pindah tapi tidak boleh melebar (pohon, tanaman, pelat nomor pintu) diberi skala balik (1/S, 1, 1/S).
- **Kompensasi repeat tekstur.** UV kit berskala dunia (lantai 3×4 m ↔ UV 3×4). Lantai/plafon memakai repeat (S, S),
  dinding (S, 1), lewat `archVariant()` di `js/world/textures.js` (clone tekstur, gambar sumber dipakai bersama). Supaya
  kompensasinya terlihat dan teruji, lantai kini bertekstur prosedural (`CanvasTexture`, tanpa unduhan): keramik 50 cm
  (kamar), papan kayu 20 cm (koridor), granit (KM), dan plester halus di semua dinding.
- **Kamera.** FOV 75 dan near 0,05 dari `CONFIG.CAMERA`; rentang FOV 60–90 untuk menu Pengaturan di Fase I.
  `lighting.js` kini membaca `CONFIG.LIGHTING`; frustum bayangan matahari ikut diskala.
- **Saklar lampu** diturunkan dari bbox daun pintu: dinding dalam, sisi gagang, 12 cm dari tepi daun, tinggi 1,2 m. Di
  Step 1 saklar ada di (1,47; 1,1; 1,3), tepat di dalam bukaan pintu.
- **Z-fighting atap KM** dengan dinding barat kamar diperbaiki (lihat `BLENDER_ISSUES.md` #6).
- `tools/perf.mjs`: pose ditulis dalam koordinat kit lalu dikali `__kos.archScale`, jadi "kamar-02" tetap di tengah
  kamar 02 sebelum dan sesudah skala.

### Uji (`node tools/selftest.mjs`) — 40/40 lolos, console 0 error

Grup baru `arch`, 10 uji, semuanya lolos:

| Uji | Hasil |
|---|---|
| Ukuran kamar | 4,050 × 5,400 m (target ≈ 4,05 × 5,4) |
| Lebar koridor | 1,350 m, panjang 22,95 m (target ≈ 1,35) |
| Lebar pintu kamar | 1,148 m, tinggi 2,10 m (target ≈ 1,15) |
| Kamar bersambung, koridor menempel dinding timur | celah 0,0 cm |
| Collider 9 pintu menempel di daunnya | selisih maks < 3 cm (sumbu tipis: pusat) |
| 45 collider dinding kit menempel di mesh visualnya | selisih maks 0,0 cm |
| 12 lampu (`light_*`) di dalam ruangnya | semua di dalam |
| `spawn_player` di koridor, semua empty `slot_*` di kamar/KM | spawn (2,70; 0; 3,24) |
| Saklar di dinding sisi gagang dan bisa ditarget E | 4/4 |
| Pintu kamar bisa ditarget E dari koridor | 4/4 |

Grup `collision` (30 uji Fase B) tetap lolos semua di dunia yang sudah diskala. Pemeriksaan visual F4 (wireframe collider
di kamar dan koridor) juga cocok dengan dinding, pintu, dan perabot.

Catatan: "first person" Step 1 sebenarnya kamera 1 m di atas kepala yang menatap ke bawah (offset (0, 1, 0,2) diputar
pitch). Untuk pemeriksaan visual Fase C kamera ditempatkan langsung. Kamera ditulis ulang di Fase G.

### Performa sesudah Fase C (1920×1080 @ 1,25, pose ikut diskala)

| Pose | fps | render ms | draw call | segitiga | PointLight | CPU ms/frame |
|---|---|---|---|---|---|---|
| koridor-spawn | 43,6 | 2,8 / 2,9 | 543 | 3.264.024 | 12 | pemain 0,30 · bola 0,01 · interaksi 0,08 · render 4,37 |
| kamar-02 | 48,7 | 2,4 / 2,6 | 447 | 2.909.196 | 12 | pemain 0,25 · bola 0,00 · interaksi 0,09 · render 3,76 |
| halaman-depan | 50,9 | 2,8 / 3,1 | 543 | 3.264.024 | 12 | pemain 0,27 · bola 0,01 · interaksi 0,09 · render 4,08 |

Tidak ada perubahan berarti. Selisih fps koridor (46,3 → 43,6) masih dalam variasi antar-run headless (Fase A: 43,8–49,0
untuk pose yang sama); draw call dan waktu render sama. Tekstur prosedural menambah 4 tekstur (±1 MB VRAM). Octree statis
naik dari 4.948 ke 7.084 segitiga karena dinding yang lebih lebar dipecah lebih banyak (pembangunan 0,7 s, sekali saat
muat).

## Fase D — Tata letak prosedural (layoutPlanner) — PASS

### Metode

`js/world/layoutPlanner.js` adalah PCG berbasis pencarian (simulated annealing / Metropolis–Hastings) seperti Yu dkk. 2011
*Make it Home*, dengan suku biaya gaya Merrell dkk. 2011. Modulnya murni 2D tanpa three.js, jadi bisa diuji dan diukur di
Node (`tools/planner_bench.mjs`).

1. **Input per kamar** (`js/world/roomFeatures.js`), semuanya dibaca dari mesh/empty shell, tidak ada koordinat yang
   di-hardcode:
   - Persegi lantai (`room_floor`), dikurangi `WALL_GAP` 1,5 cm per sisi.
   - Zona ayunan pintu kamar: gabungan bbox daun tertutup dan terbuka.
   - Ruang bebas 0,7 m di depan pintu KM dan pintu keluar.
   - Pita bukaan pintu dan boven.
   - Zona jendela: benda > 1,2 m tidak boleh di depannya.
   - Gorden dan saklar.
   - Titik masuk BFS di dalam pintu kamar.
   - Dinding AC, yaitu dinding terdekat ke unit `ac_out_*` di koridor.
2. **Grammar isi**: mulberry32 dengan seed kamar. Tipe acak berbobot {Twin, Single, Double, SinglePlus} → perabot wajib
   + opsional dengan peluang (`CONFIG.LAYOUT.GRAMMAR`). Ukuran tiap perabot diambil dari Box3 asetnya
   (`js/world/assetCatalog.js`, dari posisi verteks dasar karena bbox three.js ikut menghitung morph target).
3. **State per perabot**: (x, z, rot ∈ {0, 90, 180, 270}, dinding | null). Perabot dinding disimpan sebagai
   (dinding, t, mode back/sideL/sideR); kursi bebas.
4. **Biaya** (bobot di config, semua suku dicatat dan tampil di overlay L):

   | Suku | Bobot | Isi |
   |---|---|---|
   | hard | 1000 | Tumpang tindih footprint (dengan cek tinggi), keluar lantai, masuk zona terlarang |
   | clearance | 50 | Sisi ranjang 0,6 m, depan lemari 0,7 m, depan meja 0,7 m |
   | wall | 20 | Mode samping dan jarak AC dari unit luar |
   | relation | 10 | Nakas di samping kepala ranjang; kursi menghadap meja ≤ 0,4 m; panel di belakang ranjang twin; twin sejajar |
   | access | 30 | Grid 10 cm, rintangan digelembungkan 0,3 m, BFS dari pintu kamar: fraksi titik akses yang tak terjangkau |
   | balance | 5 | Jarak titik berat footprint ke pusat kamar |

5. **SA**: 4000 iterasi, T0 = 10, T ← 0,999·T. Gerakan:
   - Geser (σ 0,2 m).
   - Pindah dinding: nakas ke samping ranjang, kursi ke depan meja.
   - Putar 90° / ganti mode.
   - Tukar perabot sekelas.
   - **Kelompok twin**: dua ranjang, nakas, dan panel dipindah bersama.

   State terbaik disimpan. BFS hanya dihitung bila suku murah masih bisa lolos ambang Metropolis (*delayed acceptance*);
   keputusannya tetap eksak, dan ±35 % BFS terhemat.
6. **Validasi**: hard ≠ 0 → ulang dengan seed+1, maksimal 5×, lalu fallback ke preset slot kit. Tambahan di luar spec:
   rencana sah yang masih punya titik akses tak terjangkau juga diulang.

`LAYOUT.MODE` = `'procedural'` (bawaan) atau `'preset'`. **R** mengacak ulang semua kamar (seed + bump·7919) dan
membangun ulang octree perabot. **L** menampilkan overlay denah: footprint + panah depan, zona, pita clearance, peta BFS,
titik akses, dan tabel suku, total, iterasi, diterima, BFS, ms, seed, percobaan.

### Uji

| Uji (`tools/selftest.mjs`, grup `layout`) | Hasil |
|---|---|
| 4 kamar prosedural, hard = 0 & akses penuh | PASS |
| Planner < 30 ms per kamar (median 32 rencana, di halaman) | 20,5 ms (p90 22,1) |
| Seed sama → tata letak sama | PASS |
| 3D mengikuti rencana (pusat & ukuran collider ≤ 3 cm) | PASS |
| Collider perabot di dalam kamar & tidak di zona pintu | PASS |
| R: acak ulang + collider perabot dibangun ulang | 4/4 kamar, ±85–140 ms total, octree perabot ±4 ms |
| `LAYOUT_MODE 'preset'` lalu kembali ke prosedural | PASS |
| Overlay L tergambar | PASS |

Total suite: **48/48** (arch 10, collision 30, layout 8), error console 0.

`node tools/planner_bench.mjs --seeds 200` (fitur kamar asli dari `tools/fixtures/planner.json`): 800/800 rencana sah,
rata-rata 1,03–1,08 percobaan, median 19,4–20,4 ms, p95 22,8–42,2 ms (kamar 01 lebih sering retry karena punya pintu
keluar dan dua jendela), akses penuh semua, deterministik. Sapuan T0 5–40: T0 = 10 memberi biaya akhir rata-rata terendah.
Gerakan kelompok twin menurunkan biaya rata-rata kamar 02 dari 4,06 ke 1,56, dan rencana twin dengan ranjang di dinding
berbeda dari 18/60 ke 1/61.

### Tiga seed (kamar 02, tampak atas 3D + overlay L)

Ketiganya tercapai dengan tombol R dari awal (bump 2, 1, 5).

| Seed | Tipe | Total | |
|---|---|---|---|
| 21927 | Double | 0,79 | ![seed 21927](img/fase_d_seed_21927.png) |
| 14008 | Twin | 0,62 | ![seed 14008](img/fase_d_seed_14008.png) |
| 45684 | SinglePlus | 1,52 | ![seed 45684](img/fase_d_seed_45684.png) |

Gambar dibuat dengan `node tools/plan_shots.mjs docs/img '[{"room":"02","seed":21927,"name":"…"}]'`.

### Keputusan & temuan

- **Dinding kit tanpa tebal.** `room_wall_*` adalah bidang tepat di tepi lantai, dan dinding utara satu kamar sekaligus
  dinding selatan kamar berikutnya. Panel kepala kamar 01 yang menempel persis di bidang itu z-fighting dan terlihat dari
  kamar 02. Solusinya `WALL_GAP` 1,5 cm. Slot preset kit (±1,5 × 1,35 = ±2,025, tepat di bidang) ikut tergeser lewat
  evaluasi preset.
- **Preset kit melanggar aturan jendela.** Lemari tinggi berdiri di depan jendela barat, jadi hard 0,21–0,34. Preset tetap
  dipakai sebagai fallback (tidak pernah terpakai di 800 rencana uji) dan tetap tampil benar.
- Angka koreksi per model dari Step 1 (offset, skala 0,8, `VARIATION`) diganti normalisasi Box3 di `assetCatalog.js`.
- `bak_putih` memakai `baskom.glb` (cangkang tipis, materialnya doubleSided), jadi butuh material keramik DoubleSide
  tersendiri agar bagian dalamnya tidak hilang.
- Opsional "regenerasi hanya saat kamar tak terlihat" **belum** dibuat: R meregenerasi semua kamar sekaligus (±0,1 s).
- Waktu planner pertama kali muat (JIT dingin) 22–55 ms per kamar; setelah hangat ±20 ms.

### Performa sesudah Fase D

| Pose | fps | render ms | draw call | segitiga | PointLight |
|---|---|---|---|---|---|
| koridor-spawn | 46,6 | 2,8 / 3,1 | 552 | 3.335.200 | 12 |
| kamar-02 | 47,8 | 2,4 / 2,7 | 457 | 2.541.688 | 12 |
| halaman-depan | 49,3 | 2,7 / 2,9 | 552 | 3.335.200 | 12 |

Selisih dari Fase C berasal dari isi perabot yang kini acak per tipe kamar (mis. kasur double 478 rb segitiga). Octree
perabot: 38 kotak / 456 segitiga.

## Fase E — 2 lantai + tangga U — PASS

### Yang dibuat

- **Kamar 05–08** (`js/world/floors.js` → `upperFloorDefs`): shell kamar yang sama di y = `FLOORS.HEIGHT` 4,1 m,
  seed = seed kamar di bawahnya + `FLOORS.SEED_OFFSET` 100. Hasilnya 05 Twin, 06 Single, 07 Twin, 08 Single (lantai 1:
  01 Twin, 02 SinglePlus, 03 Single, 04 SinglePlus), tanpa fallback. `r01_extras`, `spawn_player`, dan pintu keluar tidak
  diduplikasi (`has_exit: false`).
- **Koridor lantai 2** = clone `corridor.glb` di y = 4,1. Dinding luarnya (`corr_wall_W`) dibuang dan diganti pagar balkon
  1,0 m (tiang tiap ≤ 1,2 m, pegangan atas/tengah/bawah, satu mesh gabungan) dengan collider 1,5 m.
- **Pengisi celah eksterior** (satu mesh gabungan `floor2_fill`):
  - pelat di bawah koridor lantai 2;
  - blok di atas tiap KM lantai 1;
  - sabuk 3 sisi di garis lantai;
  - dinding selatan kamar 05 (di lantai 1 dinding ini datang dari `r01_extras`).
  
  Atap kamar dan atap KM naik 4,1 m.
- **Tangga U** (`js/world/stairs.js`) di ujung utara koridor:

  | Elemen | Ukuran |
  |---|---|
  | Flight | 2 × 11 anak tangga |
  | Riser / tread | 0,186 m / 0,27 m (kemiringan 34,6°) |
  | Lebar | 1,1 m |
  | Bordes | 1,2 m di y = 2,05 |

  - Flight 1 naik ke utara di lajur A (x 2,03–3,13). Flight 2 kembali ke selatan di lajur B (x 3,33–4,43) sampai hall
    lantai 2.
  - Satu mesh gabungan per flight.
  - Menara tangga punya dinding sampai atap dan atap sendiri.
  - Collider:
    - bidang miring tak terlihat per flight (normal.y 0,82; batas lantai `FLOOR_NORMAL_MIN_Y` 0,15);
    - kotak bordes;
    - pelat hall 2;
    - dinding inti antar-lajur;
    - penutup kolong flight 2 di lantai 1;
    - pagar hall 2 di atas lubang flight 1.
  - Lampu: `light_stairs_hall_1`, `light_stairs_landing`, `light_stairs_hall_2`.
- **Batas halaman utara** dipindah ke belakang menara. `col_ext_boundary_N` dari kit dimatikan (`userData.noCollide`)
  dan diganti `col_proc_boundary_N/E/W`.
- **Pool lampu (ditarik maju dari Fase F)**:
  - `MAX_POINT_LIGHTS` 4 PointLight tetap untuk 27 lampu logis.
  - Lampu dipasang ulang tiap 0,25 s ke lampu menyala terdekat dari kamera, dengan penalti 50 m untuk lampu di lantai
    lain.
  - Saklar memicu penyegaran langsung.
  - Jumlah lampu tetap konstan, jadi shader tidak pernah dikompilasi ulang.

  Tanpa pool, lantai 2 berarti ±27 PointLight, dan biaya per-fragmen serta kompilasi shader ikut berlipat.
- Geometri prosedural memakai `js/world/procGeom.js` (kotak dengan UV skala dunia, balok miring, pagar, collider). Semua
  angka ada di `CONFIG.FLOORS`, `CONFIG.STAIRS`, dan `CONFIG.RAILING`.

![Eksterior 2 lantai](img/fase_e_eksterior.jpg)
![Tangga dari koridor lantai 1](img/fase_e_tangga_lt1.jpg)
![Dari bordes ke flight 2](img/fase_e_bordes.jpg)
![Hall lantai 2 ke lubang tangga](img/fase_e_hall_lt2.jpg)
![Koridor lantai 2 (balkon)](img/fase_e_koridor_lt2.jpg)

### Bug yang ditemukan saat uji

1. **Halaman hang saat dimuat.**
   - Gejala: stack dari `Debugger.pause` (CDP) menunjukkan rekursi `Octree.split` tanpa akhir.
   - Penyebab: kotak batas halaman baru dihitung dengan `visualBoxIn`, yang sengaja melewati mesh `col_*`. Hasilnya
     kotak kosong (±Infinity), lalu segitiga NaN masuk octree dan memotong semua oktan.
   - Perbaikan: pakai `Box3.setFromObject` untuk mesh collider. Sebagai pengaman, `octreeFromMeshes` kini melewati
     segitiga tak hingga dan mencatatnya di `console.warn`.
2. **Tenggelam 17 cm di flight 2.** Bidang miring flight 2 menghadap ke bawah. `rayIntersect` dan uji kapsul octree
   hanya satu sisi, jadi pemain berjalan menembus bidang. `colliderQuad` kini selalu mengarahkan normal ke atas.
3. **Terlempar keluar pagar balkon** saat berlari miring menabrak pagar.
   - Gejala: dalam satu substep kaki naik tepat 1,1 m (panjang segmen kapsul), lalu jatuh ke halaman.
   - Rantai penyebab:
     - Ground-snap menurunkan kapsul 0,25 m.
     - Lantai koridor sudah dipecah menjadi segitiga 0,17 × 2,9 m oleh `addTriangleSubdivided`. Tepi internal segitiga
       tetangga lalu terdeteksi sebagai kontak dengan normal menyamping (0,93; 0,37), yang mendorong kapsul masuk ke
       collider pagar.
     - Di dalam pagar, tepi-tepi horizontal muka pagar (juga terpecah) mendorong kapsul ke atas satu per satu sampai
       melewati puncaknya.
   - Perbaikan di `player.js`: `resolveAgainst` kini dua lintasan. Kontak **muka** (normal = normal segitiga) diselesaikan
     dulu, lalu kontak tepi/sudut diuji ulang dari posisi baru. Ini masalah umum "internal edge" pada collision
     segitiga.
4. **Uji stres koridor gagal palsu** pada koridor y = 4,1. Jalan acak masuk ke hall lantai 2, turun tangga dengan sah,
   lalu kembali ke rentang z koridor di lantai 1. Pemeriksaan "jatuh menembus lantai" kini hanya berlaku di dalam kotak
   XZ lantai, dan hanya saat kaki berada ≤ 1,5 m di bawahnya.

### Uji (`node tools/selftest.mjs`) — 81/81 lolos, console 0 error

Grup baru `floors` (7 uji):

| Uji | Hasil |
|---|---|
| Kamar 05–08 di y 4,1, seed +100, tanpa `r01_extras`/spawn ganda | 05←01 3845, 06←02 6189, 07←03 1291, 08←04 3273 |
| Naik tangga U lt 1 → lt 2 (jalan; berhenti bila macet > 2 s atau tenggelam > 15 cm di bawah bidang tangga) | sampai y 4,100, tenggelam maks 0,0 cm |
| Turun tangga sambil berlari lt 2 → lt 1 | sampai y 0,000, tenggelam maks 0,0 cm |
| Kamar 05–08 dimasuki dari koridor lt 2 (pintu dibuka) | 4/4 |
| Pagar: lari + "lompat" 25 s ke luar pagar timur/selatan, 4 s di hall 2 ke lubang tangga | y minimum 4,100 |
| Kolong flight 2 di lantai 1 tertutup | berhenti di z −20,39 (muka flight −20,70) |
| Ruang kepala ≥ 2,1 m (raycast ke atas di 3 titik per lajur tiap 10 cm, plus bordes) | minimum 3,90 m (hall 1 di bawah pelat hall 2) |

Uji `arch` disesuaikan untuk 2 lantai:
- kontinuitas kamar per lantai;
- lampu tangga harus di dalam kotak menara tangga;
- pintu kamar ditarget dari koridor lantainya sendiri.

Semua uji Fase B–D tetap lolos setelah perubahan resolusi kontak.

### Performa sesudah Fase E (1920×1080 @ 1,25)

| Pose | fps | render ms (med/p90) | draw call | segitiga | PointLight |
|---|---|---|---|---|---|
| koridor-spawn | 46,4 | 5,2 / 5,5 | 1066 | 5.001.088 | 4 |
| kamar-02 | 50,1 | 4,3 / 4,9 | 828 | 3.544.310 | 4 |
| halaman-depan | 47,3 | 5,6 / 6,3 | 1068 | 5.001.520 | 4 |

- Draw call dan segitiga kira-kira dua kali Fase D (552 / 3,34 jt di koridor), karena belum ada culling per zona atau
  penggabungan mesh. Itu pekerjaan Fase F.
- Fps headless tetap ±46–50. Pool lampu menurunkan PointLight aktif dari 12 ke 4, sehingga biaya fragmen tidak ikut
  berlipat.
- Octree statis: 182 mesh / 11.092 segitiga, dibangun 1,2 s.

### Keputusan

- Lantai 2 dirakit di kode, karena kit hanya punya satu lantai (dicatat di `BLENDER_ISSUES.md` #7).
- Bidang miring sebagai collider tangga, bukan kotak per anak tangga. Pemain naik/turun mulus tanpa logika step-up, dan
  visual anak tangga tetap utuh.
- Koridor lantai 2 dibuat terbuka (balkon) seperti kos 2 lantai pada umumnya. Dinding luar diganti pagar, dan
  collider-nya 0,5 m lebih tinggi dari visual supaya tidak bisa dilompati.

## Fase F — Performa — PASS

### Yang dibuat

- **Bayangan matahari sesuai permintaan** (`js/render/shadows.js`):
  - `renderer.shadowMap.autoUpdate = false`. Peta bayangan dirender ulang hanya saat pintu bergerak, kamar diacak ulang
    (R/replan), preset berganti, atau (preset Tinggi) zona berganti.
  - Tipe bayangan diganti **VSM → PCFSoft**. VSM ikut menggambar semua mesh *penerima* bayangan (termasuk perabot
    ±5 jt segitiga) ke peta bayangan; PCF hanya menggambar caster.
  - Peta 1024 (Sedang). Perabot tidak meng-cast bayangan matahari kecuali di preset Tinggi: kamar beratap, jadi
    matahari hanya masuk lewat jendela selatan kamar 01.
- **Pemain tanpa bayangan dinamis**: Soldier `castShadow = false`, diganti blob shadow.
  - Cakram lembut berupa `DataTexture` di bawah kaki.
  - Saat melayang, posisinya dicari dengan raycast ke octree dan memudar sesuai ketinggian.
- **Pool lampu** `MAX_POINT_LIGHTS` (sudah di Fase E). Ukurannya kini mengikuti preset: Rendah 2, Sedang 4, Tinggi 6.
- **Penggabungan mesh statis per material** (`js/render/mergeStatic.js`), dijalankan setelah collider dibangun:
  - Cakupan: per kamar, per koridor, eksterior, tangga, dan dudukan lampu. Isi daun pintu digabung di dalam node pintunya
    sendiri, jadi tetap ikut berputar.
  - Tidak digabung: perabot (diacak ulang dengan R dan bisa diinteraksi), saklar, bohlam (emisif diubah saklar).
  - Hasil: 557 → 89 mesh.
  - Mesh asli tetap ada tetapi tidak digambar:
    - daun: `visible = false`;
    - mesh yang punya anak (mis. pelat nomor): material tak terlihat.

    Pencarian nama, bbox, raycast penghalang interaksi, dan pembangunan ulang collider tetap memakai mesh asli. Geometri
    yang digabung adalah *clone*; geometri cache kitLoader tidak disentuh (aturan #3).
  - Kaca transparan ikut digabung: satu material dengan warna dan opacity yang sama, jadi urutan campur tidak terlihat.
- **Culling per zona** (`js/render/zones.js`). Perabot adalah ±99 % segitiga scene, jadi yang di-cull adalah perabot.
  Shell kamar ringan dan sekaligus fasad gedung, jadi tidak di-cull. Zona dihitung dari kamera **dan** kepala pemain:

  | Posisi | Perabot yang dirender |
  |---|---|
  | Di kamar k | kamar k saja |
  | Koridor/tangga lantai f | kamar lantai f (Rendah: hanya dalam 8 m) |
  | Di luar gedung | kamar lantai yang sama dalam radius preset |

- **Lambert untuk permukaan polos**: dinding, plafon, tanah, kerikil, atap, kain, tirai, tanaman. Kecerahan rata-rata
  satu pandangan kamar Lambert vs Standard: 139,8 vs 140,7 (selisih < 1 %).
- **Pixel ratio & resolusi dinamis** (`js/render/quality.js`):
  - Pixel ratio = `min(dpr, cap preset)` × skala. Skala turun 0,1 bila fps < 40 selama 3 s (min 0,75; Rendah 0,6) dan
    naik lagi bila fps > 58 selama 3 s.
  - `perf.mjs` mematikan resolusi dinamis selama pengukuran supaya angka sebanding.
- **Preset kualitas** (Rendah/Sedang/Tinggi, disimpan di `localStorage` lewat `js/core/settings.js`; pilihan di panel
  lil-gui "Kualitas", menu Pengaturan menyusul di Fase I). Antialias hanya bisa diatur saat renderer dibuat, jadi
  berlaku setelah muat ulang.

  | Preset | Pixel ratio | Bayangan | PointLight | Perabot cast | Radius perabot (luar / koridor) | Antialias |
  |---|---|---|---|---|---|---|
  | Rendah | min(dpr, 0,8) | mati | 2 | — | 8 m / 8 m | tidak |
  | Sedang (bawaan) | min(dpr, 1,25) | PCFSoft 1024 | 4 | tidak | 12 m / semua | ya |
  | Tinggi | min(dpr, 1,5) | PCFSoft 2048 | 6 | ya | 16 m / semua | ya |

### Sebelum / sesudah (1920×1080 @ 1,25; Chrome headless, ANGLE/Vulkan, NVIDIA GeForce RTX 4060 Laptop)

| Pose | Fase E: fps | render ms | draw call | segitiga | → Fase F Sedang: fps | render ms | draw call | segitiga |
|---|---|---|---|---|---|---|---|---|
| koridor-spawn | 46,4 | 5,2 / 5,5 | 1066 | 5.001.088 | **56,9** | **1,2 / 1,5** | **301** | **2.877.430** |
| kamar-02 | 50,1 | 4,3 / 4,9 | 828 | 3.544.310 | **57,3** | **0,9 / 1,2** | **199** | **800.228** |
| halaman-depan | 47,3 | 5,6 / 6,3 | 1068 | 5.001.520 | **59,6** | **1,0 / 1,4** | **250** | **1.596.174** |

- `renderer.info` di three.js r163 di-reset **setelah** pass bayangan, jadi kolom draw call/segitiga hanya menghitung
  pass utama.
  - Di Fase E, pass bayangan VSM masih berjalan tiap frame dan menggambar ulang semua caster dan penerima. Biaya itu
    terlihat di kolom render ms (render + `gl.finish`, tanpa batas vsync), yang turun ±4,5×.
  - fps rAF headless dibatasi kompositor (±60 dengan antialias).

Lantai 2 dan tangga (Sedang):

| Pose | fps | render ms | draw call | segitiga | zona (kamar berperabot) |
|---|---|---|---|---|---|
| koridor-lt2 | 56,2 | 1,2 / 1,6 | 264 | 2.087.924 | koridor lt 2 (4) |
| kamar-06 | 55,8 | 0,9 / 1,3 | 185 | 367.716 | kamar 06 (+05, kamera menembus dinding) |
| tangga-bordes | 58,3 | 1,2 / 1,7 | 324 | 3.376.790 | tangga lt 1 + luar lt 2 (5) |

Preset lain:

| Pose | Rendah: fps | render ms | segitiga | Tinggi: fps | render ms | segitiga |
|---|---|---|---|---|---|---|
| koridor-spawn | 125,9 | 1,0 / 1,2 | 1.595.822 | 55,9 | 1,2 / 1,6 | 2.877.430 |
| kamar-02 | 140,0 | 0,8 / 0,8 | 800.228 | 60,4 | 0,9 / 1,1 | 800.228 |
| halaman-depan | 124,1 | 0,9 / 1,3 | 966.314 | 57,3 | 1,2 / 1,6 | 2.518.514 |

**Target:**

| Target | Hasil | Status |
|---|---|---|
| ≥ 50 fps di LOQ (RTX 4060 Laptop) | Sedang 55,8–59,6 fps (dibatasi kompositor headless), render 0,9–1,2 ms | **tercapai** |
| ≥ 30 fps di preset Rendah | 124–140 fps di GPU yang sama | **tercapai** |

- Perangkat GPU lemah tidak tersedia untuk diuji.
- Sebagai batas bawah ekstrem, Rendah dengan render **CPU murni** (SwiftShader, tanpa GPU, 1280×720) mencapai
  8,7–19,8 fps. Angka ini bukan representasi iGPU, tetapi menunjukkan bahwa segitiga perabot bertekstur (sampai
  0,9 jt per kamar) adalah biaya utama berikutnya. Opsi lanjutan: LOD/decimasi aset di `assets/`.
- Kamera third-person masih bisa menembus dinding ke kamar sebelah (zona kamera + kepala jadi 2 kamar). Ini diperbaiki
  di Fase G.

### Uji (`node tools/selftest.mjs`) — 89/89 lolos, console 0 error

Grup baru `perf` (8 uji):

| Uji | Hasil |
|---|---|
| Penggabungan: segitiga gabungan = jumlah sumber, mesh gabungan tidak masuk collider | 557 → 89, selisih 0, collider 0 |
| Isi pintu digabung hanya di dalam node pintunya; saklar dan perabot tidak digabung | 131 bagian pintu, salah tempat 0 |
| Bayangan: `autoUpdate` mati; diam 1 s → 0 permintaan; pintu bergerak 6 frame → 6 | lolos |
| Soldier tanpa caster; blob tepat di bawah kaki | (2,70; 0,01; −3,00) |
| Zona: kamar 02 → 02; koridor lt 1 → 01–04; lt 2 → 05–08; hall tangga lt 2 → 05–08; halaman depan → memuat 01, tanpa lt 2; zona nonaktif → semua tampil | lolos |
| Preset: Rendah (2 lampu, tanpa bayangan, pr 0,8), Tinggi (6 lampu, peta 2048, perabot cast) | lolos |
| Resolusi dinamis: 3,6 s di 30 fps → 0,9; tetap rendah → 0,75; 70 fps → 1,0 | lolos |
| Lambert untuk dinding, plafon, tanah | lolos |

Uji collision, tangga, dan pintu Fase B–E tetap lolos setelah penggabungan.

### Temuan

- **Blob shadow pertama kosong.** Tekstur `CanvasTexture` yang dibuat saat modul dimuat sudah kosong ketika diunggah
  (isi kanvas 2D hilang sebelum render pertama; kanvas baru dengan kode yang sama berisi). Solusinya gradien dihitung
  langsung sebagai `DataTexture`.
- Kit memecah banyak objek menjadi mesh kecil: 12 panel kaca per jendela, 5 kisi per pintu KM. Inilah sumber utama draw
  call (dicatat di `BLENDER_ISSUES.md` #9).

## Fase G — Kamera — PASS

### Yang dibuat

- **`js/core/cameraRig.js`** (baru) menghitung kamera **sekali per frame setelah substep fisika** dan sebelum raycast
  interaksi. Sebelumnya kamera dihitung di dalam `updatePlayer` per substep.
- **Third person — spring arm** (pola SpringArm3D Godot):
  - Pivot di bahu: kaki + 1,5 m, digeser 0,35 m ke kanan.
  - Geseran bahu dicek dulu dengan sapuan dari sumbu badan. Di koridor 1,35 m bahu tidak pernah masuk dinding.
  - Lengan 2,5 m ke belakang arah pandang. Roda mouse mengubah panjangnya 1,2–4 m (hanya saat pointer lock).
  - Lengan di-raycast ke octree **statis + pintu** dengan 5 sinar: sumbu + 4 sinar ±0,1 m. Kamera berhenti 0,2 m
    sebelum titik tabrak.
  - Lengan **memendek seketika** (tidak pernah menembus) dan **memanjang pelan** (laju 4/s).
  - Terakhir kamera didorong keluar dari segitiga yang lebih dekat dari 0,14 m. Pojok near plane (0,05 m, FOV ≤ 90°)
    berjarak ≤ 0,114 m dari mata kamera, jadi tidak pernah memotong dinding.
  - Soldier disembunyikan bila lengan < 0,6 m.
- **First person:** mata 1,6 m di atas kaki. Head-bob ±3,5 cm vertikal dan ±1,1 cm ke samping, fasenya dari jarak
  tempuh. Bisa dimatikan lewat `settings.headBob`.
- **V:** transisi 0,3 s (smoothstep) antara pose third dan first person. Arah pandang tetap sama di kedua mode.
- **Pengaturan** dibaca dari `js/core/settings.js` saat dipakai:
  - FOV diterapkan ulang setiap ada event `settings-change`.
  - Sensitivitas mouse = `MOUSE_SENSITIVITY × settings.sensitivity`.
- `player.js` sekarang hanya menyimpan input kamera: yaw, pitch, mode pandang, zoom. Fungsi barunya:
  - `getCameraInput`, `applyLookDelta`, `setModelHidden`;
  - `setCameraSnapHook` (teleport/respawn langsung memposisikan ulang kamera);
  - `setViewMode` / `toggleViewMode`.
  Setelah teleport, Soldier menghadap arah pandang.
- Semua angka ada di `CONFIG.CAMERA.TPS` / `CONFIG.CAMERA.FPS` / `SWITCH_TIME`. Konstanta lama dihapus: jarak 6 m,
  tinggi 2,8 m, `FOLLOW_LERP`.
- Probe F3 punya baris baru `kamera`: **0,05–0,09 ms/frame**.

### Kenapa raycast sendiri, bukan `Octree.rayIntersect`

- `Octree.rayIntersect` di three.js r163 memakai backface culling (`intersectTriangle(..., true)`). Dinding kit adalah
  bidang tanpa tebal dengan satu arah normal (`BLENDER_ISSUES.md` #8), jadi sinar dari sisi belakang menembus.
- `getRayTriangles` memakai sinar tak hingga dan dedupe `indexOf` O(n²).
- Rig memakai traversal ruas sendiri: hanya node octree yang dilewati ruas sepanjang lengan, lalu `intersectTriangle`
  dua sisi. Dorongan keluar juga memakai titik terdekat segitiga, jadi tidak bergantung pada arah normal.

### Bug yang ditemukan saat uji

1. **`Ray.intersectBox` mengembalikan titik KELUAR bila origin ada di dalam kotak.** Traversal pertama membuang node
   yang jaraknya > panjang lengan, sehingga node yang **berisi pivot** sering terlewat.
   - Akibatnya 27 dari 8.700 pose uji gagal di ujung koridor: kamera masuk ke celah antara dua muka dinding tangga
     setebal 15–20 cm.
   - Diperbaiki dengan memeriksa `box.containsPoint(origin)` dulu.
2. **Vektor sementara dipakai ganda.** Arah sapuan bahu (`_right`) ikut ditimpa sebagai sumbu sinar tambahan, sehingga
   geseran bahu berputar ke +z. Ketahuan dari uji geometri pertama (pivot tidak di x + 0,35).
3. Sisa head-bob dari langkah sebelumnya masih terbawa sesudah teleport (17,8 mm saat bob mati). `snap()` sekarang
   me-reset amplitudo.

### Uji (`node tools/selftest.mjs`) — 95/95 lolos, console 0 error

Grup baru `camera` (6 uji):

| Uji | Hasil |
|---|---|
| Geometri spring arm di halaman: pivot = kaki + 1,5 m + 0,35 m ke kanan, lengan 2,5 m | selisih pivot 0,00 mm, lengan 2,500 m |
| **Tidak menembus dinding**: 145 titik × 12 yaw × 5 pitch (−1,2…0,75) = **8.700 pose**. Titiknya di koridor lt 1 dan lt 2 (tiap 1,7 m, 3 lajur), 5 titik di tiap KM, 3 titik di tiap kamar, dan 3 di tangga. Syarat: ruas kepala→pivot dan pivot→kamera tidak memotong segitiga, dan jarak kamera ke segitiga ≥ 0,1 m | 0 gagal, jarak minimum 0,140 m. Lengan < 0,6 m (Soldier tersembunyi) di 2.805 pose: KM dan arah menyamping di koridor |
| Dinamis: lari + kamera berputar (yaw 2,2 rad/s, pitch berayun) 2 × 9 s di koridor lt 1 dan lt 2 | 1.080 frame, jarak minimum 0,140 m |
| Lengan memendek seketika, memanjang pelan; Soldier tersembunyi bila < 0,6 m | ke dinding 0,00 m (tersembunyi) → 1 frame 0,16 → 3 s 2,50 (tampil) → balik 1 frame 0,00 |
| V: separuh transisi berada di tengah (1,26 m dari pose 3rd); mata tepat 1,6 m; head-bob 3,5 cm, saat mati 0,00 mm | lolos |
| FOV 90 dari Pengaturan langsung ke kamera; 100 px × sensitivitas 2 → yaw −0,400 rad | lolos |

- Titik uji di lajur dekat dinding (x = lantai + 0,33) sengaja lebih rapat ke dinding daripada yang bisa dicapai kapsul
  pemain. Muka dinding kamar ada di x = 2,16, jadi kapsul berjari-jari 0,3 m di titik itu menempel 10 cm ke dalam
  dinding. Uji ini lebih ketat daripada permainan sebenarnya.
- Uji Fase B–F (collision, tangga, pintu, zona, performa) tetap lolos.

### Sebelum / sesudah (Sedang, 1920×1080 @ 1,25, RTX 4060 Laptop)

Pose pemain sama dengan Fase F. Posisi kamera berubah: kamera lama 6 m di belakang dan 2,8 m di atas target, kamera
baru di lengan 2,5 m dari bahu.

| Pose | Fase F: fps | draw call | segitiga | Fase G: fps | render ms | draw call | segitiga | zona (kamar berperabot) |
|---|---|---|---|---|---|---|---|---|
| koridor-spawn | 56,9 | 301 | 2.877.430 | 55,3 | 1,2 / 1,8 | 285 | 2.826.758 | luar lt 1 + koridor lt 1 (4) |
| kamar-02 | 57,3 | 199 | 800.228 | 61,9 | 0,9 / 1,2 | **138** | **634.110** | kamar 02 (**1**, sebelumnya 2) |
| halaman-depan | 59,6 | 250 | 1.596.174 | 55,1 | 0,9 / 1,4 | 234 | 1.581.714 | luar lt 1 (2) |
| koridor-lt2 | 56,2 | 264 | 2.087.924 | 57,0 | 1,0 / 1,2 | 223 | 1.492.846 | koridor lt 2 (4) |
| kamar-06 | 55,8 | 185 | 367.716 | 58,5 | 0,7 / 0,8 | **139** | **52.602** | kamar 06 (**1**, sebelumnya 2) |
| tangga-bordes | 58,3 | 324 | 3.376.790 | 56,7 | 1,1 / 1,3 | 294 | 2.864.984 | tangga lt 1 (4) |

- Kamera tidak lagi keluar ke kamar sebelah, jadi culling zona Fase F bekerja penuh. Di dalam kamar, draw call turun
  25–30 %.
- fps rAF headless tetap dibatasi kompositor (±60).

### Tangkapan layar

| | |
|---|---|
| ![koridor](img/fase_g_koridor_tps.jpg) Koridor 1,35 m, lengan penuh 2,5 m dari bahu kanan | ![dinding](img/fase_g_koridor_dinding.jpg) Lengan ke dinding kamar memendek jadi 0,58 m, Soldier disembunyikan |
| ![km](img/fase_g_km_tps.jpg) Kamera tetap di dalam KM 02 (lengan 1,02 m) | ![tangga](img/fase_g_tangga_tps.jpg) Dari ruang tangga menghadap koridor |
| ![fps](img/fase_g_kamar_fps.jpg) First person (V), mata 1,6 m, kamar 03 | |

### Keputusan

- Sesuai spesifikasi, perabot **tidak** ikut menahan lengan kamera, hanya statis + pintu. Kamera boleh melewati lemari
  kecil. Menahan lengan di setiap perabot membuat kamera melompat-lompat di kamar sempit.
- Pitch dibatasi −1,2…0,75 rad (third person) dan ±1,45 rad (first person). Arah pandang dipertahankan saat berganti
  mode, jadi tidak ada lompatan pandangan ketika menekan V.

## Fase H — Kustomisasi kamar — PASS

### Masalah utama: dinding dipakai bersama

Dinding kit adalah bidang tanpa tebal (`BLENDER_ISSUES.md` #8):

| Sisi kamar | Bidangnya juga dipakai sebagai |
|---|---|
| Utara kamar k | selatan kamar k+1 (kamar 02–04 tidak punya dinding selatan sendiri) |
| Timur | dinding koridor |
| Barat | dinding KM |

Akibatnya:

- Semua dinding kamar memakai **satu** material bersama `wallDefault` (DoubleSide). Sejak Fase F material itu sudah
  digabung per material di `mergeStatic`.
- Material `wallRoom_XX` di `materials.js` ternyata tidak pernah dipakai. `roomNumber` hanya ada di node induk, bukan di
  mesh dinding.
- Mengubah warna `wallDefault` akan mengecat semua kamar dan koridor sekaligus. Ini juga melanggar aturan "jangan ubah
  material bersama".

### Solusi: lapisan cat per kamar (`js/world/roomCustom.js`)

- **Geometri lapisan**:
  - Salinan segitiga dinding **milik kamar itu**: `room_wall_*` dan `r01_wall_S`, termasuk lubang pintu, pintu KM,
    jendela koridor, boven, dan pintu keluar kamar 01.
  - Ditambah persegi penuh untuk sisi yang dindingnya milik tetangga: selatan kamar 02–04 / 06–08, dan pengisi lantai 2
    untuk kamar 05.
  - Hasilnya 38 segitiga untuk kamar 01 dan 28 untuk kamar lain.
- **Orientasi**: winding diputar sampai semua normal menghadap **ke dalam** kamar. Material `FrontSide`, jadi lapisan
  hanya terlihat dari dalam. Dari koridor, kamar sebelah, atau KM yang terlihat tetap dinding asli.
- **Kedalaman**: lapisan berada di bidang yang **sama** dengan dinding asli dan menang uji kedalaman lewat
  `polygonOffset` (−1, −2). Geometrinya tidak digeser, jadi saklar dan bingkai yang menempel di dinding tetap di depan.
- **UV dalam meter**: u sepanjang dinding (kiri → kanan dilihat dari dalam), v = tinggi. Ukuran motif wallpaper
  konsisten di semua dinding.
- **Material** = `wallDefault.clone()` per kamar (`room.custom.wallMat`):
  - Cat (Krem, Peach, Putih, Abu) = warna × tekstur plester.
  - Wallpaper (Garis, Bunga, Geometris) = tekstur prosedural.
  - "Bawaan" menyembunyikan lapisan, jadi tanpa biaya.
- **Seprai**: material kain kasur dari kitLoader adalah material **bersama**. Per kamar dibuat `clone()`
  (`room.custom.sheetMats[]`) lalu `map` diganti. Pilihan: Kotak-kotak Coklat, Abu Polos, Motif Daun Kuning, Putih Polos.
  - Kamar twin memakai satu clone untuk kedua kasur.
  - `bed_double` (muncul di sebagian seed planner) memakai clone sendiri untuk selimutnya, "Pink Quilted Diamond Weave
    Rug" di UV kanal 1.
  - Setelah perabot diacak ulang (R), clone dipasang lagi ke kasur baru.
- **Tekstur** semuanya `CanvasTexture` prosedural di `textures.js`:
  - tileable (bentuk di tepi digambar ulang ±S);
  - `RepeatWrapping`, `SRGBColorSpace`, di-cache per id; kanal UV / repeat lain memakai `texture.clone()`.
  - **Tidak ada tekstur foto**, jadi tidak ada aset baru yang perlu dikreditkan.
- **Simpan**: `localStorage['kos.custom.v1']` = `{ v: 1, rooms: { "02": { wall, sheet } } }`. Baca dan tulis memakai
  `try/catch`. Data rusak diabaikan dengan peringatan dan kamar kembali ke bawaan.
- **Panel** (`js/ui/customPanel.js`, modal `js/ui/uiState.js`):
  - **E** pada dinding dari dalam kamar membuka tab Dinding; **E** pada kasur membuka tab Seprai.
  - Pilih dengan klik atau tombol **1–7 / 1–4**; **0** = bawaan; **Tab** = ganti bagian; **E / Esc** = tutup.
  - Selama panel terbuka: pointer lock dilepas, gerak pemain dan tombol V/R/L/G diabaikan (ditangkap di fase capture),
    dan pilihan kamar bisa diganti dari dropdown. Dropdown ini juga titik masuk dari menu jeda (Fase I).
- **Interaksi**:
  - Collider dinding tetap jadi penghalang raycast. Bila yang terkena collider dinding **dan** kepala pemain ada di dalam
    kotak kamar, targetnya menjadi "dinding kamar N".
  - Bidang yang sama dari kamar 01 dan 02 menghasilkan kamar yang benar. Dari koridor tidak ada target.
  - Collider dinding selatan kamar 05 (`col_proc_floor2_wall_s`) ikut dijadikan penghalang.
- Lapisan cat diletakkan di `rg.customContainer` dan ikut culling zona Fase F.

### Uji (`node tools/selftest.mjs`) — 105/105 lolos, console 0 error

Grup baru `custom` (10 uji):

| Uji | Hasil |
|---|---|
| Lapisan cat 8 kamar: semua normal ke dalam, winding sesuai, semua titik di bidang batas kamar, luas = dinding − bukaan | 01: 65,1 m² (86,2 %), 02: 70,1 m² (92,7 %) |
| **Dinding bersama** 01\|02: cat peach kamar 02 dirender dari tiga sisi (rasio R/B piksel tengah) | dari 02: 1,28 → 2,75; dari 01: 2,18 → 2,18 (tidak berubah); dari koridor: 0,86 / 0,86 |
| Seprai: kamar 07 (twin) punya 2 mesh seprai dengan 1 clone; kamar 01 tetap material kit | lolos |
| Material bersama `wallDefault` dan kain kasur kit (warna, map, normal map) tidak berubah | lolos |
| Tekstur prosedural (3 wallpaper + 4 seprai, 512 px): `RepeatWrapping`, sRGB, kanvas berisi; wallpaper yang sama di kamar 03 dan 05 adalah satu objek (cache) | lolos |
| Perabot dibangun ulang (seed 777 → `bed_double`): selimut kasur baru memakai clone kamar 07 di UV kanal 1 | lolos |
| localStorage: simpan → reset → muat; data rusak `{rusak` tidak melempar error dan kembali ke bawaan | lolos |
| E dari dalam kamar 02 dan 01 pada bidang dinding yang sama → kamar 02 / 01; dari koridor → tidak ada; kasur → "E — Ganti seprai · Kasur Single" | lolos |
| Panel: E kasur → tab Seprai; 2 → Abu Polos; Tab + 3 → Cat Putih; 0 → bawaan; E/Esc tutup; W selama panel terbuka tidak sampai ke pemain | lolos |
| Lapisan cat ikut culling zona; biaya per kamar yang dicat | dari kamar 04 tersembunyi, dari kamar 02 tampil; 141 → 142 draw call |

Tanpa kustomisasi, lapisan tersembunyi dan draw call sama persis dengan Fase G. Seluruh 8 kamar dikustomisasi lewat
`perf.mjs --init` (localStorage diisi sebelum halaman dimuat), yang sekaligus menguji pemuatan saat start:

| Pose | draw call bawaan | draw call 8 kamar dikustomisasi | segitiga tambahan |
|---|---|---|---|
| koridor-spawn | 285 | 289 | +122 |
| kamar-02 | 138 | 139 | +28 |
| halaman-depan | 234 | 236 | +66 |
| koridor-lt2 | 223 | 227 | +112 |
| kamar-06 | 139 | 140 | +28 |
| tangga-bordes | 294 | 298 | +122 |

- Clone seprai tidak menambah draw call: jumlah mesh sama, hanya materialnya berbeda.
- fps tetap dibatasi kompositor (54–62).

### Tangkapan layar

| | |
|---|---|
| ![dari 02](img/fase_h_bersama_dari02.jpg) Kamar 02 bercat peach. Dinding selatan adalah bidang yang sama dengan dinding utara kamar 01 | ![dari 01](img/fase_h_bersama_dari01.jpg) Bidang yang sama dilihat dari kamar 01 tetap warna bawaan |
| ![02](img/fase_h_kamar02.jpg) Cat Peach + seprai Motif Daun Kuning | ![03](img/fase_h_kamar03.jpg) Wallpaper Bunga + Kotak-kotak Coklat |
| ![05](img/fase_h_kamar05.jpg) Wallpaper Garis + Abu Polos (twin) | ![07](img/fase_h_kamar07_double.jpg) `bed_double` (seed 777): selimut Motif Daun Kuning di UV kanal 1 |
| ![08](img/fase_h_kamar08.jpg) Cat Abu + Kotak-kotak Coklat | |
| ![panel dinding](img/fase_h_panel_dinding.jpg) Panel, tab Dinding | ![panel seprai](img/fase_h_panel_seprai.jpg) Panel, tab Seprai |

### Temuan & keputusan

- **Normal/roughness map kain gingham asli membawa pola kotak.** Seprai "Abu Polos" tetap tampak berkotak samar. Karena
  itu clone seprai memakai kain matte tanpa kedua map tersebut (roughness 0,9). Map aslinya tidak di-dispose karena
  masih dipakai material kit.
- **Garis anyaman acak membentuk tartan samar dari jauh.** Pola "polos" hanya memakai butiran halus.
- **Nama material `double_bed.glb` menyesatkan.** "Pink Linen Fabric" ternyata sarung bantal, sedangkan selimutnya
  "Pink Quilted Diamond Weave Rug". Ketahuan dari screenshot: bantalnya yang berubah kuning.
- Tombol angka: dinding punya 7 pilihan (spesifikasi menyebut 1–4), jadi dinding memakai 1–7 dan seprai 1–4.
- Screenshot halaman penuh di Chrome headless punya artefak kompositor (kotak hitam di pojok kanan bawah, elemen di
  titik itu adalah kanvas utama). Gambar panel di atas dipotong ke area panel.

## Fase I — Menu — PASS

### Yang dibuat

- **OrbitControls di-vendor**: `vendor/three/addons/controls/OrbitControls.js` dari tag `r163` repo three.js
  (sha256 `f260591e…58db1297`). Berkas hanya mengimpor `'three'`, jadi importmap `three/addons/` yang sudah ada cukup.
- **Layar muat** (`js/ui/loading.js`):
  - Memakai `THREE.DefaultLoadingManager`: GLB lewat GLTFLoader, gambar tertanam (URL `blob:`), dan JSON kit
    (`kitLoader.loadJSON` kini memanggil `itemStart`/`itemEnd` sendiri karena `fetch` tidak lewat manager).
  - Menampilkan bilah progres, "N / M berkas", **nama berkas terakhir**, dan tahap ("Merakit kamar…", "Menyiapkan menu &
    denah 3D…").
  - Total bertambah saat GLB baru menemukan gambarnya (80 → 98), jadi bilah dibuat tidak pernah mundur.
  - Hasil: 98 item, 24 berkas bernama.
- **Menu** (`js/ui/menus.js`). Status menu dipisah menjadi dua:
  - *mode* = apa yang menggerakkan kamera: `orbit` (latar menu utama), `play` (pemain + rig), `denah` (OrbitControls);
  - *layar* = menu yang terbuka: `menu`, `pause`, `settings`, `credits`, atau tidak ada.

  Isi tiap layar:
  - **Menu utama**: Mulai Tur · Denah 3D · Pengaturan · Kredit, di atas kamera yang mengorbit gedung 0,06 rad/s.
    `filmOffset` −5 mm menggeser gambar ke kanan supaya gedung tidak tertutup panel. Mulai Tur selalu mulai dari pintu
    masuk.
  - **Jeda** (Esc): Lanjut · Kustomisasi Kamar · Pengaturan · Denah 3D · Menu Utama.
    - Simulasi pemain dan bola berhenti selama jeda.
    - Kustomisasi Kamar membuka panel Fase H untuk kamar tempat pemain berdiri. Menutup panel kembali ke jeda: ada opsi
      baru `open(n, tab, { fromMenu })`.
  - **Pengaturan**: kualitas, FOV (60–90), sensitivitas (0,25–3×), head-bob, tampilkan FPS (stats.js).
    - Semua lewat `js/core/settings.js` → `localStorage['kos.settings.v1']`, berlaku langsung.
    - Ada "Kembalikan bawaan" dan catatan bila antialias preset baru perlu muat ulang halaman.
  - **Kredit**: data `js/data/credits.js` — tim, aset + lisensi, pustaka, referensi algoritma, ringkasan pemakaian AI.
  - **Petunjuk kontrol** di menu utama dan menu jeda.
  - **Penghalang pointer lock** ("Klik untuk melanjutkan tur", pola `misc_controls_pointerlock`): tampil saat bermain
    tanpa pointer lock dan tanpa menu.
    - Diklik → minta lock.
    - Bila lock gagal (Chrome menolak lock ±1 s setelah Esc, atau tidak didukung), penghalang tidak muncul lagi sampai lock
      berikutnya, supaya pemain tidak terjebak.
  - Selama menu terbuka, crosshair, petunjuk E, popup, dan panel lil-gui disembunyikan (kelas `body.ui-menu`).
- **Denah 3D** (`js/ui/denah.js`):
  - OrbitControls dengan damping, jarak 6–70 m, tidak bisa melihat dari bawah tanah, geser sejajar tanah.
  - **Bidang potong** 2,6 m di atas lantai terpilih: plafon, atap, dan lantai 2 hilang; dinding terpotong.
  - Pilih lantai lewat tombol Lantai 1 / Lantai 2 atau tombol 1/2.
  - **Hover**: sinar mouse vs kotak kamar dari `zones.rooms` (KM ikut kamarnya) → sorotan hijau (lantai + garis kotak) dan
    tooltip nomor, tipe, harga, kasur, catatan dari `js/data/rooms_info.js`. Label nomor tampil di atas tiap kamar.
  - **Klik** (geser ≤ 6 px; lebih dari itu = putar kamera) → masuk tur 0,8 m di depan daun pintu kamar itu, menghadap
    pintu. Pose dihitung dari bbox daun pintu saat tertutup, jadi tetap benar walau pintunya sedang terbuka.
  - `zones.setEnabled(false)` selama denah (semua perabot tampil), cahaya hemisphere ×2,2, dan 4 lampu pool mengikuti
    kamar yang disorot.
- **Data**:
  - `js/data/rooms_info.js`: tipe sesuai `export/rooms.json` (lantai 2 menyalin lantai 1).
  - **Harga adalah contoh**: tidak ada data harga di repo.
- **Alat**:
  - `?uji` di URL = langsung tur tanpa menu dan penghalang. URL bawaan `selftest`, `perf`, `shots`, dan `plan_shots`
    diubah ke `?uji`, sehingga pose ukur tetap sama dengan fase sebelumnya.
  - `perf.mjs` kini menerima pose `{ "menu": "main" }` dan `{ "menu": "denah", "floor": 2 }`.
  - `cdp.mjs` kini punya `logs()`.

### Keputusan

- **Clipping plane, bukan menyembunyikan objek.**
  - Sejak Fase F, mesh statis digabung per material. Satu mesh gabungan berisi plafon, dinding, dan atap kedua lantai
    sekaligus, sehingga plafon tidak bisa disembunyikan sendiri.
  - Satu `renderer.clippingPlanes` global memotong semuanya di ketinggian yang sama, berapa pun mesh-nya.
- **Varian shader dikompilasi saat layar muat.**
  - Clipping global mengubah `NUM_CLIPPING_PLANES`. Tanpa persiapan, masuk denah pertama kali mengompilasi 18 program
    (857 ms macet).
  - `denah.warmup()` merender sekali dengan bidang potong di +∞ lalu `renderer.compile()` (material perabot di zona
    tersembunyi ikut). Biayanya ±22 ms di layar muat karena kompilasi paralel.
  - Hasil: masuk denah pertama kali **21 ms**, tanpa program baru; berikutnya ±3 ms.
- **Peta bayangan tidak ikut terpotong**: three.js mematikan clipping global saat merender bayangan. Akibatnya kamar di
  denah masih tertutup bayangan atap. Solusinya hemisphere ×2,2. Mematikan bayangan tidak dipilih karena akan
  mengompilasi ulang semua material.
- **Esc**:
  - Browser melepas pointer lock → `pointerlockchange` → menu jeda.
  - Keydown Esc dalam 0,3 s sesudahnya diabaikan, supaya menu tidak langsung tertutup lagi.
  - Bila keydown Esc sampai selagi masih terkunci (input sintetis CDP), menu melepas lock sendiri lalu membuka jeda.
- **Kredit tidak di menu jeda**: spesifikasi menyebut 5 tombol jeda tanpa Kredit, jadi Kredit hanya ada di menu utama.

### Temuan

- **Chrome headless kehilangan konteks WebGL ±4 ms setelah kanvas dibuat**, lalu memulihkannya ±1 s kemudian. Ini
  terjadi juga pada halaman `data:` kosong dengan satu kanvas, jadi ini artefak alat uji (ANGLE/Vulkan headless), bukan
  bug aplikasi.
  - Setelah pulih, three.js membuang semua program. Inilah sebab warmup pertama tampak "tidak bekerja".
  - Denah kini menyiapkan ulang varian shader setelah `webglcontextrestored`. Ini juga berguna untuk reset GPU sungguhan.
  - Angka performa fase-fase sebelumnya tidak terpengaruh karena `perf.mjs` menunggu 2,5 s per pose.
- **Data belum ada di repo**: peran Gusde, Andra, dan Ami; sumber dan lisensi aset `assets/`; judul referensi
  "Undersander 2013". Semua ditandai `[isi …]` di kredit, tidak dikarang.
  - Hanya peran Jorrel yang tertulis (`export/HANDOFF.md`: material di Three.js).
  - Metadata GLB tidak punya kolom copyright. Nama tekstur memberi petunjuk: Fabric007/Fabric055 mirip penamaan
    ambientCG, dan tekstur "vanguard" pada Soldier.glb mirip model contoh three.js. Keduanya ditandai "konfirmasi".

### Uji (`node tools/selftest.mjs`) — 118/118 lolos, console 0 error

Grup baru `menus` (13 uji):

| Uji | Hasil |
|---|---|
| Layar muat: progres LoadingManager + nama berkas, lalu memudar | 98/98 item, 24 berkas bernama (Soldier.glb, rooms.json, shell_room.glb, …) |
| Menu utama: 4 tombol, petunjuk kontrol, orbit pelan, simulasi berhenti, crosshair tersembunyi | +0,024 rad dalam 0,4 s |
| Mulai Tur: pemain di spawn, FOV/near/filmOffset kembali ke nilai tur | jarak ke spawn 0,000 m |
| Jeda: 5 tombol; pemain melayang 0,8 m tidak jatuh selama jeda, jatuh setelah Lanjut | y 0,80 → 0,80 → 0,00 |
| Esc membuka jeda; Esc kedua dalam 0,3 s diabaikan; Esc berikutnya melanjutkan | lolos |
| Pengaturan → settings.js + localStorage: FOV 82 (kamera ikut), sensitivitas 1,5 (Δyaw 100 px = 0,300 rad), head-bob, FPS tampil/sembunyi, kualitas Rendah; bawaan; Kembali | lolos |
| Kredit: 22 kata kunci (4 nama tim, three.js/MIT/lil-gui/stats.js, DOI Yu 2011, arXiv Holodeck & Infinigen, WFC, games_fps, SpringArm3D, Codrops, …); Esc kembali | lolos |
| Denah: bidang potong 2,6 m, zona mati, 8 kamar tampil, hemisphere ×2,2; **render dari atas kamar 02** | rasio R/B piksel tengah tanpa potong 7,53 (genteng merah) → dengan potong 0,92 (lantai kamar) |
| Hover lantai 1 → "Kamar 03 · Double · Rp 1.650.000"; lantai 2 → potong y 6,70, label 05–08, hover 07 | lolos |
| Seret 20 px tetap di denah; klik kamar 07 → kaki di depan pintu 07 (lantai 2), yaw π/2, 0,5 s kemudian tidak jatuh, sasaran E = pintu 07; clipping, zona, FOV, hemisphere dipulihkan | lolos |
| Denah dari menu utama (lantai 1); Esc kembali ke menu utama | lolos |
| Kustomisasi Kamar dari jeda → panel kamar 02 (posisi pemain); Esc → kembali ke jeda | lolos |
| Menu Utama dari jeda; penghalang tampil saat bermain tanpa lock, hilang setelah diklik, tersembunyi saat jeda | lolos |

**Input sungguhan** juga dicek dengan event mouse/keyboard CDP (`Input.dispatchMouseEvent` / `dispatchKeyEvent`) di mode
menu, bukan event DOM sintetis:

- klik "Mulai Tur" → pointer lock **berhasil**;
- W 0,5 s → jalan 1,34 m;
- Esc → jeda dan lock dilepas;
- klik "Denah 3D", lalu seret 200 px → azimut +1,745 rad (OrbitControls);
- roda → jarak 30 → 25,7 m;
- arahkan ke kamar 04 → tooltip "Kamar 04 · Single Plus";
- klik → tur di depan pintu 04 dengan lock aktif dan petunjuk "E — Buka pintu kamar".

### Performa (Sedang, 1920×1080 @ 1,25, RTX 4060 Laptop)

| Pose | draw call H → I | segitiga H → I | fps H → I | render ms (med) |
|---|---|---|---|---|
| koridor-spawn | 285 → 285 | 2.826.758 → 2.826.758 | 54,5 → 57,0 | 1,1 |
| kamar-02 | 138 → 138 | 634.110 → 634.110 | 59,0 → 60,7 | 0,7 |
| halaman-depan | 234 → 234 | 1.581.714 → 1.581.714 | 56,3 → 56,0 | 1,0 |
| koridor-lt2 | 223 → 223 | 1.492.846 → 1.492.846 | 56,0 → 56,2 | 1,0 |
| kamar-06 | 139 → 139 | 52.602 → 52.602 | 49,2 → 56,6 | 0,7 |
| tangga-bordes | 294 → 294 | 2.864.984 → 2.864.984 | 55,7 → 55,1 | 1,1 |
| **menu-utama** (orbit) | 300 | 2.866.406 | 57,6 | 1,1 |
| **denah-lt1** | 406 | 4.990.146 | 53,2 | 1,4 |
| **denah-lt2** | 405 | 4.990.102 | 54,8 | 1,3 |

- Tur tidak berubah: draw call dan segitiga sama persis. Waktu muat 2.886 → 2.839 ms (warmup ±22 ms, dalam derau).
- Denah menggambar semua perabot 8 kamar (zona mati): ±5 juta segitiga, 406 draw call, render 1,4 ms. CPU per frame turun
  karena simulasi berhenti (pemain 0 ms).

### Tangkapan layar

| | |
|---|---|
| ![muat](img/fase_i_loading.jpg) Layar muat (jaringan dibatasi 25 MB/s supaya terlihat): 75/83 berkas, `wardrobe2.glb` | ![menu](img/fase_i_menu_utama.jpg) Menu utama di atas gedung yang mengorbit |
| ![jeda](img/fase_i_jeda.jpg) Menu jeda + petunjuk kontrol | ![pengaturan](img/fase_i_pengaturan.jpg) Pengaturan |
| ![kredit](img/fase_i_kredit.jpg) Kredit (bisa digulir) | ![penghalang](img/fase_i_penghalang.jpg) Penghalang pointer lock setelah klik kamar 07 di denah |
| ![denah 1](img/fase_i_denah_lt1.jpg) Denah lantai 1: plafon terpotong, hover kamar 03 | ![denah 2](img/fase_i_denah_lt2.jpg) Denah lantai 2: hover kamar 07 |

Kotak hitam di beberapa gambar adalah artefak kompositor screenshot headless (lihat Fase H), bukan bagian dari halaman.

## Fase J — Laporan akhir & README — PASS

- **Ringkasan akhir** di awal laporan ini: status per fase, performa Step 1 → akhir untuk tiga preset (diukur ulang di
  build akhir), penjelasan planner + 3 seed, keputusan, masalah tersisa, dan temuan Blender.
- **README**:
  - judul dan deskripsi 2 lantai / 8 kamar;
  - cara menjalankan (`?uji` untuk alat uji);
  - menu;
  - tabel kontrol lengkap: E, R, V, L, F3, F4, Esc, ditambah WASD, Shift, mouse, klik, roda, G, kontrol Denah 3D dan
    panel kustomisasi;
  - struktur folder terbaru;
  - alat uji dan dokumen.
- **`tools/plan_shots.mjs` diperbaiki.**
  - Masalah: render tampak atasnya menyembunyikan plafon dan atap berdasarkan nama mesh. Sejak Fase F mesh statis
    digabung per material, dan sejak Fase E ada lantai 2 di atas kamar 02, sehingga gambar hanya menampilkan atap merah.
  - Perbaikan: alat kini memakai bidang potong 2,6 m yang sama dengan Denah 3D dan mematikan culling zona selama render.
    Tiga gambar seed di atas dibuat dengan alat yang sudah diperbaiki.
- Uji akhir: 118/118 lolos, console 0 error.

