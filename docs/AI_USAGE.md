# Catatan Pemakaian AI

Proyek ini memakai asisten AI. Catatan ini merangkum apa yang dikerjakan AI dan bagaimana hasilnya diverifikasi, supaya
tim bisa menilai bagian mana yang perlu ditinjau manusia.

## Step 2 (branch `feat/step2-game`)

| Aspek | Keterangan |
|---|---|
| Alat | Asisten AI untuk coding (agen di terminal), dijalankan dari root repo di mesin pengembang |
| Masukan manusia | Prompt "Step 2: Game Kos Lengkap" (fase A–J, keputusan desain, referensi) disiapkan oleh tim |
| Dikerjakan AI | Membaca kode & kit, menulis rencana (`docs/STEP2_PLAN.md`), mengimplementasikan fase per fase, menulis alat uji headless (`tools/`), mengukur performa, menulis laporan |
| Verifikasi | Tiap fase: server lokal + Chrome headless dengan GPU asli (`tools/perf.mjs`, `tools/selftest.mjs`), console harus 0 error, screenshot ditinjau, uji deterministik (collision, layout planner) |
| Batasan | Pointer lock & input mouse asli tidak bisa diuji di headless (diganti API debug `window.__kos`). Rasa kontrol, kenyamanan kamera, dan estetika tetap perlu dicek manusia |
| Data `export/` | Tidak diubah. Masalah data dicatat di `docs/BLENDER_ISSUES.md` |

### Log per fase

- **Fase A**: AI membuat `config.js`, `perfProbe` (F3), tampilan collider (F4), driver CDP, dan alat ukur. Baseline diukur
  ulang oleh AI. Temuan: overhead presentasi headless membuat fps headless 1080p lebih rendah dari jendela sungguhan
  (dibuktikan dengan halaman WebGL kosong).
- **Fase B**: AI menulis aturan collider, resolusi tumbukan per kontak, ground-snap, pool bola, raycast proxy, dan uji
  otomatis. Uji pertama menemukan pintu kamar bisa ditembus. AI menelusuri penyebabnya sampai ke margin kotak akar
  `Octree` three.js, lalu memperbaikinya di kode proyek (file vendor tidak diubah).
- **Fase C**: AI menerapkan skala arsitektur, tekstur prosedural dengan kompensasi repeat, penempatan saklar dari bbox
  pintu, dan 10 uji `arch`. Pemeriksaan visual pertama menemukan z-fighting atap KM; diperbaiki di kode dan dicatat
  untuk tim Blender.
- **Fase D**: AI merancang dan menulis planner SA (biaya, gerakan, delayed acceptance), katalog aset ternormalisasi,
  ekstraksi fitur kamar, overlay L, alat benchmark Node, dan 8 uji `layout`. Parameter (T0) dipilih dari sapuan
  benchmark. Tinjauan screenshot oleh AI menemukan tiga masalah yang tidak tertangkap uji otomatis: ranjang twin di dinding
  berbeda (→ gerakan kelompok), panel kepala tembus ke kamar sebelah karena dinding kit tanpa tebal (→ `WALL_GAP`), dan
  baskom berlubang (→ material DoubleSide). Kualitas estetika tata letak tetap perlu dinilai tim.
- **Fase E**: AI merancang tangga U (dimensi dari riser/tread target), pengisi celah eksterior, pagar balkon, pool lampu,
  dan 7 uji `floors`. Tiga bug ditemukan lewat uji dan instrumentasi:
  - hang octree akibat kotak ±Infinity (ditelusuri dengan `Debugger.pause` lewat CDP);
  - bidang ramp menghadap ke bawah;
  - kapsul "memanjat" pagar karena tepi internal segitiga. AI mencatat setiap kontak segitiga–kapsul pada substep yang
    salah, lalu mengubah urutan resolusi kontak.

  Tampilan tangga dan eksterior ditinjau dari screenshot headless. Rasa naik-turun tangga dengan mouse sungguhan tetap
  perlu dicoba manusia.
