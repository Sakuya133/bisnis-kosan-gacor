# Bisnis Kosan Gacor — Virtual Tour Kos

Virtual tour kos berbasis three.js (tanpa bundler, tanpa CDN: semua pustaka di `vendor/`).

Branch ini: **`1-gusde`** (Gusde — Kamar & fungsinya, tata letak acak, FPS & TPS). Penjelasan isinya: [`docs/tugas/1-gusde.md`](docs/tugas/1-gusde.md).

## Pembagian tugas & urutan branch

Branch bertingkat: tiap branch dibangun di atas branch sebelumnya, mulai dari commit pertama (framework Ami).
Untuk melihat "sebelum & sesudah" satu branch, bandingkan dengan branch sebelumnya (lihat bagian Demo).

| # | Branch | Siapa | Isi | Status di branch ini |
|---|---|---|---|---|
| 0 | commit awal `317d6a1` | Ami | Framework: three.js, scene, kamera, renderer | ✅ |
| 1 | `1-gusde` | Gusde | Kamar & fungsinya, tata letak acak, FPS & TPS ← **branch ini** | ✅ |
| 2 | `2-jorrel` | Jorrel | Import model & tekstur, hiasan luar | ⏳ belum |
| 3 | `3-ami` | Ami | Pencahayaan pagi, siang, sore, malam | ⏳ belum |
| 4 | `4-andra` | Andra | Menggandakan kamar jadi banyak (mode play) | ⏳ belum |
| 5 | `5-gusde` | Gusde | Mode 3D (denah) | ⏳ belum |
| 6 | `6-jorrel` | Jorrel | Dashboard pemesanan | ⏳ belum |

## Menjalankan

```bash
python3 -m http.server 8123 --bind 127.0.0.1
```

Buka http://127.0.0.1:8123/ (perlu server lokal karena modul ES & GLB dimuat lewat fetch).

## Demo sebelum & sesudah

```bash
git checkout 317d6a1   # sebelum
git checkout 1-gusde   # sesudah
git diff 317d6a1 1-gusde --stat   # file yang berubah
```

Muat ulang halaman setelah ganti branch (server tidak perlu dimatikan).

## Kontrol

Daftar lengkap ada di menu utama. Dasar: WASD jalan (Shift lari), mouse lihat, E interaksi, V ganti FPS/TPS, R acak ulang isi kamar, Esc menu jeda, G sembunyikan panel debug, F3 panel performa.

## Struktur

- `js/` — kode game (modul ES). Semua angka tuning di `js/config.js`.
- `export/` — kit arsitektur dari Blender (read-only).
- `assets/` — karakter dan model perabot.
- `vendor/` — three.js r163 dan pustaka lain (lisensi di `js/data/credits.js`).
