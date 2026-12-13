# Laporan Step 4: fitur tambahan

Branch `feat/step4-features` (dari `main` setelah PR #1). Rencana: `docs/STEP4_PLAN.md`.

## Ringkasan akhir (F0–F9)

Fase F0–F9 selesai dengan satu commit per fase. Urutannya F0 → F1 → F2 → F3 → F4 → F7 → F5 → F8 → F6 → F9.

**Uji akhir:**

- selftest **284/284** (Sedang, bawaan) dan **284/284** (Tinggi);
- Rendah 269/284: 15 sisanya adalah uji fungsi fitur yang dimatikan preset Rendah, dibuktikan mati oleh grup `preset`;
- `test.html` **54/54**;
- console 0 error di semua konfigurasi.

Checklist per preset + HP ada di Fase F9.

| Fase | Commit | Isi | Status |
|---|---|---|---|
| F0 | `6b33742` | `postfx.js` menjadi satu-satunya titik render layar; rencana `STEP4_PLAN.md` | PASS |
| F1 | `086dd3d` | Ambient occlusion N8AO 2.1.1 (CC0, di-vendor): Sedang setengah resolusi, Tinggi penuh, Rendah mati; F6 = debug | PASS |
| F2 | `a7e1c17` | Harga & status 8 kamar (`rooms_info.json`), kartu kamar, plat pintu berwarna, booking WhatsApp (nonaktif sampai nomor asli diisi), deep link `?room=` | PASS (data: placeholder) |
| F3 | `e96e170` | Mode Pemilik (`#admin`, PIN yang terang-terangan **bukan** pengaman): ubah data, impor/ekspor JSON | PASS |
| F4 | `6a8d83b` | Kuesioner SUS + 3 butir kos, skor & statistik, rekap CSV, protokol uji kegunaan | PASS (teks SUS Indonesia: placeholder; uji kegunaan belum) |
| F7 | `8ffe730` | Cuaca cerah/berawan/hujan/badai: hujan GPU, awan, permukaan basah, kilat, suara; analisis Step 3 tetap untuk langit cerah | PASS |
| F5 | `85d5db2` | Tur sinematik 75 s (jalur dari objek dunia, 7 tata letak) + rekam `tur-kos.webm` 1920×1080 | PASS |
| F8 | `ac95514` | Kontrol layar sentuh: joystick nipplejs (MIT), swipe, tombol Interaksi/Kamera/Menu, preset HP (Rendah + DPR 1) | PASS (emulasi; HP asli belum) |
| F6 | `1d2c15d` | Mode Foto Asli: renderer Gaussian splat sendiri (EWA, worker counting sort, batas 150/300/600 rb), Bandingkan, Penyelarasan, `ply_to_splat.py`, panduan capture | PASS (data: **sintetis**; capture asli belum) |
| F9 | (commit ini) | Laporan akhir, checklist preset + HP, grup uji `preset`, perbaikan resolusi dinamis | PASS |

**Performa** (headless, GPU laptop NVIDIA AD107M, 1920×1080 @ 1,25, Sedang, pose Step 3; tabel lengkap di F9):
- **Sedang:** 49–53 fps di pose Step 3; `main` (akhir Step 3) 53–56 fps. Selisihnya seluruhnya dari AO: dengan AO
  dimatikan, HEAD sama dengan `main`.
- **Rendah:** 112–130 fps.
- **Tinggi:** 48–51 fps.
- **HP emulasi:** 183–241 fps. Ini GPU laptop, bukan HP.
- **Mode Foto Asli:** 1 draw call; Sedang 300 rb splat 59 fps, Tinggi 600 rb 51 fps (F6).

**Belum selesai karena butuh data atau perangkat nyata** (semua terdaftar di `docs/TODO_DATA.md`; tidak ada yang
dikarang):

- harga, deposit, tanggal, luas kamar, nama dan nomor WhatsApp pemilik (F2);
- PIN pemilik (F3);
- teks SUS bahasa Indonesia dari Sharfina & Santoso (2016) dan sesi uji kegunaan (F4);
- uji di HP Android asli (F8);
- capture Gaussian splat kamar sungguhan (F6).

Semua fitur bisa dimatikan lewat `CONFIG.FEATURES.<nama>` dan preset kualitas. Pustaka baru hanya N8AO (CC0) dan
nipplejs (MIT), keduanya di-vendor dan tercatat di `js/data/credits.js`.

## Cara mengukur

- **Perf:** `node tools/perf.mjs --set step3 --jam 12:00 --cool 10000 --quality sedang`, Chrome headless dengan GPU
  asli (NVIDIA AD107M), 1920×1080 @ DPR 1,25 (bawaan alat; versi awal laporan ini salah menulis 1280×720), keadaan
  tunak.
  - Draw call dan segitiga dihitung per frame layar penuh. Sejak F0 alat ini merender lewat `postfx.render()`, jadi
    pass efek (AO) ikut terhitung.
  - Seperti dicatat di Step 3 L8, fps headless tidak membuktikan target ≥ 50 fps di laptop asli. Yang dibandingkan di
    sini adalah selisih sebelum/sesudah tiap fase.
- **Uji:** `node tools/selftest.mjs` (semua grup Step 2–4) dan `node tools/testpage.mjs` (`test.html`, unit test),
  console 0 error.

## Fase F0 — Prasyarat & pipeline render — PASS

Semua prasyarat sudah ada dari Step 2/3, jadi tidak ada versi minimal yang perlu dibuat (tabel lengkap di
`docs/STEP4_PLAN.md`):

- zona pemain: `zones.here`;
- menu utama, jeda, pengaturan;
- preset Rendah/Sedang/Tinggi;
- jam dunia.

Yang ditambah:

- **`js/core/postfx.js`**, satu-satunya tempat render layar.
  - `main.js` memanggil `postfx.render()`. Tanpa efek aktif isinya tetap `renderer.render(scene, camera)`, jadi tanpa
    biaya tambahan.
  - Saat composer berjalan, `renderer.info.autoReset` dimatikan sementara dan info di-reset sekali per frame. Tanpa
    itu, draw call yang terbaca hanya pass terakhir composer (1).
- **`CONFIG.FEATURES`**: 8 flag (`ao`, `booking`, `admin`, `sus`, `cinematic`, `splat`, `weather`, `touch`).
- **`tools/perf.mjs`**: render-ms dan draw call diukur lewat `postfx.render()`.
- **`js/debug/selfTest4.js`**: modul uji Step 4, digabung ke `TESTS`. Grup `postfx` berisi 2 uji.

**Hasil:**
- selftest 177/177;
- `test.html` 12/12;
- console 0 error.

| Pose (12:00, Sedang) | fps sebelum → sesudah | draw call | segitiga |
|---|---|---|---|
| koridor-spawn | 52,1 → 52,8 | 284 → 284 | 2.827.012 |
| kamar-01 | 53,0 → 53,8 | 186 → 186 | 912.286 |
| denah-lt1 | 52,1 → 52,0 | 406 → 406 | 5.001.728 |

## Fase F1 — Ambient occlusion (N8AO) — PASS

### Vendor & import

- `vendor/n8ao/N8AO.js` = `dist/N8AO.js` paket npm `n8ao` 2.1.1, tanpa perubahan. Lisensinya: berkas `LICENSE` di
  paket adalah **CC0 1.0** (package.json menulis ISC). Catatan di `vendor/n8ao/README.md` dan kredit.
- **Hasil pemeriksaan import** (diminta spesifikasi):
  - `three` → sudah di-vendor.
  - `three/examples/jsm/postprocessing/Pass.js` → importmap baru `"three/examples/jsm/": "./vendor/three/addons/"`.
    URL hasilnya sama dengan `three/addons/...`, jadi N8AO dan `EffectComposer` memakai **kelas `Pass` yang sama**.
  - **`postprocessing` (pmndrs)** → hanya dipakai `N8AOPostPass`. Pustaka itu tidak di-vendor. Importmap memetakannya
    ke `vendor/n8ao/postprocessing-stub.js` yang hanya mengekspor kelas `Pass` kosong; kalau `N8AOPostPass` tetap
    dipakai, stub itu melempar error yang jelas. Proyek memakai `N8AOPass` (three).
- Addon three r163 yang di-vendor: `EffectComposer`, `Pass`, `ShaderPass`, `MaskPass`, `OutputPass`, `RenderPass`,
  `CopyShader`, `OutputShader`, `FXAAShader`. `three.module.js` dari npm 0.163.0 identik byte-per-byte dengan yang sudah
  ada. `vendor/three/LICENSE` ditambahkan.

### Pipeline (`js/render/ao.js`)

```text
EffectComposer → N8AOPass(scene, camera, w, h)   scene → target HalfFloat linear, AO + denoise (tanpa RenderPass)
               → OutputPass                      tone mapping ACES + exposure Step 3 + sRGB, satu kali
               → OverlayPass                     berkas cahaya & debu Step 3 di ruang tampilan (lihat di bawah)
               → FXAA                            antialias (MSAA hardware hilang karena scene di render target)
```

| Keputusan | Alasan |
|---|---|
| `gammaCorrection = false` | OutputPass sudah mengonversi ke sRGB. Diuji: luminans rata-rata jalur composer tanpa AO vs render langsung beda **0,1 %** (gamma dobel akan memucatkan gambar jauh lebih besar). |
| `aoRadius 0.5`, `distanceFalloff 1.0`, `intensity 2.5`, `setQualityMode('Medium')` sekali | Angka spesifikasi. Sampel/denoise tidak diubah setelah start, sehingga shader AO tidak dikompilasi ulang. |
| Rendah mati · Sedang `halfRes` · Tinggi penuh | Kunci `ao` di `QUALITY.PRESETS`. Composer dibuat malas: preset Rendah tidak pernah membuat render target AO. Ada juga kotak centang "Ambient occlusion" di Pengaturan. |
| **Deteksi transparansi N8AO dimatikan** | Bawaannya, N8AO menelusuri **seluruh scene tiap frame** dan menyalakan `transparencyAware` karena ada kaca. Akibatnya objek transparan dirender ulang ke 2 target tambahan (+±20 draw call) dan komposit-nya menghapus berkas cahaya aditif. AO sekarang dihitung dari kedalaman objek opak saja. |
| **OverlayPass untuk berkas cahaya** | Berkas cahaya Step 3 (L5) disetel dengan blending aditif di ruang tampilan (shader layar: tone mapping + sRGB, lalu dijumlah). Di jalur AO, blending terjadi di ruang linear sebelum tone mapping, sehingga berkas hampir tak terlihat (terlihat di screenshot pertama). Berkas & debu kini dipindah ke layer 4 selama jalur AO aktif. Setelah OutputPass, kedalaman scene disalin dari target N8AO (berkas tetap tertutup dinding), lalu keduanya dirender dengan program layar (trik `isXRRenderTarget` + sRGB dari pengukur terang L6). Hasilnya: kontribusi berkas ke luminans +3,41 vs +3,66 tanpa AO, tanpa program shader baru. |
| FXAA setelah OutputPass | README N8AO: "hardware antialiasing does NOT work with ambient occlusion". FXAA adalah pass 1 draw call (SMAA butuh 3 pass). |
| Ukuran ikut resize & resolusi dinamis | Tiap frame dicek ukuran + pixel ratio renderer, lalu `composer.setPixelRatio/setSize` (ikut ke `n8ao.setSize`) dan resolusi FXAA. Diuji dengan pixel ratio 0,8. |
| Warmup shader render target | Varian shader render target (tanpa tone mapping, keluaran linear) disiapkan di balik layar muat (29 program, ±20 ms). Denah juga menyiapkan varian bidang potongnya, sehingga toggle AO tidak memicu kompilasi. |
| `F6` (debug) + folder lil-gui "AO (F6)" | Membandingkan nyala/mati. Tampilan: Combined / AO / No AO / Split; intensitas & radius bisa digeser. |

Kaca jendela di jalur AO sedikit lebih terang (luminans rata-rata pandangan ke jendela +3 %), karena kaca transparan
juga di-blend di ruang linear. Kaca tidak dipindah ke overlay karena perlu ditutup objek di belakangnya, dan
selisihnya kecil.

### Bukti visual

Kamar 01, 21 Desember 16:30, first person, Sedang:

| Tanpa AO | Dengan AO | Buffer AO saja (lil-gui "AO") |
|---|---|---|
| ![](img/ao_before.png) | ![](img/ao_after.png) | ![](img/ao_only.png) |

Sudut dinding–plafon, lantai–dinding, dan sela lemari menggelap. Warna tidak pucat dan tidak lebih gelap secara
umum: luminans rata-rata turun 4,8 %, hanya di sudut. Berkas cahaya sore dari jendela barat tetap terlihat.

### Uji (`node tools/selftest.mjs --groups ao`, 9 uji)

1. pipeline N8AOPass → OutputPass → OverlayPass → FXAA, tanpa RenderPass;
2. konfigurasi (gamma, radius, falloff, intensitas, Medium = 16/8 sampel, deteksi transparansi mati);
3. composer tanpa AO ≈ render langsung (0,1 %);
4. AO hanya menggelapkan (95,2 % luminans);
5. berkas cahaya tetap tampil (kontribusi +3,41 vs +3,66);
6. ukuran ikut pixel ratio;
7. preset Rendah/Sedang/Tinggi;
8. `F6`;
9. lampu tetap 8 dan program shader tidak bertambah saat toggle.

**Hasil:**
- selftest **186/186**;
- `test.html` 12/12;
- console 0 error.

### Performa (12:00, keadaan tunak)

| Pose | Sedang F0 (tanpa AO) | Sedang F1 (AO ½ res) | Tinggi AO mati | Tinggi AO penuh |
|---|---|---|---|---|
| koridor-spawn | 52,8 fps · 284 dc · 1,4 ms | 55,3 fps · 292 dc · 1,5 ms | 56,9 fps · 284 dc · 2,0 ms | 52,4 fps · 291 dc · 1,7 ms |
| kamar-01 | 53,8 fps · 186 dc · 1,1 ms | 51,2 fps · 195 dc · 2,0 ms | 56,7 fps · 186 dc · 1,0 ms | 47,0 fps · 194 dc · 1,8 ms |
| denah-lt1 | 52,0 fps · 406 dc · 1,8 ms | 53,7 fps · 414 dc · 2,0 ms | 55,7 fps · 406 dc · 1,8 ms | 53,1 fps · 413 dc · 2,2 ms |

*dc = draw call per frame; ms = render + `gl.finish` median.*

- **Draw call:** AO menambah 7–9 per frame (scene sekali + pass AO/denoise/komposit, OutputPass, overlay, FXAA).
- **Waktu render GPU:** naik ±0,1–1,0 ms di GPU ini.
- **fps headless:** selisihnya umumnya masih di dalam derau ±3 fps. Penurunan jelas hanya di kamar-01 Tinggi (56,7 → 47,0).

## Fase F2 — Harga, ketersediaan, booking WhatsApp — PASS

### Data (`js/data/rooms_info.json` + `js/data/roomStore.js`)

- Skema per kamar mengikuti spesifikasi:
  - `number`, `floor`, `type`, `price_month`, `price_week|null`, `deposit`;
  - `status` (tersedia/dipesan/terisi), `available_from` (YYYY-MM-DD), `size_m2`, `facilities`, `notes`;
  - plus `contact {owner_name, wa_number}`.
- Dimuat dengan `fetch` paralel dengan model. Validasi skema berlaku untuk berkas bawaan, impor JSON (F3), dan
  formulir pemilik (F3; mode `strict` = harga wajib > 0).
- **Tanpa data karangan:**
  - Harga, deposit, ukuran, tanggal = `null`, tampil sebagai `[ISI HARGA]`, `[ISI DEPOSIT]`, `[ISI UKURAN]`, `[ISI TANGGAL]`.
  - Kontak = `[ISI NAMA PEMILIK]` / `62XXXXXXXXXX`.
  - Harga contoh Step 2 (Rp1,2–1,8 juta di `rooms_info.js`) dihapus.
  - Fasilitas **diturunkan dari model 3D**, `export/rooms.json` + `export/layouts.json`:
    - KM dalam, jenis toilet, shower, kasur, lemari, meja & kursi, nakas/rak;
    - AC hanya untuk tipe yang modelnya punya unit AC (Twin, Double, Single Plus; **Single tidak**).
    - Fasilitas yang tidak terlihat di model (Wi-Fi, listrik, air, parkir) tidak ditulis.
  - Semua masuk `docs/TODO_DATA.md`.
- **Override pemilik** (F3): disimpan di localStorage `kos.rooms.v1` **per field**. Field yang tidak diubah tetap
  mengikuti berkas JSON bila tim memperbaruinya. Semua akses localStorage memakai try/catch; diuji dengan `setItem`
  yang melempar error, perubahan tetap berlaku di sesi itu.

### WhatsApp

- `normalizeWaNumber()` mengikuti format click-to-chat (`https://wa.me/<nomor>?text=…`): nomor internasional lengkap,
  hanya digit, tanpa `+`/`0` di depan.
- Contoh normalisasi:

  | Masukan | Hasil |
  |---|---|
  | `08xx`, `+62 8xx-xxx`, `62 8xx` | `628…` |
  | `0062…` | `62…` |
  | `8xx` (tanpa 0) | `628…` |
  | `+62 08xx` (salah ketik umum) | `628…` |
  | placeholder `62XXXXXXXXXX`, panjang di luar 10–15 digit (E.164) | `null` |

  Diuji dengan 16 kasus.
- **Pesan:**
  - Templatenya di `CONFIG.BOOKING.TEMPLATE`: `Halo [owner_name], saya tertarik dengan Kamar [nomor] (Rp[harga]/bulan) mulai [tanggal]. Nama saya [nama].`
  - Kamar terisi memakai `WAITLIST_TEMPLATE`.
  - Teks di-encode dengan `encodeURIComponent` dan dibuka di tab baru (`window.open(…, '_blank', 'noopener')`).
- **Tombol booking nonaktif** selama nomor pemilik masih placeholder, dengan keterangan cara mengisinya. Jadi tidak ada
  pesan yang terkirim ke nomor karangan.

### Kartu kamar (`js/ui/roomCard.js`)

| Tempat | Perilaku |
|---|---|
| Tur | Kartu ringkas di kiri bawah saat masuk kamar, **sekali per kamar per tur**, berisi harga, badge status, dan tanggal tersedia. `B` membuka kartu detail, `X` menutup. Kiri atas dipakai kartu profil cahaya Step 3. |
| Kartu detail (modal) | Isi: harga/bulan (+/minggu bila ada), lantai, ukuran, deposit, tanggal tersedia, chip fasilitas, catatan, dan profil cahaya Step 3. Form booking: nama + tanggal mulai (bawaan = tanggal tersedia atau hari ini). Status `terisi` → tombol jadi **"Tanya daftar tunggu"**. Ada tombol **"Bagikan kamar ini"** dan "Masuk tur di depan pintu" (bila dibuka dari denah/daftar). Esc menutup dan kembali ke layar sebelumnya. |
| Denah 3D | **Hover:** tooltip berisi status, harga, tanggal, dan profil cahaya. **Klik:** kartu detail. Dulu klik langsung memasukkan tur; langkah itu kini tombol di kartu, dan uji Step 2 disesuaikan. |
| Menu utama & jeda | **"Daftar Kamar"**: tabel 8 kamar. Klik judul Harga/Status untuk mengurutkan naik/turun (placeholder selalu di bawah). Klik baris membuka detail. |
| Plat pintu | Strip bawah berwarna status: hijau tersedia, kuning dipesan, merah terisi. Kanvas plat digambar ulang saat data berubah (`texture.needsUpdate`), tanpa material/program baru. |

| Kartu di tur | Kartu detail + booking |
|---|---|
| ![](img/f2_kartu_tur.png) | ![](img/f2_detail.png) |

| Daftar Kamar (urut status) | Tooltip denah | Plat pintu 03 "terisi" |
|---|---|---|
| ![](img/f2_daftar.png) | ![](img/f2_denah.png) | ![](img/f2_plat.png) |

Status dipesan/terisi di screenshot hanya **contoh sesi uji**; data repo tetap "tersedia" semua.

### Deep link & tautan bagikan

- `?room=03` (atau `?room=3`) → setelah dimuat, langsung tur di depan pintu kamar 03.
  - Di luar mode uji muncul penghalang "klik untuk melanjutkan", karena pointer lock butuh gesture.
- `?time=16:30` (atau `16.30`) → jam diatur sebelum gedung dirakit.
- Nilai yang salah diabaikan, mis. kamar 09 atau jam 25:00.
- "Bagikan kamar ini" membuat `…/?room=03&time=<jam sekarang>`:
  - disalin lewat Clipboard API;
  - tanpa konteks aman (mis. dibuka via IP LAN tanpa HTTPS): teks dipilih + `execCommand('copy')`, dan link tetap
    ditampilkan untuk disalin manual.
- Diverifikasi end-to-end dengan URL `?uji&room=03&time=16:30`: jam 16:30, pemain tepat di pose pintu 03 (jarak 0,000).

### Uji

- **`test.html`** (uji unit murni, **20/20**) — 8 uji baru di `js/data/__tests__.js`:
  - normalisasi WA;
  - `wa.me` + encoding;
  - template pesan;
  - validasi kamar (14 kasus);
  - validasi berkas/kontak;
  - format placeholder;
  - deep link;
  - store (override per field, ekspor→impor, impor salah ditolak utuh, reset).
- **Grup `booking`** di selftest (10 uji):
  1. uji unit;
  2. skema berkas bawaan;
  3. warna strip plat dibaca dari piksel kanvas (program shader tetap);
  4. kartu sekali per kamar per tur;
  5. `B` → detail, Esc kembali ke tur tanpa menu jeda;
  6. booking: tombol mati untuk placeholder, URL `wa.me/6281234567890?text=…` dan isi pesan persis, nama wajib, daftar
     tunggu, isi form bertahan saat data berubah;
  7. bagikan;
  8. Daftar Kamar: urutan naik/turun/status, Esc bertahap detail → daftar → jeda;
  9. denah → detail → "Masuk tur" di depan pintu 02;
  10. deep link `?room=07` + localStorage rusak.
  - `window.open` diganti tiruan selama uji, jadi tidak ada tab WhatsApp yang dibuka.
- **Uji Step 2 yang disesuaikan:**
  - tooltip denah kini harus memuat status + harga (placeholder atau angka), bukan "Rp 1.650.000";
  - klik kamar 07 → kartu → "Masuk tur";
  - urutan tombol menu mengabaikan tombol Step 4.

**Hasil:**
- selftest **196/196**;
- `test.html` **20/20**;
- console 0 error.

### Performa (Sedang, 12:00)

| Pose | F1 | F2 |
|---|---|---|
| koridor-spawn | 55,3 fps · 292 dc | 54,1 fps · 292 dc |
| kamar-01 | 51,2 fps · 195 dc | 51,2 fps · 195 dc |
| denah-lt1 | 53,7 fps · 414 dc | 53,9 fps · 414 dc |

F2 tidak menambah objek 3D: draw call dan segitiga identik. Strip status hanya mengubah isi kanvas plat yang sudah ada.

## Fase F3 — Mode Pemilik — PASS

### Akses & kejujuran soal keamanan

- **Akses:** `#admin` (saat dimuat dan saat `hashchange`) atau **Pengaturan → Mode Pemilik**.
- **PIN:** dari `CONFIG.ADMIN.PIN`. Menutup panel menghapus `#admin` dari URL (`history.replaceState`), sehingga muat
  ulang tidak membuka panel lagi. Tombol "Kunci" mengunci ulang.
- **PIN bukan keamanan**, dan ini ditulis terang di tiga tempat:
  - layar PIN dan panel ("PIN ini bukan pengaman … Perubahan tersimpan di browser ini saja …");
  - README bagian *Mode Pemilik*;
  - `docs/OWNER_GUIDE.md`.
  - Alasannya: proyek ini situs statis tanpa server, jadi PIN ada di kode yang terkirim ke pengunjung dan data hanya
    di localStorage browser pemilik.

### Panel (`js/ui/ownerPanel.js`, modal `pemilik`)

| Tab | Isi |
|---|---|
| **Kamar** | 8 tombol kamar (titik warna status, tanda `•` bila diubah). Form: status, tanggal tersedia, harga/bulan, harga/minggu, deposit, ukuran, fasilitas (satu per baris), catatan. Tipe & lantai hanya ditampilkan (dari model 3D). "Kembalikan kamar ini ke bawaan". |
| **Kontak** | Nama pemilik + nomor WhatsApp. **Pratinjau langsung** saat mengetik: nomor ternormalisasi + link `https://wa.me/…` yang bisa diklik untuk mencoba. Nomor disimpan dalam bentuk ternormalisasi. |
| **Data** | Ringkasan perubahan. **Ekspor JSON** (Blob `application/json` + `<a download="rooms_info.json">`). **Impor JSON** (`<input type=file>`; diperiksa `validateData`: JSON rusak / skema salah → ditolak **utuh**). **Reset ke default** dua klik (jendela 4 s) tanpa `confirm()`, karena dialog modal browser memblokir otomasi uji. |

- **Validasi (mode strict):**
  - harga/bulan wajib > 0;
  - tanggal wajib dan valid;
  - status dari daftar;
  - deposit ≥ 0;
  - ukuran > 0;
  - nomor WA harus bisa dinormalisasi.
- **Masukan ramah pengguna Indonesia:** `parseRupiah` menerima `1500000` / `1.500.000` / `Rp 1.500.000`, dan menolak
  `1,5 juta` dengan pesan contoh. `parseDecimal` menerima `12,5`. Semua kesalahan tampil sekaligus; tidak ada yang
  disimpan bila ada satu yang salah.
- **Tampil langsung:** simpan → `store.update` → event → plat pintu digambar ulang, kartu/daftar/tooltip denah
  dirender ulang. Halaman tidak perlu dimuat ulang.
- **Penyimpanan:** bawaan `rooms_info.json` + override per field di localStorage (`kos.rooms.v1`, try/catch, dari F2).

![Form kamar](img/op_kamar.png)

Screenshot lain ada di `docs/OWNER_GUIDE.md`: layar PIN, kesalahan form, kontak, data.

### Uji (`node tools/selftest.mjs --groups admin`, 7 uji)

1. **Akses + PIN:**
   - Pengaturan → Mode Pemilik → layar PIN; PIN salah ditolak, PIN benar membuka;
   - teks "bukan pengaman" & "browser ini saja" ada;
   - **tampilan terhitung** form PIN `display:none` setelah dibuka;
   - Esc kembali ke Pengaturan.
2. **`#admin`:** membuka panel; menutup menghapus hash.
3. **Penolakan form:** harga 0, negatif, `1,5 juta`, tanggal kosong, status siluman (opsi disuntikkan ke `<select>`);
   data tidak berubah.
4. **Simpan sah** (`Rp 1.250.000`, deposit `500.000`, ukuran `12,5`):
   - plat jadi kuning (dibaca dari piksel kanvas);
   - tooltip denah dan Daftar Kamar memuat Rp1.250.000;
   - localStorage berisi override per field;
   - "kembalikan ke bawaan" berfungsi.
5. **Kontak:** nomor salah ditolak (pratinjau merah); `+62 812-3456-7890` → pratinjau `wa.me/6281234567890`; simpan →
   tombol booking di kartu kamar aktif.
6. **Data:**
   - ekspor (skema sah);
   - impor JSON rusak & skema salah ditolak utuh;
   - impor berkas sah lewat `<input type=file>` (DataTransfer) diterapkan;
   - reset dua klik menghapus localStorage.
7. **Jalur unduh asli:** `saveTextFile` membuat Blob `application/json` dan mengklik `<a download="rooms_info.json">`.
   `createObjectURL` dan klik anchor ditiru, jadi tidak ada unduhan.

Dua bug ditemukan dari **screenshot**, bukan dari uji:
- `.op-lock { display:flex }` mengalahkan atribut `hidden`, sehingga form PIN tetap tampil setelah dibuka;
- pesan kesalahan hanya menampilkan kesalahan pertama.

Keduanya diperbaiki, dan uji 1 sekarang memeriksa *computed style*, tidak hanya atribut.

**Hasil:**
- selftest **203/203**;
- `test.html` **21/21** (+1: `parseRupiah`/`parseDecimal`);
- console 0 error.

### Performa (Sedang, 12:00)

| Pose | F2 | F3 |
|---|---|---|
| koridor-spawn | 54,1 fps · 292 dc | 54,6 fps · 292 dc |
| kamar-01 | 51,2 fps · 195 dc | 51,7 fps · 195 dc |
| denah-lt1 | 53,9 fps · 414 dc | 54,0 fps · 414 dc |

Panel pemilik hanya DOM, jadi draw call tidak berubah.

## Fase F4 — Penilaian SUS — PASS (alat siap; uji kegunaan belum dilaksanakan)

### Kuesioner (`js/ui/susForm.js`, modal `sus`)

- **Bagian A:** 10 butir SUS skala 1–5. Teks Indonesia = **placeholder**
  `[ISI DARI SHARFINA & SANTOSO 2016 — butir n]`, teks asli Brooke (1996) sebagai keterangan kecil di bawahnya.
  - AI tidak menerjemahkan butir sendiri: SUS adalah skala tervalidasi, dan terjemahan bebas bisa mengubah maknanya.
    Teks harus disalin dari adaptasi Sharfina & Santoso (2016) (`docs/TODO_DATA.md`).
- **Bagian B:** 3 butir tambahan tentang kos (membayangkan kamar, menemukan harga/ketersediaan, minat menghubungi).
  - Dibuat tim, ditandai "tidak dihitung dalam skor SUS", boleh kosong.
- **Isian lain:** peran responden (calon penyewa / penyewa / pemilik / lainnya, wajib) dan komentar bebas (opsional).
- **Akses:** menu utama dan menu jeda → **Beri Penilaian**. API `show({ reason: 'tur' })` sudah disiapkan untuk F5;
  layar itu menampilkan kalimat "Tur sinematik selesai…".
- **Validasi:** butir SUS yang belum dijawab ditandai merah dan disebutkan nomornya; peran wajib.
- **Setelah kirim:** skor SUS responden + interpretasi + catatan "bukan persentase". Tombol **"Isi lagi (responden
  berikutnya)"** untuk sesi uji di satu perangkat.
