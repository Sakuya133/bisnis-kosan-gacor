# 2-jorrel — Jorrel: Import model & tekstur, hiasan luar

Dibangun di atas: `1-gusde`.

## Yang ditambahkan branch ini

- Placeholder perabot diganti model bertekstur dari `assets/bedroom/` dan `assets/bathroom/` (`js/world/assetCatalog.js`).
- Tekstur dinding, lantai keramik, papan kayu koridor, granit kamar mandi (`js/world/textures.js`, `js/world/materials.js`).
- Kustomisasi kamar: cat/wallpaper dinding & seprai kasur (`js/world/roomCustom.js`, `js/ui/customPanel.js`).
- Hiasan luar kamar: pohon, tanaman, dan pot tanaman di halaman.
- Commit aset asli dari tim (model kamar tidur, kamar mandi, foto referensi) ikut masuk dengan nama penulis aslinya.

## File yang perlu dibaca dulu

- `js/world/assetCatalog.js`
- `js/world/textures.js`
- `js/world/materials.js`
- `js/world/roomCustom.js`
- `js/ui/customPanel.js`

## Sebelum vs sesudah

Sebelum: perabot kotak polos, tanpa tekstur, halaman kosong. Sesudah: perabot bertekstur, lantai/dinding bertekstur, ada pohon & tanaman, bisa ganti cat & seprai.

Lihat semua perubahannya: `git diff 1-gusde 2-jorrel`.
