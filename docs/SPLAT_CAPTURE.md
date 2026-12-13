# Capture Gaussian splat kamar (Step 4, F6)

Panduan untuk tim: memotret satu kamar sungguhan menjadi **Gaussian splat**, lalu menampilkannya di game lewat
menu **Mode Foto Asli**. Sampai langkah ini selesai, game memakai *data uji sintetis* (dibuat dari model 3D, bukan
foto), dan layar menampilkan label "DATA UJI SINTETIS".

> Status: **capture asli belum ada.** Lihat `docs/TODO_DATA.md` › F6.

## 1. Alat

**Scaniverse** (Niantic), aplikasi gratis untuk iOS dan Android, bisa membuat Gaussian splat langsung di HP.
- Sejak Agustus 2024 Scaniverse mengekspor splat dalam format **SPZ**, format terbuka berlisensi MIT
  ([pengumuman](https://scaniverse.com/news/spz-gaussian-splat-open-source-file-format),
  [kode spz](https://github.com/nianticlabs/spz)).
- Menurut forum komunitas Scaniverse, ekspor ada di *Library → pilih hasil scan → Share → Export Model*, dengan
  pilihan SPZ atau PLY ([utas forum](https://community.scaniverse.com/t/ply-mesh-like-luma-ai/1122)).
  **Cek lagi di versi aplikasi yang kamu pakai.** Nama menu bisa berubah, dan panduan ini tidak diuji di HP.

Alat lain boleh dipakai selama hasilnya **PLY Gaussian splat 3DGS**: tiap vertex punya kolom `f_dc_0..2`,
`opacity`, `scale_0..2`, dan `rot_0..3` (daftar alat:
[PlayCanvas, recommended tools](https://developer.playcanvas.com/user-manual/gaussian-splatting/creating/recommended-tools/)).
PLY *point cloud* biasa (hanya `x y z` + warna) **bukan** splat dan akan ditolak oleh `tools/ply_to_splat.py`.

## 2. Memotret kamar (praktik umum capture splat)

- **Cahaya tetap.** Nyalakan lampu kamar, tutup tirai kalau matahari bergerak cepat, dan jangan menyalakan atau
  mematikan lampu di tengah capture.
- **Kamar diam.** Tidak ada orang lewat, kipas berputar, atau tirai bergoyang. Benda yang bergerak jadi kabut.
- **Gerak pelan dan tumpang tindih.** Jalan memutar kamar dengan HP setinggi dada. Ulangi satu putaran setinggi
  lutut dan satu lagi setinggi kepala, dengan kamera mengarah ke tengah kamar dan ke tiap sudut.
- **Jangan lupa** plafon, lantai di bawah kasur, kamar mandi (pintu terbuka), dan bagian belakang pintu.
- **Hindari** cermin dan kaca besar, karena pantulan menghasilkan "ruang palsu" di balik kaca. Kalau tidak bisa
  dihindari, terima saja bahwa area itu tidak rapi.
- **Ukuran:** satu kamar biasanya beberapa ratus ribu sampai beberapa juta splat. Game memotong ke batas preset
  (Rendah 150 rb, Sedang 300 rb, Tinggi 600 rb, splat terpenting dulu), jadi capture besar tetap bisa dipakai.

## 3. Ubah ke `.splat`

Kalau ekspornya SPZ, ubah ke PLY dulu, misalnya dengan **SplatTransform** dari PlayCanvas
([format splat](https://developer.playcanvas.com/user-manual/gaussian-splatting/formats/)). Lalu:

```bash
# cek kolomnya (harus ada f_dc_*, opacity, scale_*, rot_*)
python3 tools/ply_to_splat.py scan_kamar01.ply --info

# ubah: 600 rb splat terpenting (batas preset Tinggi), 32 byte per splat ≈ 19 MB
python3 tools/ply_to_splat.py scan_kamar01.ply -o assets/splat/kamar01.splat --max 600000
```

Format keluaran sama dengan `convert.py` di [antimatter15/splat](https://github.com/antimatter15/splat) (MIT):
- 32 byte per splat: posisi f32×3, skala f32×3 (sudah `exp`), warna RGBA u8, kuaternion u8×4 (w, x, y, z);
- diurutkan menurun berdasarkan volume × opasitas.

Keluarannya sudah dicek **byte demi byte sama** dengan `convert.py` asli (100 rb splat acak).

Berkas > 25 MB sebaiknya tidak di-commit. Pakai `--max 300000` (≈ 9,6 MB) untuk repo, simpan versi besar sebagai
`*.local.splat` (di-*ignore* git), dan uji lewat `?splat=assets/splat/x.local.splat`.

## 4. Pasang di game

1. `js/config.js` › `CONFIG.SPLAT`: set `FILE: 'assets/splat/kamar01.splat'` dan **`SYNTHETIC: false`** (label
   "data uji sintetis" hilang).
2. Jalankan game → menu utama → **Mode Foto Asli**.
3. **Penyelarasan** (desktop). Capture punya titik nol, arah, dan skala sendiri, jadi splat harus digeser agar
   menimpa model:
   - klik *Penyelarasan*. Mode *Bandingkan* ikut menyala, dan slider *Splat* mengatur transparansi;
   - atur **Rotasi Y** dulu supaya dinding sejajar, lalu **Skala** (bandingkan tinggi pintu: model 2,10 m),
     lalu **Posisi**. Rotasi X/Z hanya bila lantai capture miring;
   - geser slider ke 0 % / 100 % untuk mengecek tepi kasur, lemari, dan kusen pintu.
4. **Ekspor alignment.json** → simpan sebagai `assets/splat/alignment.json` (berkas ini dibaca setiap mode dimulai)
   → commit.

`alignment.json`:

```json
{ "format": "kos-splat-alignment/1", "file": "assets/splat/kamar01.splat",
  "position": [x, y, z], "rotationDeg": [rx, ry, rz], "rotationOrder": "XYZ", "scale": s }
```

Artinya: titik splat `p` → `T(position) · R_XYZ(rotationDeg) · S(scale) · p` dalam koordinat model (meter).

## 5. Data uji sintetis (yang dipakai sekarang)

`assets/splat/uji_sintetis_kamar01.splat` dibuat dari **model 3D** kamar 01, bukan foto. Cara membuat ulang:

```bash
node tools/make_test_ply.mjs /tmp/kamar01.ply --room 01 --tiers 150000,150000,300000 --seed 1   # butuh server :8123
python3 tools/ply_to_splat.py /tmp/kamar01.ply -o assets/splat/uji_sintetis_kamar01.splat --max 300000
python3 tools/ply_to_splat.py /tmp/kamar01.ply -o assets/splat/uji_sintetis_kamar01_600k.local.splat
```

Cara kerjanya:
- **Sampel permukaan.** Mengambil sampel permukaan yang terlihat dari dalam kamar dan kamar mandinya. Sampel
  bertingkat per luas memakai deret R2 dengan jitter.
- **Bentuk splat.** Tiap titik menjadi cakram Gaussian pipih yang sejajar permukaan.
- **Warna.** Warna material × tekstur (level mip sesuai ukuran splat) × bayangan sederhana.
- **Keterbatasan.** Tidak ada pencahayaan game (lampu, bayangan, AO) dan tidak ada kaca, jadi jendela tampak
  gelap. Karena itu data ini **hanya untuk menguji renderer**, bukan pengganti foto.
