# 6-jorrel — Jorrel: Dashboard pemesanan

Dibangun di atas: `5-gusde`.

## Yang ditambahkan branch ini

- Data kamar (harga, status, kontak) dari `js/data/rooms_info.json` (`js/data/roomStore.js`). Harga & nomor WhatsApp masih placeholder.
- Kartu kamar saat masuk kamar, Daftar Kamar, booking lewat WhatsApp (`js/ui/roomCard.js`).
- Plat nomor pintu berwarna sesuai status (tersedia/dipesan/terisi).
- Mode Pemilik (dashboard): ubah harga, status, kontak; ekspor/impor data (`js/ui/ownerPanel.js`, buka lewat Pengaturan atau `#admin`).
- Lingkungan luar kos: rumah tetangga, jalan + marka, trotoar, tanah luas (`js/world/surroundings.js`, angka di `CONFIG.SURROUNDINGS`). Dari commit Jorell di branch `tambahan`.

## File yang perlu dibaca dulu

- `js/data/roomStore.js`
- `js/ui/roomCard.js`
- `js/ui/ownerPanel.js`
- `js/data/rooms_info.json`
- `js/world/surroundings.js`

## Sebelum vs sesudah

Sebelum: tidak ada harga/status. Sesudah: menu Daftar Kamar, kartu kamar, plat berstatus, Mode Pemilik, dan kos dikelilingi rumah tetangga & jalan.

Lihat semua perubahannya: `git diff 5-gusde 6-jorrel`.
