# 4-andra — Andra: Menggandakan kamar jadi banyak (mode play)

Dibangun di atas: `3-ami`.

## Yang ditambahkan branch ini

- Satu kamar buatan Gusde digandakan sesuai `export/rooms.json`: 4 kamar di lantai 1 (01–04).
- Lantai 2 dibuat dari salinan lantai 1: kamar 05–08 + koridor balkon (`js/world/floors.js`).
- Tangga U ke lantai 2 (`js/world/stairs.js`, geometri dari `js/world/procGeom.js`).
- Tiap salinan kamar punya seed sendiri, jadi isi kamarnya berbeda-beda.

## File yang perlu dibaca dulu

- `js/world/assembleKos.js`
- `js/world/floors.js`
- `js/world/stairs.js`
- `js/world/procGeom.js`

## Sebelum vs sesudah

Sebelum: hanya kamar 01. Sesudah: 8 kamar di 2 lantai, bisa jalan ke lantai 2 lewat tangga.

Lihat semua perubahannya: `git diff 3-ami 4-andra`.
