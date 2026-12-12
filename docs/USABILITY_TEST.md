# Protokol uji kegunaan (Step 4, F4)

Tujuan: mengukur seberapa mudah virtual tour kos dipakai calon penyewa dan pemilik, dengan **System Usability Scale
(SUS)** dan 5 skenario tugas. Hasilnya masuk laporan akhir.

> **Status: protokol siap, uji belum dilaksanakan.** Belum ada hasil yang boleh dikutip. Screenshot rekap di
> `docs/img/sus_rekap.png` berisi **respons uji buatan** untuk memperlihatkan tampilan, bukan data.

## 1. Prasyarat sebelum sesi

- [ ] Teks SUS bahasa Indonesia sudah diisi dari Sharfina & Santoso (2016) (`docs/TODO_DATA.md`, bagian F4). Tanpa
      itu, responden membaca teks Inggris (Brooke 1996) di bawah placeholder. Itu boleh untuk uji coba internal, tapi
      **jangan** dipakai untuk hasil laporan.
- [ ] Harga, status, dan nomor WhatsApp kamar sudah diisi (`docs/TODO_DATA.md`, bagian F2). Tugas 1 dan 4 tidak bisa
      dikerjakan bila harga masih `[ISI HARGA]` dan tombol booking nonaktif.
- [ ] Perangkat uji: laptop (Chrome/Edge terbaru, mouse) dan, bila F8 sudah ada, satu HP Android. Catat model dan
      preset kualitas.
- [ ] Bersihkan penilaian lama: Mode Pemilik → Penilaian → **Hapus semua penilaian** (setelah mengekspor CSV bila
      perlu).
- [ ] Siapkan stopwatch dan lembar catatan (templat di bagian 6).

## 2. Responden

- **5–10 calon/penghuni kos** (mis. mahasiswa) yang belum pernah melihat proyek ini. Literatur kegunaan umumnya
  menyebut ±5 pengguna sudah menemukan sebagian besar masalah utama; untuk rata-rata SUS yang lebih stabil, makin
  banyak makin baik.
- **1 pemilik/pengelola kos**: mengerjakan tugas pemilik (bagian 4.2) dan mengisi SUS.
- Catat peran tiap responden; form "Beri Penilaian" juga menanyakannya.

## 3. Persetujuan (dibacakan / ditandatangani sebelum mulai)

> Terima kasih sudah bersedia membantu. Kami menguji **aplikasinya, bukan Anda**: tidak ada jawaban salah. Sesi ±15
> menit. Kami mencatat waktu dan langkah Anda mengerjakan beberapa tugas, lalu Anda mengisi kuesioner singkat.
> Partisipasi sukarela dan Anda boleh berhenti kapan saja tanpa alasan. Kami **tidak** merekam wajah atau suara dan
> tidak mencatat nama di data. Jawaban kuesioner anonim, tersimpan di perangkat uji, dan hanya dipakai untuk laporan
> mata kuliah/proyek ini. Pesan WhatsApp **tidak** benar-benar dikirim dalam tugas: berhenti di layar WhatsApp.
>
> Saya memahami penjelasan di atas dan bersedia ikut: ☐ Ya  Tanda tangan / paraf: ________  Tanggal: ________

## 4. Skenario tugas

Bacakan satu per satu. Jangan membantu kecuali responden macet > 2 menit; catat sebagai "dibantu". Waktu dihitung
dari selesai membacakan sampai responden menyatakan selesai.

### 4.1 Calon penyewa (semua responden)

| # | Tugas (dibacakan) | Selesai bila | Fitur yang diuji |
|---|---|---|---|
| T1 | "Cari kamar **termurah** yang masih **tersedia**. Berapa harganya per bulan?" | menyebut kamar & harga yang benar | Daftar Kamar (urut harga/status) atau Denah 3D |
| T2 | "Masuk ke **kamar 03** dan sebutkan tiga fasilitasnya." | berada di kamar 03 dan menyebut 3 fasilitas yang benar | tur, `B` kartu detail / denah → "Masuk tur" |
| T3 | "Apakah **kamar 05** kena sinar matahari **sore**? Cari tahu dari aplikasi." | jawaban sesuai profil cahaya kamar 05 | kartu Profil Cahaya, panel waktu `T`, tooltip denah |
| T4 | "Kamu tertarik kamar 02. Kirim **pesan booking** ke pemilik untuk mulai bulan depan. Berhenti saat WhatsApp terbuka." | WhatsApp terbuka berisi nama, kamar 02, tanggal yang benar | kartu detail → Booking via WhatsApp |
| T5 | "Kirim **link kamar 02** ke temanmu supaya dia langsung melihat kamar itu." | link `?room=02…` tersalin/ditampilkan | "Bagikan kamar ini" |

