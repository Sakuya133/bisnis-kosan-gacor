# TODO data nyata (Step 4)

Aturan Step 4 nomor 8: **jangan mengarang data nyata**. Semua nilai di bawah sengaja dibiarkan placeholder di repo. Isi
dengan data asli dari pemilik kos atau sumber yang dikutip, lalu centang. Placeholder tampil di UI apa adanya
(`[ISI HARGA]`, `[ISI TANGGAL]`, …), jadi yang belum diisi langsung terlihat.

## F2 — Data kamar & kontak (`js/data/rooms_info.json`)

Bisa diisi dengan dua cara:
- langsung di berkas JSON;
- lewat **Mode Pemilik** (F3), lalu "Ekspor JSON" dan ganti berkasnya.

| Data | Sekarang (placeholder) | Tampil di UI | Diisi oleh | ✓ |
|---|---|---|---|---|
| Nama pemilik (`contact.owner_name`) | `"[ISI NAMA PEMILIK]"` | sapaan pesan WhatsApp | pemilik | ☐ |
| Nomor WhatsApp pemilik (`contact.wa_number`) | `"62XXXXXXXXXX"` | tombol booking **nonaktif** sampai nomor valid | pemilik | ☐ |
| Harga per bulan, 8 kamar (`price_month`) | `null` | `[ISI HARGA]` | pemilik | ☐ |
| Harga per minggu (`price_week`, boleh tetap `null` bila tidak ada) | `null` | tidak ditampilkan | pemilik | ☐ |
| Deposit (`deposit`; `0` = tanpa deposit) | `null` | `[ISI DEPOSIT]` | pemilik | ☐ |
| Status 8 kamar (`status`: tersedia / dipesan / terisi) | semua `"tersedia"` | badge & strip plat pintu | pemilik | ☐ |
| Tanggal tersedia (`available_from`, YYYY-MM-DD) | `null` | `[ISI TANGGAL]` | pemilik | ☐ |
| Luas kamar (`size_m2`) | `null` | `[ISI UKURAN]` | ukur / denah arsitek | ☐ |
| Fasilitas (`facilities`) | diturunkan dari model 3D (`export/layouts.json`): KM dalam + jenis toilet, shower, kasur, AC (hanya tipe yang modelnya ber-AC), lemari, meja & kursi, nakas, rak | chip fasilitas | **cek ulang** dengan pemilik; fasilitas yang tidak terlihat di model (Wi-Fi, listrik, air, parkir, dapur, laundry) belum ditulis sama sekali | ☐ |
| Catatan kamar (`notes`) | dari data Step 2 (letak pintu/tangga) | kartu detail & tooltip denah | cek ulang | ☐ |

Catatan:
- Harga contoh Step 2 Fase I (Rp1.200.000–Rp1.800.000 di `js/data/rooms_info.js`) **sudah dihapus** di F2.
- Tipe kamar (Twin/Single/Double/Single Plus) tetap mengikuti `export/rooms.json`.
- Nomor WhatsApp boleh ditulis `08…`, `+62 8…`, atau `62…`; sistem menormalisasi ke `628…` (`normalizeWaNumber`).
- Template pesan WhatsApp ada di `CONFIG.BOOKING.TEMPLATE` / `WAITLIST_TEMPLATE` (`js/config.js`); redaksinya bisa
  disesuaikan pemilik.

## F3 — Mode Pemilik (`js/config.js`)

| Data | Sekarang | Catatan | ✓ |
|---|---|---|---|
| PIN Mode Pemilik (`ADMIN.PIN`) | `'1234'` | Bukan pengaman (tertulis di kode situs); ganti agar tamu tidak iseng menebak | ☐ |

## F4 — Kuesioner SUS (`js/eval/sus.js`)

| Data | Sekarang | Sumber yang harus dipakai | ✓ |
|---|---|---|---|
| Teks bahasa Indonesia butir SUS 1–10 (`SUS_ITEMS[n].id_text`) | `[ISI DARI SHARFINA & SANTOSO 2016 — butir n]` | Adaptasi SUS bahasa Indonesia yang tervalidasi: Sharfina, Z. & Santoso, H. B. (2016), *An Indonesian adaptation of the System Usability Scale (SUS)*, ICACSIS 2016. Salin **persis** dari makalahnya, jangan menerjemahkan sendiri: terjemahan bebas bisa mengubah makna dan validitas skala. Cek ulang detail sitasi dari makalah aslinya. | ☐ |
| Hasil uji kegunaan (n, rata-rata SUS, temuan) | belum ada | Hasil sesi dengan 5–10 responden + pemilik (`docs/USABILITY_TEST.md`). Angka di screenshot `docs/img/sus_rekap.png` adalah **respons uji buatan**, bukan hasil. | ☐ |

Teks asli bahasa Inggris (Brooke 1996) sudah ada dan ditampilkan sebagai keterangan kecil. Tiga butir tambahan tentang
kos (B1–B3) dibuat tim, bukan bagian SUS, dan tidak dihitung dalam skor SUS.

