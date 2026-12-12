# Rencana Step 3: siklus waktu & pencahayaan siang–malam

Branch `feat/step3-lighting`, dibuat dari `feat/step2-game` karena Step 3 memakai zona, pool lampu, bayangan sesuai
permintaan, dan menu dari Step 2. Dikerjakan per fase L0→L8 dengan satu commit per fase. Di tiap fase: server jalan,
console 0 error, `node tools/selftest.mjs` lolos, dan fps + draw call dicatat di jam 07:00 / 12:00 / 16:30 / 20:00
(`tools/perf.mjs --jam`).

## Temuan dari kode & kit (memengaruhi desain)

- **Bukaan** (diukur langsung dari mesh kit):

  | Bukaan | Letak | Kondisi dinding |
  |---|---|---|
  | `win_W_*` | Jendela barat, strip tinggi (y 2,5–2,9 m) | Ditempel di `room_wall_W_b` yang **utuh** (2 segitiga). Perlu dilubangi. |
  | `corr_window_k` | Jendela kisi ke koridor | `room_wall_E_b` **sudah berlubang** |
  | `door_vent_k` | Bovenlight pintu | `room_wall_E_c` **sudah berlubang** |
  | `r01_win_*` | Jendela selatan kamar 01 | `r01_wall_S` **sudah berlubang** |
  | `bath_roster` | Roster KM | Ditempel di `bath_wall_back` yang utuh (kotak 1 cm). Perlu dilubangi. |

  Gorden `r01_curtain` menutup penuh jendela kamar 01, jadi gorden "dibuka" (dikumpulkan ke sisi rel).
- **Collider `col_*`** dinding adalah kotak padat 13 cm yang ikut menutupi jendela. Kalau langsung dijadikan penyebar
  bayangan, matahari tidak akan pernah masuk. Penyebar bayangan dibuat dari kotak `col_*` itu: kotak yang menutupi
  bukaan diganti salinan berlubang (Shape + holes, di-extrude setebal kotak). Collider aslinya tidak diubah
  (collision dan raycast interaksi tetap).
- **Koridor**:
  - Koridor lantai 1 tertutup dinding marun di sisi timur, jadi jendela koridor lantai 1 hampir tidak kena matahari.
  - Koridor lantai 2 berupa balkon terbuka ke timur, jadi kamar 05–08 bisa mendapat matahari pagi lewat jendela
    koridor.
  - Jendela barat memberi matahari sore, tetapi diapit volume KM (KM kamar sendiri di selatan, KM kamar sebelah di
    utara). Akibatnya profil per kamar dan per musim memang berbeda.
- **Dinding & lampu**:
  - Dinding dan plafon memakai `MeshLambertMaterial` (Fase F), lantai memakai Standard. `RectAreaLight` hanya
    memengaruhi Standard, jadi dinding/plafon kamar yang ditempati ditukar ke kembaran Standard.
  - three r163 sudah punya `scene.environmentIntensity`, sehingga env map bisa dimatikan tanpa kompilasi ulang.
    `PMREMGenerator.fromCubemap(cube, target)` bisa memakai ulang render target.
  - Shader `Sky` menulis kedalaman = far plane, jadi langit digambar terakhir di antara objek opak dan piksel langit
    yang tertutup tidak dihitung.
- **SunCalc v2.1.4** memakai derajat, azimuth searah jarum jam dari utara, dan ketinggian *apparent* (dengan
  refraksi). v1 memakai radian, azimuth dari selatan ke barat, dan ketinggian geometris. Adapter menormalkan semuanya
  ke ketinggian geometris + apparent dan azimuth utara-searah-jarum-jam dalam radian. Uji L1 juga menjalankan shim
  bergaya v1.

## Arsitektur (`js/lighting/`)

```
timeOfDay ──timechange──▶ skySystem    (Sky, 1 DirectionalLight matahari/bulan, hemi, env map, bintang, bulan, exposure)
    │                    shadows      (penyebar layer 1, frustum dipas ke zona, update dibatasi)
    │                    interiorLight (RectAreaLight ×2 kamar aktif, lampu malam otomatis, jendela menyala)
    │                    lightShafts  (prisma berkas cahaya dari bukaan yang tersinari)
    ▼
sunAnalysis (raycast tiap 6 menit, per tanggal) + lightMeter (render 64×64) ──▶ lightCopy ──▶ UI (HUD, panel T,
                                                                                              denah, kartu kamar)
openings.js: daftar bukaan per kamar + pelubangan dinding + kaca per kamar (dipakai shadows, interior, shafts, analisis)
lightingSystem.js: merangkai semuanya, satu update() per frame dari main.js
```

Aturan tetap #4 (jumlah lampu konstan): setelah muat ada 1 Hemisphere, 1 Directional, pool PointLight, dan pool
RectAreaLight. Semuanya dimatikan dengan `intensity = 0`. Jumlahnya hanya berubah bila preset kualitas diganti, yang
memang sudah mengompilasi ulang material karena status bayangan berubah. Ini dicatat di laporan.

## Fase

| Fase | Isi | Bukti / uji |
|---|---|---|
| L0 | Cek prasyarat (zona, pool lampu, `autoUpdate=false`, ARCH_SCALE); `perf.mjs --jam`; kerangka laporan | Tabel prasyarat + baseline perf |
| L1 | Vendor SunCalc, `timeOfDay.js` (adapter, state, `timechange`, bulan), `__tests__.js` + `test.html` | Uji konsistensi (solar noon maks, sunrise ≈ −0,83°, Surabaya 21 Des/21 Jun, adapter v1/v2, WIB) |
| L2 | `kelvin.js`, `skySystem.js`: Sky + tabel turbidity, matahari/bulan 1 lampu, hemi, PMREM ≤1×/s & >2°, bintang, sprite bulan, exposure + adaptasi | Putaran 05:00→21:00 di 10×: kurva mulus, tidak ada lonjakan frame saat env map diperbarui |
| L3 | `openings.js` (lubang Shape+holes, UV affine dari UV asli, kaca tanpa bayangan), `shadows.js` (penyebar layer 1, frustum zona/gedung, update >0,25°/zona/pintu/R, bias) | Petak cahaya jendela di lantai/dinding, tanpa bocor di sudut |
| L4 | `interiorLight.js`: RectAreaLight ×2 (kamar aktif), lampu otomatis < −2° + saklar menimpa, kaca menyala malam | Siang terang tanpa sinar langsung, malam hangat di dalam, jumlah lampu tetap |
| L5 | `lightShafts.js`: prisma aditif + gradien, opacity f(ketinggian), debu opsional, bangun ulang >0,5° | Berkas cahaya pagi/sore, mati di Rendah |
| L6 | `sunAnalysis.js` (sampel 3×3 per bukaan, 05:30–18:30 tiap 6 menit, octree penghalang berlubang), `lightMeter.js` (4 arah 64×64, indeks 0–100), `lightCopy.js` | Profil berbeda per kamar & per tanggal; < 300 ms untuk 8 kamar |
| L7 | HUD jam, panel waktu (T), `[`/`]`, slider + profil di Denah 3D, kartu kamar sekali per kamar, Pengaturan, Kredit | Uji UI headless |
| L8 | Perf 4 jam × (koridor, kamar, denah), screenshot `light_<kamar>_<jam>.png`, `STEP3_REPORT.md`, README | Laporan akhir |
