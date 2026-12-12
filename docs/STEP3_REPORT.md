# Laporan Step 3: siklus waktu & pencahayaan siang–malam

Branch `feat/step3-lighting` (dari `feat/step2-game`). Rencana: `docs/STEP3_PLAN.md`.

## Ringkasan akhir (L0–L8)

Fase L0–L8 selesai, satu commit per fase. Uji akhir: selftest **175/175**, `test.html` **12/12**, console 0 error.

### Arsitektur sistem cahaya

```text
config.js › LIGHTING   LAT/LON, TZ_OFFSET_MIN, BUILDING_ROTATION_DEG, semua kurva & ambang
        │
        ▼
timeOfDay.js           jam & tanggal WIB, kecepatan 0×/1×/10×, jeda; adapter SunCalc
        │              → matahari & bulan: ketinggian/azimut semu, fase, terbit/terbenam
        ▼
lightingSystem.js      update(dt) tiap frame · settle() setelah lompat jam
        ├─► skySystem.js      langit Preetham, bintang & bulan, SATU DirectionalLight (matahari ↔ bulan, warna dari
        │                     kelvin.js), hemisphere, kabut, exposure + adaptasi mata, env map PMREM (dibatasi)
        ├─► shadows.js        frustum per zona, penghalang di layer 1, peta dirender ulang hanya bila perlu
        ├─► interiorLight.js  isi jendela (2 RectAreaLight), pool PointLight tetap, lampu malam otomatis
        ├─► lightShafts.js    berkas cahaya geometri + debu (1 mesh, buffer tetap)
        ├─► sunAnalysis.js    jam sinar langsung per jendela (raycast ke BVH occluders.js), cache per tanggal
        └─► lightMeter.js     indeks terang 07:00/12:00/16:30/20:00 (render 64×64, 4 arah), cache
                │
                ▼
lightCopy.js → timeUI.js (HUD jam, panel T, kartu kamar, bilah denah) · menus.js (Pengaturan)

Saat muat: openings.js membuka lubang jendela nyata + kaca per kamar → occluders.js membangun BVH geometri visual.
```

### Keputusan teknis

| Keputusan | Alasan |
|---|---|
| **Satu DirectionalLight** untuk matahari dan bulan | Jumlah lampu tetap konstan (aturan 4) dan cukup satu peta bayangan. Sumber berganti tepat saat intensitas 0 (`smoothstep(−4°, +2°)`), jadi tidak ada lompatan cahaya maupun kompilasi ulang. |
| **Pool lampu tetap** | PointLight sejumlah `MAX_POINT_LIGHTS` per preset (Rendah 2 · Sedang 4 · Tinggi 6) dan 2 RectAreaLight isi jendela dibuat sekali saat muat. "Mati" = `intensity 0`, tidak di-`remove`. Program shader tetap 65 → 65 di semua uji L4–L7. |
| **Penghalang bayangan di layer 1** | Dinding kit berupa bidang dua sisi yang tipis, sehingga cahaya bocor di sudut (discourse 62402). Lempeng 13,5 cm per zona dipasang di layer 1, dan hanya zona pemain yang aktif. three r163 menguji layer terhadap kamera utama, jadi layer 1 dinyalakan di kamera utama hanya selama lintasan bayangan, tanpa draw call tambahan. |
| **Peta bayangan sesuai permintaan** | `shadowMap.autoUpdate = false`. Peta dirender ulang hanya bila arah cahaya bergeser > 0,25°, zona/mode berganti, pintu bergerak, atau tata letak diacak. |
| **Berkas cahaya dari geometri** (discourse 66430) | Tanpa volumetrik post-process, jadi tanpa pass tambahan: 1 mesh dengan buffer tetap (48 quad, `setDrawRange`) + 150 titik debu. Dibangun ulang bila matahari bergeser > 0,5°; mati di preset Rendah. |
| **Env map dibatasi** (discourse 48043) | CubeCamera 64 px merender scene langit kecil, lalu PMREM ke render target yang sama (tanpa kompilasi ulang, tanpa dispose). Diperbarui bila matahari bergeser > 2°, paling cepat 1×/s (±0,4 ms). Mati lewat `environmentIntensity = 0`; preset Rendah tanpa env map. |
| **Jam sinar dari raycast geometri**, bukan peta bayangan | Tidak bergantung preset/kualitas bayangan, dan satu hari penuh bisa dihitung sekaligus: 8 kamar × 131 sampel dalam 14–27 ms. |
| **Indeks terang dari render** | Mengikuti apa yang benar-benar dilihat pemain (langit, isi jendela, lampu, cat). Konsekuensinya: indeks relatif, bukan lux. |

### Analisis jam sinar: cara kerja & batasan

- **Cara kerja** (detail di Fase L6):
  - grid 3×3 titik di muka luar tiap jendela (+1 cm);
  - 05:30–18:30 tiap 6 menit (131 sampel); arah matahari dari SunCalc dengan lokasi dan `BUILDING_ROTATION_DEG`
    dari config;
  - sampel dilewati bila matahari ≤ 0° (ketinggian semu) atau berada di belakang jendela;
  - raycast dua sisi ke BVH geometri visual gedung + tanah;
  - jendela "kena sinar" bila ≥ 2 dari 9 titik tersinari selama ≥ 2 sampel berturut-turut; kamar = gabungan
    jendelanya;
  - label Pagi/Siang/Sore = periode dengan jam-bukaan (luas × jam) terbanyak.
- **Indeks terang** (L6):
  - rata-rata kecerahan tampil dari 4 arah pandang di tengah kamar (render 64×64, exposure adaptasi dalam ruangan),
    dibagi 0,75;
  - ambang Gelap < 25 ≤ Redup < 50 ≤ Cukup < 72 ≤ Terang;
  - perabot disembunyikan dan pintu ditutup selama pengukuran.
- **Batasan:**
  - **Indeks relatif, bukan lux.** Hanya untuk membandingkan kamar dan jam dalam satu preset. Isi jendela,
    `HEMI_INDOOR`, dan exposure adalah penyetelan visual pengganti GI, bukan besaran fotometri.
  - **Orientasi gedung masih asumsi:** `BUILDING_ROTATION_DEG = 0` (sumbu −Z scene = utara). Bila orientasi kos asli
    berbeda, ubah angka itu; jam sinar, label, dan bayangan ikut menyesuaikan (cara di README).
  - **Penghalang** hanya geometri gedung + tanah. Pohon, bangunan tetangga, tirai, dan kaca tidak mengurangi
    "kena sinar".
  - **Langit cerah.** SunCalc hanya memberi geometri; awan dan cuaca tidak dimodelkan.
  - **Resolusi** 6 menit dan syarat ≥ 2 sampel berturut-turut: batas interval bisa bergeser ±6–12 menit.

### Hasil uji L1 (model waktu)

`test.html` (kini 12 uji, `node tools/testpage.mjs`) dan grup selftest `waktu`. Tabel lengkap ada di Fase L1:

- ketinggian di `solarNoon` = maksimum harian di 4 tanggal (21/12: 73,82° pukul 11:26);
- ketinggian geometris saat terbit/terbenam −0,833°;
- 21 Des 12:00 WIB → 71,98°, azimut 205,2° (sedikit di selatan zenit); 21 Jun 12:00 WIB → 58,48°, azimut 347,1°
  (di utara);
- adapter SunCalc v1/v2 identik (selisih ≤ 3e-17 rad); refraksi bolak-balik galat ≤ 1,9e-14 rad;
- sumbu & rotasi gedung, WIB → UTC, bulan, status kecepatan/jeda/bungkus 24:00: lolos.

### Performa akhir (L8)

Kondisi ukur:

- Chrome headless di GPU asli (RTX 4060 Laptop, ANGLE/Vulkan), 1920×1080 @ DPR 1,25, tanggal hari ini
  (12 Desember 2026).
- Keadaan tunak: tiap jendela fps menunggu 10 s setelah pengukuran render ms sebelumnya (alasannya di Fase L8).
- Perintah: `node tools/perf.mjs --set step3 --jam 07:00,12:00,16:30,20:00 --quality sedang|rendah`.

| Pose | Jam | fps Sedang | fps Rendah | Draw call S / R | Segitiga S / R | Render ms S / R | PointLight menyala S / R |
|---|---|---|---|---|---|---|---|
| koridor-spawn | 07:00 | 45,4 | 98,1 | 283 / 231 | 2.827.010 / 1.545.402 | 1,3 / 0,9 | 0 / 0 |
| | 12:00 | 50,8 | 100,3 | 284 / 232 | 2.827.012 / 1.545.404 | 1,2 / 1,0 | 0 / 0 |
| | 16:30 | 51,1 | 117,1 | 284 / 232 | 2.827.012 / 1.545.404 | 1,2 / 0,8 | 0 / 0 |
| | 20:00 | 48,5 | 100,0 | 285 / 233 | 2.827.012 / 1.545.404 | 1,2 / 0,9 | 4 / 2 |
| kamar-01 | 07:00 | 48,6 | 100,4 | 183 / 183 | 912.260 / 912.260 | 0,9 / 0,7 | 0 / 0 |
| | 12:00 | 48,0 | 104,3 | 186 / 184 | 912.286 / 912.262 | 1,0 / 0,8 | 0 / 0 |
| | 16:30 | 48,6 | 100,3 | 186 / 184 | 912.286 / 912.262 | 0,9 / 0,8 | 0 / 0 |
| | 20:00 | 47,3 | 102,0 | 185 / 185 | 912.262 / 912.262 | 1,0 / 0,8 | 4 / 2 |
| Denah 3D lt 1 | 07:00 | 48,9 | 99,6 | 405 / 405 | 5.001.726 / 5.001.726 | 1,5 / 1,3 | 0 / 0 |
| | 12:00 | 47,9 | 101,6 | 406 / 406 | 5.001.728 / 5.001.728 | 1,6 / 1,2 | 0 / 0 |
| | 16:30 | 48,7 | 100,1 | 406 / 406 | 5.001.728 / 5.001.728 | 1,6 / 1,3 | 0 / 0 |
| | 20:00 | 48,0 | 100,2 | 407 / 407 | 5.001.728 / 5.001.728 | 1,6 / 1,2 | 4 / 2 |