- **Fase F**: AI memprofil scene per kelompok (perabot vs shell, pass bayangan vs pass utama). Dari situ AI menemukan bahwa
  `renderer.info` tidak menghitung pass bayangan dan bahwa VSM ikut menggambar semua penerima. Lalu AI menulis:
  - penggabungan mesh, culling zona, preset, resolusi dinamis, blob shadow;
  - 8 uji `perf`;
  - opsi `--quality` di `perf.mjs`.

  A/B Lambert vs Standard diukur dari kecerahan rata-rata screenshot. Blob shadow yang tidak tampil di screenshot dilacak
  dengan membaca piksel sampai ke kanvas 2D yang kosong. Target "≥ 30 fps Rendah di perangkat lemah" hanya bisa
  didekati dengan SwiftShader; perlu dicoba di laptop tim yang lebih lemah.
- **Fase G**: AI menulis rig kamera (spring arm + first person + transisi V), traversal octree ruas dua sisi, dan 6 uji
  `camera`, termasuk 8.700 pose kamera di koridor, KM, kamar, dan tangga. Kegagalan pertama (27 pose) dilacak dengan
  membuang segitiga di sekitar kamera. Ternyata kamera berada di antara dua muka dinding tangga, dan sumbernya adalah
  `Ray.intersectBox` yang mengembalikan titik keluar bila origin ada di dalam kotak. Screenshot diperiksa manual untuk
  memastikan sudut pandang di KM dan koridor masuk akal.
- **Fase H**: AI memeriksa struktur dinding dan menemukan satu material bersama, dinding tetangga yang dipakai bersama,
  dan `wallRoom_XX` yang tidak pernah terpakai. Dari situ AI merancang lapisan cat per kamar. AI juga membaca isi GLB
  kasur (nama material, gambar tekstur gingham) untuk menentukan material yang di-clone, lalu menulis:
  - tekstur prosedural (3 wallpaper, 4 seprai);
  - panel kustomisasi + status modal;
  - 10 uji `custom`, termasuk uji piksel dari dua sisi dinding bersama.

  Tiga masalah visual ditemukan lewat screenshot yang diperiksa manual: pola kotak dari normal map gingham, tartan samar
  dari garis anyaman, dan nama material `double_bed.glb` yang tertukar (bantal vs selimut).
- **Fase I**: AI men-vendor OrbitControls r163 dari repo three.js dan memeriksa isinya sebelum disalin: hanya impor
  `'three'`, tanpa jaringan atau `eval`. Lalu AI menulis:
  - layar muat berbasis LoadingManager;
  - status menu (orbit / tur / denah) dan layar menu jeda, pengaturan, dan kredit;
  - Denah 3D dengan bidang potong global;
  - 13 uji `menus`, ditambah pengecekan input mouse/keyboard sungguhan lewat CDP.

  Biaya kompilasi shader denah (857 ms) diukur, lalu dipindah ke layar muat. Saat warmup tampak gagal, AI menelusuri
  jumlah program three.js per frame sampai menemukan bahwa Chrome headless kehilangan dan memulihkan konteks WebGL
  ±1 s setelah start. Ini dibuktikan dengan halaman kosong. Peran tim, sumber/lisensi aset, harga kamar, dan referensi
  "Undersander 2013" tidak ada di repo, jadi **tidak dikarang**: kredit memakai penanda `[isi …]` dan harga ditandai
  contoh. Tim perlu melengkapinya.
- **Fase J**: AI menyusun ringkasan akhir laporan dari data yang diukur ulang di build akhir:
  - perf tiga preset di 6 pose, ditambah menu dan denah;
  - 3 seed planner dirender ulang. Totalnya identik dengan Fase D, jadi determinisme terbukti.

  Saat merender ulang seed, AI menemukan bahwa alat `plan_shots.mjs` rusak sejak Fase E/F (atap ikut tergambar) dan
  memperbaikinya dengan bidang potong Denah 3D. README ditulis ulang untuk game Step 2 (kontrol lengkap, struktur,
  alat uji). Daftar "masalah tersisa" memuat semua yang tidak bisa diverifikasi AI: GPU lemah, rasa kontrol dengan
  mouse sungguhan, dan data kredit/harga dari tim.

