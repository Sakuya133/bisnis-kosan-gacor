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
| 6 | Muka ujung `ext_roof_bath_*` (x −3,0..−1,5) sebidang dengan dinding barat kamar (x = −1,5) | Z-fighting: garis merah 10 cm di dinding barat kamar, makin terlihat dengan `near` kamera 0,05 (Fase C) | **Fase C**: atap KM dipendekkan 1 cm dari sisi kamar (`fixBathRoofs` di `assembleKos.js`) | Ujung atap berhenti di sisi luar dinding (x = −1,5 − tebal dinding), jangan sebidang |
| 7 | Kit hanya satu lantai: tidak ada tangga, koridor/balkon lantai 2, atau pelat antar-lantai. `col_ext_boundary_N` menutup area tempat menara tangga | Lantai 2 (Fase E) tidak bisa dirakit dari kit saja | **Fase E**: tangga U, pagar, pelat/sabuk pengisi, dan batas halaman baru dibuat prosedural (`stairs.js`, `floors.js`). Koridor 2 = clone `corridor.glb` tanpa `corr_wall_W` | Modul `stairs_u.glb` (flight, bordes, menara, `col_*` bidang miring) dan `corridor_upper.glb` (pagar balkon + `col_*`), batas halaman yang memberi ruang di utara |
| 8 | Dinding kit (`room_wall_*`, `corr_wall_*`) adalah bidang tanpa tebal; dinding utara kamar k = dinding selatan kamar k+1 (kamar 02–04 tidak punya dinding selatan sendiri), dinding timur kamar = dinding koridor, dinding barat = dinding KM | Perabot yang menempel di bidang z-fighting/tembus ke kamar sebelah; puncak dinding tidak menutup celah ke lantai di atasnya; satu sisi dinding tidak bisa dicat tanpa mengecat sisi lainnya | **Fase D**: `WALL_GAP` 1,5 cm. **Fase E**: sabuk & pelat pengisi di garis lantai. **Fase H**: lapisan cat per kamar (salinan bidang dinding, menghadap ke dalam, polygonOffset) | Dinding bertebal (mis. 0,1 m) dengan muka dalam di tepi lantai, satu mesh/material per muka kamar |
| 9 | Banyak objek statis dipecah menjadi mesh kecil (12 panel kaca per jendela koridor, 5 kisi + 8 kaca per pintu KM, dll.): ±557 mesh statis | Draw call tinggi (1066 di koridor sebelum Fase F) | **Fase F**: digabung per material saat runtime (`mergeStatic.js`, 557 → 89), pintu digabung di dalam node pintunya | Join mesh per material per modul saat export (pisahkan hanya pintu/objek interaktif) |
| 10 | Jendela barat (`win_W_*`) dan roster KM (`bath_roster`) hanya **ditempel** di dinding utuh (`room_wall_W_b` quad 2 segitiga, `bath_wall_back` kotak 1 cm) | Cahaya matahari tidak bisa masuk; dari luar jendela tampak, dari dalam buntu | **Step 3 L3**: lubang prosedural (`openings.js`): `ShapeGeometry`/`ExtrudeGeometry` + lubang seukuran kusen, UV dari fit affine geometri asli | Boolean lubang jendela di dinding (seperti `r01_wall_S` yang sudah berlubang) |
| 11 | `corr_window_k_frame` dan `door_vent_k_frame` berupa **balok pejal** seluas bukaan; panel kaca hanya ditempel di mukanya (dinding kamar di belakangnya sudah berlubang) | Jendela koridor dan bovenlight buram total; tidak ada cahaya/pemandangan lewat | **Step 3 L3**: balok diganti kusen berlubang, satu lubang per panel kaca (jeruji tetap) | Modelkan kusen sebagai bingkai + jeruji, bukan balok |
| 12 | Akibat #8 untuk bayangan: dinding tanpa tebal membuat peta bayangan tidak punya kedalaman di sambungan dinding | Garis terang 1–1,5 cm di sudut kamar yang dindingnya terkena matahari; `col_*` tidak bisa dipakai sebagai penghalang karena menutupi semua jendela | **Step 3 L3**: lempeng penghalang 13,5 cm per zona (layer 1, dirender sisi depan) dari interior lantai–plafon dan rasterisasi bidang visual | Dinding bertebal (lihat #8) menghilangkan kebutuhan penghalang tambahan |
| 13 | Koridor lantai 1: `corr_ceiling` berhenti di x 3,10 sedangkan `corr_wall_W` berdiri di x 3,38 (puncak y 2,80); celah 28 cm di atas dinding terbuka ke rongga antarlantai | Pada matahari pagi rendah (±12°) sinar dari bovenlight kamar 01–04 lolos 3 mm di atas puncak dinding, sehingga analisis jam sinar (L6) mencatat "06:36–06:36" palsu | **Step 3 L6**: sinar per jendela harus lolos ≥ 2 dari 9 titik selama ≥ 2 sampel waktu berturut-turut; sinar sesaat dibuang | Tutup plafon koridor sampai muka dalam dinding (x 3,38), atau naikkan dinding sampai pelat lantai 2 |

