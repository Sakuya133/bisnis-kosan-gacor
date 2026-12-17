# 5-gusde — Gusde: Mode 3D (denah)

Dibangun di atas: `4-andra`.

## Yang ditambahkan branch ini

- Denah 3D: kamera orbit di atas gedung, lantai 1/2 bisa dipilih, plafon & atap dipotong (`js/ui/denah.js`).
- Arahkan kursor ke kamar untuk info, klik kamar untuk langsung masuk tur di depan pintunya.
- Semua kamar hasil salinan Andra ikut tampil di mode 3D; bilah waktu Ami juga ada di denah.

## File yang perlu dibaca dulu

- `js/ui/denah.js`
- `js/ui/menus.js`
- `js/data/rooms_info.js`

## Sebelum vs sesudah

Sebelum: hanya mode play (jalan). Sesudah: menu utama/jeda punya tombol Denah 3D.

Lihat semua perubahannya: `git diff 4-andra 5-gusde`.