## Step 3 (branch `feat/step3-lighting`)

| Aspek | Keterangan |
|---|---|
| Alat | Asisten AI untuk coding (agen di terminal), dijalankan dari root repo di mesin pengembang |
| Masukan manusia | Prompt "Step 3: Siklus Waktu & Pencahayaan Siang–Malam" (fase L0–L8, keputusan desain, referensi) disiapkan oleh tim |
| Dikerjakan AI | Membaca kode & kit, mengukur geometri bukaan di kit, menulis rencana (`docs/STEP3_PLAN.md`), mengimplementasikan fase per fase, memperluas alat uji headless, mengukur performa di 4 jam, menulis laporan (`docs/STEP3_REPORT.md`) |
| Verifikasi | Tiap fase: server lokal + Chrome headless dengan GPU asli, console 0 error, `tools/selftest.mjs`, `tools/perf.mjs --jam`, screenshot ditinjau |

- **Fase L0**: AI memeriksa empat prasyarat Step 2 langsung di halaman yang berjalan (zona, pool lampu,
  `shadowMap.autoUpdate`, ARCH_SCALE), bukan hanya dari kode. AI juga mengukur geometri jendela di kit sebelum
  merancang L3. Hasilnya: hanya jendela barat dan roster KM yang benar-benar "ditempel" di dinding utuh; jendela
  koridor, bovenlight, dan jendela kamar 01 sudah berlubang; kotak `col_*` menutupi semua jendela. Ini menentukan
  bagaimana penyebar bayangan dibuat.
- **Fase L1**:
  - AI mengunduh SunCalc v2.1.4 ke folder kosong terpisah, membaca seluruh kodenya, lalu menyalinnya ke `vendor/`
    beserta lisensi dan sha256.
  - Dari kode itu AI menemukan bahwa v2 berbeda dari v1 di tiga hal: satuan, titik nol azimuth, dan ketinggian
    apparent vs geometris. Karena itu adapter juga menurunkan ketinggian geometris, supaya uji "sunrise ≈ −0,83°"
    bermakna.
  - Jalur v1 diuji dengan tiruan v1 yang dibangun dari v2, karena tidak ada salinan v1 di repo.
- **Fase L2**:
  - AI membaca shader Sky.js dan PMREMGenerator r163 sebelum merancang. Temuannya:
    - kedalaman langit di far plane, jadi langit bisa digambar terakhir;
    - `fromCubemap` bisa memakai ulang render target, asal panggilan pertama tanpa target;
    - `renderer.compile` mencakup objek tak terlihat.
  - Nilai cahaya disetel dari screenshot headless di 7 jam. Iterasi pertama terlalu gelap saat senja/malam; AI
    menelusuri sebabnya ke kaki kurva ACES dengan menghitung keluaran tone mapping, bukan sekadar menaikkan angka.
  - Uji rotasi bintang semula gagal 0,21°. Dari situ AI menemukan bahwa SunCalc v2 memakai rumus Meeus (bukan rumus
    v1), lalu menyamakan rumus waktu sideris dan rumus pembanding.