Render ms = median `render` + `gl.finish`. Console 0 error di semua run.

**Target:**

- **≥ 50 fps di LOQ (preset bawaan Sedang): belum terbukti oleh alat ukur headless.**
  - Keadaan tunak 45,4–51,1 fps; 3 dari 12 slot mencapai ≥ 50.
  - Kode Step 2, diukur dengan cara yang sama: 43,9–50,8 fps. Jadi sistem cahaya Step 3 tidak menurunkan fps: setara
    atau lebih tinggi di koridor/kamar (lampu siang mati), sedikit lebih rendah di Denah (−0,3…−2,9 fps).
  - Biaya GPU scene kecil: render 0,9–1,6 ms per frame.
  - Laju frame Chrome headless mengikuti manajemen clock GPU: driver menahan 1,0–1,2 GHz pada utilisasi 30–49 %.
    Halaman WebGL yang hampir kosong pun hanya 57–73 fps di harness ini.
  - fps di jendela Chrome sungguhan perlu dicek manusia dengan `F3` di LOQ.
- **≥ 30 fps di preset Rendah:**
  - di GPU ini 98–117 fps;
  - laptop tanpa GPU diskrit tidak tersedia (`lspci` hanya menampilkan GPU NVIDIA, tidak ada iGPU);
  - batas bawah ekstrem dengan SwiftShader (render CPU) di 1280×720: 3,7–22,0 fps, target tidak tercapai. Step 2 dengan
    cara yang sama: 2,8–10,6 fps;
  - di preset Rendah tiap frame tepat 1 lintasan render: tanpa bayangan, env map, berkas cahaya, maupun isi jendela.

### Tangkapan layar (bahan video demo & laporan)

`docs/img/light_<kamar>_<jam>.png`. Semua 1280×720, first person, 21 Desember 2026, preset Sedang, panel debug
disembunyikan.

| | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| **Kamar 01** (lt 1, jendela selatan + barat; kamera menghadap barat daya) | `light_01_0700.png`: terang langit tanpa sinar langsung (analisis: sinar mulai 07:54) | `light_01_1200.png`: petak matahari di lantai | `light_01_1630.png`: sinar sore rendah + berkas cahaya | `light_01_2000.png`: lampu malam otomatis |
| **Kamar 06** (lt 2, jendela koridor timur + barat; kamera menghadap utara) | `light_06_0700.png`: sinar pagi lewat jendela koridor jatuh di dinding & kasur | `light_06_1200.png`: berkas tipis dari jendela barat (matahari hampir di zenit) | `light_06_1630.png`: berkas sore dari jendela barat melintasi dinding | `light_06_2000.png`: lampu malam otomatis |

UI waktu: `docs/img/l7_*.jpg`. Berkas cahaya: `docs/img/l5_*.jpg`.

### Masalah tersisa / perlu dicek manusia

1. **fps di jendela sungguhan.** Buka app di Chrome di LOQ, tekan `F3`, lalu cek 07:00/12:00/16:30/20:00 lewat `T`.
   Angka headless di atas adalah keadaan tunak versi harness.
2. **Perangkat tanpa GPU diskrit belum diuji.**
   - Langkah murah bila perlu: LOD/decimasi perabot (sudah dicatat di Step 2).
   - Opsi lain: di preset Rendah, RectAreaLight isi jendela tidak dibuat sejak muat. Saat ini keduanya tetap dievaluasi
     shader walau intensitas 0. Opsi ini belum diukur.
3. **Orientasi gedung asli** (`BUILDING_ROTATION_DEG`) masih asumsi 0°.
4. **Koridor lantai 1 gelap di siang hari** karena tanpa GI (Batasan L4). Celah plafon koridor dicatat di
   `BLENDER_ISSUES.md` #13.
5. **Estetika** (warna langit, kekuatan berkas cahaya, exposure) dinilai dari tangkapan layar headless. Perlu dilihat
   manusia di layar sungguhan.

## Cara mengukur

- **Perangkat**: Chrome headless lewat `tools/cdp.mjs` dengan GPU asli (NVIDIA GeForce RTX 4060 Laptop, ANGLE/Vulkan),
  1920×1080 @ DPR 1,25.
- **Perintah**: `node tools/perf.mjs --set step3 --jam 07:00,12:00,16:30,20:00 --quality sedang`.
  - Pose: koridor-spawn, kamar-01, Denah 3D lantai 1.
  - `--jam` melompatkan jam lewat `window.__kos.time` lalu memaksa env map & peta bayangan diperbarui.
- **Metrik**:
  - fps = rata-rata rAF 3 s. Di Chrome headless angka ini mengikuti clock GPU, jadi pembanding utamanya adalah render
    ms (render + `gl.finish`, median/p90), draw call, dan segitiga.
  - Sejak L8, tiap jendela fps menunggu 10 s setelah burst pengukur render ms (`--cool`). Tabel fps L1–L7 diukur
    sebelum koreksi ini: slot jam ke-2 dst. tiap pose ±5–10 fps terlalu tinggi. Lihat Fase L8.
  - `renderer.info` di three r163 di-reset setelah pass bayangan, jadi draw call hanya menghitung pass utama.
- **Uji**: `node tools/selftest.mjs` (semua grup Step 2 + grup Step 3). Uji L1 juga bisa dijalankan di browser lewat
  `test.html`.

## Fase L0 — Prasyarat — PASS

Keempat fitur Step 2 yang dibutuhkan sudah ada, jadi tidak ada yang perlu dibuat ulang. Diperiksa saat runtime di
halaman yang sudah dimuat (preset Sedang):

| Prasyarat | Letak | Hasil cek |
|---|---|---|
| Deteksi zona pemain | `js/render/zones.js` (`zones.update(cam, head)`, `zones.zone`) | 8 kotak kamar, 2 koridor, kotak tangga; zona saat spawn "luar lt 1 + koridor lt 1" |
| Pool PointLight tetap | `js/world/lighting.js` (`createLightPool`) | 4 PointLight (= preset Sedang), dipasang ulang tiap 0,25 s ke lampu menyala terdekat |
| `shadowMap.autoUpdate = false` | `js/render/shadows.js` (`initShadows`, `requestShadowUpdate`) | `autoUpdate: false`, PCFSoft, 1 permintaan render bayangan sejak muat |
| `ARCH_SCALE` | `CONFIG.ARCH.SCALE` | 1,35; shell kamar diskala (1,35; 1; 1,35) |

**Lampu di scene setelah muat**: 1 HemisphereLight, 1 DirectionalLight, 4 PointLight.

**Alat baru**: `tools/perf.mjs --jam` dan `--set step3`. Karena sistem waktu belum ada, tiap pose di L0 diukur sekali
(kolom jam "—"). Angka ini menjadi baseline Step 3:

| Pose | jam | fps | render ms (med/p90) | draw call | segitiga | lampu total |
|---|---|---|---|---|---|---|
| koridor-spawn | — | 46,9 | 1,1 / 1,2 | 285 | 2.826.758 | 6 |
| kamar-01 | — | 50,0 | 1,0 / 1,3 | 186 | 912.176 | 6 |
| denah-lt1 | — | 52,9 | 1,4 / 1,6 | 408 | 5.001.522 | 6 |

Uji: `node tools/selftest.mjs` 118/118 lolos, console 0 error.

## Fase L1 — Model waktu (`js/lighting/timeOfDay.js`) — PASS

### Pustaka

- SunCalc **v2.1.4** di-vendor apa adanya ke `vendor/suncalc/suncalc.js`, dengan `LICENSE` (BSD-2-Clause) dan
  `README.md` (sumber, sha256). Dimuat lewat importmap `"suncalc"` di `index.html` dan `test.html`, lalu dicatat di
  Kredit.
- Sebelum disalin, isinya diperiksa: ES module murni (hanya matematika), tanpa impor, jaringan, atau `eval`.
- Addon three r163 `objects/Sky.js` dan `lights/RectAreaLightUniformsLib.js` di-vendor sekalian untuk L2/L4. Keduanya
  hanya mengimpor `'three'`.

### Adapter dua konvensi

| | SunCalc v1 (≤ 1.9) | SunCalc v2 (vendor) | Hasil adapter |
|---|---|---|---|
| Satuan | radian | derajat | radian |
| Azimuth | dari selatan ke barat | searah jarum jam dari utara | searah jarum jam dari utara, [0, 2π) |
| Ketinggian matahari | geometris | apparent (+ refraksi) | `altitude` geometris **dan** `apparentAltitude` |

- **Deteksi versi** dilakukan sekali, dengan satu titik uji (21 Des 2000 12:00 UTC, 50°LU): ketinggian > π/2 berarti
  derajat, dan azimuth ≈ 180° berarti dihitung dari utara.
- **Konversi apparent → geometris** memakai rumus refraksi yang sama dengan SunCalc (dijepit di h < 0), jadi
  bolak-baliknya eksak (galat < 1e-13 rad).
- **Pembagian pakai**:
  - `altitude` (geometris) dipakai untuk ambang: senja, lampu otomatis < −2°, dan pergantian ke cahaya bulan
    < −4°.
  - `apparentAltitude` dipakai untuk arah cahaya dan langit.
- **Arah scene**: `dir = (cos alt · sin az', sin alt, −cos alt · cos az')`, dengan `az' = az − BUILDING_ROTATION_DEG`.
  Utara = −Z, timur = +X.
- **Jam lokal**: `localToDate(y, m, d, menit) = Date.UTC(y, m − 1, d) + (menit − 420) menit`, setara dengan
  `Date.UTC(y, m, d, jam − 7, menit)`. Tanggal "hari ini" juga dihitung di WIB, bukan zona waktu browser.
- **Status waktu**: `{ date, minutes, speed, paused }`.
  - Default 07:00 hari ini. Kecepatan 0×, 1× (1 jam game = 60 s), dan 10×.
  - Lewat 24:00 jam kembali ke 00:00 di tanggal yang sama, supaya banding 21 Juni vs 21 Desember tidak bergeser.
  - `timechange` dikirim saat `set` dan saat jam bergeser ≥ 0,25 menit.
  - Jam berjalan di tur, menu utama, dan Denah 3D, dan berhenti di menu jeda.
