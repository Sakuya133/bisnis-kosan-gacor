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
> SunCalc di `vendor/suncalc/`, N8AO di `vendor/n8ao/`, nipplejs (joystick HP) di `vendor/nipplejs/`, dan semua model
> ada di `assets/` dan `export/`. App **tidak butuh internet**.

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
| `Spasi` / `Esc` | Saat **Tur Sinematik**: jeda/lanjut · lewati (saat Rekam Tur: batal) |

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

### Tur Sinematik & Rekam Tur (Step 4)

**Menu utama → Tur Sinematik** memutar tur kamera otomatis selama 75 detik:
- **Rute:** halaman depan → koridor → pintu kamar 01 → dalam kamar (kartu harga) → kamar mandi → jendela → keluar
  lewat pintu belakang → naik ke pandangan atas seperti Denah 3D.
- **Waktu & cuaca:** jam berjalan 07:00 → 16:30 di depan jendela, lalu 20:00 saat keluar. Hujan turun di bagian akhir.
- **Data yang ditampilkan:** caption, harga, dan fasilitas diambil dari `js/data/rooms_info.json`. Kalimat sinar
  matahari diambil dari analisis Step 3. Naskahnya ada di `js/data/tourScript.js`.
- **Kontrol selama tur:**
  - `Spasi` = Jeda / Lanjut;
  - `Esc` = Lewati;
  - pemain tidak bisa digerakkan;
  - HUD dan panel performa disembunyikan.
- **Selesai:** setelah tur selesai (bukan dilewati), jam, cuaca, dan pintu kembali seperti semula, lalu kuesioner
  **Beri Penilaian** terbuka.
- **Tata letak perabot:** perabot kamar bisa diacak dengan `R`. Saat tur dimulai, titik kamera di tengah kamar
  otomatis digeser menjauhi perabot.

**Menu utama → Rekam Tur** memutar tur yang sama sambil merekamnya. Tombol ini hanya muncul bila browser punya
`MediaRecorder` dan `canvas.captureStream`.
- **Ukuran video:** kanvas dikunci 1920×1080 (letterbox di layar). Ukuran jendela boleh berubah tanpa mengganggu video.
- **Isi video:** caption, jam, dan kartu harga ikut terekam. Suara hujan ikut terekam bila suara cuaca sudah aktif
  (sudah ada klik/tombol sebelumnya).
- **Format:** VP9, atau VP8 bila VP9 tidak didukung.
- **Hasil:** berkas `tur-kos.webm` (±45–60 MB) diunduh otomatis.
- **Batal:** `Esc` membatalkan rekaman tanpa mengunduh apa pun.
- **Preset Rendah:** Rekam Tur nonaktif. Ganti kualitas ke Sedang/Tinggi di Pengaturan untuk merekam.

> Video direkam **real-time**: biarkan tab tetap terlihat selama 75 detik. Bila fps turun, video ikut patah-patah.
> Tutup aplikasi berat lain sebelum merekam.

WebM dari `MediaRecorder` tidak menyimpan durasi dan indeks lompat (seek), sehingga sebagian pemutar tidak bisa
digeser. Perbaiki atau ubah ke MP4 dengan ffmpeg:

```bash
# hanya memperbaiki durasi & indeks (tanpa encode ulang, cepat)
ffmpeg -i tur-kos.webm -c copy tur-kos-fix.webm
# MP4 H.264 untuk PowerPoint / WhatsApp / YouTube (frame rate tetap 60, kualitas tinggi)
ffmpeg -i tur-kos.webm -vf fps=60 -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart tur-kos.mp4
# versi kecil untuk dikirim lewat chat (720p)
ffmpeg -i tur-kos.webm -vf "fps=30,scale=1280:-2" -c:v libx264 -crf 23 -pix_fmt yuv420p -c:a aac -movflags +faststart tur-kos-720p.mp4
```

### Di HP / tablet (Step 4)

Buka alamat yang sama di browser HP (server harus bisa dijangkau dari HP, mis. satu Wi-Fi:
`python3 -m http.server 8000 --bind 0.0.0.0`, lalu buka `http://<IP-laptop>:8000/`). Kontrol layar sentuh menyala
otomatis bila layar sentuh adalah penunjuk utama (`(pointer: coarse)`):