- **Fase L3**:
  - Kesimpulan L0 "jendela koridor & bovenlight sudah berlubang" ternyata keliru. AI hanya memeriksa dinding kamar,
    padahal kusennya balok pejal. Hal ini baru ketahuan saat raycast lewat tiap panel kaca, lalu diperbaiki dan
    dicatat di `docs/BLENDER_ISSUES.md` (#10–#12).
  - Tiga kesalahan visual ditelusuri sampai sebabnya dengan alat ukur headless, bukan dengan menyetel angka:
    - render A/B/C/D: dengan & tanpa penghalang, tanpa bayangan, tanpa matahari;
    - raycast per piksel layar;
    - membaca peta bayangan langsung (`readRenderTargetPixels` + unpack kedalaman);
    - profil CPU lewat CDP.
  - Hasilnya:
    - tambalan arah normalBias untuk sisi belakang bidang DoubleSide;
    - pembungkus lintasan bayangan, karena three r163 mengabaikan layer kamera bayangan, ditambah pemasangan ulang
      setelah konteks WebGL dipulihkan;
    - penghalang per zona yang dirender dari sisi depan.
  - Rancangan pertama (penghalang dari kotak `col_*`, dirender sisi belakang) dibuang, karena pengukuran menunjukkan
    rancangan itu tidak pernah aktif dan secara prinsip tidak menutup sudut.
  - Satu uji Step 2 (probe cat di koridor) disesuaikan, karena probenya mengarah ke jendela yang kini memang tembus
    pandang.
- **Fase L4**:
  - Penyetelan cahaya siang memakai pengukuran, bukan tebakan. AI merender 4 arah dari pusat kamar dengan tiap komponen
    cahaya dinyalakan sendiri (hemisphere, env map, matahari, isi jendela, lampu). Dari situ terlihat env map dan
    hemisphere yang tidak terhalang dinding adalah penyebab kamar tampak datar.
  - Uji kriteria membaca kecerahan tampil langsung dari kanvas setelah exposure + ACES. AI mendapati render target
    three.js tidak memakai tone mapping maupun exposure, sehingga angka render target tidak cocok untuk kriteria
    "tampak terang".
  - Dua masalah ditelusuri sampai sumbernya:
    - program bintang/bulan dikompilasi mendadak: perbedaan satu kunci cache shader (`numClippingPlanes`) karena konteks
      WebGL pulih;
    - uji cat Fase H gagal karena kembaran material terlambat satu frame.
  - Opsi yang dicoba tapi tidak cukup dicatat sebagai batasan, yaitu dinding marun koridor lantai 1 yang gelap di siang
    hari. Lampu koridor tidak dinyalakan diam-diam karena bertentangan dengan soal ("siang lampu mati").
- **Fase L5**:
  - AI menulis berkas cahaya geometri: satu mesh dengan buffer tetap, proyeksi sudut kaca ke BVH penghalang L4, tekstur
    gradien prosedural, dan debu dalam koordinat prisma.
  - Kurva opacity diperiksa lewat tangkapan layar di empat jam.
  - Uji otomatis memeriksa geometri (rusuk sejajar sinar, petak di dalam kamar), aturan bangun ulang > 0,5°, dan bahwa
    toggle/preset Rendah tidak menambah lampu atau program shader.
- **Fase L6**:
  - AI menulis analisis jam sinar (raycast tiap 6 menit) dan pengukur terang. Pemeriksaan hasil memakai dua tanggal
    (21 Jun/21 Des) dan tiga arah jendela, bukan satu angka.
  - Interval "06:36–06:36" yang janggal ditelusuri dengan menjejak sinar sampai keluar gedung. Ternyata celah 28 cm
    antara plafon dan dinding koridor; dicatat untuk tim Blender (#13) dan disaring di analisis.
  - Untuk pengukur, AI membaca kode three.js r163 dan menemukan bahwa render target memicu varian shader baru (tanpa
    tone mapping, linear). Ditemukan juga bahwa tanda `isXRRenderTarget` hanya mengubah dua parameter program,
    sehingga pengukuran memakai program layar (dibuktikan uji: jumlah program tetap).
  - Kalibrasi ambang memakai pengukuran 8 kamar × 4 jam; exposure tetap dicoba lalu diganti adaptasi mata karena
    membuat malam berlampu lebih terang dari siang.
- **Fase L7**:
  - AI membangun UI waktu (HUD jam, panel `T`, `[ / ]`, kartu profil kamar, bilah waktu dan tooltip denah, Pengaturan)
    dan menulis 8 uji yang menekan tombol/klik DOM seperti pemain.
  - Tata letak diperiksa lewat tangkapan layar. Dari situ ditemukan tumpang tindih dengan panel debug lil-gui di
    kanan atas, lalu kartu dipindah ke kiri, panel waktu ke tengah, dan tombol jam dibuat satu baris.
  - Interaksi `Esc` antara panel waktu dan menu jeda dicek dari kode `menus.js` sebelum ditulis, supaya `Esc` tidak
    membuka menu jeda di atas panel.
- **Fase L8**:
  - AI menjalankan pengukuran akhir (3 pose × 4 jam, preset Sedang & Rendah, SwiftShader) dan membuat tangkapan layar
    kamar 01 & 06.
  - AI menemukan bahwa angka fps slot ke-2 dst. di semua fase sebelumnya terdongkrak clock GPU dari pengukur render ms.
    Cara membuktikannya:
    - membalik urutan jam;
    - log clock `nvidia-smi` per detik;
    - halaman WebGL kosong sebagai pembanding;
    - mengukur ulang kode Step 2 dari worktree sementara dengan alat yang sama.
  - Alat ukur dan laporan dikoreksi, termasuk penjelasan keliru di L7 dan catatan di laporan Step 2. Target fps yang
    tidak terbukti ditulis apa adanya, bukan dibulatkan.
  - AI juga menulis ringkasan akhir laporan (arsitektur, keputusan teknis, batasan analisis) dan bagian README.

## Step 4 (fitur tambahan)

- **Fase F0**:
  - AI membaca kode Step 2/3 untuk memetakan fitur yang bisa dipakai ulang (zona, menu, preset, jam, kartu kamar, plat
    pintu) dan menulis `docs/STEP4_PLAN.md`.
  - Sebelum vendor, AI mengunduh paket npm ke folder terpisah dan memeriksa isinya:
    - import N8AO (ternyata butuh `postprocessing`);
    - lisensi (file LICENSE N8AO = CC0, berbeda dari package.json yang menulis ISC);
    - `three.module.js` dari npm identik byte-per-byte dengan yang sudah di-vendor.
  - AI menemukan dari kode three.js bahwa composer membuat `renderer.info` hanya berisi pass terakhir. Pipeline render
    dan alat ukur disesuaikan supaya draw call tetap terbaca per frame.
- **Fase F1**:
  - AI memasang N8AO lewat `postfx` dan menulis 9 uji. Uji gamma dobel dibuat dengan mengukur luminans framebuffer,
    bukan dari tebakan visual.
  - Dari screenshot sebelum/sesudah, AI melihat berkas cahaya Step 3 hilang saat AO aktif. Penelusurannya:
    - dugaan pertama (mode transparansi otomatis N8AO) dibuktikan **bukan** penyebab utama, tetapi tetap dimatikan
      karena menelusuri seluruh scene tiap frame;
    - penyebab sebenarnya: blending aditif yang disetel di ruang tampilan kini terjadi di ruang linear.
  - Perbaikannya, pass overlay dengan salinan kedalaman, dua kali gagal di screenshot sebelum benar:
    - background berwarna memaksa clear;
    - `autoClear` aktif saat quad kedalaman digambar.
  - Ketiganya ditemukan dari gambar, lalu dikunci dengan uji kontribusi berkas.
- **Fase F2**:
  - **Kode dan uji:** AI menulis skema data kamar, store dengan override per field, normalisasi nomor WhatsApp,
    kartu kamar / Daftar Kamar / deep link, dan 18 uji.
  - **Fasilitas kamar:** di draf pertama AI mengisinya dengan daftar umum ("AC", "listrik token" untuk semua kamar).
    Itu melanggar aturan "jangan mengarang data". AI lalu mengoreksinya sendiri dan menurunkan fasilitas dari model 3D
    (`export/layouts.json`): kamar Single ternyata tidak punya AC di model, dan "listrik token" dihapus karena tidak
    ada sumbernya.
  - **Bug yang ditemukan dari uji:**
    - nomor "+62 0812…" belum dinormalisasi;
    - tanggal bawaan form ikut dipertahankan padahal tanggal tersedia berubah.
- **Fase F3**:
  - AI menulis panel pemilik, parser rupiah/desimal, 7 uji, `OWNER_GUIDE.md`, dan peringatan "PIN bukan pengaman" di
    UI/README. Peringatan itu disyaratkan spesifikasi; AI menjelaskan alasannya (situs statis, PIN ada di kode klien).
  - Dua bug tampilan baru terlihat saat AI memeriksa screenshot sendiri. Uji yang lolos sebelumnya hanya memeriksa
    atribut `hidden`, dan AI memperketatnya ke *computed style*.
- **Fase F4**:
  - **Kode dan dokumen:** AI menulis modul skor/CSV SUS, form, rekap, 14 uji, dan protokol `USABILITY_TEST.md`.
  - **Teks butir:** AI sengaja **tidak** menerjemahkan butir SUS (aturan 8). Hanya teks asli Brooke (1996) yang
    dicantumkan.
  - **Referensi:** daftar referensi ditulis dari ingatan AI. Detail sitasi (terutama Sharfina & Santoso 2016) perlu
    dicek ulang ke sumber aslinya; catatan ini ada di TODO_DATA.
  - **Data screenshot:** screenshot rekap memakai respons uji buatan dan diberi label begitu di setiap tempat.
  - **Kesalahan di uji AI:** dua kesalahan ada di uji buatan AI sendiri, bukan di kode, dan ketahuan saat uji
    dijalankan:
    - rata-rata yang diharapkan salah hitung (80 → 78,125);
    - cara menunggu impor asinkron keliru.
- **Fase F7 (cuaca)**:
  - **Kode:** AI menulis seluruh modul cuaca (`js/weather/`):
    - status & transisi, mode acak seeded;
    - hujan GPU dengan masker atap di vertex shader;
    - kubah awan dari noise fbm;
    - material basah clone (dua varian preset);
    - kilat midpoint displacement;
    - suara WebAudio prosedural;
    - hook ke sistem cahaya Step 3.
  - **Uji:** AI menulis 8 uji unit dan 13 uji in-game. Termasuk uji masker hujan di GPU (render dari atas ke render
    target) dan uji bahwa pengukur terang tidak terpengaruh cuaca.
  - **Tuning visual:** angka seperti tutupan awan, gelapnya tanah basah, kekuatan kilatan, dan jarak gambar kilat
    disetel AI dari screenshot headless. Penilaian rasa visual tetap perlu dicek tim di layar asli.
  - **Temuan oleh uji:**
    - uniform `skyScale` ternyata dipakai bersama langit layar & env map, sehingga pengukur terang berubah saat badai.
      Ketahuan dari uji netralitas, lalu diperbaiki dengan uniform per material;
    - kilat terpotong far plane (preset hanya 90–400 m). Ketahuan dari screenshot, lalu jarak gambar dihitung ulang.
  - **Suara:** suara belum didengar langsung oleh AI. Hanya struktur node dan jadwal guntur yang diuji.
- **Fase F5 (tur sinematik + rekam)**:
  - **Kode:** AI menulis `js/tour/cinematic.js` dan `js/data/tourScript.js`:
    - jalur dihitung dari objek dunia;
    - CatmullRom posisi + kurva target terpisah, pemetaan waktu kubik monoton;
    - peristiwa (pintu, jam, cuaca, kartu harga, caption) dan Jeda/Lewati;
    - penghindar perabot;
    - perekaman `captureStream` + `MediaRecorder` dengan overlay WebGL.
  - **Kode lain:** kunci pixel ratio di `quality.js`, mode tur di `menus.js`, dan sambungan di `main.js`.
  - **Uji:** AI menulis 6 uji unit dan 10 uji in-game. Termasuk cek jalur di 7 tata letak perabot, rekam 1920×1080,
    dan preset Rendah yang mematikan rekam.
  - **Naskah caption:** dirancang AI. Isinya diambil dari data (`rooms_info.json`, analisis sinar Step 3), bukan
    dikarang. Redaksinya tetap perlu dicek tim dan pemilik (TODO_DATA).
  - **Komposisi gambar:** komposisi tiap shot dinilai AI dari screenshot headless. Hasilnya:
    - shot halaman dipindah karena tertutup pohon;
    - shot luar dipindah karena kamera sempat menghadap langit;
    - ditemukan bahwa pintu kamar 01 yang terbuka menutupi jendela selatan, jadi pintu ditutup lagi di tur.
  - **Temuan oleh uji/ukur:**
    - lemari menghalangi jalur setelah tata letak diacak, lalu dibuat penghindar perabot;
    - video 0 byte bila `AudioContext` belum berjalan;
    - jam akhir 19:59 karena ambang epsilon;
    - komposit 2D per frame memotong fps rekam 45,9 → 31,7, lalu diganti overlay WebGL.
  - **Belum diperiksa:**
    - video belum ditonton di layar asli. AI hanya mengecek isi frame, ukuran, durasi, dan codec di Chrome headless;
    - jalur suara ke video **belum teruji sama sekali**, karena di headless `AudioContext` tidak pernah berjalan
      sehingga track audio tidak dipasang.
- **Fase F8 (kontrol HP)**:
  - **Pustaka:** AI memilih nipplejs 1.0.4 sesuai spesifikasi. Sebelum di-vendor, AI memeriksa isi paket npm:
    - tanpa impor, `eval`, atau akses jaringan;
    - lisensi MIT;
    - hash `index.mjs` dicatat di laporan.
  - **Kode:** AI menulis `js/input/touch.js` dan `js/input/touchMath.js`:
    - deteksi `(pointer: coarse)` + Pengaturan Otomatis/Nyala/Mati + `?sentuh`;
    - override kualitas di atas preset (`quality.setOverride`): DPR 1, AO & berkas mati;
    - gerak analog di `player.js`; swipe lihat; tombol kontekstual;
    - CSS layar sentuh, ajakan putar HP.
  - **Uji:** AI menulis 4 uji unit dan 9 uji in-game (grup `hp`), plus skrip ujung-ke-ujung dengan
    `Input.dispatchTouchEvent` di emulasi HP 844×390 @ 3.
  - **Tata letak:** dinilai AI dari screenshot emulasi. Kartu profil cahaya Step 3 tidak dimunculkan otomatis di HP,
    karena dua kartu sekaligus menutupi layar 390 px; ringkasannya tetap ada di kartu detail kamar.
  - **Belum diperiksa:** **HP Android asli belum dicoba sama sekali.** AI tidak punya perangkat, jadi rasa joystick,
    kecepatan swipe, fps, panas, dan perilaku layar penuh di browser HP masih harus dicek tim (daftar di TODO_DATA).
- **Fase F6** (Gaussian splat, Mode Foto Asli):
  - **Riset & sumber:** AI mencari cara ekspor Scaniverse (SPZ/PLY) dan alat konversi lewat penelusuran web. Semua klaim
    di `docs/SPLAT_CAPTURE.md` diberi tautan sumber. Langkah menu Scaniverse diberi catatan "cek lagi di aplikasi",
    karena AI tidak bisa mencobanya di HP.
  - **Format:** AI mengunduh `convert.py` dan `main.js` antimatter15/splat (MIT) ke folder terpisah dan membacanya untuk
    tata letak 32 byte, lalu menulis `tools/ply_to_splat.py` versi numpy. Pemasangan `plyfile` sempat ditolak; AI
    menggantinya dengan shim numpy kecil supaya `convert.py` asli bisa dijalankan. Keluaran keduanya dibuktikan
    **byte demi byte sama** (20 rb splat dengan 50 nilai kembar, dan 100 rb splat).
  - **Renderer:** AI menurunkan rumus EWA untuk konvensi kamera three.js (−Z), lalu menulis sendiri:
    - tekstur kovarians half float;
    - quad instanced;
    - counting sort 16-bit di Web Worker.

    Kode antimatter15 hanya dibaca sebagai rujukan dan tidak disalin.
  - **Bug yang ditemukan dan diperbaiki saat uji:**
    - `gl_FragColor` tidak ada di GLSL3 three r163;
    - quad tercermin (arah sumbu minor terbalik) sehingga dibuang oleh *backface culling*.

    Kebenaran proyeksi dibuktikan numerik: momen gambar satu Gaussian vs rumus analitik, galat < 0,1%.
  - **Data uji sintetis:** dibuat AI dari model 3D (`tools/make_test_ply.mjs`) dan diberi label jelas di layar dan di
    nama berkas. Dari screenshot, AI melihat tiga cacat lalu memperbaikinya:
    - permukaan tak terlihat ikut disampel → dibatasi ke ruang dalam;
    - urat gelap akibat lubang sampel acak → sampel bertingkat R2 + jitter;
    - tekstur aliasing → level mip sesuai ukuran splat.
  - **Uji & metrik:** AI menulis 8 uji unit dan 9 uji in-game (grup `splat`), termasuk metrik kemiripan model vs splat
    (korelasi tepi). Metrik ini sempat gagal hanya di selftest lengkap. Penyebabnya ditelusuri: grup lain mengacak ulang
    perabot kamar 01 (seed 11664, bawaannya 3745). Uji sekarang mengembalikan tata letak bawaan dulu.
  - **Belum diperiksa:**
    - **Capture asli belum ada**, jadi perbandingan "foto asli vs model" belum bisa dinilai;
    - kotak hitam di bawah panel Penyelarasan pada screenshot Chrome headless tidak muncul di piksel kanvas, sehingga
      diduga artefak kompositor. Ini belum dicek di browser biasa (daftar di TODO_DATA).
- **Fase F9** (laporan akhir & checklist preset):
  - **Checklist per preset:** AI menambah opsi `--quality` dan `--mobile` ke `tools/selftest.mjs`, lalu menjalankan
    suite lengkap di Rendah, Sedang, Tinggi, dan emulasi HP. Hasilnya menunjukkan bahwa suite Step 2–4 ditulis untuk
    preset Sedang. AI memilah tiap kegagalan:
    - **uji yang salah mengandaikan Sedang** diperbaiki supaya membaca preset aktif: culling koridor (radius Rendah
      8 m), ukuran peta bayangan "ikut preset", material basah Rendah (Lambert), tombol F6 AO;
    - **fitur yang memang dimatikan preset** (env map, bayangan, isi jendela, berkas cahaya, Rekam Tur di Rendah)
      dibiarkan gagal di suite Sedang. Kontraknya diuji terpisah oleh grup baru `preset`, yang memeriksa keadaan
      sistem terhadap `config.js` di preset mana pun halaman dimuat.
  - **Bug nyata yang ditemukan:**
    - di HP, Pengaturan → Bawaan menaikkan preset ke Sedang (bawaan desktop), padahal bawaan HP adalah Rendah. Ini
      bug F8 yang juga dibuat AI. Bug ini lolos dari uji F8 karena uji Step 2 untuk Pengaturan hanya dijalankan di
      desktop; ketahuan saat suite lengkap dijalankan di emulasi HP;
    - `quality.setDynamic()` tidak mengosongkan jendela ukur fps, sehingga frame lambat sebelumnya ikut menurunkan
      skala resolusi. Ini terlihat sebagai uji resolusi dinamis yang kadang gagal di Tinggi.
  - **Diperiksa AI tapi bukan bug:** setelah ganti preset saat berjalan, varian shader dikompilasi sekali dan pool
    PointLight berubah ukuran (2/4/6). Ini desain Step 2/3 dan dicatat di laporan.
  - **Laporan:** ringkasan, tabel, dan angka disusun AI dari keluaran alat uji/perf. Angka fps tetap angka headless
    (lihat catatan L8).