- **Penyimpanan:** localStorage `kos.sus.v1`. Bila penyimpanan gagal, respons tetap diterima di sesi itu dan responden
  diberi peringatan.

| Form | Rekap di Mode Pemilik |
|---|---|
| ![](img/sus_form.png) | ![](img/sus_rekap.png) |

**Angka di screenshot rekap = 5 respons uji buatan** (dibuat otomatis untuk memperlihatkan tampilan), bukan hasil uji
kegunaan.

### Skor & statistik (`js/eval/sus.js`, murni)

- `susScore`: butir ganjil = jawaban − 1, butir genap = 5 − jawaban, jumlah × 2,5. Jawaban tidak lengkap, di luar
  1–5, atau pecahan → `null`.
- `interpret`:
  - ≥ 68 di atas rata-rata (Sauro 2011);
  - 50–68 di bawah rata-rata;
  - < 50 perlu perbaikan besar (Bangor dkk. 2008).
- `summarize`:
  - n, rata-rata, **SD sampel (n − 1)**, min–maks;
  - per butir: rata-rata jawaban + kontribusi skor 0–4 setelah pembalikan arah;
  - butir kos: rata-rata, abaikan kosong;
  - jumlah per peran, komentar.
  - Respons rusak dihitung terpisah dan tidak ikut dirata-rata.
