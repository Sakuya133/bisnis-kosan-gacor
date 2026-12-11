# Temuan Data Kit (`export/`) untuk Tim Blender

`export/` diperlakukan **read-only** oleh kode. Semua masalah di bawah ditangani dengan workaround di `js/`. Perbaikan
di sumber Blender (lalu export ulang) akan membuat workaround tidak diperlukan lagi.

| # | Masalah | Dampak | Workaround di kode | Saran perbaikan di Blender |
|---|---|---|---|---|
| 1 | `corridor.glb` tidak punya `col_*`; lantai `room_floor`, `bath_floor`, `corr_floor`, `ext_ground` tanpa collider | Pemain jatuh menembus lantai/halaman | Step 1: lantai & dinding koridor berdasarkan nama. **Fase B**: ditambah `ext_ground` (dipecah ≤2 m) | Tambah `col_corr_*` dan collider lantai/tanah |
| 2 | `door_exit` tidak punya `col_door_exit` | Pintu keluar tertutup bisa ditembus | **Fase B**: kotak collider dari bbox daun pintu, sebagai child daun (ikut berputar) | Tambah `col_door_exit` |
| 3 | Visual beberapa aset katalog "terparkir" jauh di sumbu X (mis. `bak_putih_body` x≈33 m, `bed_double_frame` x≈10 m, `wardrobe_sliding_body` x≈13 m dan melayang y≈0,94 m) | Aset muncul di luar kamar | Step 1: koreksi X (`visualCenterX`). **Fase D**: origin dinormalisasi dari Box3 visual (tengah-belakang-bawah) | Pindahkan mesh ke origin induk (0,0,0) |
| 4 | Collider katalog rusak (dimensi 20–35 m, melar dari origin ke posisi terparkir) | Octree hang / perabot tak bisa dilewati | Step 1: collider > 8 m dilewati. **Fase B**: collider perabot dibuat ulang dari Box3 visual; `col_*` > 1,5× bbox visual diabaikan dan dicatat | Regenerasi `col_<aset>` seukuran bbox aset |
| 5 | `export/catalog/{bed_single,chair,desk}.glb` ditimpa model bertekstur (commit `02af94b`, 1–8 MB, chair 264 rb segitiga) | Kit katalog tidak lagi sesuai HANDOFF (tanpa `col_*`, tanpa extras dimensi) | Model bertekstur dibaca dari `assets/`; katalog hanya cadangan | Kembalikan versi kit asli di `export/catalog/`, simpan model bertekstur di `assets/` saja |

Daftar nama collider yang diabaikan saat runtime (bagian dari #4) dilengkapi otomatis di laporan Fase B.