### 4.2 Pemilik (responden pemilik saja)

| # | Tugas | Selesai bila |
|---|---|---|
| P1 | "Ubah harga kamar 04 dan tandai **dipesan**." | plat pintu 04 kuning, harga baru tampil di Daftar Kamar |
| P2 | "Simpan semua data ke berkas untuk dikirim ke pengembang." | `rooms_info.json` terunduh |

## 5. Setelah tugas

1. Responden membuka **Menu → Beri Penilaian** dan mengisi 10 butir SUS, 3 butir kos (B1–B3), peran, dan komentar.
2. Pewawancara bertanya singkat: "Bagian mana yang paling membingungkan?" dan "Apa yang paling membantu?" Catat
   jawabannya.
3. Setelah semua responden selesai: Mode Pemilik → **Penilaian** → **Ekspor CSV** (`penilaian_sus.csv`). Bila uji
   dilakukan di beberapa perangkat, impor CSV dari tiap perangkat ke satu perangkat. Respons yang sama tidak terhitung
   dua kali.

## 6. Templat hasil

### 6.1 Per responden

| Responden | Peran | Perangkat | T1 | T2 | T3 | T4 | T5 | Skor SUS | Catatan |
|---|---|---|---|---|---|---|---|---|---|
| R1 | | | ✓ / dibantu / ✗ · __ s | | | | | | |
| R2 | | | | | | | | | |
| … | | | | | | | | | |

### 6.2 Ringkasan

| Ukuran | Nilai |
|---|---|
| n responden | |
| Rata-rata SUS (SD) | |
| Min–maks | |
| Interpretasi | ≥ 68 di atas rata-rata · 50–68 di bawah rata-rata · < 50 perlu perbaikan besar |
| Tingkat keberhasilan T1–T5 | __ / __ / __ / __ / __ % |
| Waktu median T1–T5 (s) | |
| Rata-rata B1–B3 (1–5) | |

### 6.3 Masalah yang ditemukan

| # | Masalah | Tugas | Berapa responden | Keparahan (1 kosmetik – 4 menghalangi) | Usulan perbaikan |
|---|---|---|---|---|---|
| | | | | | |

## 7. Cara membaca skor SUS

- Skor 0–100 **bukan persentase**.
- Patokan:
  - rata-rata berbagai studi ±68 (Sauro 2011);
  - < 50 = perlu perbaikan besar (rentang *not acceptable*, Bangor, Kortum & Miller 2008).
- Rumus: tiap butir 1–5. Butir ganjil menyumbang (jawaban − 1), butir genap (5 − jawaban). Jumlahnya × 2,5
  (`js/eval/sus.js`, diuji di `test.html`).
- Dengan n kecil (5–10), laporkan rata-rata **bersama SD dan n**. Hindari kesimpulan seperti "lebih baik dari X" tanpa
  uji statistik.

## Referensi

- Brooke, J. (1996). SUS: A "quick and dirty" usability scale. Dalam P. W. Jordan dkk. (Ed.), *Usability Evaluation in
  Industry*. Taylor & Francis.
- Sharfina, Z. & Santoso, H. B. (2016). An Indonesian adaptation of the System Usability Scale (SUS). *ICACSIS 2016*.
  Dipakai untuk teks Indonesia; lihat `docs/TODO_DATA.md`.
- Sauro, J. (2011). *A Practical Guide to the System Usability Scale*. Measuring Usability LLC.
- Bangor, A., Kortum, P. & Miller, J. (2008). An empirical evaluation of the System Usability Scale. *International
  Journal of Human–Computer Interaction*, 24(6).
