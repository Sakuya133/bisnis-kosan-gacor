# HANDOFF.md — Kos 4 Kamar + Kit RNG → Three.js

Virtual tour kos (FPS). Blender membuat **KIT** (bukan 4 kamar jadi). Three.js merakit 4 kamar
dari shell + katalog memakai RNG ber-seed. Semua material dipasang di Three.js (Jorrel).

## 1. Satuan & Orientasi
- **1 unit = 1 meter.** Angka di `lokasi.md`/laporan dalam **cm** (Blender meter × 100).
- Semua `.glb` diekspor **+Y up** (konvensi glTF) → `GLTFLoader` memuat langsung tegak.
- **Konversi koordinat mentah Blender → Three.js:** `(x, y, z)_blender → (x, z, -y)_three`.
  Untuk objek yang **di-load dari glb**, konversi ini **sudah otomatis** oleh loader.
  Hanya perlu kalau membaca angka mentah (mis. dari `lokasi.md`, yang Z-up cm → bagi 100).
- **Arah depan aset katalog:** origin induk = tengah sisi belakang, di lantai.
  Aset memanjang ke **−Y lokal** (depan menghadap −Y). Lebar di sumbu X, tinggi Z.
  Di glb (+Y up), −Y_blender lokal menjadi **+Z lokal** aset.
- **Arah slot:** empty `slot_*` berarah sehingga **−Y lokalnya menghadap ke DALAM ruangan**.
  Taruh induk aset pada transform slot (posisi + rotasi) → aset menempel dinding, menghadap ke dalam.

## 2. File glb
| File | Isi | Ukuran | >10MB? |
|---|---|---|---|
| `shell_room.glb` | 1 modul shell kamar + KM (koordinat kamar 01, k=0): dinding, lantai, plafon, 2 pintu berengsel, jendela barat, roster, collider, empty slot/light | 151.9 KB | tidak |
| `r01_extras.glb` | Ekstra kamar 01 (fasad selatan): `r01_wall_S`, pintu keluar, jendela kupu-tarung + bovenlight, tirai, exit_path, collider | 28.9 KB | tidak |
| `corridor.glb` | Koridor penuh Y −250..1450: lantai/plafon/dinding, 4 kanopi, fixtures per kamar (AC, meteran, bovenlight pintu, jendela kisi), lampu, `spawn_player` | 166.4 KB | tidak |
| `exterior.glb` | Tanah, kerikil, planter+tanaman, pohon, gerbang+pagar, atap, collider batas | 82.8 KB | tidak |
| `catalog/<aset>.glb` | 19 aset, induk di (0,0,0), + `col_<aset>` | 3–17 KB | tidak |
| `building_preview.glb` | **Referensi visual saja**: 4 kamar terisi preset (instances made real). Jangan dipakai di produksi | 592.9 KB | tidak |
| `kos.glb` | **Usang** — export monolitik lama (sebelum kit). Abaikan | 249.7 KB | tidak |

JSON: `slots.json`, `layouts.json`, `rooms.json` (lihat §6).

## 3. Pintu (engsel, custom property extras)
Semua `hinge_axis="Z"`. Origin tepat di engsel; putar sumbu Z sebesar `open_angle_deg` untuk membuka.
| Pintu | File | Engsel (cm, Blender) | open_angle_deg | Catatan |
|---|---|---|---|---|
| `door_room` | shell_room | (150, −185, 0) | +90 | buka ke dalam kamar (−X). child: `door_room_plate` (prop `room_number`, isi di Three.js) |
| `door_bath` | shell_room | (−150, −170, 0) | +90 | buka ke dalam KM (−X). 14 child (kaca/louvre/knob) |
| `door_exit` | r01_extras | (−138, −200, 0) | −90 | buka keluar (−Y). prop `is_exit=true`. child: handle + 2 panel |

## 4. Collider (`col_*`) — tidak dirender, ikut export
`hide_render=True`, display Wire. Tebal ~10 cm. Pakai untuk collision FPS, jangan render.
- Shell: `col_room_wall_E_a/b/c`, `col_room_wall_W_a/b/c`, `col_room_wall_N`,
  `col_bath_wall_back/S/N`, `col_bath_platform`, `col_door_room`, `col_door_bath` (child pintu, ikut berputar).
- R01: `col_r01_wall_S`.
- Exterior: `col_ext_boundary_N/S/E/W` (dinding tak terlihat batas peta, X −320..420, Y −520..1470, tinggi 300).
- Katalog: tiap aset punya `col_<aset>` seukuran bounding box.

## 5. Light & Spawn (empty penanda)
- Shell (per kamar): `light_room` (0,0,390), `light_bath` (−225,−100,270), `room_origin` (0,0,0 — acuan offset).
- Koridor: `light_corr_0..3` (200, 200+400k, 275), `spawn_player` (200, −240, 0) prop `look_dir="+Y"`.

## 6. Cara Three.js memakai kit (RNG)
1. Baca `rooms.json` → 4 kamar, tiap kamar punya `offset` (meter, Three.js: Blender Y 400k cm → z = −4k m),
   `seed`, `room_preset`, `bath_preset`, `has_exit`.