- **Bulan**: `getMoonPosition` dan `getMoonIllumination` (fraksi, fase, sudut, membesar/mengecil). Iluminasi dihitung
  ulang tiap 10 menit game.

### Hasil uji (`test.html`, `node tools/testpage.mjs`, juga grup `waktu` di selftest)

| Uji | Hasil |
|---|---|
| Ketinggian di `solarNoon` = maksimum harian (sampel tiap menit) | 20/3 82,91° (11:36) · 21/6 59,30° (11:30) · 23/9 82,81° (11:21) · 21/12 73,82° (11:26): semua = maks sampel |
| Ketinggian geometris saat terbit/terbenam ≈ −0,83° | −0,833° di 4 tanggal (apparent −0,35°) |
| 21 Des 12:00 WIB | 71,98°, azimuth 205,2° (sedikit di selatan zenit, arah +Z scene) |
| 21 Jun 12:00 WIB | 58,48°, azimuth 347,1° (di utara, arah −Z scene) |
| Adapter v2 vs tiruan v1 | dikenali v2 / v1; selisih posisi ≤ 3e-17 rad, waktu terbit/terbenam identik |
| Refraksi bolak-balik −10°…90° | galat maks 1,9e-14 rad; R(0) = 0,484° |
| Sumbu & rotasi gedung | az 0/90/180/270 → −Z/+X/+Z/−X; rotasi 90° memutar di sumbu Y |
| WIB → UTC | 12:00 WIB 21/12 = 05:00Z; 00:00 WIB = 17:00Z hari sebelumnya |
| Bulan | jarak 350–410 rb km, fraksi & fase 0–1 |
| Status | 1× / 10× / 0× / jeda / bungkus 24:00 / ganti tanggal / ambang event |
| Jam di halaman berjalan | 10× = +10,2 menit game per 1 s nyata; 0× diam |

- `test.html`: 9/9 lolos dalam 12 ms.
- Selftest: **128/128** (118 Step 2 + 10 `waktu`), console 0 error.
- Catatan: soal menyebut "≈ 70°+" untuk 21 Des 12:00. Jam 12:00 WIB sudah lewat siang surya (11:26), jadi hasilnya
  71,98°. Puncaknya 73,82°, tepat di siang surya.

### Perf L1 (Sedang)

Jam sudah bisa diatur, tetapi belum ada yang membacanya, jadi draw call sama di semua jam. Angka ini menjadi baseline
sebelum L2.

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn: render ms / draw call | 1,1 / 285 | 1,0 / 285 | 1,1 / 285 | 1,0 / 285 |
| kamar-01 | 0,8 / 186 | 0,9 / 186 | 0,8 / 186 | 0,8 / 186 |
| denah-lt1 | 1,4 / 408 | 1,3 / 408 | 1,4 / 408 | 1,3 / 408 |

## Fase L2 — Langit & cahaya luar (`js/lighting/skySystem.js`, `js/lighting/kelvin.js`) — PASS

### Yang dibangun

- **Langit Preetham** dari `Sky.SkyShader` (three r163, di-vendor tanpa diubah).
  - Material dibuat di `skySystem.js` dengan tiga tambahan kecil. Polanya dicek: bila Sky.js berubah, muat gagal
    dengan pesan jelas, tidak diam-diam salah.
    - `skyScale` (0,55): keluaran Sky setara exposure 0,5 seperti contoh three.js, sementara scene tetap ±1.
    - Warna langit malam: zenit biru gelap, plus pendar lampu kota di dekat cakrawala.
    - Di bawah cakrawala: warna kabut, lalu warna tanah tersinari. Sebelumnya tepi halaman yang kosong memantulkan
      cakrawala putih Preetham.
  - Turbidity/rayleigh/mie diinterpolasi dari tabel `LIGHTING.SKY.TABLE` per ketinggian matahari.
  - Shader Sky menaruh kedalaman di far plane (z = w), jadi kotak langit (2 m, mengikuti kamera) diberi
    `renderOrder` 1e6. Ia digambar terakhir di antara objek opak, dan piksel yang tertutup gedung tidak dihitung.
- **Satu DirectionalLight** untuk matahari dan bulan.
  - `mix = smoothstep(−4°, +2°, matahari)`. Di atas 0,5 cahaya mengikuti matahari:
    `I = kurva(alt) × (2·mix − 1)`, warna Kelvin 2000 K (cakrawala) → 3500 K (8°) → 5300–6100 K (siang).
  - Di bawah 0,5 cahaya mengikuti bulan: `I = 0,32 × iluminasi × ketinggian × (1 − 2·mix)`, warna 4100 K
    didesaturasi 60 % dan diberi rona biru.
  - Arah berganti tepat saat intensitas 0, jadi tidak ada lompatan cahaya.
  - Arah dijepit minimal 4° di atas cakrawala supaya bayangan tidak tak terhingga.
  - Peta bayangan diminta ulang bila arah bergeser > 0,25° atau sumbernya berganti.
- **HemisphereLight, kabut, latar**: kurva per ketinggian matahari.
  - Siang (≥ 30°) = nilai Step 2 (0,55, 0xcfe2f0, 0x5a5248).
  - Malam: hemisphere biru 0,75, ditambah cahaya bulan × iluminasi.
  - Denah tidak lagi menyimpan/mengembalikan intensitas, tetapi menulis pengali `hemi.userData.boost`, karena
    intensitas dasar kini berubah tiap frame.
- **Env map**:
  - CubeCamera 64 px merender scene langit kecil (langit tanpa cakram matahari + piringan tanah). Hasilnya
    diproses `PMREMGenerator.fromCubemap(cube, envRT)` ke render target yang SAMA (336×256).
  - Karena `scene.environment` tidak pernah berganti objek, tidak ada material yang dikompilasi ulang dan tidak ada
    render target lama yang perlu di-dispose.
  - Diperbarui bila matahari (malam: bulan) bergeser > 2° dan paling cepat 1×/s.
  - Clipping global Denah dimatikan sementara selama render env, supaya tidak muncul varian shader baru.
  - Pengaturan "env map mati" memakai `scene.environmentIntensity = 0`, sehingga tidak ada kompilasi ulang. Preset
    Rendah memakai `scene.environment = null`; ganti preset memang sudah mengompilasi ulang karena status bayangan
    berubah.
  - Di dalam kamar intensitasnya × 0,45.
  - Setelah `webglcontextrestored`, env map dan peta bayangan dibuat ulang.
- **Bintang & bulan**:
  - 1600 titik dalam koordinat ekuatorial (RNG deterministik), diputar dengan waktu sideris lokal. Rumusnya sama
    dengan SunCalc v2 (Meeus 12.4).
  - Bulan berupa quad dengan fase dihitung di shader: sudut zenit tepi terang = `angle − parallacticAngle` (cara dari
    README SunCalc), ditambah earthshine tipis.
  - Bintang dan bulan memakai trik far plane yang sama.
  - `renderer.compile(scene, camera)` saat muat ikut mengompilasi objek yang belum terlihat, jadi tidak ada jeda
    kompilasi saat senja pertama.
- **Exposure + adaptasi mata**:
  - Kurva luar 0,95 (siang) → 2,4 (malam) dan kurva dalam 1,4 (siang) → 1,15 (malam). Pengali zona: kamar 1,
    koridor/tangga 0,45.
  - Adaptasi eksponensial τ = 0,33 s, ±95 % dalam 1 s.
  - Malam butuh exposure lebih tinggi karena ACES memotong input linear < ±0,01 menjadi hitam. Di dalam kamar malam
    exposure justru turun, karena ruangan diterangi lampu.
  - Zona berasal dari `zones.classify()` / `zones.here` (baru, tanpa mengubah culling).

### Kriteria lulus: 05:00 → 21:00 di 10×

Diukur di koridor dengan Chrome headless (GPU asli, 1920×1080 @ 1,25, Sedang): 96 s nyata, 4570 frame.

| | frame biasa | frame dengan update env map (95×) | frame dengan render ulang bayangan (693×) |
|---|---|---|---|
| dt median / p95 / maks (ms) | 20,9 / 22,1 / 36,7 | 21,4 / 22,6 / 24,2 | 21,3 / 22,4 / 24,8 |

- Biaya 1× update env map (render + `gl.finish`): median 0,4 ms, p90 0,6 ms.
- Lompatan maks per frame: intensitas matahari 0,011, hemisphere 0,002, exposure 0,014. Tidak ada lompatan terlihat.
- Frame headless dibatasi kompositor ±48 fps. Yang dibandingkan adalah selisih antar jenis frame.

### Uji

- **`test.html` 12/12.** Uji baru:
  - Kelvin: 2000 K jingga (1; 0,54; 0,05), 6600 K putih, biru/merah monoton.
  - Kurva tabel.
  - Rotasi bintang menaruh matahari (Meeus bab 25) di arah SunCalc dengan selisih maks 0,0009°.
- **Grup selftest `langit` (6 uji):**
  - Jumlah lampu dan program shader tetap selama 24 jam (53 → 53 program).
  - Siang: arah cahaya = matahari (Δ 0,000°), I 2,74.
  - Malam purnama 23 Des 22:00: arah = bulan (alt 51,6°), I 0,32, lebih biru (b/r 1,01 vs 0,84).
  - Kurva per menit mulus; matahari → bulan berganti saat intensitas 0,000.
  - Env map hanya diperbarui bila > 2° dan ≥ 1 s; tekstur tetap objek yang sama.
  - Langit digambar terakhir.
  - Adaptasi mata ke target dalam kamar tercapai dalam 401 ms.
- **Selftest total 137/137**, console 0 error. Jam dunia dijeda selama grup Step 2 supaya cahaya deterministik.

### Perf L2 (Sedang)

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn: render ms / draw call | 1,2 / 286 | 1,2 / 287 | 1,2 / 287 | 1,2 / 288 |
| kamar-01 | 1,0 / 187 | 1,0 / 188 | 1,0 / 188 | 1,0 / 189 |
| denah-lt1 | 1,6 / 409 | 1,6 / 410 | 1,6 / 410 | 1,6 / 411 |

- Draw call +1…+3: kotak langit, bulan (juga siang bila di atas cakrawala), dan bintang (malam).
- Render naik 0,1–0,2 ms (shader Sky hanya di piksel langit).
- Waktu muat tidak berubah: 2747 vs 2772 ms.

