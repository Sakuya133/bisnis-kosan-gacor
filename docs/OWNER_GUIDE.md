# Panduan Mode Pemilik

Panduan ini untuk **pemilik kos**. Isinya cara mengubah harga, status kamar, dan nomor WhatsApp di virtual tour, lalu
cara menerbitkannya agar semua pengunjung melihat data baru.

> **Penting: PIN bukan pengaman.** PIN tertulis di kode situs dan siapa pun yang paham bisa membacanya. PIN hanya
> mencegah tamu mengubah data tanpa sengaja. Semua perubahan di Mode Pemilik tersimpan **di browser yang Anda pakai
> saja**, bukan di internet. Pengunjung lain baru melihat perubahan setelah langkah 5 (*Terbitkan*) di bawah.

## 1. Membuka Mode Pemilik

Ada dua cara:
- tambahkan `#admin` di akhir alamat situs, mis. `https://contoh-situs/#admin`;
- atau buka **Pengaturan** (dari menu utama atau menu jeda `Esc`) → bagian *Pemilik kos* → **Mode Pemilik**.

Masukkan PIN, lalu klik **Buka**. PIN bawaan ada di `js/config.js` (`ADMIN.PIN`); minta tim pengembang mengubahnya bila
perlu. Tombol **Kunci** menutup akses lagi tanpa keluar dari situs.

![Layar PIN](img/op_pin.png)

## 2. Mengubah data kamar (tab *Kamar*)

1. Pilih nomor kamar di deretan tombol `01`–`08`. Titik berwarna = status sekarang (hijau tersedia, kuning dipesan,
   merah terisi). Tanda `•` kuning = kamar itu sudah Anda ubah di browser ini.
2. Isi form:

   | Kolom | Wajib | Cara menulis |
   |---|---|---|
   | Status | ya | Tersedia / Dipesan / Terisi |
   | Tersedia mulai | ya | pilih tanggal |
   | Harga per bulan | ya, harus lebih dari 0 | `1500000`, `1.500.000`, atau `Rp 1.500.000` |
   | Harga per minggu | tidak | kosongkan bila tidak menyewakan mingguan |
   | Deposit | tidak | `0` = tanpa deposit; kosong = belum ditentukan |
   | Ukuran (m²) | tidak | `12` atau `12,5` |
   | Fasilitas | — | satu fasilitas per baris |
   | Catatan | — | mis. "dekat tangga" |

3. Klik **Simpan kamar 0X**. Bila ada yang salah, semua kesalahan tampil dengan warna merah dan **tidak ada yang
   disimpan**:

   ![Kesalahan form](img/op_kamar_error.png)

4. Bila berhasil, perubahan langsung terlihat di virtual tour: kartu kamar, Daftar Kamar, tooltip Denah 3D, dan strip
   warna di plat nomor pintu. Halaman tidak perlu dimuat ulang.

   ![Kamar tersimpan](img/op_kamar.png)

   *Angka di gambar hanya contoh pengisian, bukan harga asli kos.*

**Kembalikan kamar ini ke bawaan** membuang perubahan kamar itu saja.

## 3. Nama & nomor WhatsApp (tab *Kontak*)

- **Nama pemilik** dipakai di sapaan pesan otomatis ("Halo …, saya tertarik dengan Kamar 03 …").
- **Nomor WhatsApp** boleh ditulis `0812 3456 7890`, `+62 812-3456-7890`, atau `62812…`. Sistem mengubahnya ke format
  internasional (`62812…`) dan menampilkan pratinjau link `https://wa.me/…`. Klik link itu untuk mencoba apakah
  WhatsApp terbuka ke nomor yang benar.
- Selama nomor belum diisi atau belum valid, tombol **Booking via WhatsApp** di kartu kamar **nonaktif**. Ini sengaja,
  supaya calon penyewa tidak mengirim pesan ke nomor kosong.

![Kontak](img/op_kontak.png)

*Nomor di gambar adalah contoh format.*

## 4. Ekspor, impor, reset (tab *Data*)

![Data](img/op_data.png)

- **Ekspor JSON**: mengunduh berkas `rooms_info.json` berisi semua data (bawaan + perubahan Anda).
- **Impor JSON**: memuat berkas hasil ekspor, mis. untuk memindahkan data dari laptop ke HP. Berkas diperiksa dulu.
  Bila ada satu saja yang salah (status tidak dikenal, harga negatif, nomor kamar yang tidak ada, JSON rusak), impor
  dibatalkan seluruhnya dan data lama tetap utuh.
- **Reset ke default**: menghapus semua perubahan di browser ini. Klik dua kali (klik kedua dalam 4 detik), agar tidak
  terhapus tanpa sengaja.

## 5. Menerbitkan perubahan ke semua pengunjung

Perubahan di Mode Pemilik hanya ada di browser Anda. Agar semua orang melihatnya:
1. **Ekspor JSON** (langkah 4).
2. Kirim berkas `rooms_info.json` ke tim pengembang, atau ganti sendiri berkas `js/data/rooms_info.json` di
   repositori/hosting situs dengan berkas itu.
3. Setelah situs diperbarui, buka Mode Pemilik → Data → **Reset ke default**. Browser Anda lalu memakai data dari situs
   lagi, bukan salinan lama.

## Pertanyaan umum

- **Perubahan saya hilang.** Data tersimpan di penyimpanan browser (localStorage). Data itu hilang bila riwayat/data
  situs dihapus, memakai mode penyamaran, atau berganti browser/perangkat. Ekspor JSON secara berkala sebagai cadangan.
- **Bisakah orang lain mengubah harga saya?** Hanya di browser mereka sendiri. Situs untuk pengunjung lain tetap memakai
  `rooms_info.json` sampai berkas itu diganti (langkah 5).
- **Teks pesan WhatsApp ingin diubah.** Template ada di `js/config.js` (`BOOKING.TEMPLATE` dan `WAITLIST_TEMPLATE`).
  Penanda `[owner_name]`, `[nomor]`, `[harga]`, `[tanggal]`, `[nama]` diisi otomatis.
- **Data apa saja yang masih contoh/kosong?** Lihat `docs/TODO_DATA.md`.