2. Load `shell_room.glb` **4×**, tiap salinan ditranslasi ke `offset` kamar.
   Load `r01_extras.glb` hanya untuk kamar 01 (`has_exit`). Load `corridor.glb` & `exterior.glb` sekali.
3. Untuk tiap kamar: ambil `room_preset`+`bath_preset` dari `layouts.json` (peta `slot_name → asset`).
   Untuk tiap entri, muat `catalog/<asset>.glb`, pasang induknya pada transform slot
   (dari `slots.json`: `pos` meter Three.js, `rot_y_deg`), lalu tambah `offset` kamar.
4. `slots.json` tiap slot: `name`, `pos` [x,z,−y] meter, `rot_y_deg` (rotasi sumbu Y Three.js = RotZ Blender),
   `accepts[]` (aset yang boleh), `max_w` (cm). RNG ber-seed memilih aset dari `accepts`.
5. **Aturan konflik** (`layouts.json._note`): `slot_bed_main` tidak boleh bersama
   `slot_bed_L`/`slot_bed_R`/`slot_nightstand`/`slot_headpanel`.

Preset: `01=Twin+bath_1`, `02=Single+bath_2`, `03=Double+bath_1`, `04=SinglePlus+bath_2`.

## 7. Material (untuk Jorrel) — semua objek TANPA material
Scene sudah dibersihkan material; Jorrel memasang semua di Three.js. Panduan permukaan:
- Dinding cat (`room_wall_*`, `corr_wall_E_*`, `bath_wall_*`), `corr_wall_W` marun.
- Lantai: `room_floor` plester abu, `corr_floor` kayu, `bath_floor` granit.
- Kayu perabot: `bed_*`, `wardrobe_*`, `desk`, `nightstand`, `headboard_panel`, `chair` (kaki).
- Kaca (transparent, DoubleSide, depthWrite:false): semua `*glass*`, `win_W_glass_*`,
  `r01_win_leaf_*`, `r01_win_boven`, `shower_glass_glass`, `wardrobe_sliding_mirror` (cermin).
- Stainless/metal (metalness ~0.9): `canopy_beam_*`, `meter_pipe_*`, `ac_out_*_bracket_*`,
  `towel_rack`, `floor_drain`, `shower_rail`, knob, handle, `curtain_rod`.
- Bidang tipis tanpa tebal (butuh `side:THREE.DoubleSide`): `room_floor`, `room_wall_*`,
  `r01_wall_S`, `corr_*` dinding tipis.

## 8. Catatan / penyimpangan dari spec (penting)
- **`slot_shower` dikoreksi RotZ 180 → 0.** Rule spec "−Y lokal menghadap ke DALAM ruangan"
  kontradiktif dengan "dinding utara KM (Y=0) → 180°": pada 180° shower menembus keluar KM (+Y).
  Dengan 0° shower menghadap ke dalam KM (−Y), sesuai geometri `shower_column` asli (Y −15..0). Sudah diverifikasi fit.
- **`corr_window_k` & `door_vent_k` — SUDAH DIBERESKAN.** Shell `room_wall_E_b` kini punya lubang
  jendela (module Y 73..127, Z 73..207) dan `room_wall_E_c` lubang bovenlight (Y −170..−114, Z 235..265),
  sejajar untuk keempat kamar. Jendela/bovenlight koridor kini benar-benar tembus, tanpa z-fight.
  Collider dinding tetap solid (jendela berkaca, tak bisa dilewati).
- **`slot_bathmat`** tumpang tindih ~10 cm dengan ayun pintu KM, tapi hanya keset tebal 1 cm
  (pintu lewat di atasnya) — aman.
- **`~/FP/ref/` tidak ada.** Aset "baru" (bed_double, headboard_panel, wardrobe_tall/sliding, chair,
  shelf_floating, wall_shelf, toilet_jongkok, bak_putih, shower_glass, bath_mat) dibangun dari primitif
  memakai dimensi spec + proporsi wajar, tanpa foto referensi. Bentuk bisa dirapikan nanti.

## 9. Teknis
- Export glTF: GLB, +Y up, Apply Modifiers, Materials EXPORT (0 material), Images JPEG (0 image),
  extras (custom properties) **ikut**, empty **ikut**, kamera/lampu TIDAK.
- Nama objek = nama mesh data (tanpa `Cube.xxx`). Semua scale=1, rot=0 (kecuali pintu saat dibuka,
  `canopy_beam_*`/`meter_pipe_*`/`shower_rail`/`r01_curtain_rod` yang memang miring/silinder).
- **UV:** semua 258 mesh sudah di-UV **world-scale (Cube Projection, 1 tile = 1 m)**. Pakai
  `texture.wrapS=wrapT=THREE.RepeatWrapping`, jangan set `repeat` manual (skala sudah di UV).
- Validasi glb (pygltflib): 0 material, 0 image, semua primitive punya POSITION+NORMAL+TEXCOORD_0;
  empty & custom-prop (extras) ikut; induk katalog di (0,0,0). Semua < 10 MB.
- Angka referensi geometri Z-up cm: lihat `lokasi.md`.