## Fase L3 — Bukaan & bayangan (`js/lighting/openings.js`, `js/lighting/shadows.js`) — PASS

### Bukaan nyata (`openings.js`, dijalankan sebelum collision & merge)

Pengukuran L0 hanya melihat dinding kamar. Saat L3 diuji dengan raycast lewat pusat tiap panel kaca, ternyata empat
jenis bukaan masih buntu:

| Bukaan | Di kit | Perbaikan prosedural |
|---|---|---|
| Jendela barat (8) | `win_W_*` ditempel di `room_wall_W_b`, quad 2 segitiga utuh | `ShapeGeometry` + lubang seukuran kusen. Satu geometri baru dipakai 8 kamar; geometri kit tidak di-dispose |
| Roster KM (8) | `bath_roster` ditempel di `bath_wall_back`, kotak 1 cm utuh | `ExtrudeGeometry` setebal 1 cm dengan lubang roster |
| Jendela koridor (8) | `corr_window_k_frame` berupa **balok pejal** seluas jendela; 12 panel kaca hanya ditempel di mukanya (dinding kamar di belakangnya sudah berlubang) | Balok → kusen berlubang, satu lubang per panel, jadi jeruji tetap ada |
| Bovenlight pintu (8) | `door_vent_k_frame` balok pejal, kaca dalam & luar ditempel | Balok → kusen berlubang |

- **UV.** Fit affine kuadrat terkecil (posisi → uv) per arah normal dari geometri asli, jadi pemetaan kit
  (1 UV = 1 m, skala dunia) tidak bergeser di sekitar lubang.
- **Atribut** sama dengan kit (`position`/`normal`/`uv`, terindeks). Penggabungan mesh tetap 557 → 89 dan draw call
  tidak berubah (tabel perf).
- **Lapisan cat** Fase H menyalin geometri yang sudah berlubang (uji `custom` "luas = dinding − bukaan" lolos).
- **Kaca.** 211 mesh kaca `castShadow = false`. Kaca tetap transparan dan tidak masuk octree.
- **Gorden.** Gorden kamar 01 dikumpulkan ke ujung kiri rel: lebar 0,25 m, tidak menutupi kaca. Fitur tata letak sudah
  dihitung dari posisi tertutup sebelumnya, jadi hasil acak tata letak tidak berubah.
- **Daftar bukaan** `world.openings` berisi 33 entri (8 kamar × jendela barat/koridor/bovenlight/roster + jendela
  selatan 01). Tiap entri menyimpan pusat, normal keluar, sumbu u/v, setengah ukuran kaca, kotak kusen, dan mesh kaca.
  Daftar ini dipakai L4 (isi cahaya jendela), L5 (berkas cahaya), dan L6 (jam matahari).

### Bayangan (`shadows.js`)

Tiga masalah ditemukan saat pengujian. Masing-masing diukur langsung, bukan ditebak:

1. **normalBias pada sisi belakang bidang DoubleSide.**
   - Gejala: di koridor lantai 2 pukul 07:00, dinding kamar yang menghadap matahari tampak gelap dengan pola acne.
     Rata-rata piksel 82 dengan bayangan vs 211 tanpa bayangan.
   - Sebab: three.js menggeser titik uji sejauh normalBias sepanjang normal **geometri** di vertex shader, sebelum
     normal dibalik untuk sisi belakang. Dari sisi belakang, geseran 3 cm justru menjauhi cahaya dan melebihi bias
     −0,0002 (≈ 1,4 cm).
   - Perbaikan: tambalan `ShaderChunk` (teksnya diassert) mengarahkan geseran ke sisi cahaya. Arah itu diambil dari
     baris kedalaman matriks bayangan. Permukaan yang membelakangi cahaya tidak terpengaruh, karena N·L ≤ 0 berarti
     tanpa cahaya langsung.
2. **three r163 mengabaikan `sun.shadow.camera.layers`.**
   - `WebGLShadowMap.renderObject` menguji layer objek terhadap kamera **utama**. Akibatnya penghalang di layer 1
     tidak pernah masuk peta bayangan (stempel kedalaman di sudut tidak berubah).
   - Perbaikan: `renderer.shadowMap.render` dibungkus. Layer 1 diaktifkan di kamera utama hanya selama lintasan
     bayangan; daftar render utama sudah dibangun sebelumnya, jadi tidak ada draw call tambahan.
   - Pada pemulihan konteks WebGL, three.js membuat `WebGLShadowMap` baru (di Chrome headless ±1 s setelah mulai).
     Karena itu pemasangan dicek ulang tiap frame.
3. **Garis terang di sudut kamar.**
   - Gejala: di kamar 05 pukul 07:00, dinding utara yang terkena matahari ikut terang sampai 1–1,5 cm dari dinding
     timur. Piksel bernilai 172 di antara 135.
   - Peta bayangan menyimpan dinding timur hanya 1,8 cm di depan titik sudut, jadi bias −1,4 cm ditambah filter PCF
     meloloskannya.
   - Kotak tebal yang dirender dari sisi belakang (bawaan three.js) tidak menolong, karena muka belakangnya berimpit
     dengan bidang dinding.

**Penghalang per zona.** Penghalang dirender dari sisi **depan** (`shadowSide = FrontSide`), sehingga yang tercatat
adalah muka luar, 13,5 cm di depan dinding. Dinding kit dipakai dari dua sisi, jadi penghalang dibuat per zona dan
hanya zona pemain yang aktif:

- **Interior zona** = kotak dari lantai & plafon visual. Ada 11 zona: kamar + KM (8), koridor lantai 1 dan 2,
  menara tangga.
- **Lempeng.** Tiap muka interior (4 dinding + plafon) mendapat lempeng 13,5 cm di luar interior. Lempeng hanya dibuat
  di bagian muka yang tertutup bidang visual: segitiga sebidang (±2 cm) dirasterisasi ke grid 2,5 cm.
  - Lubang jendela/pintu dan sisi koridor lantai 2 yang terbuka (railing) otomatis tetap terbuka.
  - Daun pintu, kaca, perabot (bisa diacak ulang), dan aset > 2000 segitiga tidak dihitung.
- **Pembersihan grid.**
  - Opening morfologi membuang fitur < 10 cm (jeruji, kusen).
  - Tepi muka diperpanjang 18,5 cm supaya lempeng bertemu di sudut luar.
  - Bagian yang masuk interior lain di zona yang sama (dinding kamar ↔ KM) dibuang.
- **Luar gedung, menu, denah:** tanpa penghalang.
- **Biaya bangun.** Kamar ±10 ms (30–37 kotak, 360–444 segitiga), koridor ±32–40 ms. Hanya zona awal yang dibangun saat
  muat; sisanya di waktu senggang (`requestIdleCallback`) atau saat pertama dimasuki.
- **Frustum ortho** dipas ke kotak zona + 1 m dari sudut-sudutnya di ruang pandang cahaya:
  - kamar ±10 × 8,6 m (texel ±1 cm di 1024), koridor 24,4 × 9,6 m;
  - luar = gedung + 8 m;
  - denah = seluruh gedung 32,1 × 17,8 m di peta **2048**, kembali ke 1024 saat keluar.
- **Render ulang peta** hanya saat:
  - arah cahaya bergeser > 0,25° atau berganti matahari ↔ bulan;
  - zona/mode berubah;
  - pintu bergerak atau tata letak diacak ulang (keduanya sudah ada di Step 2).
- **Bias** −0,0002, **normalBias** 0,03 (nilai soal). Setelah tambalan 1 dan penghalang sisi depan, keduanya tidak
  perlu diubah.
- PCFSoft dipertahankan; pemain tidak memberi bayangan (blob shadow Step 2).

### Kriteria lulus: 07:00 petak cahaya jendela, tanpa bocor, tanpa garis terang di sudut

Screenshot headless pada 12 Des 2026 (matahari 07:00: alt 25,2°, az 112,1°):

- **Kamar 05 (lantai 2) 07:00.** Petak jendela koridor dengan pola jeruji 2 × 6 jatuh di dinding utara & lantai.
  Koridor lantai 2 terbuka ke timur, jadi matahari pagi masuk lewat jendela koridor.
- **Kamar 01 07:00.** Tidak ada petak dari jendela selatan, dan ini benar secara fisik.
  - Raycast dari petak yang diharapkan ke matahari terhalang `corr_wall_E_a`: perpanjangan dinding koridor 0,68 m
    di depan fasad (x 2,02, z 2,7–3,38).
  - Pukul 09:30, saat azimuth sudah lebih ke selatan, petak jendela selatan muncul di lantai.
- **Koridor lantai 1** tertutup dinding timur, jadi pagi tidak ada matahari langsung di sana.
  - Pukul 16:30 ada satu petak kecil di dinding timur koridor. Jejaknya ke matahari: masuk lewat kaca atas jendela
    selatan kamar 01, melintasi kamar, lalu keluar lewat bovenlight. Itu jalur cahaya nyata, bukan bocor.
- **Kamar 06 16:30:** pita cahaya jendela barat (jendela tinggi) di dinding utara. **KM 02 16:30:** pola kisi roster
  3 × 3 di dinding.
- **Sudut timur laut kamar 05:**
  - Piksel garis 172 → 133 dengan penghalang (sekitarnya 132–135); tanpa penghalang tetap 172.
  - Kedalaman tersimpan 18,0 cm di depan titik sudut.

### Uji (grup selftest `bayangan`, 7 uji)

- 33 bukaan terdaftar. 155 sinar lewat pusat panel kaca tidak mengenai dinding/kusen asli (0 terhalang).
- 211 mesh kaca tanpa bayangan; gorden 01 menutupi kaca 0 %.
- 11 set penghalang, layer 1, sisi depan, lintasan layer terpasang. Tepat satu set aktif sesuai zona: kamar 05,
  kamar 02, koridor 1; di luar tidak ada. Program shader 51 → 51, jumlah lampu tetap.
- Sudut: kedalaman penghalang di depan titik sudut 18,0 / 16,7 / 16,7 cm (k05 timur laut 07:00, k06 & k02 barat laut
  16:30). Syaratnya ≥ 5,75 cm, jadi bias tidak menentukan.
