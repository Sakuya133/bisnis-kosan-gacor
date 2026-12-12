# Bisnis Kosan Gacor — Virtual Tour Kos 2 Lantai (8 Kamar)

Web app Three.js (three@0.163.0, tanpa bundler) yang merakit kos 2 lantai, 8 kamar, dari **kit model** di `export/`
(hasil Blender, ikut di repo). Hasilnya dijalankan sebagai tur first/third person. Isinya:

- isi kamar prosedural (simulated annealing);
- tangga U dan balkon lantai 2;
- kustomisasi cat/wallpaper dinding dan seprai per kamar;
- Denah 3D interaktif;
- menu utama, menu jeda, pengaturan, dan kredit;
- siklus waktu & pencahayaan siang–malam (Step 3):
  - langit, matahari/bulan sesuai lokasi dan jam WIB, bayangan;
  - lampu malam otomatis dan berkas cahaya;
  - profil cahaya per kamar (jam sinar langsung + indeks terang).

Spesifikasi kit: `export/HANDOFF.md`. Laporan pengerjaan: `docs/STEP2_REPORT.md` dan `docs/STEP3_REPORT.md`.

> `three` di-vendor lokal di `vendor/three/` (termasuk addon GLTFLoader, Octree, OrbitControls, lil-gui, stats.js, Sky),
> SunCalc di `vendor/suncalc/`, dan semua model ada di `assets/` dan `export/`. App **tidak butuh internet**.

## Menjalankan

ES modules + importmap **tidak** jalan kalau `index.html` dibuka langsung dari `file://`, jadi pakai server statis:

```bash
git clone <url-repo>
cd bisnis-kosan-gacor
python3 -m http.server 8000     # atau: npx serve .
# buka http://localhost:8000
```

Setelah layar muat, **menu utama** tampil di atas gedung yang berputar pelan: **Mulai Tur · Denah 3D · Pengaturan ·
Kredit**. Klik layar untuk mengunci kursor.

`http://localhost:8000/?uji` langsung masuk tur tanpa menu dan penghalang pointer lock (dipakai alat uji headless).

## Kontrol

### Tur

| Tombol | Fungsi |
|---|---|
| `W A S D` / panah | Jalan |
| `Shift` | Lari |
| Mouse | Lihat sekeliling (setelah klik / pointer lock) |
| Klik | Kunci kursor · tahan lalu lepas = lempar bola |
| Roda mouse | Jarak kamera (third person) |
| `E` | Interaksi dengan yang dibidik crosshair: buka/tutup pintu, saklar lampu, info perabot. Di dalam kamar: **E ke dinding** = cat/wallpaper dinding kamar itu, **E ke kasur** = ganti seprai |
| `R` | Acak ulang isi semua kamar (planner, seed baru) |
| `V` | First / third person (transisi 0,3 s) |
| `L` | Overlay denah 2D kamar: rencana planner, zona, BFS, suku biaya |
| `F3` | Panel performa: fps, draw call, segitiga, rincian CPU |
| `F4` | Tampilan collider (octree statis + pintu) |
| `G` | Sembunyikan/tampilkan panel debug (lil-gui) |
| `T` / klik jam | **Panel waktu**: slider 00:00–24:00; Pagi 07:00 · Siang 12:00 · Sore 16:30 · Malam 20:00; kecepatan 0× / 1× / 10×; jeda; tanggal Hari ini · 21 Juni · 21 Desember; **cuaca** Cerah · Berawan · Hujan · Badai · Acak |
| `[` / `]` | Mundur / maju 30 menit |
| `1`–`4` | Saat kartu **Profil Cahaya Kamar** tampil (muncul sekali per kamar per tur): lompat ke 07:00 / 12:00 / 16:30 / 20:00 |
| `X` | Tutup kartu profil cahaya / kartu kamar |
| `B` | Di dalam kamar: **kartu detail kamar** (harga, status, fasilitas) + booking via WhatsApp + "Bagikan kamar ini" |
| `F6` | AO nyala/mati (debug, untuk membandingkan) |
| `Esc` | **Menu jeda**: Lanjut · Kustomisasi Kamar · Pengaturan · Denah 3D · Daftar Kamar · Menu Utama |

### Denah 3D

| Input | Fungsi |
|---|---|
| Arahkan kursor ke kamar | Info kamar (nomor, tipe, status, harga, tanggal tersedia) + profil cahaya: label pagi/siang/sore, jam sinar langsung, 4 bar indeks terang |
| Bilah waktu (bawah) · `[` / `]` | Slider jam, tombol 07:00 / 12:00 / 16:30 / 20:00, pilihan tanggal · mundur/maju 30 menit |
| Klik kamar | Kartu detail kamar (booking, bagikan, "Masuk tur di depan pintu") |
| Seret kiri / seret kanan / roda | Putar / geser / zoom kamera |
| `1` / `2` atau tombol Lantai | Pilih lantai (plafon, atap, dan lantai atas dipotong) |
| `Esc` / Kembali | Kembali ke menu asal |

### Panel kustomisasi kamar (E di dalam kamar, atau dari menu jeda)

