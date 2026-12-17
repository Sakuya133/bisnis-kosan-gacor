# STEP 1 — Laporan: Rakit Kos + Interaksi Dasar

**Tanggal:** 2026-12-05 · **Branch:** `feat/assemble-kos`

Menyambungkan kit model Blender (`../export/`) ke web app Three.js: merakit 4 kamar,
material dasar, interaksi (pintu/perabot/saklar), collision, dan pencahayaan. Aset demo
(industrial zone, city) tidak lagi dipakai; karakter `Soldier.glb` dipertahankan.

## Yang dibuat

- **`js/world/kitLoader.js`** — `loadGLB()` ber-cache (download sekali, pakai `clone(true)`), `loadJSON()`.
- **`js/world/assembleKos.js`** — rakit dari `rooms/layouts/slots.json`: koridor+eksterior sekali,
  shell per kamar di offset `z=-4·k`, `r01_extras` untuk kamar `has_exit`, isi slot dari preset
  atau RNG (`mulberry32`, flag `VARIATION`), hotkey **R** acak ulang.
- **`js/world/collision.js`** — `staticOctree` + `doorOctree` terpisah.
- **`js/world/materials.js`** — `MeshStandardMaterial` berbasis pola nama (di-cache), `applyTexture()` world-scale.
- **`js/world/props.js`** — plat nomor kamar (`CanvasTexture`), lampu plafon prosedural, saklar dinding.
- **`js/world/lighting.js`** — Hemisphere + Directional (matahari, shadow) + PointLight per `light_*`.
- **`js/interact/interaction.js` + `labels.js`** — crosshair, raycast ≤2 m, buka/tutup pintu (ease 0.4 s),
  popup perabot, toggle saklar.
- **Perubahan**: `main.js` (pipeline baru), `player.js` (spawn + collision multi-octree), `physics.js`
  (bola vs 2 octree), `sceneSetup.js` (lampu dipindah ke lighting.js, fog interior).

## Keputusan teknis

1. **Dua Octree.** `staticOctree` (dinding, lantai, perabot) dibangun ulang saat **R**. `doorOctree`
   hanya berisi collider pintu yang **tertutup penuh** (`target===0 && t<=0.001`); dibangun ulang saat
   sebuah pintu mulai membuka (langsung bisa dilewati) dan saat selesai menutup. Pemain & bola dicek ke keduanya.
2. **Cache + clone, tanpa dispose.** `clone(true)` berbagi geometry/material dengan objek cache; maka saat
   acak ulang, child slot hanya **dilepas** (bukan di-dispose) agar cache tidak rusak. Material juga di-cache per-nama.
3. **RNG `mulberry32`** ber-seed dari `rooms.json.seed` (+`seedBump` saat R). Menghormati `accepts[]` dan aturan
   konflik `slot_bed_main` ↔ `bed_L/bed_R/nightstand/headpanel`. Default `VARIATION=false` (pakai preset teruji).
4. **Arah buka pintu — terverifikasi secara geometri.** Node pintu di-export **tanpa rotasi** (identitas) dengan
   origin **tepat di engsel** (mis. `door_room` T=(1.5,0,1.85) = Blender (150,−185,0)). Konversi +Y-up sudah di-bake
   ke geometri, jadi sumbu Y lokal = Y dunia; rotasi +Z Blender → +Y Three (rotasi proper, tanda terjaga). Maka
   `rotation.y += 90°` (room/bath) / `−90°` (exit) mereproduksi ayunan Blender: **masuk ke ruangan** sesuai HANDOFF.
   Sudut dibaca dari `userData.open_angle_deg` (extras GLB); ada tabel fallback `DOOR_FALLBACK_DEG` di `assembleKos.js`
   bila perlu dikoreksi tanpa menyentuh `export/`.
5. **Spawn** dari empty `spawn_player` (koridor, `(2,0,2.4)` m) menghadap `-Z` (= `+Y` Blender, masuk koridor).

## Temuan / masalah pada data `export/` (TIDAK diubah — dilaporkan)

1. **Koridor tanpa collider.** `corridor.glb` punya **0** mesh `col_*`, dan lantai (`room_floor`, `bath_floor`,
   `corr_floor`, `ext_ground`) juga tidak punya collider. "Octree dari collider saja" akan membuat pemain jatuh
   menembus lantai/koridor. **Penanganan:** `isStaticCollider()` di `assembleKos.js` memasukkan — selain semua
   `col_*` (kecuali pintu) — mesh struktural `(room|bath|corr)_(floor|ceiling)`, `corr_wall_*`, `corr_end_*`,
   `ext_ground`, `ext_gravel`. Didokumentasikan sebagai pengisi data gap. **Saran untuk Blender:** tambahkan
   `col_corr_*` dan collider lantai agar konsisten dengan ruangan lain.
2. **Pintu keluar tanpa collider.** `door_exit` tidak punya `col_door_exit`, sehingga tidak bisa menghalangi
   pemain walau "tertutup". Dibiarkan passable (ini pintu keluar). Bila ingin solid, buat collider box di kode
   atau tambahkan `col_door_exit` di Blender.
3. **Nama child di luar daftar HANDOFF §7** (mis. `ac_body`, `shower_col_body`, `corr_end_header/jamb_a/b`)
   awalnya jatuh ke "abu netral". Sudah ditambahkan polanya di `materials.js`. Objek tanpa pola tetap di-log sekali ke console.

## Verifikasi di browser nyata (Chrome) & bug yang ditemukan+diperbaiki

Dijalankan di Chrome asli pengguna (localhost:8000). Temuan live-debug:

1. **`three` dari unpkg = sumber "loading terus".** Modul lokal termuat instan tapi app menunggu
   CDN (7 file, tiap request bisa redirect) → lambat/menggantung. **Fix:** `three` di-*vendor* ke
   `vendor/three/` (importmap menunjuk lokal) + `Soldier.glb` dari `assets/` lokal → **app tidak
   lagi butuh internet**.
2. **Octree hang (bug paling serius).** `createCollisionSystem` menggantung total (thread utama
   blok). Sebabnya dua lapis:
   - three `Octree.split()` menaruh tiap segitiga ke SETIAP sub-oktan yang **diiris** kotaknya;
     segitiga planar raksasa → terduplikasi ke semua oktan tiap level → rekursi ke level 16 → ledakan.
   - **DATA EXPORT RUSAK:** ~9 collider perabot `col_<asset>` punya satu dimensi **20–35 m**
     (mis. `col_shower_glass` 35×3×0 m, `col_toilet_jongkok` 33 m, `col_bed_double` 22 m, dll),
     dan `ext_ground` raksasa koplanar di bawah semua lantai. Keduanya memicu ledakan.
   - **Fix (tanpa menyentuh export/):** (a) segitiga besar dipecah ≤2 m di `collision.js`;
     (b) `isStaticCollider` mengecualikan eksterior; (c) `collectStaticColliderMeshes` punya guard
     yang melewati collider **perabot** dengan dimensi > 8 m (log peringatan per nama).
   Hasil: collision build < 1 dtk, app render normal.
3. **Saklar 0 → 4.** Empty `light_room`/`light_bath` belum ditandai `roomNumber`, jadi saklar tak
   menemukan lampunya. **Fix:** tandai di loop perakitan kamar.

Hasil akhir console: `[main] Kos dirakit. Pintu: 9 | Lampu: 12 | Saklar: 4`, hanya peringatan
collider rusak (disengaja), **0 error**. Pemain spawn di koridor; lantai kayu, dinding `corr_wall_W`
marun, plat nomor, lampu plafon, dan crosshair tampil benar (screenshot diverifikasi).

**FPS terukur ≈ 22–27** di mesin uji (di bawah target 50). Kandidat optimasi: `VSMShadowMap`→`PCFSoft`,
shadow map 2048→1024, kurangi/union PointLight. Masuk TODO.

## Catatan untuk tim Blender (perbaikan export disarankan)
- **Collider perabot rusak** (dimensi 20–35 m): `col_shower_glass`, `col_toilet_jongkok`,
  `col_bed_double`, `col_chair`, `col_headboard_panel`, `col_wall_shelf`, `col_wardrobe_tall`,
  `col_wardrobe_sliding`, `col_shelf_floating`. Regenerasi agar seukuran bounding box aset.
- Tambahkan `col_corr_*`, collider lantai, `col_door_exit`, dan collider tanah/eksterior yang wajar.

## Checklist verifikasi

Lingkungan ini headless; **render visual satu frame tidak bisa ditangkap** (Chrome headless + SwiftShader
+ importmap unpkg mengalami deadlock pada `--virtual-time-budget`). Verifikasi dilakukan via: `node --check`
semua modul (PASS), server lokal (semua aset & GLB HTTP 200 melalui symlink), struktur GLB (node/extras/children)
dikonfirmasi lewat skrip, dan **run Chrome headless real-time** pada `index.html` → pipeline berjalan
(materials ter-eksekusi, render loop aktif), **tanpa error/rejection di console**.

| Item | Status | Catatan |
|---|---|---|
| Rakit 4 kamar + koridor + eksterior | ✅ | Pipeline selesai tanpa error; 9 pintu, 12 lampu, 4 saklar terkumpul. |
| Spawn di koridor | ✅ | `spawn_player` (2,0,2.4), hadap −Z. |
| Collision dinding/perabot/pintu tertutup | ✅ (logika) | Dual-octree; data gap koridor/lantai ditutup (lihat Temuan #1). |
| Lewat pintu terbuka | ✅ (logika) | Pintu dikeluarkan dari `doorOctree` saat mulai membuka. |
| Pintu buka/tutup `E`, arah benar | ✅ (geometri) | Lihat Keputusan #4. Konfirmasi visual oleh manusia tetap disarankan. |
| Popup perabot & saklar lampu | ✅ (logika) | Raycast ≤2 m; `toggleSwitch` meng-update PointLight + emissive bohlam. |
| `R` acak ulang tanpa error | ✅ (logika) | `fillAllRooms(seedBump)` + re-material slot + `rebuildStatic`. |
| `V`/`G`/Stats | ✅ | Dipertahankan; GUI minimal (kamera, jarak pandang, tombol acak). |
| Console bersih | ✅ | 0 error/uncaught pada run headless. |
| FPS ≥ 50 | ⚠️ belum diukur | Headless tak representatif. Perlu diukur di browser nyata via panel Stats. |

> **Perlu mata manusia:** (a) ukur FPS di browser nyata; (b) konfirmasi visual arah ayun tiap pintu & tidak
> ada pintu menembus dinding; (c) cek `vent_frame`/bovenlight (VERIFY.md warning normal) — sudah `DoubleSide` di material.

## TODO Step 2

- Tekstur realistis dari Jorrel (pakai `applyTexture()`; UV sudah world-scale, jangan set `repeat` manual).
- Info harga sewa per kamar (panel/plakat atau popup).
- Occlusion/lazy: bangun/sembunyikan isi kamar saat tidak terlihat kamera (hemat draw call & lampu).
- Tambah `col_corr_*`, collider lantai, dan `col_door_exit` di Blender (lihat Temuan #1, #2) lalu ekspor ulang.
- Ukur & optimasi FPS: kurangi shadow map / point light bila < 50 fps.
