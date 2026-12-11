# Bisnis Kosan Gacor — Virtual Tour Kos 2 Lantai (8 Kamar)

Web app Three.js (three@0.163.0, tanpa bundler) yang merakit kos 2 lantai, 8 kamar, dari **kit model** di `export/`
(hasil Blender, ikut di repo). Hasilnya dijalankan sebagai tur first/third person. Isinya:

- isi kamar prosedural (simulated annealing);
- tangga U dan balkon lantai 2;
- kustomisasi cat/wallpaper dinding dan seprai per kamar;
- Denah 3D interaktif;
- menu utama, menu jeda, pengaturan, dan kredit.

Spesifikasi kit: `export/HANDOFF.md`. Laporan pengerjaan: `docs/STEP2_REPORT.md`.

> `three` di-vendor lokal di `vendor/three/` (termasuk addon GLTFLoader, Octree, OrbitControls, lil-gui, stats.js) dan
> semua model ada di `assets/` dan `export/`. App **tidak butuh internet**.

## Menjalankan

ES modules + importmap **tidak** jalan kalau `index.html` dibuka langsung dari `file://`, jadi pakai server statis:

```bash
git clone <url-repo>
cd bisnis-kosan-gacor
python3 -m http.server 8000     # atau: npx serve .
# buka http://localhost:8000
```

Setelah layar muat, **menu utama** tampil di atas gedung yang berputar pelan: **Mulai Tur · Denah 3D · Pengaturan ·
Kredit**. Klik layar untuk mengunci kursor.

`http://localhost:8000/?uji` langsung masuk tur tanpa menu dan penghalang pointer lock (dipakai alat uji headless).

## Kontrol

### Tur

| Tombol | Fungsi |
|---|---|
| `W A S D` / panah | Jalan |
| `Shift` | Lari |
| Mouse | Lihat sekeliling (setelah klik / pointer lock) |
| Klik | Kunci kursor · tahan lalu lepas = lempar bola |
| Roda mouse | Jarak kamera (third person) |
| `E` | Interaksi dengan yang dibidik crosshair: buka/tutup pintu, saklar lampu, info perabot. Di dalam kamar: **E ke dinding** = cat/wallpaper dinding kamar itu, **E ke kasur** = ganti seprai |
| `R` | Acak ulang isi semua kamar (planner, seed baru) |
| `V` | First / third person (transisi 0,3 s) |
| `L` | Overlay denah 2D kamar: rencana planner, zona, BFS, suku biaya |
| `F3` | Panel performa: fps, draw call, segitiga, rincian CPU |
| `F4` | Tampilan collider (octree statis + pintu) |
| `G` | Sembunyikan/tampilkan panel debug (lil-gui) |
| `Esc` | **Menu jeda**: Lanjut · Kustomisasi Kamar · Pengaturan · Denah 3D · Menu Utama |

### Denah 3D

| Input | Fungsi |
|---|---|
| Arahkan kursor ke kamar | Info kamar: nomor, tipe, harga, kasur |
| Klik kamar | Masuk tur di depan pintu kamar itu |
| Seret kiri / seret kanan / roda | Putar / geser / zoom kamera |
| `1` / `2` atau tombol Lantai | Pilih lantai (plafon, atap, dan lantai atas dipotong) |
| `Esc` / Kembali | Kembali ke menu asal |

### Panel kustomisasi kamar (E di dalam kamar, atau dari menu jeda)

| Tombol | Fungsi |
|---|---|
| `1`–`7` (dinding) / `1`–`4` (seprai) | Pilih cat/wallpaper atau seprai |
| `0` | Kembali ke bawaan |
| `Tab` | Ganti tab Dinding ↔ Seprai |
| `E` / `Esc` | Tutup panel |

Pilihan kustomisasi disimpan di `localStorage['kos.custom.v1']`. Pengaturan (kualitas, FOV, sensitivitas, head-bob,
tampilkan FPS) disimpan di `localStorage['kos.settings.v1']`.

## Struktur folder

```
index.html, style.css        # halaman, importmap, layar muat; gaya UI (menu, denah, panel)
js/
├── main.js                  # Orkestrasi: muat → rakit → material → cahaya → collision → kamera → menu → loop
├── config.js                # SEMUA angka tuning (fisika, kamera, planner, lantai, performa, menu, denah, …)
├── core/
│   ├── sceneSetup.js        # scene, kamera, renderer, stats
│   ├── player.js            # kapsul pemain, input, tumbukan per segitiga, Soldier
│   ├── cameraRig.js         # spring arm third person, first person + head-bob, transisi V
│   └── settings.js          # pengaturan pemain (localStorage)
├── world/
│   ├── kitLoader.js         # loadGLB (cache + clone, jangan dispose) & loadJSON
│   ├── assembleKos.js       # rakit kamar dari shell + isi dari planner
│   ├── layoutPlanner.js     # planner tata letak (simulated annealing, murni 2D)
│   ├── roomFeatures.js      # fitur kamar dari mesh shell (lantai, pintu, jendela, …)
│   ├── assetCatalog.js      # ukuran & origin aset ternormalisasi dari Box3
│   ├── floors.js, stairs.js, procGeom.js  # lantai 2, tangga U, geometri prosedural
│   ├── colliders.js, collision.js         # aturan collider, octree statis / perabot / pintu
│   ├── materials.js, textures.js          # material & tekstur prosedural
│   ├── roomCustom.js        # lapisan cat + seprai per kamar
│   ├── lighting.js, props.js
├── render/                  # mergeStatic, zones (culling), quality (preset), shadows
├── interact/                # interaction.js (E, crosshair, pintu, saklar), labels.js
├── ui/                      # loading, menus, denah (Denah 3D), customPanel, uiState
├── data/                    # rooms_info.js (tipe & harga kamar), credits.js
├── physics/physics.js       # bola
└── debug/                   # perfProbe (F3), colliderView (F4), layoutOverlay (L), selfTest
tools/                       # alat headless (Chrome DevTools Protocol, tanpa npm)
docs/                        # laporan, rencana, temuan Blender, catatan AI
```

## Alat uji & ukur

Butuh Node 22 dan Chrome/Chromium. Server statis harus jalan di port 8123:

```bash
python3 -m http.server 8123 --bind 127.0.0.1 &
node tools/selftest.mjs                 # semua uji (collision, arch, layout, floors, perf, camera, custom, menus)
node tools/selftest.mjs --groups menus  # satu grup
node tools/perf.mjs --quality sedang    # fps, render ms, draw call, segitiga per pose
node tools/plan_shots.mjs out '[{"room":"02","seed":21927,"name":"x"}]'   # gambar planner
node tools/planner_bench.mjs --seeds 200                                  # benchmark planner di Node
```

## Dokumen

- `docs/STEP2_REPORT.md`: laporan Step 2 (ringkasan akhir di awal, lalu detail per fase A–J).
- `docs/STEP2_PLAN.md`: rencana fase.
- `docs/BLENDER_ISSUES.md`: temuan data kit untuk tim Blender (`export/` tidak diubah; workaround di `js/`).
- `docs/AI_USAGE.md`: catatan pemakaian AI.
- `docs/STEP1_REPORT.md`: laporan Step 1.