| Tombol | Fungsi |
|---|---|
| `1`–`7` (dinding) / `1`–`4` (seprai) | Pilih cat/wallpaper atau seprai |
| `0` | Kembali ke bawaan |
| `Tab` | Ganti tab Dinding ↔ Seprai |
| `E` / `Esc` | Tutup panel |

Pilihan kustomisasi disimpan di `localStorage['kos.custom.v1']`. Pengaturan (kualitas, FOV, sensitivitas, head-bob,
tampilkan FPS, AO) disimpan di `localStorage['kos.settings.v1']`.

### Harga, booking & link langsung (Step 4)

- **Daftar Kamar** (menu utama / jeda): tabel 8 kamar, urut harga atau status; klik baris = detail.
- **Plat pintu**: strip hijau = tersedia, kuning = dipesan, merah = terisi.
- **Booking via WhatsApp**: isi nama + tanggal mulai, lalu WhatsApp terbuka di tab baru dengan pesan otomatis. Tombol
  nonaktif selama nomor pemilik masih placeholder (`62XXXXXXXXXX`).
- **Link langsung**: `?room=03` = mulai tur di depan pintu kamar 03; `?time=16:30` = atur jam. Contoh:
  `http://localhost:8000/?room=03&time=16:30`. "Bagikan kamar ini" menyalin link seperti itu.
- Data kamar: `js/data/rooms_info.json`. Harga, nomor WhatsApp, dll. **masih placeholder**; daftarnya ada di
  `docs/TODO_DATA.md`.

### Cuaca (Step 4)

Pilih cuaca di **panel waktu (T) → Cuaca**: Cerah, Berawan, Hujan, Badai, atau **Acak**.
- **Transisi:** pergantian cuaca berlangsung 7 detik.
- **Mode Acak:** cuaca berganti sendiri mengikuti jam permainan (seed tetap, jadi urutannya selalu sama).
- **Hujan:** hanya turun di luar dan di koridor. Tanah, atap, dan pagar menjadi basah lalu mengering perlahan setelah
  hujan reda.
- **Badai:** ada kilat dan guntur. Guntur terdengar tertunda sesuai jarak, yaitu jarak ÷ 343 detik.
- **Suara:** suara hujan dan guntur baru aktif setelah klik/tombol pertama (aturan browser). Volumenya diatur di
  **Pengaturan → Volume suara cuaca**.

> Jam sinar dan indeks terang di profil cahaya kamar **selalu dihitung untuk langit cerah**, apa pun cuaca yang
> sedang tampil. Angka itu adalah potensi sinar pada hari cerah.

### Mode Pemilik (Step 4)

Buka lewat `http://localhost:8000/#admin` atau **Pengaturan → Mode Pemilik**, lalu masukkan PIN dari
`CONFIG.ADMIN.PIN` di `js/config.js`. Isinya:
- ubah harga, status, tanggal, fasilitas per kamar;
- ubah nama & nomor WhatsApp pemilik;
- Ekspor / Impor JSON, Reset ke default.

Panduan lengkap: `docs/OWNER_GUIDE.md`.

> **PIN ini bukan keamanan.** PIN tertulis di kode JavaScript yang dikirim ke setiap pengunjung, jadi siapa pun bisa
> membacanya. Gunanya hanya mencegah tamu mengubah data tanpa sengaja. Perubahan tersimpan di `localStorage` browser
> itu saja (`kos.rooms.v1`), tidak di server. Pengunjung lain baru melihat data baru setelah hasil **Ekspor JSON**
> menggantikan `js/data/rooms_info.json` di situs. Untuk pengamanan sungguhan dibutuhkan server dengan login, dan
> proyek statis ini tidak punya server.

## Lokasi, zona waktu & orientasi gedung

Semuanya ada di `js/config.js`, blok `LIGHTING`:

| Kunci | Isi |
|---|---|
| `LAT`, `LON` | Lintang & bujur. Bawaan: Surabaya, −7,2575 / 112,7521. |
| `TZ_OFFSET_MIN`, `TZ_LABEL` | Selisih zona waktu dari UTC (menit) dan labelnya: WIB 420, WITA 480, WIT 540. |
| `BUILDING_ROTATION_DEG` | Azimut kompas (derajat searah jarum jam dari utara) yang ditunjuk sumbu −Z scene. 0 = −Z menghadap utara (**asumsi saat ini**); 90 = −Z menghadap timur; 180 = selatan. |
| `TIME.DEFAULT_MINUTES`, `TIME.DEFAULT_SPEED` | Jam awal (menit sejak 00:00; 420 = 07:00) dan kecepatan awal (0 / 1 / 10). |
| `TIME.REAL_SECONDS_PER_GAME_HOUR` | Detik nyata untuk 1 jam game pada 1× (bawaan 60). |

Setelah mengubah, muat ulang halaman. Yang ikut menyesuaikan:

- arah matahari/bulan dan bayangan;
- jam sinar langsung tiap kamar, label Pagi/Siang/Sore, dan teks profil cahaya.

Kecepatan awal yang dipilih pemain di Pengaturan (disimpan di browser) menimpa `TIME.DEFAULT_SPEED`.

