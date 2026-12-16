# 1-gusde — Gusde: Kamar & fungsinya, tata letak acak, FPS & TPS

Dibangun di atas: `317d6a1 (commit awal)`.

## Yang ditambahkan branch ini

- Satu kamar (kamar 01) dirakit dari kit Blender di `export/` (shell kamar, kamar mandi, koridor, eksterior).
- Fungsi di dalam kamar: pintu bisa dibuka/tutup, saklar menyalakan lampu, info perabot (tombol E).
- Tata letak perabot acak (procedural): `js/world/layoutPlanner.js` (simulated annealing). Tombol R mengacak ulang.
- Kamera FPS & TPS (tombol V): `js/core/player.js` + `js/core/cameraRig.js` (spring arm third person, head-bob first person).
- Collision kapsul + octree, menu utama/jeda/pengaturan, preset kualitas.
- Perabot masih **placeholder** polos dari `export/catalog/` dan dinding/lantai masih tanpa tekstur.

## File yang perlu dibaca dulu

- `js/world/assembleKos.js`
- `js/world/layoutPlanner.js`
- `js/world/roomFeatures.js`
- `js/interact/interaction.js`
- `js/core/player.js`
- `js/core/cameraRig.js`
- `js/world/collision.js`
- `js/ui/menus.js`

## Sebelum vs sesudah

Sebelum: scene framework awal (karakter di kota contoh). Sesudah: satu kamar kos lengkap dengan pintu, lampu, perabot acak, FPS/TPS.

Lihat semua perubahannya: `git diff 317d6a1 1-gusde`.