## Detail #4: collider katalog (`export/catalog/*.glb`)

Diukur dari bounding box di file GLB (skrip pemeriksa: lihat laporan Fase B). Batas "rusak" = salah satu dimensi
lebih dari 1,5× bbox visual aset.

| Collider | Ukuran col (m) | Ukuran visual (m) | Rasio | Status |
|---|---|---|---|---|
| `col_ac_split` | 0.80 × 0.28 × 0.22 | 0.80 × 0.28 × 0.22 | 1.0× | ok |
| `col_bak_putih` | 0.60 × 0.60 × 0.50 | 0.60 × 0.60 × 0.50 | 1.0× | ok |
| `col_bath_mat` | 0.60 × 0.01 × 0.40 | 0.60 × 0.01 × 0.40 | 1.0× | ok (tapi posisinya tidak ikut visual yang terparkir) |
| `col_bed_double` | 21.66 × 1.06 × 2.19 | 1.60 × 1.00 × 2.05 | 13.5× | **rusak** |
| `col_gentong` | 0.56 × 0.70 × 0.56 | 0.56 × 0.70 × 0.56 | 1.0× | ok |
| `col_headboard_panel` | 26.06 × 1.67 × 0.09 | 2.80 × 1.60 × 0.07 | 9.3× | **rusak** (juga terdeteksi saat runtime) |
| `col_nightstand` | 0.40 × 0.45 × 0.40 | 0.40 × 0.45 × 0.40 | 1.0× | ok |
| `col_shelf_floating` | 29.66 × 0.62 × 0.38 | 0.90 × 0.80 × 0.25 | 33.0× | **rusak** |
| `col_shower_column` | 0.40 × 2.40 × 0.37 | 0.40 × 2.40 × 0.37 | 1.0× | ok |
| `col_shower_glass` | 34.98 × 3.00 × 0.03 | 0.90 × 2.00 × 0.02 | 38.9× | **rusak** |
| `col_toilet_duduk` | 0.40 × 0.70 × 0.55 | 0.40 × 0.70 × 0.55 | 1.0× | ok |
| `col_toilet_jongkok` | 32.58 × 0.16 × 0.72 | 0.45 × 0.12 × 0.55 | 72.4× | **rusak** |
| `col_wall_shelf` | 31.53 × 0.25 × 0.36 | 1.20 × 0.17 × 0.25 | 26.3× | **rusak** |
| `col_wardrobe_2door` | 1.00 × 1.80 × 0.57 | 1.00 × 1.80 × 0.57 | 1.0× | ok |
| `col_wardrobe_sliding` | 27.74 × 2.94 × 0.63 | 1.20 × 2.00 × 0.62 | 23.1× | **rusak** |
| `col_wardrobe_tall` | 25.77 × 2.50 × 0.60 | 0.60 × 2.40 × 0.58 | 43.0× | **rusak** |
| _(bed_single, chair, desk)_ | — | — | — | tidak ada `col_*` (file sudah ditimpa model bertekstur, lihat #5) |

Saat runtime hanya aset yang benar-benar dimuat yang diperiksa (`world.brokenColliders`). Karena kebanyakan aset kini
memakai model bertekstur dari `assets/` (tanpa `col_*`), yang terdeteksi saat runtime hanya `col_headboard_panel`.