| Kontrol | Fungsi |
|---|---|
| Ibu jari kiri (di mana saja di kiri bawah) | joystick: jalan; dorong sampai tepi untuk lari |
| Usap di bagian layar lain | lihat sekeliling |
| **Interaksi** (kanan bawah) | sama dengan E. Labelnya berubah sesuai sasaran, mis. "Buka pintu kamar" |
| **Kamera** | first / third person (V) |
| **Waktu** / **Kamar 0N** | panel waktu di luar kamar; kartu detail & booking di dalam kamar |
| **☰ Menu** | menu jeda (Denah 3D, Daftar Kamar, Pengaturan, …) |

- **Grafis:** di HP kualitas mulai dari **Rendah**, resolusi 1×, AO dan berkas cahaya mati. Pilihan kualitas di HP
  disimpan terpisah dari laptop.
- **Layar:** **Mulai Tur** meminta layar penuh dan mengunci layar mendatar. Bila HP dipegang tegak, muncul ajakan
  memutar HP.
- **Pengaturan → Kontrol layar sentuh:** Otomatis / Nyala / Mati. Untuk mencoba di laptop: Nyala, atau tambahkan
  `?sentuh` di URL. Bisa juga lewat DevTools → device mode, lalu muat ulang.
- **Belum dicoba di HP asli.** Lihat `docs/TODO_DATA.md` (F8) untuk daftar cek tim.

### Mode Foto Asli (Step 4)

Menu utama → **Mode Foto Asli**: kamar ditampilkan sebagai **Gaussian splat** (hasil capture foto 3D, mis. Scaniverse),
digambar oleh renderer sendiri di `js/splat/` (tanpa pustaka tambahan).

| Kontrol | Fungsi |
|---|---|
| **Orbit** (1) | seret: putar · roda: zoom · klik kanan / Shift+seret: geser. Di HP: 1 jari putar, 2 jari zoom |
| **Terbang** (2, desktop) | WASD/panah: jalan · Q/E: turun/naik · Shift: cepat · seret: lihat |
| **Bandingkan** (B) | model 3D di bawah, splat di atas; slider **Splat** 0–100 % |
| **Penyelarasan** (desktop) | geser/putar/skala splat terhadap model → **Ekspor alignment.json** |
| **Keluar** (Esc) | kembali ke menu utama |

- **Saat ini memakai DATA UJI SINTETIS** (dibuat dari model 3D kamar 01, bukan foto; labelnya tampil di layar).
  Capture asli: `docs/SPLAT_CAPTURE.md`, daftar tugas di `docs/TODO_DATA.md` (F6).