- **CSV:** RFC 4180 (koma, kutip ganda, CRLF) + BOM UTF-8.
  - Kolom: `id, waktu, peran, sus1–sus10, skor_sus, kos1–kos3, komentar`.
  - Impor mencari kolom lewat judul, jadi urutannya bebas; `skor_sus` dihitung ulang, bukan dipercaya.
  - `mergeResponses` melewati id ganda, sehingga mengimpor CSV yang sama dua kali tidak menggandakan respons.

### Rekap (Mode Pemilik → tab **Penilaian**)

- **Isi rekap:**
  - kartu n / rata-rata / SD / min–maks;
  - interpretasi berwarna, dengan peringatan bila n < 5;
  - tabel 10 butir (teks Brooke) + B1–B3;
  - jumlah per peran;
  - komentar (dilipat).
- **Tombol:**
  - **Ekspor CSV** (`penilaian_sus.csv`);
  - **Impor CSV** (bisa beberapa berkas sekaligus, digabung; baris salah dilaporkan per berkas + nomor baris);
  - **Hapus semua** (dua klik).
- Tab ini dipasang lewat `ownerPanel.addTab()`, jadi rekap ikut terkunci PIN.

### Protokol uji kegunaan (`docs/USABILITY_TEST.md`)

- **Responden:** 5–10 calon/penghuni kos + pemilik.
- **Prasyarat:** teks SUS Indonesia dan data harga/WA sudah diisi.
- **Persetujuan:** naskah sukarela/anonim, tanpa rekaman wajah/suara, pesan WA tidak dikirim.
- **5 tugas calon penyewa** (termurah tersedia, fasilitas kamar 03, sinar sore kamar 05, booking WA kamar 02,
  bagikan link) + 2 tugas pemilik, masing-masing dengan kriteria selesai.
- **Templat hasil:** per responden, ringkasan, daftar masalah + keparahan.
- **Cara membaca skor** + referensi.

**Status: uji belum dilaksanakan; belum ada hasil yang boleh dikutip.**

### Uji

- **`test.html`: 7 uji SUS baru**, total **28/28**:
  1. rumus (8 kasus, termasuk pola yang membedakan ganjil/genap tertukar: 55 vs 45);
  2. masukan tidak sah;
  3. kontribusi & ambang interpretasi (68 / 67,5 / 50 / 47,5);
  4. ringkasan: rata-rata 75, SD 25 untuk skor 50/75/100;
  5. CSV pulang-pergi dengan koma, kutip, baris baru, BOM, kolom terbalik;
  6. CSV salah + gabung ganda;
  7. butir placeholder + teks Brooke.
- **Grup `sus` di selftest** (7 uji):
  1. uji unit;
  2. menu jeda → form 13 butir, Esc kembali;
  3. kirim belum lengkap ditolak (butir 3 & 7 ditandai);
  4. kirim lengkap → 75, terima kasih, localStorage, "Isi lagi";
  5. rekap n/rata-rata/SD + ekspor CSV + impor 2 CSV sekaligus via `<input type=file multiple>`: +2, 2 ganda dilewati,
     baris rusak dilaporkan; rata-rata akhir 78,125 dan SD 21,35, dicek manual;
  6. hapus dua klik;
  7. localStorage gagal → tetap diterima + peringatan.

**Hasil:**
- selftest **210/210**;
- `test.html` **28/28**;
- console 0 error.

### Performa (Sedang, 12:00)

| Pose | F3 | F4 |
|---|---|---|
| koridor-spawn | 54,6 fps · 292 dc | 53,5 fps · 292 dc |
| kamar-01 | 51,7 fps · 195 dc | 51,3 fps · 195 dc |
| denah-lt1 | 54,0 fps · 414 dc | 53,5 fps · 414 dc |

Kuesioner dan rekap hanya DOM, jadi draw call tidak berubah. Selisih fps berada dalam derau pengukuran headless.

## Fase F7 — Cuaca — PASS

Urutan kerja: F0 → F4 → **F7** → F5 → F8 → F6 → F9. F7 didahulukan karena tur sinematik F5 memakai "hujan di akhir".

> **Asumsi langit cerah.** Analisis matahari Step 3 (jam sinar langsung per kamar, L6) dan pengukur terang (indeks
> relatif, L6) **selalu dihitung untuk langit cerah**. Cuaca hanya mengubah tampilan. Selama pengukuran, cuaca
> dinetralkan: hujan, awan, dan kilat disembunyikan, permukaan kembali kering, langit dan kabut kembali cerah. Ini
> diuji: kamar 01 pukul 10:00 saat badai menghasilkan luma 0,6861, sama dengan saat cerah. Kartu profil cahaya kamar
> menampilkan catatan ini selama cuaca bukan Cerah. Jadi angka jam sinar adalah **potensi** sinar pada hari cerah,
> bukan prakiraan hari hujan.

### Status cuaca & transisi (`js/weather/weather.js`, angka di `CONFIG.WEATHER`)

| Cuaca | Matahari | Hemisphere | Turbiditas | Kabut (jarak) | Awan | Hujan | Basah | Kilat |
|---|---|---|---|---|---|---|---|---|
| Cerah | ×1 | ×1 | +0 | ×1 | 0 | 0 | 0 | — |
| Berawan | ×0,3 | ×0,82 | +5 | ×0,85 | 0,72 | 0 | 0 | — |
| Hujan | ×0,06 | ×0,6 | +9 | ×0,45 | 0,96 | 0,7 | 1 | — |
| Badai | ×0,02 | ×0,45 | +11 | ×0,32 | 1 | 1 | 1 | ya |

- **Transisi 7 s** (spesifikasi 5–10 s). Semua parameter diinterpolasi smoothstep.
- **Permukaan basah** punya dinamika sendiri: basah cepat (τ 6 s), kering lambat (τ 30 s). Setelah hujan reda, tanah
  masih basah sebentar.
- **Pilihan manual** ada di panel waktu (T): baris **Cuaca** berisi Cerah / Berawan / Hujan / Badai / **Acak**. HUD jam
  menampilkan ikon cuaca bila bukan Cerah.
- **Mode acak (seeded):**
  - kemendungan = noise nilai 1D yang mulus terhadap waktu permainan absolut (hari × 1440 + menit), periode 180 menit,
    seed 7;
  - sore (14–18) sedikit lebih mendung, meniru hujan sore tropis;
  - ambang 0,42 / 0,66 / 0,86 memilih cuacanya.
  - Hasil 14 hari: cerah 31%, berawan 32%, hujan 25%, badai 12%, sekitar 10 pergantian per hari permainan. Seed sama
    → urutan sama.

### Integrasi dengan pencahayaan Step 3

- **Dua hook di `lightingSystem.update`:**
  - `afterSky`: dipanggil setelah `sky.update`, sebelum bayangan, interior, dan berkas cahaya;
  - `afterLights`: dipanggil setelah interior dan berkas cahaya.
- `sky.update` menghitung langit **cerah** tiap frame. `afterSky` lalu mengalikan hasilnya:
  - matahari & `sky.state.intensity`, sehingga berkas cahaya L5 ikut padam;
  - hemisphere: intensitas, dan warna digeser ke abu-abu;
  - turbiditas, kecerahan langit layar, dan cakram matahari;
  - warna dan jarak kabut;
  - `scene.environmentIntensity` dan exposure (kompensasi adaptasi mata).
- `afterLights` meredupkan isi cahaya jendela (RectAreaLight L4).
- Semua nilai itu diset ulang secara absolut oleh Step 3 tiap frame. Akibatnya pengali tidak menumpuk (diuji 3 frame
  berturut-turut).
- **Satu temuan saat uji:** `skyScale` tadinya uniform bersama antara langit layar dan langit env map. Env map dirender
  di dalam `sky.update`, sebelum hook berjalan, sehingga ikut gelap saat badai dan mengubah hasil pengukur terang
  (0,6601 vs 0,6861). Sekarang langit layar punya uniform `skyScale` sendiri. Env map selalu dari langit cerah dan
  intensitasnya diskalakan lewat `environmentIntensity`.
