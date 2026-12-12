# Laporan Step 4: fitur tambahan

Branch `feat/step4-features` (dari `main` setelah PR #1). Rencana: `docs/STEP4_PLAN.md`.

## Cara mengukur

- **Perf:** `node tools/perf.mjs --set step3 --jam 12:00 --cool 10000 --quality sedang`, Chrome headless dengan GPU
  asli (NVIDIA AD107M), 1280×720, keadaan tunak.
  - Draw call dan segitiga dihitung per frame layar penuh. Sejak F0 alat ini merender lewat `postfx.render()`, jadi
    pass efek (AO) ikut terhitung.
  - Seperti dicatat di Step 3 L8, fps headless tidak membuktikan target ≥ 50 fps di laptop asli. Yang dibandingkan di
    sini adalah selisih sebelum/sesudah tiap fase.
- **Uji:** `node tools/selftest.mjs` (semua grup Step 2–4) dan `node tools/testpage.mjs` (`test.html`, unit test),
  console 0 error.

## Fase F0 — Prasyarat & pipeline render — PASS

Semua prasyarat sudah ada dari Step 2/3, jadi tidak ada versi minimal yang perlu dibuat (tabel lengkap di
`docs/STEP4_PLAN.md`):

- zona pemain: `zones.here`;
- menu utama, jeda, pengaturan;
- preset Rendah/Sedang/Tinggi;
- jam dunia.

Yang ditambah:

- **`js/core/postfx.js`**, satu-satunya tempat render layar.
  - `main.js` memanggil `postfx.render()`. Tanpa efek aktif isinya tetap `renderer.render(scene, camera)`, jadi tanpa
    biaya tambahan.
  - Saat composer berjalan, `renderer.info.autoReset` dimatikan sementara dan info di-reset sekali per frame. Tanpa
    itu, draw call yang terbaca hanya pass terakhir composer (1).
- **`CONFIG.FEATURES`**: 8 flag (`ao`, `booking`, `admin`, `sus`, `cinematic`, `splat`, `weather`, `touch`).
- **`tools/perf.mjs`**: render-ms dan draw call diukur lewat `postfx.render()`.
- **`js/debug/selfTest4.js`**: modul uji Step 4, digabung ke `TESTS`. Grup `postfx` berisi 2 uji.

**Hasil:**
- selftest 177/177;
- `test.html` 12/12;
- console 0 error.

| Pose (12:00, Sedang) | fps sebelum → sesudah | draw call | segitiga |
|---|---|---|---|
| koridor-spawn | 52,1 → 52,8 | 284 → 284 | 2.827.012 |
| kamar-01 | 53,0 → 53,8 | 186 → 186 | 912.286 |
| denah-lt1 | 52,1 → 52,0 | 406 → 406 | 5.001.728 |

## Fase F1 — Ambient occlusion (N8AO) — PASS

### Vendor & import

- `vendor/n8ao/N8AO.js` = `dist/N8AO.js` paket npm `n8ao` 2.1.1, tanpa perubahan. Lisensinya: berkas `LICENSE` di
  paket adalah **CC0 1.0** (package.json menulis ISC). Catatan di `vendor/n8ao/README.md` dan kredit.
- **Hasil pemeriksaan import** (diminta spesifikasi):
  - `three` → sudah di-vendor.
  - `three/examples/jsm/postprocessing/Pass.js` → importmap baru `"three/examples/jsm/": "./vendor/three/addons/"`.
    URL hasilnya sama dengan `three/addons/...`, jadi N8AO dan `EffectComposer` memakai **kelas `Pass` yang sama**.
  - **`postprocessing` (pmndrs)** → hanya dipakai `N8AOPostPass`. Pustaka itu tidak di-vendor. Importmap memetakannya
    ke `vendor/n8ao/postprocessing-stub.js` yang hanya mengekspor kelas `Pass` kosong; kalau `N8AOPostPass` tetap
    dipakai, stub itu melempar error yang jelas. Proyek memakai `N8AOPass` (three).
- Addon three r163 yang di-vendor: `EffectComposer`, `Pass`, `ShaderPass`, `MaskPass`, `OutputPass`, `RenderPass`,
  `CopyShader`, `OutputShader`, `FXAAShader`. `three.module.js` dari npm 0.163.0 identik byte-per-byte dengan yang sudah
  ada. `vendor/three/LICENSE` ditambahkan.

### Pipeline (`js/render/ao.js`)

```text
EffectComposer → N8AOPass(scene, camera, w, h)   scene → target HalfFloat linear, AO + denoise (tanpa RenderPass)
               → OutputPass                      tone mapping ACES + exposure Step 3 + sRGB, satu kali
               → OverlayPass                     berkas cahaya & debu Step 3 di ruang tampilan (lihat di bawah)
               → FXAA                            antialias (MSAA hardware hilang karena scene di render target)
```

| Keputusan | Alasan |
|---|---|
| `gammaCorrection = false` | OutputPass sudah mengonversi ke sRGB. Diuji: luminans rata-rata jalur composer tanpa AO vs render langsung beda **0,1 %** (gamma dobel akan memucatkan gambar jauh lebih besar). |
| `aoRadius 0.5`, `distanceFalloff 1.0`, `intensity 2.5`, `setQualityMode('Medium')` sekali | Angka spesifikasi. Sampel/denoise tidak diubah setelah start, sehingga shader AO tidak dikompilasi ulang. |
| Rendah mati · Sedang `halfRes` · Tinggi penuh | Kunci `ao` di `QUALITY.PRESETS`. Composer dibuat malas: preset Rendah tidak pernah membuat render target AO. Ada juga kotak centang "Ambient occlusion" di Pengaturan. |
| **Deteksi transparansi N8AO dimatikan** | Bawaannya, N8AO menelusuri **seluruh scene tiap frame** dan menyalakan `transparencyAware` karena ada kaca. Akibatnya objek transparan dirender ulang ke 2 target tambahan (+±20 draw call) dan komposit-nya menghapus berkas cahaya aditif. AO sekarang dihitung dari kedalaman objek opak saja. |
| **OverlayPass untuk berkas cahaya** | Berkas cahaya Step 3 (L5) disetel dengan blending aditif di ruang tampilan (shader layar: tone mapping + sRGB, lalu dijumlah). Di jalur AO, blending terjadi di ruang linear sebelum tone mapping, sehingga berkas hampir tak terlihat (terlihat di screenshot pertama). Berkas & debu kini dipindah ke layer 4 selama jalur AO aktif. Setelah OutputPass, kedalaman scene disalin dari target N8AO (berkas tetap tertutup dinding), lalu keduanya dirender dengan program layar (trik `isXRRenderTarget` + sRGB dari pengukur terang L6). Hasilnya: kontribusi berkas ke luminans +3,41 vs +3,66 tanpa AO, tanpa program shader baru. |
| FXAA setelah OutputPass | README N8AO: "hardware antialiasing does NOT work with ambient occlusion". FXAA adalah pass 1 draw call (SMAA butuh 3 pass). |
| Ukuran ikut resize & resolusi dinamis | Tiap frame dicek ukuran + pixel ratio renderer, lalu `composer.setPixelRatio/setSize` (ikut ke `n8ao.setSize`) dan resolusi FXAA. Diuji dengan pixel ratio 0,8. |
| Warmup shader render target | Varian shader render target (tanpa tone mapping, keluaran linear) disiapkan di balik layar muat (29 program, ±20 ms). Denah juga menyiapkan varian bidang potongnya, sehingga toggle AO tidak memicu kompilasi. |
| `F6` (debug) + folder lil-gui "AO (F6)" | Membandingkan nyala/mati. Tampilan: Combined / AO / No AO / Split; intensitas & radius bisa digeser. |

Kaca jendela di jalur AO sedikit lebih terang (luminans rata-rata pandangan ke jendela +3 %), karena kaca transparan
juga di-blend di ruang linear. Kaca tidak dipindah ke overlay karena perlu ditutup objek di belakangnya, dan
selisihnya kecil.

### Bukti visual

Kamar 01, 21 Desember 16:30, first person, Sedang:

| Tanpa AO | Dengan AO | Buffer AO saja (lil-gui "AO") |
|---|---|---|
| ![](img/ao_before.png) | ![](img/ao_after.png) | ![](img/ao_only.png) |

Sudut dinding–plafon, lantai–dinding, dan sela lemari menggelap. Warna tidak pucat dan tidak lebih gelap secara
umum: luminans rata-rata turun 4,8 %, hanya di sudut. Berkas cahaya sore dari jendela barat tetap terlihat.

### Uji (`node tools/selftest.mjs --groups ao`, 9 uji)

1. pipeline N8AOPass → OutputPass → OverlayPass → FXAA, tanpa RenderPass;
2. konfigurasi (gamma, radius, falloff, intensitas, Medium = 16/8 sampel, deteksi transparansi mati);
3. composer tanpa AO ≈ render langsung (0,1 %);
4. AO hanya menggelapkan (95,2 % luminans);
5. berkas cahaya tetap tampil (kontribusi +3,41 vs +3,66);
6. ukuran ikut pixel ratio;
7. preset Rendah/Sedang/Tinggi;
8. `F6`;
9. lampu tetap 8 dan program shader tidak bertambah saat toggle.

**Hasil:**
- selftest **186/186**;
- `test.html` 12/12;
- console 0 error.

### Performa (12:00, keadaan tunak)

| Pose | Sedang F0 (tanpa AO) | Sedang F1 (AO ½ res) | Tinggi AO mati | Tinggi AO penuh |
|---|---|---|---|---|
| koridor-spawn | 52,8 fps · 284 dc · 1,4 ms | 55,3 fps · 292 dc · 1,5 ms | 56,9 fps · 284 dc · 2,0 ms | 52,4 fps · 291 dc · 1,7 ms |
| kamar-01 | 53,8 fps · 186 dc · 1,1 ms | 51,2 fps · 195 dc · 2,0 ms | 56,7 fps · 186 dc · 1,0 ms | 47,0 fps · 194 dc · 1,8 ms |
| denah-lt1 | 52,0 fps · 406 dc · 1,8 ms | 53,7 fps · 414 dc · 2,0 ms | 55,7 fps · 406 dc · 1,8 ms | 53,1 fps · 413 dc · 2,2 ms |

*dc = draw call per frame; ms = render + `gl.finish` median.*

- **Draw call:** AO menambah 7–9 per frame (scene sekali + pass AO/denoise/komposit, OutputPass, overlay, FXAA).
- **Waktu render GPU:** naik ±0,1–1,0 ms di GPU ini.
- **fps headless:** selisihnya umumnya masih di dalam derau ±3 fps. Penurunan jelas hanya di kamar-01 Tinggi (56,7 → 47,0).