## F5 — Naskah tur sinematik (`js/data/tourScript.js`)

Tur tidak punya data sendiri. Semua kalimatnya diisi saat tur dimulai, dari sumber yang sudah ada:

| Isi tur | Sumber | Selama belum diisi | ✓ |
|---|---|---|---|
| Kartu harga (21–29 s) | `price_month` & `status` kamar 01 di `rooms_info.json` (F2) | `[ISI HARGA] / bulan`, status `Tersedia`. Ikut terekam di video **Rekam Tur**, jadi rekam ulang setelah harga diisi | ☐ |
| Caption fasilitas & kamar mandi | `facilities` kamar 01 (F2, "cek ulang dengan pemilik") | daftar dari model 3D | ☐ |
| Caption jam sinar | analisis Step 3 (`sys.profile('01')`), selalu untuk langit cerah | — (hasil hitung, bukan klaim) | — |
| "Kos 2 lantai dengan 8 kamar" | `CONFIG.FLOORS.COUNT` & jumlah kamar di model | — | — |
| Redaksi caption lain | `CAPTIONS` di `tourScript.js` (dirancang AI; hanya menyebut fitur yang memang ada di aplikasi) | — | cek tim & pemilik ☐ |

Kamar yang dipakai tur ada di `TOUR_SCRIPT.ROOM` (`'01'`). Bila pemilik ingin menonjolkan kamar lain, ganti nomornya
lalu cek jalurnya: `node tools/selftest.mjs --groups tur`.

## F8 — Uji di HP asli (tim)

Bukan data, tetapi sama-sama belum bisa dikerjakan AI: semua uji F8 berjalan di **emulasi** Chrome (DevTools device
mode lewat CDP). Coba di minimal satu HP Android asli (Chrome), lalu centang:

| Cek | Cara | ✓ |
|---|---|---|
| Mode sentuh aktif otomatis | buka situs di HP; tombol ☰ Menu, Kamera, Interaksi, joystick tampak | ☐ |
| Joystick nyaman | jalan pelan (ibu jari dekat pusat) dan lari (ibu jari di tepi); kalau terlalu peka ubah `CONFIG.TOUCH.DEADZONE` / `RUN_FORCE` | ☐ |
| Swipe lihat nyaman | putar kamera 180°; kalau terlalu cepat/lambat ubah `CONFIG.TOUCH.LOOK_SCALE` | ☐ |
| Layar penuh + landscape | ketuk Mulai Tur; bar alamat hilang, layar terkunci mendatar | ☐ |
| Ajakan putar HP | pegang HP tegak → ajakan muncul; "Lanjutkan saja" menutupnya | ☐ |
| fps | Pengaturan → Tampilkan FPS, jalan dari halaman ke kamar 01; catat model HP + fps di laporan | ☐ |
| Panas & baterai | main 10 menit; catat bila HP panas atau fps turun | ☐ |
| Booking WhatsApp dari HP | kartu kamar → Booking → aplikasi WhatsApp terbuka (bukan web) | ☐ |

## F6 — Capture Gaussian splat kamar asli (`assets/splat/`, `CONFIG.SPLAT`)

**Mode Foto Asli saat ini memakai DATA UJI SINTETIS** (`assets/splat/uji_sintetis_kamar01.splat`): dibuat dari model
3D kamar 01 oleh `tools/make_test_ply.mjs`, bukan foto. Layar menampilkan label "DATA UJI SINTETIS". Langkah lengkap:
`docs/SPLAT_CAPTURE.md`.

| Tugas | Cara | ✓ |
|---|---|---|
| Capture kamar sungguhan | Scaniverse (atau alat lain yang mengekspor PLY 3DGS) — kamar mana: **[ISI NOMOR KAMAR]** | ☐ |
| Ubah ke `.splat` | `python3 tools/ply_to_splat.py scan.ply --info` lalu `-o assets/splat/kamarNN.splat --max 600000` (≤ 25 MB untuk repo: `--max 300000`) | ☐ |
| Pasang | `CONFIG.SPLAT.FILE` = berkas baru, **`SYNTHETIC: false`** | ☐ |
| Selaraskan | Mode Foto Asli → Penyelarasan → Ekspor → simpan sebagai `assets/splat/alignment.json` | ☐ |
| Cek di browser biasa (bukan headless) | buka panel Penyelarasan; pastikan **tidak ada kotak hitam** di bawah panel (di Chrome headless muncul artefak kompositor, piksel kanvas sendiri benar — lihat laporan F6) | ☐ |
| fps di HP | HP → Mode Foto Asli (Rendah, 150 rb splat) → Pengaturan tampilkan FPS; catat model HP + fps | ☐ |
| Uji di laptop tim | Sedang (300 rb) dan Tinggi (600 rb, butuh berkas ≥ 600 rb splat): orbit & terbang terasa mulus, Bandingkan pas | ☐ |