- Jumlah lampu tetap (aturan #4): 1 hemisphere, 1 directional, 4 point, 2 RectAreaLight, sebelum dan sesudah semua
  cuaca serta kilat.

### Hujan GPU (`js/weather/rain.js`)

- **Satu `LineSegments`** (2 verteks per tetes), satu draw call, tanpa kerja CPU per tetes. Jumlah tetes per preset:
  Rendah 3.000, Sedang 7.000, Tinggi 12.000 (`drawRange`).
- **Posisi dihitung di vertex shader:** `pojok + mod(posisi_awal × kotak + arah × kecepatan × waktu − pojok, kotak)`.
  Tetes terikat ke dunia, tetapi kotak 28×18×28 m selalu mengelilingi kamera. Di menu utama, kotak 46×26×46 m
  berpusat di gedung.
- **Masker atap di shader:** tetes di dalam jejak kamar + koridor atau menara tangga, di bawah puncak atap (8,5 m >
  atap 7,9 m), diciutkan ke luar clip space. Begitu pula tetes di bawah tanah.
- Kepadatan diatur dengan `aRand < uAmount`, tanpa mengubah buffer. Tetes memudar sesuai jarak, dan warnanya ikut
  cahaya langit supaya tidak menyala di malam hari.
- Hujan tampil **hanya di luar dan koridor** (zona `luar`/`koridor`), tidak di kamar dan denah.

### Awan, permukaan basah, kilat, suara

- **Kubah awan** (`clouds.js`):
  - **Tekstur:** fbm 256² dari CanvasTexture, bisa diulang di kedua sumbu, dibuat sekali saat muat.
  - **Pemetaan:** dipetakan sebagai bidang awan, `uv = arah.xz / arah.y`. Hasilnya perspektif lapisan awan yang
    menyempit ke cakrawala, tanpa titik kusut di zenit.
  - **Urutan gambar:** kedalaman di far plane seperti langit Step 3, digambar sesudah langit.
  - **Warna:** warna cakrawala Step 3, jadi ikut jam (siang abu-biru, senja jingga, malam gelap). Bagian tebal gelap
    saat badai.
  - Bintang, bulan, dan cakram matahari diredupkan sesuai tutupan awan.
- **Permukaan basah**, dengan material **clone** (aturan #3). Target: tanah, kerikil, pagar, tanaman/pohon, atap, dan
  batang pohon:
  - **Sedang/Tinggi:** `MeshStandardMaterial` milik cuaca, warna × 0,58, roughness 0,22, pantulan langit 0,35;
  - **Rendah:** clone Lambert asli yang hanya digelapkan (tanpa biaya PBR).
  - Material asli tidak pernah diubah atau di-dispose, dan saat kering mesh memakai material aslinya lagi.
  - Tanah di bawah cakrawala (shader langit) ikut digelapkan.
  - Kedua material basah dipegang dummy tak terlihat, sehingga ikut `renderer.compile` dan warmup AO/denah. Berganti
    cuaca tidak memicu kompilasi shader: program tetap 155 di semua cuaca.
- **Kilat** (`lightning.js`, buatan sendiri):
  - **Bentuk:** midpoint displacement. Ruas dibagi dua 6 kali (65 titik). Titik tengah digeser tegak lurus ruas sejauh
    acak ± panjang × 0,22, dengan amplitudo setengahnya di tiap tingkat, ditambah 2 cabang.
  - **Gambar:** pita menghadap kamera, aditif, tanpa kabut, buffer dialokasikan sekali.
  - **Kilatan:** pola kedip 0,42 s. Hanya menaikkan intensitas hemisphere yang sudah ada (lebih lemah di siang hari),
    kecerahan langit, dan awan. **Tanpa lampu tambahan dan tanpa update peta bayangan** (diuji: penghitung update
    bayangan tetap).
  - `camera.far` per preset hanya 90 / 200 / 400 m. Sambaran sejauh d (280–900 m) digambar pada jarak R ≤ 0,7 × far
    dengan **sudut yang sama** seperti sambaran sungguhan dari dasar awan 500 m.
- **Suara** (`audio.js`, WebAudio prosedural, tanpa berkas audio):
  - **Hujan:** noise putih → highpass 400 Hz → lowpass 7 kHz di luar, 900 Hz di dalam kamar (teredam dinding).
  - **Guntur:** noise coklat → lowpass → amplop, **dijadwalkan d / 343 s** setelah kilat. Contoh: 686 m → 2 s.
  - `AudioContext` baru dibuat setelah gesture pertama (pointerdown/keydown/touchstart).
  - Volume diatur di Pengaturan → **Volume suara cuaca** (0–100%).

### Bukti visual (`docs/img/f7_*.png`, Sedang, 15:00 kecuali disebut lain)

| | |
|---|---|
| ![Cerah](img/f7_cerah.png) | ![Berawan](img/f7_berawan.png) |
| ![Hujan, tanah basah](img/f7_hujan.png) | ![Badai](img/f7_badai.png) |
| ![Kilat siang](img/f7_kilat_siang.png) | ![Kilat malam 20:00](img/f7_kilat_malam.png) |
| ![Koridor lantai 2 saat hujan](img/f7_koridor_hujan.png) | ![Menu utama saat hujan](img/f7_menu_hujan.png) |

Panel waktu dengan baris Cuaca: `img/f7_panel.png`.

### Uji

- **`test.html`: 8 uji cuaca baru** (murni), total **36/36**:
  1. konfigurasi (cerah = netral, transisi 5–10 s);
  2. smoothstep & lerp;
  3. mode acak deterministik, keempat cuaca muncul, ≤ 12 pergantian per hari;
  4. waktu absolut & kemendungan mulus;
  5. noise awan berperiode di x dan y;
  6. midpoint displacement: 65 titik, ujung tetap, deterministik, simpangan terbatas;
  7. pola kilatan;
  8. guntur = jarak / 343.
- **Grup `cuaca` di selftest** (13 uji in-game + 8 unit):
  1. tombol panel waktu, ikon HUD, dan catatan kartu cahaya;
  2. transisi 7 s mulus & monoton;
  3. pengali badai terhadap nilai cerah;
  4. hujan di luar/koridor/menu, tidak di kamar/denah;
  5. **masker atap di GPU**: tetes saja dirender dari atas ke render target → 0 piksel hujan di dalam jejak gedung,
     23.799 piksel di luar;
  6. material basah (dua varian), material asli utuh, kembali kering;
  7. basah cepat / kering lambat;
  8. kilat tanpa lampu, shader, maupun update bayangan baru; hemisphere ×2,13; pita di dalam far plane;
  9. guntur 686 m → 2 s;
  10. ganti cuaca tanpa program shader baru (155 → 155);
  11. pengukur terang badai = cerah;
  12. AudioContext baru ada setelah gesture;
  13. slider volume.
- Uji Step 3 `langit` diperluas: lapisan langit (awan, `userData.skyLayer`) harus digambar sesudah langit, tanpa
  depthWrite.

**Hasil:**
- selftest **231/231**;
- `test.html` **36/36**;
- console 0 error.

### Performa (12:00, `--set cuaca --weather …`)

| Pose (Sedang) | F4 | F7 cerah | F7 hujan | F7 badai |
|---|---|---|---|---|
| koridor-spawn | 53,5 fps · 292 dc | 53,3 · 292 | 53,1 · 293 | 52,9 · 293 |
| kamar-01 | 51,3 · 195 | 51,2 · 195 | 51,0 · 195 | 54,2 · 192 |
| denah-lt1 | 53,5 · 414 | 53,9 · 414 | 54,0 · 414 | 53,7 · 414 |
| halaman-depan | — | 56,7 · 241 | 54,9 · 242 | 54,1 · 242 |

| Pose (Rendah) | F7 cerah | F7 hujan |
|---|---|---|
| halaman-depan | 132,2 · 201 | 127,6 · 202 |
| koridor-spawn | 124,9 · 232 | 123,2 · 233 |

- **Cerah:** tidak ada biaya tambahan (objek cuaca tersembunyi; dua hook hanya mengalikan beberapa angka).
- **Hujan/badai, draw call:**
  - kubah awan +1 (+1.486 segitiga);
  - garis hujan +1 (7.000 segmen di Sedang, hanya di luar/koridor);
  - bulan yang tampak di langit siang tertutup awan −1;
  - saat badai, berkas cahaya + debu di kamar padam −2.
  - Hasil bersih yang terukur: +1 di koridor & halaman, 0 di kamar saat hujan, −3 di kamar saat badai.
- **Biaya fps:** di halaman depan, tempat hujan paling banyak terlihat, turun 1,8–2,6 fps di Sedang (3–5%) dan
  3,5% di Rendah. Waktu render+`gl.finish` hampir sama (1,3–1,5 ms). Selisih di pose lain berada dalam derau.

### Batasan

- **Env map** dan **jam sinar/indeks terang** tetap dari langit cerah. Env map hanya diredupkan, jadi pantulan genangan
  sedikit kebiruan, bukan abu-abu.
- **Tetes hujan** berupa garis 1 piksel, tanpa percikan di tanah dan tanpa tetes di kaca jendela.
- **Kilat** tidak menerangi interior lewat jendela secara terarah (tidak ada lampu tambahan); yang naik hanya cahaya
  hemisphere global.
- **Suara** hanya diuji secara struktur (node, jadwal guntur) di Chrome headless, di mana `AudioContext` berstatus
  `suspended` tanpa gesture asli. Belum didengar langsung di perangkat.

## Fase F5 — Tur sinematik + rekam video — PASS

**Menu utama → Tur Sinematik** memutar tur kamera 75 detik. **Rekam Tur** memutar tur yang sama sambil merekamnya
ke `tur-kos.webm` (1920×1080).

| | |
|---|---|
| ![Menu utama: Tur Sinematik & Rekam Tur](img/f5_menu.png) | ![0:02 halaman depan, 07:00](img/f5_halaman.png) |
| ![0:22 kamar 01 + kartu harga (placeholder)](img/f5_kamar_kartu.png) | ![0:33 kamar mandi dalam](img/f5_km.png) |
| ![0:47 jendela, jam dipercepat ke 16:30](img/f5_jendela_sore.png) | ![0:57 malam, lampu kamar menyala](img/f5_malam.png) |
| ![1:03 hujan, 20:00](img/f5_hujan.png) | ![1:12 pandangan atas (denah)](img/f5_denah.png) |

Empat frame dari **video hasil Rekam Tur**, diputar ulang dari blob `tur-kos.webm` (1920×1080, VP9, 74,9 s):

![Frame video 0:16, 0:22, 0:41, 1:03](img/f5_rekam_kontak.png)

### Jalur (`js/tour/cinematic.js` → `shotPoses`, waktu di `js/data/tourScript.js`)

- **17 titik kamera**, semuanya dihitung dari objek dunia, bukan koordinat tetap:
  - spawn;
  - kotak koridor lantai 1;
  - kusen pintu kamar 01 (diukur dalam posisi tertutup);
  - pintu KM;
  - jendela terbesar kamar (dari analisis bukaan Step 3);
  - pintu keluar;
  - `denah.center`.
- **Urutan:** halaman → masuk → koridor → pintu → ambang → kamar → KM → jendela → pintu keluar → luar → naik →
  denah, sesuai spesifikasi.
- **Kurva:**
  - posisi: `CatmullRomCurve3` centripetal;
  - arah pandang: kurva target **terpisah** lewat 17 titik target;
  - FOV tur 60°, dikembalikan setelahnya.
- **Easing:** waktu → indeks titik memakai **interpolasi kubik monoton** (Fritsch–Butland).
  - Kamera tidak pernah mundur atau melewati titik.
  - Kamera tiba tepat pada detik di naskah.
  - Kemiringan di awal dan akhir = 0, jadi mulai dan berhenti halus.
  - Tidak ada jeda di tiap titik.
- **Penghindar perabot:** perabot kamar bisa diacak (`R`, mode planner), jadi jalur tetap bisa menabrak lemari.
  - Lima titik di tengah kamar ditandai fleksibel.
  - Saat tur dimulai, titik yang menabrak dipindah ke tempat bebas terdekat (cincin 0,25–1,5 m).
  - Kurva lalu disampel per 0,05 s. Sampel yang menabrak mendorong titik fleksibel di sekitarnya searah normal
    `octree.sphereIntersect`, diulang sampai bersih.
  - Titik baru harus di dalam kamar, tidak di dinding, dan di luar ayunan pintu kamar.
  - Titik pintu dan ambang tidak pernah digeser. Titik pintu keluar sengaja diletakkan 0,55 m di dalam, yaitu di zona
    bebas `DOOR_CLEARANCE` 0,7 m milik planner.
  - Temuan: setelah uji `layout`, lemari tertabrak di 35,9 s dan 51,3 s. Dengan penghindar, jalur bersih di 7 tata
    letak.
- **Temuan komposisi:** pintu kamar 01 membuka ke dalam dan **menutupi jendela selatan** saat terbuka (raycast:
  `door_room` 1,6 m di depan kamera jendela). Tur menutup pintu lagi di 25,5 s, saat kamera sudah 1,7 m dari engsel.

### Peristiwa & caption

| Detik | Peristiwa | Sumber data |
|---|---|---|
| 0–39 | 07:00, cerah | `TIME`, `WEATHER` |
| 15,3 | pintu kamar 01 terbuka (animasi `toggleDoor`) | `DOORS` |
| 21–29,5 | kartu harga: `Kamar 01 · Twin`, `[ISI HARGA] / bulan`, `Tersedia` | `roomStore` (placeholder F2) |
| 20,5–29,5 | "Fasilitas: 2 kasur single, AC, lemari, meja & kursi belajar, nakas." | `facilities` kamar 01 |
| 25,5 | pintu kamar ditutup lagi (supaya jendela terlihat) | `DOORS` |
| 29,5 | pintu KM terbuka; caption "Kamar mandi dalam: toilet duduk, shower." | `facilities` |
| 38,5–44 | kalimat jam sinar dari analisis Step 3 (langit cerah) | `sys.profile('01').copy.headline` |
| 39,5–47,5 | jam dipercepat 07:00 → 16:30 (smoothstep) | `TIME` |
| 49,8 | pintu keluar terbuka | `DOORS` |
| 52–59 | 16:30 → 20:00; lampu kamar menyala otomatis (Step 3) | `TIME` |
| 60 | hujan mulai (transisi cuaca 7 s) | `WEATHER` |
| 62–75 | kamera naik ke pandangan atas; caption "Lihat semua kamar … di Denah 3D." | — |

- **Caption yang tokennya kosong dilewati**, tidak ditampilkan bolong. Contoh: kamar tanpa data fasilitas.
- Daftar data yang masih placeholder ada di `docs/TODO_DATA.md` (bagian F5).

### Selama tur

- **Mode:** tur memakai mode `play` menu dengan bendera `cinematic`, sehingga pencahayaan interior, zona, dan suara
  dalam ruangan bekerja seperti saat berjalan. Bedanya:
  - `menus.simulate = false`, jadi fisika pemain berhenti;
  - rig kamera tidak dijalankan;
  - zona dihitung dari posisi kamera tur;
  - model dan bayangan blob pemain disembunyikan.
- **Input:**
  - modal `tur` memblok semua input lain, jadi W/E/V/T/B tidak berpengaruh;
  - pointer lock dilepas;
  - `Spasi` = Jeda/Lanjut, `Esc` = Lewati; keduanya juga tersedia sebagai tombol.
- **Tampilan:** HUD jam, Stats, crosshair, panel waktu, kartu kamar/cahaya, dan lil-gui disembunyikan
  (`body.tour-on`).
- **Selesai:**
  - jam, kecepatan, tanggal, cuaca (termasuk mode Acak), pintu, FOV, dan visibilitas model dipulihkan;
  - kembali ke menu utama;
  - **kuesioner SUS terbuka dengan intro "Tur sinematik selesai"** (`susForm.show({ reason: 'tur' })`);
  - kuesioner tidak dibuka bila tur dilewati atau direkam.

### Rekam video

- **Ukuran:**
  - `quality.lockPixelRatio(1)` mematikan resolusi dinamis dan mengunci pixel ratio;
  - `renderer.setSize(1920, 1080, false)`;
  - aspek 16:9; kanvas di-letterbox dengan CSS;
  - `onWindowResize` diabaikan selama merekam.
- **Stream:** `canvas.captureStream(60)` langsung dari kanvas WebGL, lalu `MediaRecorder`.
  - Urutan codec: `video/webm;codecs=vp9` → `vp8` → bawaan browser (`MediaRecorder.isTypeSupported`).
  - Bitrate 12 Mbit/s.
  - Hasilnya diunduh sebagai `tur-kos.webm` lewat `<a download>`.
- **Overlay:** caption, jam, dan kartu harga digambar ke kanvas 2D **hanya saat teksnya berubah**, diunggah sebagai
  `CanvasTexture`, lalu digambar sebagai 2 quad ortografik setelah `postfx.render()`.
  - Kanvas utama 1920×1080 (caption & kartu) diunggah ±25 kali per tur.
  - Jam memakai kanvas kecil 360×90 yang diunggah tiap kali menit game berganti, ±780 kali. Sebagian besar terjadi
    saat jam dipercepat.
  - Elemen DOM yang sama disembunyikan, jadi yang tampil di layar sama dengan yang terekam.
  - Versi pertama menyalin setiap frame ke kanvas 2D (`drawImage`). Itu menurunkan fps rekam menjadi 31,7. Overlay
    WebGL: 45,8 fps (tabel di bawah).
- **Audio:** suara cuaca ikut direkam lewat `createMediaStreamDestination` **hanya bila `AudioContext` berstatus
  `running`**.
  - Temuan uji: track dari konteks yang `suspended` tidak menghasilkan sampel, dan muxer WebM lalu menunggu audio.
    Hasilnya video **0 byte**.
- **Hasil rekam tur penuh** (headless, diputar ulang di `<video>`):
  - 1920×1080, 74,9 s, VP9;
  - 60,6 MB.
- **WebM tanpa durasi:** WebM dari `MediaRecorder` tidak menyimpan durasi dan cue. Akibatnya lompatan pertama di
  pemutar bisa meleset. README memuat perintah ffmpeg untuk memperbaiki (`-c copy`) atau mengubah ke MP4 H.264.
- **Batal:** `Esc` saat merekam menghentikan rekaman tanpa mengunduh, lalu memulihkan ukuran layar.
- **Flag & preset (aturan 5):**
  - `FEATURES.cinematic = false` menghapus kedua tombol dan modulnya;
  - preset **Rendah** mematikan perekaman (`QUALITY.PRESETS.rendah.tourRecord = false`): tombol Rekam Tur nonaktif
    dengan keterangan, karena video 1080p real-time terlalu berat untuk perangkat yang memilih Rendah;
  - Tur Sinematik tetap jalan di semua preset.

### Uji

- **`test.html`: 6 uji unit baru** (`js/tour/__tests__.js`), total **42/42**:
  1. naskah 75 s dan urutan titik;
  2. pemetaan waktu monoton, tepat di titik, kemiringan ujung ≈ 0;
  3. jam 420 → 990 → 1200 dan hujan di akhir;
  4. keadaan pintu dari event terakhir;
  5. caption tidak tumpang tindih dan token kosong dilewati;
  6. pemilihan codec VP9 → VP8 → bawaan → null.
- **Grup `tur` di selftest** (10 uji in-game + 6 unit):
  1. tombol menu memulai tur; modal, HUD, Stats, crosshair tersembunyi;
  2. kamera tepat di kurva (selisih 0 m); W ditekan 20 frame → pemain bergeser 0 m;
  3. Jeda (tombol) dan Lanjut (Spasi);
  4. pintu beranimasi saat detiknya lewat; jam 420/990/1200; kartu harga = `formatHarga`; caption fasilitas dan KM
     dari data; caption sinar = analisis Step 3;
  5. hujan mulai dengan transisi;
  6. selesai → keadaan pulih, menu utama, SUS terbuka;
  7. Lewati (Esc) → pulih tanpa SUS;
  8. **jalur bersih** per 0,1 s (bola 0,12 m terhadap octree statis, perabot, dan pintu) di **7 tata letak** kamar 01;
     4 dinding batas lahan yang tak terlihat diabaikan;
  9. **rekam**:
     - buffer 1920×1080 dan tetap 1920×1080 setelah `resize`;
     - pixel ratio 1;
     - overlay digambar, tekstur diunggah 3× untuk 8 frame;
     - video VP9 > 10 kB tersimpan sebagai `tur-kos.webm`;
     - ukuran layar pulih;
     - tanpa SUS;
     - Batal membuang video;
  10. preset Rendah: tombol Rekam Tur nonaktif dan `start({ record: true })` ditolak; kembali aktif di Sedang.

**Hasil:**
- selftest **247/247**;
- `test.html` **42/42**;
- console 0 error.

### Performa

Tur tidak menambah apa pun ke render biasa; yang ditambahkan hanya overlay DOM dan satu cabang `if` di `animate`.
Pengukuran berselang-seling dengan commit F7 di mesin yang sama (Sedang, 12:00, rata-rata 2 putaran, fps · dc):

| Pose (Sedang) | F7 (8ffe730) | F5 |
|---|---|---|
| koridor-spawn | 47,2 · 292 | 47,2 · 292 |
| kamar-01 | 45,3 · 195 | 44,4 · 195 |
| denah-lt1 | 48,8 · 414 | 48,9 · 414 |

Angka absolut lebih rendah daripada tabel F7 (53,3 / 51,2 / 53,9) karena mesin sedang lebih lambat (keadaan termal).
Karena itu F7 diukur ulang berdampingan.

Selama tur (75 s real-time, 1920×1080 @ DPR 1,25, 10 s jeda setelah muat):

| | fps rata-rata | p95 frame | dc halaman / koridor / kamar / jendela / luar / atas |
|---|---|---|---|
| Tur, Rendah | 117,1 | 10,5 ms | 200 / 199 / 91 / 43 / 124 / 193 |
| Tur, Sedang | 49,6 | 23,9 ms | 231 / 252 / 102 / 90 / 179 / 224 |
| Tur, Tinggi | 48,8 | 23,0 ms | 257 / 252 / 102 / 109 / 210 / 241 |
| Rekam, Sedang, komposit 2D per frame (versi awal) | 31,7 | 48,0 ms | sama + 0 |
| Rekam, Sedang, tanpa overlay | 45,9 | 32,6 ms | sama |
| **Rekam, Sedang, overlay WebGL (dipakai)** | **45,8** | 32,9 ms | sama + 2 |

Saat merekam, kanvas 1920×1080 @ PR 1 justru lebih kecil daripada layar 2400×1350. Biaya utamanya ada di encoder VP9
dan salinan frame ke stream.

### Batasan

- **Kamar tur:** rute hanya untuk kamar 01 (`TOUR_SCRIPT.ROOM`). Kamar lain bisa dipilih, tetapi belum diuji.
- **Perekaman real-time:**
  - tab yang tidak terlihat atau fps rendah menghasilkan video patah-patah;
  - frame yang lebih lambat dari `MAX_FRAME_DELTA` memperpanjang tur;
  - fps rekam di laptop asli belum diukur.
- **Penghindar perabot** menjaga kamera tidak menembus perabot, tetapi tidak menjamin pandangan bebas. Lemari bisa
  saja berdiri di antara kamera dan jendela.
- **Kualitas rasa:** komposisi shot dan tempo dinilai dari screenshot headless. Perlu ditonton tim di layar asli.
- **Audio di video belum teruji:** di Chrome headless `AudioContext` tidak pernah `running`, jadi track audio tidak
  pernah dipasang.


## Fase F8 — Kontrol HP (layar sentuh) — PASS (emulasi); HP Android asli: BELUM DIUJI

Di perangkat yang penunjuk utamanya layar sentuh, tur bisa dijalankan tanpa keyboard dan mouse. Semua gambar diambil dari
**emulasi** HP landscape 844×390 @ DPR 3 di Chrome (CDP `Emulation.setDeviceMetricsOverride` `mobile: true` +
`setTouchEmulationEnabled`, sama dengan DevTools device mode). Gambar diperkecil 50%.

| | |
|---|---|
| ![Menu utama di HP: petunjuk kontrol sentuh](img/f8_menu.png) | ![Joystick kiri ditahan: jalan maju](img/f8_joystick.png) |
| ![Di depan pintu: tombol Interaksi berlabel "Buka pintu kamar"](img/f8_pintu.png) | ![Di dalam kamar: kartu kamar pindah ke kanan atas, tombol "Kamar 01"](img/f8_kamar.png) |
| ![Tombol "Kamar 01" → kartu detail (bisa digulir)](img/f8_detail.png) | ![☰ Menu → menu jeda](img/f8_pause.png) |
| ![Pengaturan: Kontrol layar sentuh](img/f8_settings.png) | ![HP tegak: ajakan memutar ke landscape](img/f8_potret.png) |

### Kapan aktif (`js/input/touchMath.js`)

- **Otomatis:** `matchMedia('(pointer: coarse)')`. Laptop layar sentuh dengan touchpad tetap `fine`, jadi tidak ikut
  berubah.
- **Pengaturan → Kontrol layar sentuh:** Otomatis / Nyala / Mati (`settings.touchMode`). Bila mode Otomatis, perubahan
  media query (mis. membuka DevTools device mode) diikuti tanpa muat ulang.
- **`?sentuh` di URL** memaksa nyala, untuk mencoba di laptop.
- **`CONFIG.FEATURES.touch = false`** mematikan semuanya.

### Grafis di HP (`quality.setOverride`)

- **Preset awal Rendah** (`CONFIG.TOUCH.PRESET`). Preset sudah dipilih di `sceneSetup.js` sebelum renderer dibuat,
  karena antialias tidak bisa diubah setelahnya.
- **Override di atas preset apa pun** (`CONFIG.TOUCH.OVERRIDE`): pixel ratio tepat **1** (HP biasanya DPR 2–3), AO
  `off`, berkas cahaya mati. Override dipasang lewat `quality.setOverride()`, jadi semua modul yang mendengar
  `quality.onChange` (AO, berkas, env map, menu) ikut tanpa kode khusus.
  - Preset Rendah desktop sendiri memakai pixel ratio 0,8. Di HP dinaikkan ke 1, karena layar HP kecil (844×390 CSS
    px = 0,33 MP, sedangkan desktop 1920×1080 × 0,8² = 1,3 MP) dan teks/garis model jadi tidak kabur.
- **Pilihan kualitas di HP disimpan terpisah** (`settings.touchQuality`). Memilih Tinggi di HP tidak mengubah setelan
  laptop, dan override tetap berlaku.
- **Kartu profil cahaya** (Step 3) tidak muncul otomatis di HP: kartu itu ditambah kartu kamar menutupi sebagian
  besar layar 390 px. Ringkasan cahaya tetap ada di kartu detail kamar (tombol **Kamar 0N**).
- **Pointer lock tidak dipakai.** `lockPointer()` jadi no-op dan penghalang "Klik untuk melanjutkan" tidak muncul.

### Kontrol (`js/input/touch.js`)

- **Joystick nipplejs 1.0.4**, mode `dynamic`, di zona kiri bawah (42% × 62% layar, `position: absolute`, karena
  nipplejs butuh zona non-static).
  - Muncul di mana ibu jari menyentuh. Lingkaran putus-putus menandai zona saat belum disentuh.
  - Vektor joystick → `player.setAnalogMove(x, y, run)`. Gerak analog ini masuk ke jalur yang sama dengan WASD di
    `controls()`.
  - Zona mati 0,12, lalu besar vektor diskalakan ulang ke 0..1, jadi ibu jari dekat pusat = jalan pelan.
  - Ibu jari di tepi (|v| ≥ 0,92) = lari.
- **Swipe lihat:** pointer events di bagian layar lain → `applyLookDelta(dx × LOOK_SCALE, dy × LOOK_SCALE)`. Fungsi
  ini sama dengan mouse, jadi slider Sensitivitas ikut berlaku.
  - Multi-touch: joystick dan swipe bisa bersamaan (pointer id terpisah).
  - Sentuhan singkat (≤ 220 ms, ≤ 10 px) dihitung ketukan dan tidak memutar kamera.
- **Tombol** (≥ 48 px, kanan bawah, jauh dari joystick):
  - **Interaksi** = E. Labelnya kata kerja sasaran dari `interaction.hintText`, mis. "Buka pintu kamar", "Saklar lampu
    kamar 01", dan menyala hijau bila ada sasaran.
  - **Kamera** = V.
  - **Kontekstual:** "Waktu" (panel waktu, = T) di luar kamar; "Kamar 0N" (kartu detail + booking, = B) di dalam kamar.
  - **☰ Menu** (kiri atas) = Esc → menu jeda.
- **Selama menu, modal (panel waktu, kartu detail, kustomisasi, SUS), atau tur sinematik:** kontrol disembunyikan,
  input diabaikan, dan gerak analog dinolkan saat modal dibuka. Petunjuk tombol keyboard di bawah panel disembunyikan.
- **Layar:**
  - `touch-action: none` di canvas dan zona kontrol;
  - `overscroll-behavior: none`;
  - kartu yang bisa digulir tetap bisa digeser dengan jari (`pan-y`).
  - Ketuk **Mulai Tur / Lanjut / Tur Sinematik** → `requestFullscreen()` + `screen.orientation.lock('landscape')`
    (keduanya butuh gesture; gagal diam-diam di browser yang tidak mendukung, mis. Safari iPhone).
  - **HP tegak** → layar ajakan memutar HP. "Lanjutkan saja" menutupnya.
- **Tata letak HUD sentuh:**
  - kartu kamar ringkas pindah dari kiri bawah (tempat joystick) ke **kanan atas** di bawah jam;
  - jam tanpa tanggal & kecepatan;
  - petunjuk "E — …", panel debug lil-gui, dan panel performa disembunyikan;
  - menu utama dan jeda menampilkan **petunjuk kontrol sentuh**, bukan daftar tombol keyboard;
  - di layar pendek (≤ 480 px), tombol menu dibuat 2 kolom.

### Pustaka

- **nipplejs 1.0.4** (Yoann Moinet), lisensi **MIT**. Disalin ke `vendor/nipplejs/`: `index.mjs`, source map, README,
  dan `LICENSE` dari repo GitHub.
  - Diperiksa sebelum dipakai: tanpa `import`, `eval`, atau akses jaringan.
  - sha256 `index.mjs`: `6539da3ea8457a15e1b251ddd8b418847f8eadaa62bd3a37f141877ff23c4700`.
- Importmap: `"nipplejs": "./vendor/nipplejs/index.mjs"`. Tercatat di `js/data/credits.js` (menu Kredit).

### Uji

- **Selftest `--groups hp`: 13/13**, terdiri dari 4 unit dan 9 in-game. Chrome uji memakai mouse, jadi mode sentuh
  dinyalakan lewat Pengaturan → Nyala. Joystick dan swipe diuji dengan `PointerEvent` sintetis (`pointerType: 'touch'`).
  1. Desktop: mode sentuh mati, tanpa override.
  2. Nyala: preset Rendah, pixel ratio ≤ 1, AO & berkas mati, tanpa pointer lock/penghalang, joystick dibuat.
  3. Pilih Tinggi di HP → tersimpan di `touchQuality`, setelan desktop tetap, override tetap.
  4. Joystick ke atas → maju 2,0 m searah kamera (kosinus 1,000); lepas → berhenti.
  5. Swipe 50 px → Δyaw tepat 50 × sensitivitas × `LOOK_SCALE`; ketukan tidak memutar.
  6. Tombol: "Buka pintu kamar" membuka pintu; Kamera third ↔ first; "Waktu" → panel waktu (kontrol sentuh
     tersembunyi selama panel terbuka); "Kamar 01" → kartu detail; Menu → jeda.
  7. Tata letak: kartu kamar tidak menabrak joystick, tombol, Menu, maupun jam; tombol ≥ 44 px; `touch-action: none`;
     zona non-static.
  8. Swipe diabaikan saat menu jeda; tombol Lanjut meminta layar penuh; tur sinematik menyembunyikan kontrol.
  9. Pengaturan → Mati: semuanya kembali seperti semula.
- **Ujung-ke-ujung di emulasi HP** (skrip CDP `Input.dispatchTouchEvent`, sentuhan asli browser):
  - **joystick:** maju 5,5 m dalam 1,2 s, vektor (0, 0,86);
  - **multi-touch:** joystick + swipe bersamaan → jalan 2,7 m sambil yaw berubah −0,31 rad;
  - **tombol:** Kamera third → first, Menu → jeda, Lanjut → kembali tanpa penghalang;
  - **alur nyata tanpa `?uji`:** ketuk Mulai Tur → mode `play`, `document.fullscreenElement` ada, orientasi
    `landscape-primary`, tanpa penghalang, tanpa pointer lock;
  - **kartu detail:** usap ke atas → `scrollTop` 0 → 215 (sampai bawah);
  - **HP tegak (390×844):** ajakan putar tampil (`display: flex`).
- **Regresi:** selftest semua grup **260/260**, `test.html` **46/46**, console 0 error.

### Performa (`--set step3 --jam 12:00 --cool 10000`, sebelum = commit F5, sesudah = F8, server terpisah)

**Desktop, Sedang, 1920×1080 @ 1,25:** mode sentuh mati, jadi tidak boleh ada perubahan. Dijalankan 4×, berselang-seling.
Dua run pertama F5 lebih dulu, dua run berikutnya F8 lebih dulu, karena urutan pertama sempat memberi kesan F8 1–2 fps
lebih lambat (bias urutan).

| Pose | fps F5 (rata-rata 4) | fps F8 (rata-rata 4) | draw call F5 → F8 | segitiga | CPU ms/frame |
|---|---|---|---|---|---|
| koridor-spawn | 47,3 | 47,0 | 292 → 292 | 2.827.020 (sama) | sama (render 2,8–3,0) |
| kamar-01 | 45,7 | 45,2 | 195 → 195 | 912.295 (sama) | sama |
| denah-lt1 | 47,9 | 47,5 | 414 → 414 | 5.001.736 (sama) | sama |

- Selisih ≤ 0,5 fps (≤ 1,1%), lebih kecil dari sebaran antar-run satu versi (F5 kamar-01: 45,0–47,4).
- Draw call, segitiga, render ms, dan CPU per frame identik. Saat mode sentuh mati, `touch.frame()` langsung kembali
  dan DOM kontrol sentuh `display: none`.

**Emulasi HP, 844×390 @ DPR 3, `--mobile`** (rata-rata 2 run). Sebelum F8, HP diperlakukan seperti desktop: Sedang,
pixel ratio 1,25. Sesudah F8: Rendah + override, pixel ratio 1.

| Pose | F5: Sedang, PR 1,25 (fps · draw call · segitiga · render ms) | F8: Rendah, PR 1 (fps · draw call · segitiga · render ms) | fps |
|---|---|---|---|
| koridor-spawn | 132,8 · 296 · 2.874.962 · 1,3 | 149,7 · 236 · 1.593.346 · 0,85 | +13% |
| kamar-01 | 122,8 · 195 · 912.295 · 1,55 | 160,7 · 184 · 912.262 · 0,7 | +31% |
| denah-lt1 | 129,7 · 414 · 5.001.736 · 1,7 | 174,8 · 406 · 5.001.728 · 1,1 | +35% |

- Angka ini dari GPU laptop (NVIDIA AD107M) dengan viewport kecil, **bukan fps HP**. Yang bisa dibaca hanya arah dan
  besar penghematannya:
  - piksel −36% (1055×488 → 844×390);
  - tanpa bayangan, AO, berkas, dan env map;
  - draw call −3% s.d. −20%.
- fps HP asli belum diukur (daftar cek tim di `docs/TODO_DATA.md`, F8).

### Batasan

- **HP asli belum dicoba.** Semua uji memakai emulasi Chrome. Rasa joystick, kecepatan swipe (`LOOK_SCALE` 1,6),
  fps, panas, dan perilaku layar penuh perlu dicek di minimal satu HP Android.
- **iPhone/Safari:** `requestFullscreen` dan `screen.orientation.lock` tidak tersedia untuk halaman biasa. Tur tetap
  jalan, tetapi tanpa layar penuh, dan ajakan putar HP tetap muncul saat HP tegak.
- **Mode sentuh di tengah sesi tidak mengubah antialias.** Antialias dipilih saat renderer dibuat; keterangan "aktif
  setelah muat ulang" di Pengaturan tetap berlaku.
- **Lempar bola** (klik tahan-lepas di desktop) tidak punya tombol sentuh, karena bukan bagian dari tur kos.
- **Panel lain di HP:**
  - Panel kustomisasi kamar (tombol Interaksi ke dinding/kasur), panel waktu, kartu detail, form SUS, dan Pengaturan
    muat di 844×390 (dicek dari screenshot emulasi; Pengaturan, kartu detail, dan SUS digulir).
  - Petunjuk tombol keyboard di bawah panel disembunyikan di mode sentuh.
  - Uji kegunaan dengan jari sungguhan belum dilakukan.

## Fase F6 — Gaussian splat "Mode Foto Asli" — PASS (renderer, alat, UI); capture kamar asli: BELUM ADA

Menu utama → **Mode Foto Asli** menampilkan satu kamar sebagai Gaussian splat (Kerbl dkk. 2023). Rendernya dibuat
dengan **renderer sendiri** di `js/splat/` (renderer ± 430 baris: `splatMath`, `sortWorker`, `splatMesh`; UI
`fotoMode` ± 440 baris; tanpa pustaka baru). Belum ada hasil capture kamar asli,
jadi semua yang tampil di bawah ini adalah **data uji sintetis**: dibuat dari model 3D kamar 01, bukan foto, dan
labelnya selalu tampil di layar. Panduan capture untuk tim ada di `docs/SPLAT_CAPTURE.md`, daftar tugasnya di
`docs/TODO_DATA.md` (F6).

Gambar dari Chrome headless 1600×900 (diperkecil 50%), jam 12:00, preset Sedang kecuali disebut lain.

| | |
|---|---|
| ![Menu utama: tombol Mode Foto Asli](img/f6_menu.png) | ![Masuk: kamera orbit, label DATA UJI SINTETIS, info jumlah splat](img/f6_orbit.png) |
| ![Splat dari dalam kamar 01 (Terbang)](img/f6_splat_dalam.png) | ![Pose sama, model 3D (Bandingkan, slider 0%)](img/f6_model_dalam.png) |
| ![Bandingkan 50%: splat di atas model](img/f6_bandingkan.png) | ![Panel Penyelarasan (dipotong; lihat Batasan)](img/f6_selaras.png) |
| ![Rendah: 150 rb splat (lapis kasar saja)](img/f6_rendah_dalam.png) | ![Tinggi: 600 rb splat (berkas lokal)](img/f6_tinggi_dalam.png) |

![HP (emulasi 844×390 @ 3): Rendah 150 rb, hanya Orbit / Bandingkan / Keluar](img/f6_hp.png)

### F6a — Panduan capture (`docs/SPLAT_CAPTURE.md`)

- Alat: Scaniverse.
- Format: ekspor SPZ atau PLY. SPZ diubah ke PLY dengan SplatTransform (PlayCanvas).
- Lalu: cek kolom → `.splat` → `CONFIG.SPLAT` → penyelarasan → `alignment.json`.
- Tiap klaim tentang Scaniverse diberi tautan sumber. Langkah menu aplikasi diberi catatan "cek lagi di aplikasi",
  karena belum dicoba di HP.

### F6b — PLY → `.splat` (`tools/ply_to_splat.py`, numpy)

- Membaca PLY biner little/big-endian (elemen non-vertex dilewati, properti list ditolak) dan menolak PLY *point cloud*
  yang tidak punya `f_dc_*`/`opacity`/`scale_*`/`rot_*`.
- Layout 32 byte per splat sama dengan `convert.py` antimatter15/splat (MIT; dibaca dari unduhan, tidak disalin):

  | Byte | Isi |
  |---|---|
  | 0–11 | posisi f32×3 |
  | 12–23 | skala f32×3 = `exp(scale_i)` |
  | 24–27 | RGBA u8: `0,5 + SH_C0·f_dc`, alpha `sigmoid(opacity)`, ×255 dipotong |
  | 28–31 | kuaternion u8×4 urutan w,x,y,z: `(q/‖q‖)·128 + 128` |

  Splat diurutkan menurun menurut `exp(s₀+s₁+s₂)·sigmoid(opacity)`, jadi `--max N` dan batas preset selalu menyisakan
  splat terpenting.
- **Bukti kesamaan:** `convert.py` asli dijalankan (lewat shim numpy kecil, karena memasang `plyfile` tidak diizinkan)
  pada PLY acak 20 rb splat (termasuk 50 nilai kembar untuk menguji urutan) dan 100 rb splat. Keluarannya **sama byte
  demi byte**. Versi numpy 0,14 s vs 2,31 s untuk 100 rb.

### F6c — Algoritma renderer (`js/splat/`)

**Data di GPU** (`splatMath.js` → `splatMesh.js`). Satu `DataTexture` RGBA32UI lebar 2048 texel, 2 texel per splat:

| Texel | x | y | z | w |
|---|---|---|---|---|
| 2i | bit float posisi x | y | z | RGBA8 terpaket |
| 2i+1 | half(4Σxx) · half(4Σxy) | half(4Σxz) · half(4Σyy) | half(4Σyz) · half(4Σzz) | 0 |

- Kovarians 3D dihitung sekali di CPU: Σ = M·Mᵀ dengan M = R(q)·diag(s).
- Disimpan sebagai half float × 4 (seperti antimatter15) supaya splat tipis (σ normal 3 mm → Σ ≈ 10⁻⁵) tidak jatuh ke
  subnormal.
- `toHalf` membulatkan ke genap termasuk subnormal (uji unit: galat ≤ 2⁻¹¹ di rentang normal).
- 300 rb splat = 4,8 MB tekstur, dibangun dalam ± 48 ms.

**Geometri:** satu quad 4 vertex (±2) di-*instance* n kali. Atribut instance `splatIndex` (`Uint32Array`, three r163
otomatis memakai `vertexAttribIPointer`) menunjuk baris tekstur. Isinya adalah **urutan gambar**, jadi mengurutkan
ulang cukup dengan mengganti satu buffer uint32, tanpa menyusun ulang data splat.

**Vertex shader: proyeksi EWA** (Zwicker dkk. 2002, bentuk 3DGS), diturunkan untuk konvensi kamera three.js
(kamera menghadap −Z, Y ke atas):

1. t = MV·p (ruang kamera), jarak d = −t.z. Splat di belakang kamera atau > 20% di luar frustum dibuang
   (`gl_Position` di luar clip).
2. Jacobian proyeksi piksel (u = fx·x/d, v = fy·y/d, fx = P₀₀·W/2, fy = P₁₁·H/2 dari viewport saat itu):
   `J = [[fx/d, 0, fx·x/d²], [0, fy/d, fy·y/d²]]`.
3. `Σ' = (J·W)·Σ·(J·W)ᵀ + 0,3·I` (px²). W = 3×3 model-view, jadi penyelarasan (posisi/rotasi/**skala**) ikut
   memutar dan menskala kovarians. 0,3 px² adalah filter low-pass 3DGS, sehingga splat tidak pernah lebih kecil dari
   ± 1 piksel.
4. Nilai eigen λ₁,₂ = m ± √(((a−c)/2)² + b²) dan vektor eigen → sumbu elips. Sudut quad =
   pusat + p₁·√(2λ₁)·e₁ + p₂·√(2λ₂)·e₂ dengan p ∈ [−2, 2]²; offset NDC = 2·px/viewport.

**Fragment shader:**
- α = a·exp(−|p|²). Karena |p|² = r²/(2λ), ini sama dengan Gaussian ber-σ piksel √λ.
- Fragmen dibuang bila |p|² > 4 (radius 2√2 σ) atau α < 1/255.
- Keluaran premultiplied, `blending One / OneMinusSrcAlpha`, tanpa tulis/uji depth, gambar **belakang → depan**.

**Urutan: Web Worker, counting sort 16-bit** (`sortWorker.js`, `sortBackToFront`):
- Worker menerima posisi n splat sekali saja. Tiap urut cukup mengirim satu baris matriks model-view (4 float):
  - jarak = −(row·p), splat dengan jarak ≤ 2 cm dibuang;
  - jarak dikuantisasi linear ke 65.536 ember antara terdekat dan terjauh;
  - satu lintasan hitung, awalan menurun (ember terjauh di posisi 0), satu lintasan tempat → O(n).
- Hasil (`Uint32Array`) dikirim balik sebagai *transferable* lalu dipakai ulang (tanpa alokasi per urut).
- Urut ulang hanya bila arah pandang berubah > 2·10⁻³ atau posisi > 2 cm. Hanya satu urutan berjalan pada satu waktu,
  dan frame tidak menunggu worker (splat digambar dengan urutan terakhir).
- Waktu urut: 2,8–7,4 ms untuk 150 rb, 6–12 ms untuk 300 rb, 12–19 ms untuk 600 rb (di worker, tidak menahan frame; urut pertama setelah pose melompat paling lama).

**Batas preset** (`QUALITY.PRESETS[*].splatMax`): Rendah 150 rb, Sedang 300 rb, Tinggi 600 rb. Ganti preset → tekstur
dibangun ulang dari n splat pertama (berkas sudah urut terpenting dulu) dan worker diinisialisasi ulang (generasi baru;
hasil urut generasi lama dibuang).

### F6d — Mode Foto Asli (`js/splat/fotoMode.js`, modal `foto`)

- **Masuk:**
  - berkas diunduh dengan bilah progres (MB);
  - `alignment.json` dibaca;
  - menu memakai `beginCinematic()` (simulasi berhenti, menu tidak menggerakkan kamera);
  - `body.foto-on` menyembunyikan HUD game, karakter disembunyikan;
  - kamera mulai dari dekat satu ujung ruang (kotak batas persentil 2–98%, tahan *floater*).
- **Orbit** (OrbitControls, juga di HP) dan **Terbang** (WASD/panah, Q/E, Shift, seret = lihat; disembunyikan di HP
  karena butuh keyboard). Tombol 1/2.
- **Bandingkan** (B): frame = `postfx.render()` (model lengkap dengan AO dan cahaya), lalu splat digambar di atasnya
  (`autoClear = false`, tanpa depth) dengan slider transparansi 0–100%. Tanpa Bandingkan, splat digambar sendiri di
  latar polos.
- **Penyelarasan** (lil-gui, desktop):
  - posisi (m), rotasi (°, urutan XYZ), skala;
  - tombol **Ekspor alignment.json** (format `kos-splat-alignment/1`, diunduh; tim menyalinnya ke `assets/splat/`),
    Reset, Muat ulang dari berkas;
  - membuka panel otomatis menyalakan Bandingkan.
- **Keluar** (Esc / tombol): tekstur, geometri, material dibuang dan worker dihentikan, kamera dipulihkan, kembali ke
  menu utama.
- **Saklar:** `FEATURES.splat` (tombol menu hilang, modul tidak dibuat); semua angka di `CONFIG.SPLAT`; `?splat=…` di
  URL untuk mencoba berkas lain (hanya path relatif `[\w./-]+.splat`, tanpa `..`).

### Data uji sintetis (`tools/make_test_ply.mjs`)

Dijalankan di halaman game lewat CDP, lalu PLY 3DGS-nya diubah dengan `ply_to_splat.py` yang sama dengan jalur capture
asli.

- **Ruang:** kotak lantai → plafon kamar 01 dan KM-nya (± 3 cm horizontal, ± 0,5 cm vertikal). Hanya mesh yang benar-benar
  digambar kamera: layer kamera, material visible + colorWrite, bukan kaca/transparan. Sisi luar dinding, tanah di
  bawah lantai, pelat lantai 2, dan proksi bayangan tidak ikut. Luas permukaan dalam ± 275 m².
- **Sampel bertingkat:**
  - jumlah per segitiga sistematis ∝ luas;
  - titik dari deret R2 (Roberts 2018) lewat peta persegi → segitiga Heitz 2019, jitter ± ½ sel.
- **Splat:** cakram Gaussian pipih sejajar permukaan:
  - σ tangen = 0,7·√(luas/n kumulatif), σ normal 3 mm, opasitas 0,92;
  - warna = warna material × tekstur (level mip sesuai jejak splat) × (0,6 + 0,4·|n·L|) → sRGB → `f_dc`.
- **Tiga lapis** 150 rb + 150 rb + 300 rb (σ 3,0 / 2,1 / 1,5 cm). Pemotongan ke preset Rendah menyisakan lapis kasar
  yang tetap menutup permukaan, mirip capture asli.
  - Di-commit: 300 rb (9,6 MB, `uji_sintetis_kamar01.splat`).
  - Berkas 600 rb (19,2 MB) hanya lokal (`*.local.splat`, di-*ignore*).
- **Iterasi berdasarkan screenshot:**
  1. Sampel acak di kotak zona: 400 m² termasuk permukaan tak terlihat, plafon (y = 4,0 di luar kotak zona 3,8) tidak
     tersampel.
  2. Ruang dalam: muncul urat gelap, yaitu lubang sampel acak Poisson yang menampakkan latar.
  3. R2 tanpa jitter: garis kisi di dinding besar.
  4. R2 + jitter dan mip tekstur: bersih, sisa bintik jarang.

### Uji

**Unit** (`js/splat/__tests__.js`, 8 uji, juga di `test.html`):
- half float (pas, bulat ke genap, galat, inf/nol);
- kovarians vs perkalian matriks eksplisit (200 kuaternion acak; simetris, jejak = Σs², semidefinit);
- tulis/baca 32 byte termasuk byte kuaternion;
- tata letak tekstur;
- counting sort (monoton per ember, buang di belakang kamera, tanpa duplikat);
- kotak batas persentil;
- `alignment.json` (nilai rusak → identitas, bolak-balik);
- batas preset.

**In-game** (`node tools/selftest.mjs --groups splat`, 9 uji):

| Uji | Hasil |
|---|---|
| Menu → muat → modal, HUD sembunyi, label sintetis | 300 rb splat (9,6 MB) siap dalam 162 ms dari server lokal (unduh 37 ms, tekstur 46 ms); label tampak |
| Batas preset 150/300/600 rb, tekstur & instance ikut | Rendah 150 rb (terlihat 123.992), Sedang 300 rb, Tinggi 300 rb (= seluruh berkas yang di-commit; 600 rb diukur dengan berkas lokal di Performa) |
| Urutan dari worker: belakang → depan, tanpa duplikat, buang di belakang kamera | 252.630 terlihat dari 300.000 (= hitungan ulang di CPU), jarak 0,02–5,91 m, 1 ember = 0,09 mm, urut 5,8 ms |
| **Proyeksi EWA**: satu Gaussian isotrop, satu anisotrop terputar 30°, satu di luar sumbu, dirender ke target 256² lalu momen alpha dibandingkan dengan rumus analitik (pemotongan & kuantisasi sama) | isotrop σ 4,30 px = harapan 4,30 (f·σ/D = 4,43; + 0,3 px² → 4,47 sebelum pemotongan 2√2σ dan α ≥ 1/255); anisotrop 12,83 × 2,20 px @ 30,04° (harapan 12,83 × 2,20 @ 30°); luar sumbu (172,34; 150,17) = harapan; galat maks 0,06% |
| Model vs splat (lihat bawah) | r tepi 0,563 → 0,306 saat digeser 15 cm |
| Bandingkan + slider | uOpacity = 0,25 pada slider 25%, latar transparan; mati → 1, latar `#15181d` |
| Penyelarasan → mesh, Ekspor, Reset | rotasi Y 12,5°, skala 1,25, X −0,4 → mesh & JSON cocok |
| Terbang / Orbit / HP | W 0,16 s → maju 0,26 m (1,6 m/s); seret 50 px → Δyaw −0,175 rad; 1 → Orbit; mode sentuh: Terbang & Penyelarasan tersembunyi |
| Esc → keluar | tekstur, geometri, material `dispose`, worker dihentikan, FOV 75 dipulihkan, layar menu |

Selftest lengkap **277/277**, `test.html` 54/54, console 0 error.

### Perbandingan model vs splat

Metrik: pose sama di dalam kamar 01 (`foto-dalam`), frame dibaca langsung dari loop game, luminans dirata-rata ke
grid 192×108. Ada dua angka:
- **korelasi luminans**: peka terhadap perbedaan pencahayaan;
- **korelasi tepi**: Pearson atas besaran gradien luminans, sehingga tidak peka kecerahan/polaritas. Ini yang dipakai
  sebagai uji, karena splat sintetis tidak membawa lampu, bayangan, dan AO game, dan kacanya tidak disampel (jendela
  tampak gelap, sedangkan di model terang).

| | korelasi tepi | korelasi luminans | beda luminans rata-rata |
|---|---|---|---|
| Splat selaras (alignment identitas) | **0,563** (run lain 0,585 dan 0,598) | 0,475 | 38,9 / 255 |
| Splat digeser 15 cm (X) | 0,306 | — | — |

- Penurunan korelasi tepi saat digeser 15 cm menunjukkan metrik ini peka terhadap penyelarasan. Untuk capture asli,
  angka yang sama bisa dipakai menilai hasil panel Penyelarasan.
- Ambang uji `CONFIG.SPLAT.TEST_MIN_EDGE_R` = 0,5 diambil di bawah nilai terukur (0,56–0,60 di beberapa run).
- **Temuan saat menulis uji:** metrik ini lolos bila grup `splat` dijalankan sendiri, tetapi turun ke 0,04 pada
  selftest lengkap. Penyebabnya, grup lain mengacak ulang perabot kamar 01 (seed 11664; bawaan 3745), sehingga model ≠
  data splat. Uji sekarang mengembalikan tata letak bawaan (dan pintu tertutup) sebelum mengukur, lalu memulihkannya.
  Pada capture asli hal yang sama berlaku: **acak ulang kamar mengubah model, tetapi foto tetap**.
- **Secara visual** (gambar di atas): letak perabot, pintu, jendela, dan kasur menimpa model tepat. Perbedaan yang
  terlihat:
  - splat lebih terang dan rata (tanpa pencahayaan game);
  - kurang tajam, karena 300 rb splat seragam untuk ± 275 m², σ 1,5–3 cm; capture asli memusatkan splat kecil di
    bagian yang detail;
  - jendela gelap.

### Performa

`node tools/perf.mjs`, 1920×1080 @ DPR 1,25 (Rendah: pixel ratio preset 0,8), jam 12:00, `--cool 10000`.

**Mode normal, Sedang** (`--set step3`; sebelum = commit F8 di server terpisah, sesudah = F6). 4 run tiap versi,
berselang-seling: 2 run F8 dulu, 2 run F6 dulu.

| Pose | fps F8 (rata-rata, rentang) | fps F6 | draw call F8 → F6 | segitiga | render ms F8 / F6 |
|---|---|---|---|---|---|
| koridor-spawn | 56,3 (55,8–57,0) | 56,3 (55,7–56,7) | 292 → 292 | 2.827.020 (sama) | 1,60 / 1,60 |
| kamar-01 | 51,6 (51,4–51,7) | 51,7 (51,1–52,2) | 195 → 195 | 912.295 (sama) | 1,77 / 1,80 |
| denah-lt1 | 55,9 (54,9–56,9) | 55,7 (54,7–56,5) | 414 → 414 | 5.001.736 (sama) | 1,90 / 1,95 |

- Selisih ≤ 0,2 fps, di dalam sebaran antar-run.
- Draw call dan segitiga identik: tanpa Mode Foto, modul splat hanya menambah satu tombol menu dan satu elemen DOM
  tersembunyi.
- fps sesi ini lebih tinggi daripada tabel F8 (47/45/48) karena keadaan GPU berbeda. Yang dibandingkan hanya F8 vs F6
  di sesi yang sama.

**Mode Foto Asli** (`--set foto`, berkas lokal 600 rb splat; Rendah/Sedang memakai 150/300 rb pertama). Rata-rata 2 run.

| Preset (splat, pixel ratio) | Orbit awal | Dalam kamar (Terbang) | Bandingkan 50% | splat terlihat | urut di worker |
|---|---|---|---|---|---|
| Rendah (150 rb, 0,8) | 181,4 fps (5,5 ms) | 186,9 fps (5,4 ms) | 138,9 fps | 124–126 rb | 2,8–7,4 ms |
| Sedang (300 rb, 1,25) | 59,0 fps (16,9 ms) | 59,6 fps (16,8 ms) | 41,2 fps | 248–253 rb | 6,2–11,8 ms |
| Tinggi (600 rb, 1,25) | 50,9 fps (19,6 ms) | 51,1 fps (19,6 ms) | 33,6 fps | 496–505 rb | 11,8–19,2 ms |

- **Seluruh splat = 1 draw call.** Kolom "render ms" alat perf (render + `gl.finish`) bernilai 0,0–0,1 ms di sini,
  karena hanya mengukur pengiriman satu draw call dari CPU. Yang bermakna adalah waktu frame (1000/fps).
- **Biaya didominasi isi piksel (overdraw splat transparan), bukan jumlah splat:**
  - Sedang → Tinggi (2× splat, piksel sama): waktu frame hanya +17% (16,8 → 19,6 ms);
  - Rendah → Sedang (2× splat dan 2,4× piksel): 3,1×.

  Jadi di HP, pembatas pixel ratio (DPR 1 dari F8) lebih menentukan daripada batas jumlah splat.
- **Sedang dan Tinggi ≥ 50 fps** untuk splat saja. **Bandingkan** di bawah 50 fps (41 / 34), karena model lengkap (AO,
  bayangan, cahaya) dan splat digambar dalam satu frame. Bandingkan adalah alat penyelarasan, bukan mode menonton.
- Seperti catatan Step 3 L8, fps headless di GPU laptop (NVIDIA AD107M) bukan bukti fps di perangkat pengguna. HP
  asli belum diukur (TODO_DATA F6).

### F6e — Cadangan GaussianSplats3D: tidak dipakai

Renderer sendiri lolos semua uji (proyeksi terbukti numerik, urutan terbukti, 600 rb splat tetap 51 fps di 1920×1080 @ 1,25), jadi
GaussianSplats3D 0.4.7 (MIT) **tidak di-vendor**, sesuai rencana ("cadangan F6e saja"). Spark tidak dipakai, sesuai
spesifikasi.

### F6f — `tools/gauss2d/` (opsional): tidak dikerjakan

Waktu dipakai untuk bukti kebenaran proyeksi di renderer asli (uji momen di atas), yang menguji hal yang sama di jalur
render sungguhan.

### Batasan

- **Capture asli belum ada.** Perbandingan foto-asli-vs-model, kualitas visual capture, dan penyelarasan sungguhan
  belum bisa dinilai.
- **Artefak screenshot headless:** di Chrome headless (ANGLE Vulkan maupun GL), saat panel Penyelarasan terbuka muncul
  kotak hitam seukuran panel, **dicerminkan secara vertikal** (tepi atas di 900 − tepi bawah panel).
  - Bukan dari renderer: piksel frame yang dibaca langsung dari loop game di titik itu normal, dan `elementsFromPoint`
    serta pemeriksaan semua elemen di titik itu tidak menemukan elemen hitam.
  - Kotak hilang bila seluruh `#foto-ui` disembunyikan; tidak hilang dengan beberapa variasi CSS (`overflow`,
    `isolation`, `will-change`, wadah tidak layar penuh).
  - Diduga bug kompositor, belum dicek di Chrome berjendela (daftar cek tim di TODO_DATA). Gambar panel di laporan
    ini dipotong di atas area artefak.
- **Tanpa depth bersama model:** di Bandingkan, splat selalu digambar di atas model (transparansi), bukan diselipkan
  berdasarkan kedalaman.
- **Urutan per splat, bukan per piksel:** seperti 3DGS asli, splat yang saling menembus bisa berkedip saat kamera
  berputar. Urut ulang hanya dipicu perubahan pose (bukan tiap frame), jadi pada gerakan cepat urutan bisa tertinggal
  satu-dua frame.
- **Tanpa harmonik bola (SH) derajat > 0:** format `.splat` hanya membawa warna dasar, jadi kilap/pantulan yang
  berubah menurut sudut pandang hilang.
- **HP:** belum diukur di HP asli. Batas Rendah 150 rb dan tekstur 2,4 MB dipilih dari selisih di laptop, bukan dari
  pengukuran HP.
- **Rendah pada data sintetis** hanya memuat lapis kasar (σ 3 cm). Lubang kecil di antara cakram tampak sebagai bintik
  gelap (gambar Rendah vs Tinggi di atas). Pada capture asli, kepadatan splat mengikuti detail sehingga hasilnya akan
  berbeda.

## Fase F9 — Laporan akhir & checklist per preset — PASS

### Yang dikerjakan

- **`tools/selftest.mjs`: dua opsi baru.**
  - `--quality rendah|sedang|tinggi`: preset ditulis ke localStorage **sebelum** halaman dimuat, sama seperti
    `perf.mjs`. Akibatnya antialias, pool lampu, dan warmup shader mengikuti preset itu sejak awal.
  - `--mobile`: emulasi HP 844×390 @ 3, layar sentuh, landscape. `--quality` lalu mengisi `touchQuality`.
  - Baris akhir mencetak preset, pixel ratio, dan mode sentuh.
- **Grup uji baru `preset`** (`js/debug/selfTest4.js`, 7 uji, ditambah 1 di mode sentuh). Grup ini tidak mengganti
  preset. Ia memeriksa keadaan sistem terhadap `CONFIG.QUALITY.PRESETS` (+ `CONFIG.TOUCH.OVERRIDE` di mode sentuh)
  untuk preset yang aktif saat halaman dimuat:
  - pixel ratio, antialias, dan `camera.far`;
  - bayangan matahari, ukuran peta, bayangan perabot;
  - pool PointLight, 2 RectAreaLight, isi jendela;
  - env map dan berkas cahaya;
  - AO;
  - jumlah tetes hujan dan jenis material basah;
  - tombol Rekam Tur dan batas splat;
  - di mode sentuh: preset `touchQuality` + override.
- **Uji yang ternyata mengandaikan Sedang** sekarang membaca preset aktif:
  - culling koridor: Rendah memakai `corridorRadius` 8 m;
  - ukuran peta bayangan "ikut preset";
  - material basah Rendah: Lambert ringan, bukan PBR;
  - tombol F6 AO: diuji di preset muat. Warmup saat muat hanya mencakup preset itu; lihat catatan aturan 4 di bawah.
- **Dua bug nyata yang ditemukan dan diperbaiki:**
  - **Pengaturan → Bawaan di HP menaikkan preset ke Sedang** (bug F8).
    - `resetDefaults()` selalu menerapkan preset bawaan desktop. Di mode sentuh, pilihan itu tersimpan sebagai
      `touchQuality = 'sedang'`, padahal bawaan HP adalah `CONFIG.TOUCH.PRESET` (Rendah).
    - Sekarang bawaan mengikuti mode. Uji `menus` memeriksanya di desktop dan di `--mobile`.
  - **`quality.setDynamic()` tidak mengosongkan jendela ukur fps.**
    - Dampaknya: frame lambat sebelum resolusi dinamis diaktifkan ulang ikut menurunkan skala. Uji resolusi dinamis
      di Tinggi kadang turun 2 langkah sekaligus (1 → 0,8).
    - Sekarang akumulator dikosongkan saat diubah. Run Tinggi berikutnya: 1 → 0,9 → 0,75 → 1, sesuai rancangan.
- **Uji yang mengandaikan desktop**, ketahuan saat suite dijalankan di emulasi HP:
  - uji AO tidak lagi crash: override sentuh memaksa AO mati, jadi pass N8AO tidak pernah dibuat;
  - uji `menus` memakai `touchQuality` dan bawaan HP di mode sentuh, dan memulihkan preset aktif, bukan
    `settings.quality`. Pemulihan yang salah inilah yang diam-diam membuat sisa suite HP berjalan di Sedang;
  - penghalang pointer lock memang tidak tampil di mode sentuh;
  - uji preset Step 2 memakai `dprCap` efektif (override sentuh = 1);
  - uji Terbang Mode Foto memakai jalur desktop sebentar. Di HP, seret sintetis mengenai OrbitControls, yang
    menolak `setPointerCapture` untuk pointer palsu: 1 error console;
  - grup `hp` memulihkan mode sentuh bila mode itu aktif di awal.
- **Dokumen:**
  - ringkasan akhir di awal laporan ini;
  - README (alat uji, daftar dokumen);
  - `docs/AI_USAGE.md` (F9);
  - `docs/TODO_DATA.md` dicek ulang: tidak ada data nyata baru yang dikarang; semua placeholder F2–F8 dan tugas
    capture F6 masih terdaftar.

### Checklist PASS/FAIL per preset + HP

Sumber bukti:

- grup `preset` dan suite lengkap per preset (`--quality`);
- grup `hp` di desktop;
- uji e2e sentuh F8 (CDP `Input.dispatchTouchEvent` di emulasi HP);
- perf F9 di bawah.

HP = emulasi Chrome 844×390 @ 3, preset bawaan sentuh Rendah + override (DPR 1, AO dan berkas cahaya mati).
"mati" = dimatikan oleh preset, sesuai `config.js`, dan terverifikasi mati.

| Fitur | Rendah | Sedang | Tinggi | HP (emulasi) |
|---|---|---|---|---|
| Muat + console 0 error | PASS | PASS | PASS | PASS |
| Jalan, tabrakan, tangga, pintu, menu (Step 2) | PASS | PASS | PASS | PASS: joystick 5,55 m, joystick + swipe bersamaan, tombol kamera & menu |
| Pixel ratio · antialias · jarak pandang | PASS: 0,8 · mati · 90 m | PASS: ≤ 1,25 · nyala · 200 m | PASS: ≤ 1,5 · nyala · 400 m | PASS: 1 · mati · 90 m |
| Bayangan matahari | PASS: mati | PASS: 1024 | PASS: 2048 + perabot | PASS: mati |
| Lampu (pool PointLight · RectAreaLight · isi jendela) | PASS: 2 · 2 · mati | PASS: 4 · 2 · nyala | PASS: 6 · 2 · nyala | PASS: 2 · 2 · mati |
| Siang–malam, jam sinar, indeks terang (Step 3) | PASS | PASS | PASS | PASS |
| Env map · berkas cahaya | PASS: mati · mati | PASS: nyala · nyala | PASS: nyala · nyala | PASS: mati · mati |
| F1 AO | PASS: mati | PASS: setengah resolusi | PASS: resolusi penuh | PASS: mati (override) |
| F2 harga, status, booking WhatsApp, deep link | PASS | PASS | PASS | PASS |
| F3 Mode Pemilik | PASS | PASS | PASS | PASS |
| F4 kuesioner SUS + rekap | PASS | PASS | PASS | PASS |
| F7 cuaca (tetes hujan · material basah) | PASS: 3000 · Lambert | PASS: 7000 · PBR | PASS: 12000 · PBR | PASS: 3000 · Lambert |
| F5 tur sinematik | PASS | PASS | PASS | PASS |
| F5 rekam video | PASS: tombol nonaktif + keterangan | PASS: 1920×1080 webm | PASS: 1920×1080 webm | PASS: nonaktif (Rendah) |
| F8 kontrol sentuh | — (desktop) | — | — | PASS (e2e + grup `hp`) |
| F6 Mode Foto Asli (batas splat) | PASS: 150 rb | PASS: 300 rb | PASS: 600 rb (berkas lokal; repo 300 rb) | PASS: 150 rb, Orbit/Bandingkan saja |
| fps headless, terendah dari 3 pose × 12:00/20:00 (GPU laptop) | 112 | 49,1 | 47,8 | 183 (bukan fps HP) |
| **Belum bisa diuji** | | | | **HP Android asli**: rasa joystick, panas, fps sungguhan (TODO_DATA F8) |

### Hasil suite per konfigurasi

| Konfigurasi | Suite lengkap | Grup `preset` | Kegagalan |
|---|---|---|---|
| Sedang (bawaan) | **284/284** | 7/7 | — |
| Tinggi | **284/284** | 7/7 | — |
| Rendah | 269/284 | 7/7 | 15. Semuanya uji fitur yang **dimatikan preset Rendah**; rinciannya di bawah. |
| HP (`--mobile`) | 258/277 | 8/8 | 19 = 15 yang sama dengan Rendah + 4 uji grup `hp` (lihat di bawah). |

Untuk semua konfigurasi: `test.html` 54/54, error console 0.

- **Rendah, 15 kegagalan yang sesuai desain:**
  - env map (`envMap: false`): langit ×1;
  - bayangan (`shadows: false`): ×1;
  - isi cahaya jendela (`windowFill: false`): interior ×3;
  - berkas cahaya (`shafts: false`): berkas ×6, profil ×1;
  - kotak Pengaturan berkas/env map terkunci: waktuUI ×1;
  - Rekam Tur (`tourRecord: false`): tur ×2.

  Uji-uji ini memeriksa **fungsi** fitur (mis. "berkas dari jendela kamar 05 pukul 07:00"), sehingga tidak bisa lulus
  saat fiturnya mati. Bahwa fitur itu memang mati di Rendah dibuktikan oleh grup `preset`.
- **HP:**
  - 15 kegagalan identik dengan Rendah, karena preset HP adalah Rendah;
  - 4 lainnya adalah uji grup `hp` yang **dirancang dimulai dari desktop** ("pointer: fine → mode sentuh mati") lalu
    menyalakan mode sentuh. Di emulasi HP, titik awalnya sudah sentuh.

  Perilaku HP sendiri dibuktikan oleh tiga hal:
  - grup `preset` (8/8);
  - uji e2e sentuh: joystick, joystick + swipe bersamaan, tombol kamera dan menu, tanpa penghalang;
  - grup `hp` di desktop (lulus di suite Sedang/Tinggi).

### Catatan aturan 4 (jumlah lampu) dan ganti preset

Di dalam satu preset, jumlah lampu dan program shader tetap.

- Uji yang memeriksa jumlah program lulus di Sedang dan Tinggi sebagai preset muat:
  - siklus 24 jam (langit);
  - lampu interior;
  - toggle berkas cahaya;
  - UI waktu;
  - toggle AO;
  - plat pintu (F2);
  - ganti cuaca dan kilat.

  Contoh Tinggi: 220 → 220, kilat 222 → 222.
- **Mengganti preset saat berjalan** (Pengaturan → Kualitas) mengubah ukuran pool PointLight (2/4/6) dan mengompilasi
  varian shader **sekali**.
  - Terukur ±17–20 program, mis. Tinggi → Sedang: 172 → 189.
  - Ini rancangan Step 2 Fase F: Rendah sengaja tidak membawa 6 PointLight berintensitas 0, karena loop lampu per
    piksel tetap dibayar.
  - Kalimat laporan Step 3 "pool … dibuat sekali saat muat" berlaku per preset.
- Antialias tetap baru berlaku setelah muat ulang (batas WebGL).

### Performa akhir

Alat dan keadaan: `node tools/perf.mjs --set step3 --jam 12:00,20:00 --cool 10000`, Chrome headless dengan GPU asli
(NVIDIA AD107M), 1920×1080 @ DPR 1,25, keadaan tunak.

- 2 run per konfigurasi.
- `main` (akhir Step 3, commit `2e16385`) dilayani dari worktree terpisah di port 8124. Run `main` dan HEAD
  berselang-seling: run 1 HEAD dulu, run 2 `main` dulu.

**Step 4 keseluruhan, Sedang: `main` → HEAD (F9)**

| Pose, jam | fps `main` | fps HEAD | draw call | segitiga | render ms `main` / HEAD |
|---|---|---|---|---|---|
| koridor-spawn 12:00 | 54,9 (54,6–55,2) | 51,7 (51,2–52,1) | 284 → 292 | +8 | 1,35 / 1,65 |
| kamar-01 12:00 | 55,5 (55,5–55,6) | 49,1 (48,9–49,3) | 186 → 195 | +9 | 1,10 / 1,95 |
| denah-lt1 12:00 | 53,0 (53,0–53,1) | 50,8 (50,4–51,1) | 406 → 414 | +8 | 1,90 / 1,95 |
| koridor-spawn 20:00 | 55,2 (55,1–55,4) | 51,8 (51,4–52,1) | 285 → 293 | +8 | 1,50 / 1,85 |
| kamar-01 20:00 | 54,5 (54,4–54,6) | 53,0 (52,7–53,3) | 185 → 193 | +8 | 1,05 / 1,15 |
| denah-lt1 20:00 | 53,4 (53,2–53,6) | 51,8 (51,7–51,9) | 407 → 415 | +8 | 1,60 / 1,80 |

**Atribusi: HEAD dengan AO dimatikan** (Pengaturan → Ambient occlusion (AO) mati), Sedang 12:00, 2 run berselang-seling
dengan `main`:

| Pose | fps `main` | fps HEAD tanpa AO | draw call | render ms `main` / HEAD |
|---|---|---|---|---|
| koridor-spawn | 53,8 (53,7–53,8) | 54,4 (53,8–55,0) | 284 → 284 | 1,35 / 1,55 |
| kamar-01 | 54,0 (53,9–54,0) | 54,4 (54,2–54,6) | 186 → 186 | 1,10 / 1,15 |
| denah-lt1 | 51,3 (50,9–51,8) | 53,3 (53,3–53,4) | 406 → 406 | 2,05 / 1,85 |

Tanpa AO, HEAD sama dengan `main`: draw call identik, fps sama atau sedikit lebih tinggi.

- Jadi **seluruh selisih Step 4 di Sedang berasal dari AO setengah resolusi**:
  - +8–9 draw call (pass AO, OutputPass, overlay, FXAA);
  - render naik 0,05–0,85 ms;
  - fps headless turun 1,5–6,4. Penurunan terbesar di kamar-01 12:00, tempat permukaan dekat memenuhi layar.

  Angka ini sejalan dengan pengukuran F1 (kamar-01: 53,8 → 51,2 fps, 1,1 → 2,0 ms).
- Fitur Step 4 lainnya tidak menambah biaya dalam keadaan bawaan, yaitu cuaca cerah, tanpa tur, dan di luar Mode Foto.
  Fitur itu meliputi harga/kartu kamar, Mode Pemilik, SUS, kode cuaca, tur, kontrol sentuh, dan Mode Foto.

**Per preset (HEAD)**, fps rata-rata 2 run:

| Pose, jam | Rendah (pr 0,8) | Sedang (pr 1,25) | Tinggi (pr 1,25¹) | HP emulasi² |
|---|---|---|---|---|
| koridor-spawn 12:00 | 119,2 · 232 dc | 51,7 · 292 dc | 50,2 · 291 dc | 205,1 · 236 dc |
| kamar-01 12:00 | 130,3 · 184 dc | 49,1 · 195 dc | 47,8 · 194 dc | 241,2 · 184 dc |
| denah-lt1 12:00 | 112,5 · 406 dc | 50,8 · 414 dc | 51,1 · 413 dc | 183,2 · 406 dc |
| koridor-spawn 20:00 | 120,1 · 233 dc | 51,8 · 293 dc | 50,9 · 292 dc | 192,9 · 237 dc |
| kamar-01 20:00 | 128,2 · 185 dc | 53,0 · 193 dc | 50,2 · 192 dc | 238,1 · 185 dc |
| denah-lt1 20:00 | 112,3 · 407 dc | 51,8 · 415 dc | 51,0 · 414 dc | 183,9 · 407 dc |

¹ `dprCap` Tinggi 1,5, tetapi DPR layar uji 1,25, jadi jumlah pikselnya sama dengan Sedang. Selisih Tinggi berasal
dari AO resolusi penuh, peta bayangan 2048 + bayangan perabot, dan 6 PointLight.

² 844×390 @ DPR 3, mode sentuh: Rendah + DPR 1, AO dan berkas cahaya mati. Ini GPU laptop yang sama, **bukan** fps
HP. Mode Foto Asli di emulasi HP (150 rb splat, 1 draw call, urut 3–6 ms di worker): Orbit 700 fps, Bandingkan
283 fps.

**Kesimpulan:**

- Rendah dan HP jauh di atas 50 fps di GPU ini. Sedang dan Tinggi berada di sekitar 50 fps headless; yang terendah
  kamar-01 12:00, Sedang 49,1 dan Tinggi 47,8.
- Seperti catatan L8, angka headless tidak membuktikan target ≥ 50 fps di laptop pengguna, ke arah mana pun.
- Bila tim mengukur < 50 fps di laptop target, ada dua tuas tanpa mengubah kode:
  - **Pengaturan → Ambient occlusion (AO): mati**, menghemat sebagian besar selisih Step 4 (lihat di atas);
  - resolusi dinamis, yang turun otomatis bila fps < 40.
