# Bisnis Kosan Gacor — Virtual Tour Kos 4 Kamar

Web app Three.js (three@0.163.0, tanpa bundler) yang merakit sebuah kos 4 kamar dari
**kit model** di `export/` (hasil Blender, ikut di repo), lalu menjalankannya sebagai tur
FPS/third-person. Lihat `export/HANDOFF.md` untuk spesifikasi kit.

> **`three` di-vendor lokal** di `vendor/three/` (importmap menunjuk ke sana) dan karakter
> `assets/Soldier.glb` juga lokal — jadi app **tidak butuh internet** sama sekali. (Memakai
> CDN unpkg sebelumnya membuat loading lambat/menggantung.)

## Menjalankan

Semua yang dibutuhkan sudah ada di repo — cukup clone lalu jalankan server statis
(ES modules + importmap **tidak** jalan kalau `index.html` dibuka langsung dari `file://`):

```bash
git clone <url-repo>
cd bisnis-kosan-gacor
python3 -m http.server 8000     # atau: npx serve .
# buka http://localhost:8000
```

> Kit model (`export/`, ~1,5 MB) disalin dari hasil export Blender. Kalau kit di-export
> ulang, salin lagi isinya ke `export/` lalu commit.

## Kontrol

| Tombol | Fungsi |
|---|---|
| `W A S D` / panah | Jalan |
| `Shift` | Lari |
| Mouse (setelah klik) | Lihat sekeliling (pointer lock) |
| `E` | Buka/tutup pintu · info perabot · saklar lampu (lihat crosshair) |
| `R` | Acak ulang isi kamar (RNG ber-seed) |
| `V` | First / third person |
| `G` | Sembunyikan/tampilkan GUI & UI |
| Klik | Kunci kursor & lempar bola |
| `Esc` | Lepas pointer lock |

## Struktur folder

```
js/
├── main.js                 # Orkestrasi: rakit → material → props → lighting → collision → interaksi → loop
├── core/
│   ├── sceneSetup.js       # Scene, kamera, renderer (shadow, ACES), Stats (lampu → lighting.js)
│   └── player.js           # Kapsul pemain, kamera first/third, spawn, collision multi-octree, Soldier
├── physics/
│   └── physics.js          # Gravitasi, bola, collision terhadap [staticOctree, doorOctree]
├── utils/
│   └── loader.js           # (lama) visibilitySettings; loader dunia demo tidak lagi dipakai
├── world/
│   ├── kitLoader.js        # loadGLB (cache + clone) & loadJSON
│   ├── assembleKos.js      # Rakit 4 kamar + slot + RNG mulberry32 (VARIATION)
│   ├── collision.js        # staticOctree + doorOctree (pintu tertutup saja)
│   ├── materials.js        # Material berbasis pola nama + applyTexture()
│   ├── props.js            # Plat nomor pintu, lampu plafon, saklar dinding
│   └── lighting.js         # Hemisphere + Directional (matahari) + PointLight per light_*
└── interact/
    ├── interaction.js      # Crosshair, raycast, buka/tutup pintu, popup perabot, saklar
    └── labels.js           # Nama aset → label Bahasa Indonesia

docs/
└── STEP1_REPORT.md         # Laporan Step 1 (keputusan teknis, temuan data, TODO Step 2)
```

## Deskripsi file inti (lama)

### `player.js`
Kontrol pemain (keyboard/mouse), pergerakan & posisi, kamera first/third person, animasi
karakter, spawn & collision terhadap beberapa Octree.

### `sceneSetup.js`
Scene, kamera & perspektif, renderer (shadow map, tone mapping ACES), background & fog.
Pencahayaan kini di `world/lighting.js`.

### `physics.js`
Gravitasi & pergerakan objek, collision bola↔dunia (static + door Octree) & bola↔bola, Octree.

### `loader.js`
Menyimpan `visibilitySettings` (viewMode, cameraFar) yang dipakai kamera & GUI. Loader dunia
demo lama tidak lagi dipanggil (digantikan `world/assembleKos.js`).