- Frustum memuat 8 sudut kotak zona; arah cahaya = arah matahari (Δ 0,000°); bias/normalBias sesuai config.
- Render ulang: diam 30 frame → 0; +0,5 menit (0,13°) → 0; +3 menit (0,75°) → 1.
- Draw call di layar sama dengan dan tanpa penghalang (147 vs 147).
- Uji Step 2 `custom` "cat kamar 02 tidak tembus ke koridor" semula diarahkan tepat ke jendela koridor 02, yang kini
  berlubang nyata dan memperlihatkan cat di dalam kamar. Probe dipindah ke bidang dinding padat di antara jendela
  dan pintu.
- **Selftest total 144/144**, console 0 error; `test.html` 12/12.

### Perf L3 (Sedang) — fps / draw call / render ms

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn | 49,2 / 286 / 1,3 | 52,5 / 287 / 1,3 | 56,1 / 287 / 1,2 | 54,1 / 288 / 1,3 |
| kamar-01 | 48,8 / 187 / 0,9 | 47,9 / 188 / 0,9 | 52,1 / 188 / 1,0 | 52,1 / 189 / 0,9 |
| denah-lt1 | 49,6 / 409 / 1,6 | 54,6 / 410 / 1,5 | 56,0 / 410 / 1,5 | 55,3 / 411 / 1,5 |

- Draw call identik dengan L2 di semua pose dan jam. Penghalang hanya digambar di lintasan bayangan, dan geometri
  berlubang tetap tergabung.
- fps headless dibatasi vsync dan berfluktuasi ±4. Render (dengan `gl.finish`) tidak berubah dari L2.

## Fase L4 — Cahaya dalam ruangan siang & malam (`js/lighting/interiorLight.js`, `js/lighting/occluders.js`) — PASS

### Isi cahaya jendela

- **Pool tetap.** Dua `RectAreaLight` dibuat sekali saat muat (`RectAreaLightUniformsLib.init()`). Keduanya hanya
  dipasang di kamar yang sedang ditempati, di muka dalam kusen, menghadap ke dalam, seukuran kaca. Di kamar lain,
  koridor, menu, dan denah intensitasnya 0.
- **Intensitas** = luminansi langit (kurva ketinggian matahari) × faktor pandang langit jendela × transmisi kaca 0,85,
  dikali (1 + 0,6 × max(0, normal jendela · arah matahari)). **Warna** = warna langit (hemisphere langit dari
  skySystem).
- **Faktor pandang langit** dihitung sekali saat muat (42 ms termasuk membangun penghalang). Caranya: 3×3 titik di muka
  luar kusen × 48 sinar hemisfer berbobot kosinus, diuji ke geometri visual yang sudah berlubang. Sinar yang lolos ke
  langit dihitung 1; sinar yang mengenai tanah halaman dihitung 0,3 (pantulan). Hasilnya:

  | Jendela | Pandang langit |
  |---|---|
  | Koridor lantai 1 (koridor tertutup dinding marun) | 0,00 |
  | Koridor lantai 2 (balkon) | 0,40–0,49 |
  | Barat | 0,38–0,60 |
  | Selatan kamar 01 | 0,51 |
  | Bovenlight lantai 2 | 0,26 |

  Dua jendela dengan bobot luas × pandang langit × transmisi terbesar dipakai per kamar:
  - kamar 01: selatan + barat;
  - kamar 02–04: barat + koridor;
  - kamar 05–08: koridor + barat.
- **`occluders.js`** (dipakai juga oleh L6): BVH di atas segitiga visual statis, dengan kriteria yang sama dengan peta
  bayangan (7.600 segitiga, 274 mesh, dibangun ±13 ms).
  - Uji segitiga dua sisi, karena dinding kit berupa bidang DoubleSide; Octree three.js memakai backface culling.
  - Collider `col_*` tidak bisa dipakai karena menutupi jendela.
  - 20.000 sinar ±25 ms.
- **Kembaran Standard.** `RectAreaLight` hanya mengenai `MeshStandardMaterial`, sedangkan dinding dan plafon memakai
  Lambert (Fase F).
  - Mesh gabungan Lambert dan lapisan cat kamar aktif ditukar ke kembaran Standard selama kamar ditempati, lalu
    dikembalikan saat keluar.
  - Warna/tekstur cat disalin di `onBeforeRender`, karena panel kustomisasi bisa mengganti cat saat pemain di kamar.
  - Semua kembaran dipasang di grup tersembunyi supaya ikut `renderer.compile()` saat muat. Masuk/keluar kamar tidak
    menambah program shader (uji 61 → 61).

### Siang tanpa lampu: keseimbangan cahaya dalam ruangan

Siang hari lampu kamar mati. Pengukuran per komponen (render 4 arah dari pusat kamar, 12:00) menunjukkan cahaya di dalam
didominasi dua sumber yang tidak terhalang dinding: env map langit 22 dan hemisphere 19. Isi jendela hanya 1–4
(kamar 01: 10). Akibatnya kamar tampak datar dan kebiruan. Penyesuaiannya:

- **Env map di dalam kamar** × 0,2 (sebelumnya 0,45).
- **Hemisphere di dalam ruangan** (`HEMI_INDOOR`, pengganti GI): sesuai faktor dalam ruangan yang dihaluskan seperti
  adaptasi mata, warna langit hemisphere dinetralkan dengan luminans tetap × 0,6. Warna "tanah" diganti pantulan lantai
  (langit × 0,6), karena plafon menerima cahaya dari lantai keramik, bukan dari tanah halaman.
- **Luminansi isi jendela** dinaikkan sampai 13 di siang hari. Nilai ini di atas luminansi langit fisik (±0,2–0,3
  dalam satuan ini) karena juga menggantikan pantulan antar-dinding yang tidak dihitung.
- **Exposure dalam ruangan siang** 1,4 → 2,5: mata beradaptasi ke kamar yang lebih redup, jadi pemandangan di luar
  jendela tampak sangat terang, sesuai kenyataan. Kurva dibuat landai, maksimal 0,04/menit, sehingga uji L2 "kurva
  mulus" tetap lolos.
- **Faktor exposure koridor** dipisah per lantai. Lantai 1 tertutup dinding marun diberi 0,8 (seperti di dalam);
  lantai 2 balkon diberi 0,15 (hampir luar). Tanpa pemisahan ini balkon pagi terlalu terang.

### Lampu malam otomatis & jendela menyala

- **Lampu otomatis.** Matahari di bawah −2° → 27 lampu logis menyala: kamar, KM, koridor/tangga, termasuk bohlam
  emissive.
  - Ambang terukur: menit 1064 (alt −2,02°).
  - Warna dari suhu warna: kamar 2900 K, KM 3000 K, koridor 2800 K. Kelvin murni tampak jingga pekat (R/B 2,1 di
    layar), jadi diberi adaptasi putih mata parsial 45 %. Hasilnya R/B 1,55–1,65: hangat, tidak oranye.
  - Intensitas tidak diubah.
- **Saklar menimpa sampai pergantian siang ↔ malam berikutnya.** Contoh:
  - mematikan lampu malam hari → tetap mati sampai pagi, lalu malam berikutnya menyala otomatis lagi;
  - menyalakan siang hari → menyala sampai malam (tetap menyala otomatis), lalu mati pagi.
- **Jumlah PointLight tetap.** Pool Fase F hanya memasang lampu logis yang hidup. Siang hari 0 slot menyala, malam 4
  (kolom "PointLight aktif" di `tools/perf.mjs` kini menghitung slot dengan intensitas > 0).