## Struktur folder

```
index.html, style.css        # halaman, importmap, layar muat; gaya UI (menu, denah, panel)
js/
├── main.js                  # Orkestrasi: muat → rakit → material → cahaya → collision → kamera → menu → loop
├── config.js                # SEMUA angka tuning (fisika, kamera, planner, lantai, performa, menu, denah, …)
├── core/
│   ├── sceneSetup.js        # scene, kamera, renderer, stats
│   ├── player.js            # kapsul pemain, input, tumbukan per segitiga, Soldier
│   ├── cameraRig.js         # spring arm third person, first person + head-bob, transisi V
│   └── settings.js          # pengaturan pemain (localStorage)
├── world/
│   ├── kitLoader.js         # loadGLB (cache + clone, jangan dispose) & loadJSON
│   ├── assembleKos.js       # rakit kamar dari shell + isi dari planner
│   ├── layoutPlanner.js     # planner tata letak (simulated annealing, murni 2D)
│   ├── roomFeatures.js      # fitur kamar dari mesh shell (lantai, pintu, jendela, …)
│   ├── assetCatalog.js      # ukuran & origin aset ternormalisasi dari Box3
│   ├── floors.js, stairs.js, procGeom.js  # lantai 2, tangga U, geometri prosedural
│   ├── colliders.js, collision.js         # aturan collider, octree statis / perabot / pintu
│   ├── materials.js, textures.js          # material & tekstur prosedural
│   ├── roomCustom.js        # lapisan cat + seprai per kamar
│   ├── lighting.js, props.js
├── lighting/                # Step 3: timeOfDay (SunCalc, jam WIB), skySystem + kelvin (langit, matahari/bulan,
│                            #   exposure, env map), shadows, openings, occluders (BVH), interiorLight (isi jendela,
│                            #   lampu malam), lightShafts, sunAnalysis (jam sinar), lightMeter (indeks terang),
│                            #   lightingSystem (orkestrator)
├── render/                  # mergeStatic, zones (culling), quality (preset), shadows
├── interact/                # interaction.js (E, crosshair, pintu, saklar), labels.js
├── ui/                      # loading, menus, denah (Denah 3D), customPanel, uiState, timeUI (jam, panel waktu, kartu cahaya)
├── weather/                 # Step 4 F7: cuaca (status & transisi, hujan GPU, awan, kilat, suara WebAudio)
├── data/                    # rooms_info.js (tipe & harga kamar), credits.js, lightCopy.js (teks profil cahaya)
├── physics/physics.js       # bola
└── debug/                   # perfProbe (F3), colliderView (F4), layoutOverlay (L), selfTest
tools/                       # alat headless (Chrome DevTools Protocol, tanpa npm)
docs/                        # laporan, rencana, temuan Blender, catatan AI
```

## Alat uji & ukur

Butuh Node 22 dan Chrome/Chromium. Server statis harus jalan di port 8123:

```bash
python3 -m http.server 8123 --bind 127.0.0.1 &
node tools/selftest.mjs                 # semua uji (Step 2 + Step 3: waktu, langit, bayangan, interior, berkas, profil, waktuUI)
node tools/selftest.mjs --groups menus  # satu grup
node tools/perf.mjs --quality sedang    # fps, render ms, draw call, segitiga per pose
node tools/perf.mjs --set step3 --jam 07:00,12:00,16:30,20:00   # Step 3: 3 pose × 4 jam (keadaan tunak; lihat --cool, --vsync)
node tools/perf.mjs --set cuaca --jam 12:00 --weather hujan       # Step 4 F7: pose Step 3 + halaman depan saat hujan
node tools/testpage.mjs                 # test.html: uji unit waktu & matahari (Step 3) + data kamar/WhatsApp, SUS, cuaca (Step 4)
node tools/plan_shots.mjs out '[{"room":"02","seed":21927,"name":"x"}]'   # gambar planner
node tools/planner_bench.mjs --seeds 200                                  # benchmark planner di Node
```

## Dokumen

- `docs/STEP4_REPORT.md`: laporan Step 4 (fitur tambahan F0–F9). `docs/STEP4_PLAN.md`: rencananya.
- `docs/OWNER_GUIDE.md`: panduan Mode Pemilik untuk pemilik kos.
- `docs/TODO_DATA.md`: daftar data nyata yang masih placeholder (harga, WhatsApp, dll.).
- `docs/STEP3_REPORT.md`: laporan Step 3 (ringkasan akhir di awal: arsitektur cahaya, keputusan, perf, tangkapan
  layar; lalu detail per fase L0–L8). `docs/STEP3_PLAN.md`: rencananya.
- `docs/STEP2_REPORT.md`: laporan Step 2 (ringkasan akhir di awal, lalu detail per fase A–J).
- `docs/STEP2_PLAN.md`: rencana fase.
- `docs/BLENDER_ISSUES.md`: temuan data kit untuk tim Blender (`export/` tidak diubah; workaround di `js/`).
- `docs/AI_USAGE.md`: catatan pemakaian AI.
- `docs/STEP1_REPORT.md`: laporan Step 1.