- Batas splat mengikuti kualitas: Rendah 150 rb, Sedang 300 rb, Tinggi 600 rb (splat terpenting dulu).
- Berkas lain untuk dicoba: `?splat=assets/splat/nama.splat` di URL.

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
├── tour/                    # Step 4 F5: cinematic.js (tur sinematik 75 s, jalur dari objek dunia, rekam video)
├── input/                   # Step 4 F8: touch.js (joystick nipplejs, swipe, tombol sentuh), touchMath.js (murni)
├── splat/                   # Step 4 F6: Mode Foto Asli — splatMath (format, kovarians, half float, counting sort; murni),
│                            #   sortWorker (Web Worker), splatMesh (quad instanced + shader EWA), fotoMode (UI, kamera)
├── data/                    # rooms_info.json + roomStore (kamar), credits.js, lightCopy.js (teks profil cahaya),
│                            #   tourScript.js (naskah tur: titik, jam, cuaca, pintu, caption)
├── physics/physics.js       # bola
└── debug/                   # perfProbe (F3), colliderView (F4), layoutOverlay (L), selfTest
vendor/                      # pustaka pihak ketiga tanpa npm: three, suncalc, n8ao, nipplejs (lisensi di tiap folder)
assets/splat/                # Step 4 F6: .splat (data uji sintetis 300 rb) + alignment.json; *.local.splat tidak di-commit
tools/                       # alat headless (Chrome DevTools Protocol, tanpa npm)
docs/                        # laporan, rencana, temuan Blender, catatan AI
```

## Alat uji & ukur

Butuh Node 22 dan Chrome/Chromium. Server statis harus jalan di port 8123:

```bash
python3 -m http.server 8123 --bind 127.0.0.1 &
node tools/selftest.mjs                 # semua uji (Step 2–4); dirancang untuk preset Sedang (bawaan)
node tools/selftest.mjs --groups menus  # satu grup
node tools/selftest.mjs --quality rendah --groups preset   # Step 4 F9: kontrak preset (Rendah/Sedang/Tinggi)
node tools/selftest.mjs --mobile --groups preset           # Step 4 F9: kontrak preset di emulasi HP 844×390 @3 (mode sentuh)
node tools/perf.mjs --quality sedang    # fps, render ms, draw call, segitiga per pose
node tools/perf.mjs --set step3 --jam 07:00,12:00,16:30,20:00   # Step 3: 3 pose × 4 jam (keadaan tunak; lihat --cool, --vsync)
node tools/perf.mjs --set cuaca --jam 12:00 --weather hujan       # Step 4 F7: pose Step 3 + halaman depan saat hujan
node tools/selftest.mjs --groups tur    # Step 4 F5: tur sinematik + rekam (jalur di 7 tata letak, rekam 1920×1080)
node tools/selftest.mjs --groups hp     # Step 4 F8: kontrol sentuh (joystick, swipe, tombol, preset HP, tata letak)
node tools/perf.mjs --mobile --w 844 --h 390 --dpr 3 --set step3 --jam 12:00   # Step 4 F8: emulasi HP layar sentuh
node tools/selftest.mjs --groups splat  # Step 4 F6: format, proyeksi EWA, urutan worker, batas preset, model vs splat, keluar
node tools/perf.mjs --set foto --quality tinggi --url 'http://127.0.0.1:8123/?uji&splat=assets/splat/x.local.splat'  # F6
python3 tools/ply_to_splat.py scan.ply -o assets/splat/kamar.splat --max 600000   # F6: PLY 3DGS → .splat (numpy)
node tools/make_test_ply.mjs out.ply --room 01   # F6: PLY splat SINTETIS dari model (uji pipeline, bukan foto)
node tools/testpage.mjs                 # test.html: uji unit waktu & matahari (Step 3) + data kamar/WhatsApp, SUS, cuaca, tur, sentuh, splat (Step 4)
node tools/plan_shots.mjs out '[{"room":"02","seed":21927,"name":"x"}]'   # gambar planner
node tools/planner_bench.mjs --seeds 200                                  # benchmark planner di Node
```

## Dokumen

- `docs/STEP4_REPORT.md`: laporan Step 4 (ringkasan akhir & checklist PASS/FAIL per preset + HP di awal; lalu detail
  per fase F0–F9). `docs/STEP4_PLAN.md`: rencananya.
- `docs/OWNER_GUIDE.md`: panduan Mode Pemilik untuk pemilik kos.
- `docs/SPLAT_CAPTURE.md`: cara memotret kamar menjadi Gaussian splat (Scaniverse → PLY → `.splat`) dan menyelaraskannya.
- `docs/TODO_DATA.md`: daftar data nyata yang masih placeholder (harga, WhatsApp, dll.).
- `docs/STEP3_REPORT.md`: laporan Step 3 (ringkasan akhir di awal: arsitektur cahaya, keputusan, perf, tangkapan
  layar; lalu detail per fase L0–L8). `docs/STEP3_PLAN.md`: rencananya.
- `docs/STEP2_REPORT.md`: laporan Step 2 (ringkasan akhir di awal, lalu detail per fase A–J).
- `docs/STEP2_PLAN.md`: rencana fase.
- `docs/BLENDER_ISSUES.md`: temuan data kit untuk tim Blender (`export/` tidak diubah; workaround di `js/`).
- `docs/AI_USAGE.md`: catatan pemakaian AI.
- `docs/STEP1_REPORT.md`: laporan Step 1.