- **Jendela menyala dari luar.** Kaca jendela tiap kamar (barat, selatan, koridor, kedua lapis bovenlight) memakai
  salinan material kaca per kamar, dibuat di `openings.js` sebelum merge (aturan #3).
  - Kaca kamar yang lampunya hidup diberi emissive hangat 2800 K × 2,4, memudar antara matahari +3° dan −4°.
  - Dilihat dari dalam kamar itu sendiri hanya 15 % (sebagai pantulan).
- **Draw call.** Kaca koridor kini tergabung per kamar (+6 mesh). Kaca transparan DoubleSide digambar three.js dua
  lintasan; panel datar cukup satu (`forceSinglePass`). Totalnya draw call justru turun 3–4 dibanding L3.

### Temuan: program shader hilang setelah konteks WebGL pulih

- Uji L4 menemukan bintang dan bulan dikompilasi mendadak saat pertama tampil (program 51 → 53). Selisihnya ada di
  satu kunci cache: `numClippingPlanes` 1 vs 0.
- Sebabnya: di Chrome headless konteks WebGL hilang lalu pulih ±1 s setelah mulai, dan three.js membuang semua program.
  Setelah pulih hanya pemanasan denah yang berjalan lagi.
  - Pemanasan itu render + `compile()` dengan bidang potong, lalu render tanpa bidang potong.
  - Render terakhir hanya mencakup objek yang terlihat, jadi varian tanpa bidang potong untuk bintang, bulan, dan
    kembaran Standard tidak pernah dibuat.
- Perbaikan: `compile()` sekali lagi setelah render tanpa bidang potong (`denah.js`). Ini juga berlaku untuk reset GPU
  di browser biasa.

### Kriteria lulus

- **12:00 tanpa sinar langsung & tanpa lampu, kamar cukup terang.** Kecerahan tampil rata-rata 4 arah (kanvas setelah
  exposure + ACES): kamar 02 = 127, kamar 06 = 147. Syarat ≥ 110.
- **20:00 gelap di luar, hangat di dalam.**
  - Kamar 06 = 89 dengan R/B 1,77.
  - Halaman = 43.
- **Tidak ada lampu yang ditambah/dihapus saat runtime.**
  - Komposisi tetap: Hemisphere 1, Directional 1, PointLight 4, RectAreaLight 2.
  - Pengecualian: preset Rendah menyembunyikan dua `RectAreaLight` (isi cahaya jendela mati, kembaran tidak dipasang).
    Ganti preset memang sudah mengompilasi ulang material karena status bayangan berubah.

### Uji (grup selftest `interior`, 7 uji)

Posisi/ukuran/arah isi cahaya, kembaran Standard, ambang lampu otomatis & warna, urutan saklar 9 langkah, kaca menyala,
kriteria kecerahan tampil, serta jumlah lampu/program tetap + preset Rendah.

Dua uji lama disesuaikan:

- **Uji L2 "adaptasi mata"** kini dimulai dari halaman. Koridor lantai 1 sudah beradaptasi hampir seperti di dalam
  (2,18 → 2,47).
- **Uji cat (Fase H)** semula gagal. Kembaran Standard lapisan cat baru menyalin warna di frame berikutnya; sekarang
  disalin di `onBeforeRender`.

**Selftest total 151/151**, console 0 error; `test.html` 12/12.

### Perf L4 (Sedang) — fps / draw call / render ms (PointLight menyala)

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn | 49,2 / 283 / 1,2 (0) | 53,5 / 284 / 1,2 (0) | 55,0 / 284 / 1,3 (0) | 54,3 / 285 / 1,2 (4) |
| kamar-01 | 52,0 / 183 / 0,9 (0) | 54,6 / 184 / 1,0 (0) | 55,4 / 184 / 0,9 (0) | 54,9 / 185 / 1,2 (4) |
| denah-lt1 | 51,3 / 405 / 1,5 (0) | 54,5 / 406 / 1,5 (0) | 55,2 / 406 / 1,5 (0) | 54,0 / 407 / 1,5 (4) |

Waktu render sama dengan L3, walau di kamar ada dua `RectAreaLight` dan dinding Standard.

### Batasan

- **`RectAreaLight` tidak memberi bayangan.** Cahaya isi jendela ikut mengenai permukaan Standard di belakang dinding
  kamar, mis. lantai KM kamar itu dan lantai koridor yang terlihat lewat jendela koridor. Efeknya kecil karena hanya
  aktif di kamar yang ditempati.
- **Koridor lantai 1 siang hari.** Lampu mati (sesuai soal) dan koridor tertutup, jadi dinding marun yang gelap
  (albedo ±0,06) tampak hampir hitam.
  - Ini benar secara fisik tanpa GI; menaikkan hemisphere/exposure tidak cukup (sudah dicoba).
  - Pilihan bila tim menginginkan: lampu koridor lantai 1 menyala siang, atau saklar koridor.
- **Satuan cahaya.** Luminansi isi jendela, `HEMI_INDOOR`, dan exposure adalah nilai penyetelan visual (pengganti GI),
  bukan besaran fotometri.

## Fase L5 — Berkas cahaya (light shaft) murah (`js/lighting/lightShafts.js`) — PASS

God rays post-processing tidak dipakai. Berkas dibuat dari geometri di kamar yang sedang ditempati:

- **Jendela tersinari.** Untuk tiap jendela kamar aktif yang menghadap matahari (n · arah matahari > 0), 3×3 titik di
  muka luar kusen diuji searah matahari ke BVH penghalang L4 (`occluders.js`). Fraksi titik yang lolos menjadi kecerahan
  berkas jendela itu (warna verteks). Fase L6 memakai uji yang sama untuk analisis matahari.
- **Prisma.** Empat sudut kaca di muka dalam kusen diproyeksikan searah sinar sampai mengenai lantai/dinding/perabot
  (sinar ke BVH, maks 12 m). Prisma digambar sebagai 4 sisi + 2 irisan dalam bersilang supaya tetap bervolume dilihat
  dari arah mana pun. Semua jendela memakai **satu mesh** (buffer tetap 48 segiempat, `setDrawRange`), jadi tidak ada
  geometri/objek baru saat runtime.
- **Material.** `MeshBasicMaterial`, `transparent`, `AdditiveBlending`, `depthWrite: false`, `DoubleSide`
  (`forceSinglePass`; aditif tidak bergantung urutan), tanpa kabut, tanpa bayangan/raycast. Teksturnya `CanvasTexture`
  gradien abu-abu prosedural: memudar menjauhi jendela dan di tepi berkas. Warnanya mengikuti warna matahari.
- **Opacity = f(ketinggian matahari)** (`LIGHTING.SHAFTS.OPACITY`): 0 di cakrawala, puncak 0,3 di 8°, 0,26 di 20°, lalu
  menipis ke 0,05 di 65°. Nilainya dikalikan intensitas matahari relatif, sehingga fajar/senja tipis.
  - Pagi, kamar 05, 07:00 (alt 25°): 0,22.
  - Sore, kamar 06, 16:30 (alt 15°): 0,28.
  - Siang, kamar 01, 12:00 (alt 72°): 0,05.
- **Debu.** 150 `Points` (sprite lingkaran lembut, aditif) dibagi ke berkas sebanding volume × fraksi tersinari, dan
  bergerak acak teredam di koordinat prisma sehingga selalu di dalamnya.
- **Bangun ulang** hanya bila arah matahari bergeser > 0,5° atau kamar aktif berganti. Membangun prisma (≤ 9 sinar ×
  jendela + 4 sinar proyeksi) butuh < 0,1 ms.
- **Toggle.** `shafts.setEnabled()` untuk Pengaturan (UI di L7). Preset Rendah selalu mematikan berkas (`shafts: false`).

Gambar: `docs/img/l5_berkas_kamar05_0700.jpg` (jendela koridor timur pagi) dan `docs/img/l5_berkas_kamar06_1630.jpg`
(jendela barat sore).

### Uji (grup selftest `berkas`, 6 uji)

1. **Berkas hanya dari jendela kamar aktif yang tersinari:**
   - kamar 05 07:00: jendela koridor (balkon timur);
   - kamar 06 16:30: jendela barat saja;
   - kamar 01 09:30: jendela selatan;
   - tidak ada berkas di kamar 02 07:00 (koridor lantai 1 tertutup), di kamar 05 20:00, dan di koridor.
2. **Geometri prisma:** sudut di kusen, rusuk sejajar sinar (dot > 0,9999), petak di dalam kamar. Material sesuai soal.
3. **Opacity:** pagi dan sore > 2× siang.
4. **Bangun ulang:**
   - diam 30 frame: 0;
   - +0,5 menit: 0;
   - +3 menit (0,75°): 1;
   - pindah kamar: 1.
5. **Debu:** 150/150 titik di dalam prisma.
6. **Toggle & preset Rendah** mematikan berkas; jumlah lampu dan program shader tetap.

**Selftest total 157/157**, console 0 error; `test.html` 12/12.

### Perf L5 (Sedang) — fps / draw call / render ms

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn | 48,4 / 283 / 1,2 | 55,3 / 284 / 1,2 | 56,3 / 284 / 1,2 | 55,6 / 285 / 1,3 |
| kamar-01 | 50,6 / 183 / 1,0 | 56,2 / 186 / 1,0 | 55,9 / 186 / 1,0 | 56,3 / 185 / 0,9 |
| denah-lt1 | 50,5 / 405 / 1,5 | 53,6 / 406 / 1,5 | 54,7 / 406 / 1,5 | 54,3 / 407 / 1,6 |

Kamar 01 di 12:00/16:30 +2 draw call: berkas jendela selatan/barat dan debu. Waktu render tidak berubah.

### Batasan

- Berkas tidak terpotong oleh perabot di tengah jalur. Petaknya berhenti di permukaan pertama yang dikenai sudut kaca
  (lantai, dinding, atau perabot), tetapi prisma tetap lurus. Untuk jendela kamar ukurannya cukup.
- Karena aditif dan tanpa uji kedalaman tulis, berkas tampak sedikit lebih terang bila dilihat memanjang sejajar sinar
  (beberapa lapisan bertumpuk). Opacity disetel untuk sudut pandang dari dalam kamar.

## Fase L6 — Profil cahaya kamar (`js/lighting/sunAnalysis.js`, `js/lighting/lightMeter.js`, `js/data/lightCopy.js`) — PASS

### 1. Jam sinar matahari langsung

Polanya seperti simulator sinar matahari gedung:

- **Titik sampel.** Tiap jendela kamar (selatan, barat, koridor, bovenlight) diberi grid 3×3 titik di bidang kaca
  (pusat sel, di muka luar kusen +1 cm, sehingga kusen/kaca jendela itu sendiri tidak menghalangi).
- **Waktu.** Pukul 05:30–18:30 tiap 6 menit (131 sampel). Arah matahari diambil dari `getSunPosition` (SunCalc, lokasi
  dan `BUILDING_ROTATION_DEG` dari config).
- **Aturan lewati.** Sampel dilewati bila ketinggian semu ≤ 0° atau sinar datang dari belakang jendela
  (normal luar · arah matahari ≤ 0).
- **Raycast.** Ke BVH geometri visual yang sama dengan bayangan (`occluders.js`, L4). `staticOctree` tidak dipakai
  karena collider `col_*` dinding menutupi jendela, dan Octree three.js memakai backface culling, padahal dinding kit
  berupa bidang dua sisi. Ceruk dinding, teritis atap, pelat balkon, pagar, tangga, dan dinding koridor tetap
  menghalangi.
- **Aturan jendela "kena sinar".** Jendela dihitung kena sinar bila ≥ 2 dari 9 titik tersinari selama ≥ 2 sampel
  berturut-turut. Sinar sesaat yang lolos lewat celah sambungan model dibuang (BLENDER_ISSUES #13). Kamar kena sinar
  bila salah satu jendelanya kena sinar. Celah 1 sampel (mis. bayangan tiang) tidak memecah interval.
- **Hasil per kamar.**
  - interval sinar langsung (mis. "14:06–17:18") dan interval per jendela;
  - total jam;
  - persentase luas bukaan yang tersinari tiap sampel;
  - jam-bukaan per periode;
  - label **Pagi** (06–10) / **Siang** (10–14) / **Sore** (14–18), atau "Tidak kena sinar langsung". Label diambil
    dari periode dengan jam-bukaan terbanyak; periode kedua ikut disebut bila ≥ 50 %.
- **Kinerja.** Dihitung sekali per tanggal untuk 8 kamar, lalu di-cache: 14–27 ms, ±14.000 sinar. Batas soal 300 ms,
  jadi tidak perlu Web Worker.

| Kamar (jendela) | 21 Juni | 21 Desember |
|---|---|---|
| 01 (selatan + barat) | Sore · 14:06–17:18 | Siang & Sore · 05:30–05:42, 07:54–17:36 |
| 02–04 (barat; jendela koridor lt 1 tertutup) | Sore · 14:06–17:18 (04: Siang & Sore 11:36–17:18) | Sore · 11:30–17:36 |
| 05–08 (koridor balkon timur + barat) | Pagi · 05:42–09:36, 11:36–17:18 | Pagi · 05:30–09:24, 11:30–17:36 |

Di Surabaya (7,26° LS) matahari siang Juni ada di utara dan Desember di selatan. Jendela selatan kamar 01 hanya kena
sinar di Desember (10,1 jam), dan sudut sinar sore di jendela barat bergeser.

### 2. Pengukur terang — indeks relatif hasil render, bukan lux

- **Cara mengukur.** Dari tengah lantai kamar tidur, 1,2 m di atas lantai, 4 arah horizontal (FOV 90°) dirender ke
  render target 64×64 lalu dibaca dengan `readRenderTargetPixels`.
  - Rata-rata luma tampil (setelah exposure + ACES + sRGB) ÷ 0,75 → indeks 0–100.
  - Label Gelap < 25 ≤ Redup < 50 ≤ Cukup < 72 ≤ Terang (`LIGHTING.METER`).
  - Diukur di 07:00, 12:00, 16:30, 20:00 dengan lampu murni otomatis: siang 0 lampu, 20:00 27 lampu. Saklar pemain
    tidak ikut.
  - On-demand per kamar, di-cache per tanggal + preset.
- **Supaya bisa dibandingkan:**
  - exposure = adaptasi mata di dalam kamar pada jam itu, sama untuk semua kamar pada jam yang sama;
  - perabot kamar disembunyikan supaya tata letak acak tidak mengubah profil dan kamera tidak terjebak di lemari;
  - pintu kamar ditutup, lapisan cat tetap tampil;
  - berkas cahaya L5 dan karakter pemain disembunyikan;
  - bidang potong dan penguat hemisphere denah dilepas.
- **Isolasi dari tampilan pemain.** Selama pengukuran, subsistem pencahayaan melihat "pemain di kamar n, mode main"
  (zona, region bayangan, isi cahaya jendela, pool lampu di titik ukur) lewat tampilan zona yang `here`-nya bisa
  ditimpa. Jam dipindah tanpa event (`time.set({ silent })`). Semuanya dikembalikan dalam tugas JS yang sama:
  - jam, exposure dan faktor dalam ruangan (adaptasi mata);
  - saklar beserta override pemain;
  - lampu, region bayangan, pool lampu;
  - visibilitas objek dan rotasi pintu.

  Hasilnya, piksel layar sebelum/sesudah sama (uji).
- **Tanpa program shader baru.** Render target three.js r163 biasanya digambar tanpa tone mapping dan dalam ruang
  linear, sehingga setiap material butuh varian program baru (kompilasi saat pertama mengukur). Render target pengukur
  ditandai `isXRRenderTarget` dengan `colorSpace` sRGB. Dalam r163 tanda ini hanya memengaruhi dua parameter program
  (`toneMapping`, `outputColorSpace`), sehingga program yang dipakai sama persis dengan layar (uji: program 65 → 65).
  Tipe float mencegah enkode sRGB ganda (`SRGB8_ALPHA8` hanya untuk UnsignedByte).
- **Biaya.** ±11 ms per jam ukur bila sinkron (±45 ms per kamar). Tanpa `sync`, satu jam ukur per frame: 4 frame,
  masing-masing ±11–17 ms tambahan.

Hasil preset Sedang, 21 Desember (indeks):

| Kamar | 07:00 | 12:00 | 16:30 | 20:00 (lampu) |
|---|---|---|---|---|
| 01 | 85 Terang | 92 Terang | 80 Terang | 58 Cukup |
| 02–04 | 70 Cukup | 77 Terang | 66 Cukup | 62 Cukup |
| 05–08 | 76 Terang | 82 Terang | 71 Cukup | 62 Cukup |

Urutannya masuk akal: kamar 01 (jendela selatan besar) paling terang, lalu lantai 2 (jendela balkon), lalu lantai 1
(jendela koridor tertutup). Ambang dikalibrasi pada render ini. Di preset Rendah (tanpa isi jendela & env map) angka
siang lebih rendah, jadi bandingkan dalam satu preset.

### 3. Teks rekomendasi (`js/data/lightCopy.js`)

Aturan teks dipisah dari logika:

- kalimat utama per periode dominan, dengan interval pada periode itu;
- kalimat "Tidak kena sinar langsung" bercabang menurut indeks siang (Gelap/Redup → "butuh lampu di siang hari");
- jendela lain yang menambah sinar di luar interval utama;
- saran dari indeks siang/malam;
- keterangan "Indeks relatif hasil render, bukan lux."

Contoh kamar 02, 21 Des: "Kena matahari sore 11:30–17:36 → siang hari cenderung lebih hangat. Cocok untuk yang kuliah
pagi." Kamar 06: "Kena matahari pagi 05:30–09:24 → … Jendela barat juga kena sinar 11:30–17:36."
`lightingSystem.profile(n, tanggal)` menggabungkan ketiganya untuk UI (L7).

### Uji (grup selftest `profil`, 10 uji)

1. 8 kamar < 300 ms dan cache per tanggal.
2. Aturan lewati (0 pelanggaran): jendela barat hanya ≥ 11:30, jendela timur ≤ 12:00, jendela koridor lantai 1 0 jam.
3. **Kriteria**: profil 01/02/06 berbeda.
4. **Kriteria**: 21 Jun ≠ 21 Des.
5. Berkas L5 = jendela tersinari menurut analisis.
6. Pengukur: 4 jam, indeks dan label, lampu otomatis, tanpa program/lampu baru.
7. Tampilan pemain tidak berubah: jam, exposure, override saklar, lampu, bayangan, pool, piksel.
8. Diukur dari Denah: hasil sama, bidang potong dan penguat kembali.
9. Cache + mode async 4 frame.
10. Teks rekomendasi.

**Selftest total 167/167**, console 0 error; `test.html` 12/12.

### Perf L6 (Sedang) — fps / draw call / render ms

Pengukur hanya berjalan on-demand, analisis matahari dihitung saat pertama diminta, jadi angka per frame sama dengan
L5.

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn | 51,1 / 283 / 1,2 | 54,0 / 284 / 1,2 | 56,5 / 284 / 1,2 | 56,1 / 285 / 1,2 |
| kamar-01 | 51,6 / 183 / 1,0 | 56,2 / 186 / 0,9 | 56,5 / 186 / 1,0 | 55,7 / 185 / 0,9 |
| denah-lt1 | 49,2 / 405 / 1,6 | 54,3 / 406 / 1,5 | 54,3 / 406 / 1,5 | 54,2 / 407 / 1,5 |

### Batasan

- **Bukan lux.** Indeks adalah rata-rata kecerahan tampil hasil render (dengan pengganti GI dari L4), hanya untuk
  membandingkan kamar dan jam dalam satu preset.
- **Asumsi orientasi.** Jam sinar bergantung pada `BUILDING_ROTATION_DEG` (asumsi: sumbu −Z scene = utara). Bila
  gedung sebenarnya diputar, ubah angka itu dan hasil akan menyesuaikan.
- **Penghalang.** Hanya geometri gedung + tanah. Pohon/bangunan tetangga di luar model tidak ada. Tirai dan kaca
  tidak mengurangi "kena sinar".

## Fase L7 — UI waktu & integrasi (`js/ui/timeUI.js`) — PASS

- **HUD jam (pojok kanan atas).**
  - Isinya: jam WIB, ikon matahari (siang) / bulan (matahari ≤ 0°), tanggal, dan kecepatan (`0×`/`1×`/`10×`/`jeda`).
  - DOM hanya diperbarui saat menit tampil berubah.
  - Klik atau `T` membuka panel waktu.
  - Panel debug lil-gui digeser ke bawah jam.
- **Panel waktu (`T`):**
  - slider 00:00–24:00 (tiap menit);
  - lompat **Pagi 07:00 · Siang 12:00 · Sore 16:30 · Malam 20:00**;
  - kecepatan **0× / 1× / 10×** dan **Jeda/Lanjut**;
  - tanggal **Hari ini · 21 Juni · 21 Desember**;
  - info ketinggian matahari, jam terbit, dan jam terbenam.

  Di mode tur panel ini modal (`waktu`): pointer lock dilepas, gerak pemain berhenti, `T`/`Esc` menutup lalu kursor
  dikunci lagi. Menu jeda tidak ikut terbuka. Lompat jam memanggil `settle()` (env map, exposure, bayangan, lampu
  langsung sesuai), sedangkan menyeret slider membiarkan adaptasi mata berjalan.
- **Pintasan `[` / `]`:** −30 / +30 menit di tur (juga saat panel terbuka) dan di denah. Tidak aktif di menu utama.
- **Kartu "Profil Cahaya Kamar 0X"** (kiri atas, karena kanan atas dipakai jam + panel debug dan kanan bawah dipakai
  popup info perabot):
  - Muncul sekali per kamar per tur saat pemain masuk kamar.
  - Isinya: label Pagi/Siang/Sore, jam sinar langsung + total jam, 4 bar indeks terang (07:00/12:00/16:30/20:00,
    diwarnai per label), teks rekomendasi, dan "Indeks relatif hasil render, bukan lux."
  - Tombol **Lihat jam 07:00 / 12:00 / 16:30 / 20:00** langsung melompatkan waktu. Saat kursor terkunci, tombolnya
    dipetakan ke `1`–`4`; `X` menutup kartu.
  - Pengukur terang berjalan saat kartu muncul (4 frame); bar menampilkan "…" sampai hasilnya ada.
  - Kartu tidak muncul otomatis di mode alat uji (`?uji`) supaya angka perf tidak terganggu.
- **Denah 3D:**
  - bilah waktu di bawah tengah (slider, 4 tombol jam, pilihan tanggal);
  - tooltip hover kamar diberi ringkasan profil cahaya (label, jam sinar langsung, 4 bar kecil);
  - kamar yang belum diukur diukur on-demand, lalu tooltip digambar ulang (`denah.refreshTip`). Pengukur tidak
    terpengaruh bidang potong denah (uji L6).
- **Pengaturan → "Pencahayaan & waktu"** (disimpan di localStorage):
  - berkas cahaya on/off;
  - pantulan langit (env map) on/off, lewat intensitas 0 tanpa kompilasi ulang;
  - kualitas bayangan Ikut preset / 1024 / 2048 (`shadows.setMapOverride`; denah tetap 2048);
  - kecepatan waktu awal 0× / 1× / 10×.

  Preset Rendah mematikan berkas cahaya, env map, dan isi cahaya jendela; kotak centang dikunci dengan catatan.
- **Kredit:** SunCalc (BSD-2), langit Preetham (three `Sky`), Kelvin Tanner Helland, dan referensi Step 3
  (discourse 48043/62402/66430, Discover three.js, Building Sunlight Simulator, SunForm, RadVR, three-bvh-csg sebagai
  alternatif yang tidak dipakai). Petunjuk kontrol ditambah `T`, `[ / ]`, `1–4`.

Gambar:

- `docs/img/l7_kartu_profil_kamar06.jpg`
- `docs/img/l7_panel_waktu.jpg`
- `docs/img/l7_denah_profil.jpg`
- `docs/img/l7_pengaturan.jpg`

### Uji (grup selftest `waktuUI`, 8 uji, semuanya lewat DOM/tombol keyboard)

1. HUD: posisi kanan atas, jam/WIB/tanggal/kecepatan, ikon bulan malam hari.
2. Panel: slider → 14:05, 4 tombol lompat, 3 kecepatan, jeda/lanjut, 3 tanggal; `T` dan `Esc` menutup tanpa menu jeda.
3. `[ / ]` di tur, di panel, dan di denah; tidak di menu utama.
4. Kartu kamar 03:
   - judul, 4 bar berangka, rekomendasi;
   - tombol `2` → 12:00, tombol 20:00;
   - keluar kamar → sembunyi; masuk lagi tidak muncul; tur baru muncul; `X` menutup.
5. Denah: slider, tombol, tanggal; hover kamar 02 → "Sore · Sinar langsung 11:30–17:36 · 6,2 jam" + 4 bar.
6. Pengaturan:
   - berkas cahaya dan env map on/off;
   - kualitas bayangan 2048 → peta 2048, kembali ke 1024;
   - kecepatan 10× tersimpan;
   - preset Rendah mematikan semuanya.
7. Kredit dan petunjuk kontrol.
8. Tanpa lampu/program shader baru (65 → 65).

**Selftest total 175/175**, console 0 error; `test.html` 12/12.

### Perf L7 (Sedang) — fps / draw call / render ms

UI berupa DOM, jadi draw call dan waktu render tidak berubah.

| Pose | 07:00 | 12:00 | 16:30 | 20:00 |
|---|---|---|---|---|
| koridor-spawn | 47,1 / 283 / 1,3 | 55,3 / 284 / 1,2 | 55,6 / 284 / 1,2 | 55,6 / 285 / 1,2 |
| kamar-01 | 49,7 / 183 / 1,0 | 55,1 / 186 / 0,9 | 55,0 / 186 / 0,9 | 55,8 / 185 / 0,9 |
| denah-lt1 | 50,5 / 405 / 1,5 | 54,0 / 406 / 1,6 | 53,7 / 406 / 1,5 | 55,0 / 407 / 1,6 |

**Koreksi (L8):** dugaan "pemanasan setelah konteks WebGL pulih" salah. Yang lebih rendah adalah slot pertama
**tiap** pose, dan justru angka itulah yang tunak. Slot berikutnya terdongkrak clock GPU dari pengukur render ms slot
sebelumnya. Lihat Fase L8 → Koreksi metodologi fps.

## Fase L8 — Performa, dokumentasi, bukti — PASS

Tabel akhir, target, tangkapan layar, arsitektur, dan keputusan teknis ada di **Ringkasan akhir** di awal laporan.
Bagian ini mencatat cara angka itu didapat.

### Koreksi metodologi fps

- **Gejala.** Di semua tabel L1–L7, slot jam pertama tiap pose (07:00) selalu ±5–10 fps lebih rendah. Saat urutan
  `--jam` dibalik (12:00 dulu), yang turun pindah ke 12:00 (koridor 43,1 vs 07:00 55,2). Jadi penyebabnya urutan
  pengukuran, bukan jamnya.
- **Penyebab.** Pengukur render ms (30× `render` + `gl.finish` di akhir tiap slot) menaikkan clock GPU, yang baru
  turun lagi setelah ±10 s. Diukur dengan `nvidia-smi` tiap 0,5 s di kamar-01 12:00, preset Sedang:
  - beban tunak game: P0, 990–1185 MHz, utilisasi 30–49 %; fps per detik 45,9–49,9;
  - tepat setelah burst: 2055 → 2025 → 1515 → 1395 → 1290 → 1200 → 1125 → 1095 → 1065 → 1035 → 1005 MHz, dengan fps
    per detik 58,8 → 58,4 → 54,3 → 52,1 → 50,5 → 49,7 → 49,7 → 49,3 → 48,6 → 47,5 → 45,5.

  Slot ke-2 dst. diukur ±1,2 s setelah burst slot sebelumnya, jadi ikut terdongkrak. Slot pertama tiap pose (setelah
  jeda 2,5 s + 1,2 s) adalah angka tunak yang benar.
  - Membuang satu jendela ukur, atau menunggu 6,5 s, tidak cukup (sudah dicoba).
  - JS per frame sama di semua slot (`pemain` 0,27 + `interaksi` 0,3 + `render` 2,4–2,65 ms), jadi selisihnya ada di
    luar kode game.
- **Perbaikan alat:**
  - `tools/perf.mjs --cool 10000` (bawaan): tiap jendela fps menunggu 10 s sejak burst terakhir. Dengan urutan dibalik,
    semua slot kini setara: koridor 45,8 / 50,6 / 50,7 / 49,9; kamar-01 49,4 / 48,1 / 47,5 / 47,0; denah 48,1 / 48,7 /
    47,7 / 48,2;
  - opsi baru `--vsync`: frame dipacu 60 Hz seperti jendela sungguhan. `tools/cdp.mjs` mendapat opsi `vsync` dan
    `extraArgs`.
- **Akibat ke laporan:**
  - fps slot ke-2 dst. di tabel L1–L7 terlalu tinggi ±5–10 fps; draw call, segitiga, dan render ms tetap valid;
  - angka Step 2 (55–61 fps) juga terdongkrak. Dengan metode baru kode Step 2 = 43,9–50,8 fps; catatan sudah
    ditambahkan di `STEP2_REPORT.md`;
  - penjelasan "pemanasan setelah konteks WebGL pulih" di L7 salah dan sudah dikoreksi.

### Pembanding (Sedang, 1920×1080 @ DPR 1,25, keadaan tunak)

| Pose | Step 3 fps (4 jam) | Step 2 fps (2 run) | Step 3 `--vsync` | Step 2 `--vsync` | Draw call S3 / S2 | Segitiga S3 / S2 | Render ms S3 / S2 |
|---|---|---|---|---|---|---|---|
| koridor-spawn | 45,4–51,1 | 43,9 / 44,4 | 46,2–51,0 | 43,2 | 283–285 / 285 | 2.827.012 / 2.826.758 | 1,2–1,3 / 1,1 |
| kamar-01 | 47,3–48,6 | 45,9 / 45,7 | 47,1–49,2 | 45,3 | 183–186 / 186 | 912.286 / 912.176 | 0,9–1,0 / 0,8 |
| Denah 3D lt 1 | 47,9–48,9 | 49,2 / 50,8 | 47,0–48,1 | 50,8 | 405–407 / 408 | 5.001.728 / 5.001.522 | 1,5–1,6 / 1,3 |

- **Sumber Step 2:** commit `d61db66` (`feat/step2-game`), dijalankan dari worktree sementara di port 8124 dengan
  `tools/perf.mjs` yang sama. Tanpa sistem waktu, jadi satu slot per pose; PointLight Step 2 selalu menyala 4.
- **Tambahan biaya Step 3:** 110–254 segitiga (langit, bulan, berkas) dan 0,1–0,3 ms render GPU. Draw call sama atau
  lebih sedikit.
- **`--vsync`** (frame dipacu 60 Hz) memberi angka yang hampir sama.
- **Halaman WebGL hampir kosong** (1 segitiga layar penuh) di harness yang sama: 57–73 fps tanpa vsync, 60 dengan
  vsync. Preset Rendah justru ±100 fps. Artinya laju frame headless lebih ditentukan latensi pipeline dan clock GPU
  daripada beban scene.

### Preset Rendah & batas bawah tanpa GPU

- **Lintasan render per frame.** Panggilan `renderer.render` dihitung per frame rAF di koridor & kamar-01 (07:00 /
  12:00 / 16:30 / 20:00, preset Rendah). Hasilnya tepat 1 per frame: tanpa lintasan bayangan, tanpa update env map,
  tanpa render target tambahan.
- **SwiftShader** (render CPU, `--nogpu`), Rendah, 1280×720 @ DPR 1:

  | Pose | Step 3 fps (07:00 / 12:00 / 16:30 / 20:00) | Step 3 render ms | Step 2 fps | Step 2 render ms |
  |---|---|---|---|---|
  | koridor-spawn | 7,4 / 14,5 / 7,1 / 22,0 | 124–128 | 7,6 | 126 |
  | kamar-01 | 6,5 / 5,0 / 5,0 / 5,0 | 133–147 | 10,6 | 133 |
  | Denah 3D lt 1 | 0,5 / 3,8 / 3,8 / 3,7 | — | 2,8 | — |

  - fps SwiftShader sangat berfluktuasi: di koridor 7,1–22,0 fps walau render ms tetap 124–128.
  - Pembanding yang stabil adalah render ms: Step 3 ≈ Step 2 (kamar ≤ +11 %).
  - Render ms denah tidak bermakna di SwiftShader (median ±3,6 ms, p90 ±250 ms).

### Bukti & uji

- Tangkapan layar `docs/img/light_01_*.png` dan `light_06_*.png` dibuat headless dengan pose dan jam tetap (lihat
  Ringkasan akhir).
- Uji akhir: selftest 175/175, `test.html` 12/12, console 0 error. Grup Step 3: `waktu`, `langit`, `bayangan`,
  `interior`, `berkas`, `profil`, `waktuUI`.
