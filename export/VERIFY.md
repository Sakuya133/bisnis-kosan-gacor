# VERIFY.md — Verifikasi Akhir Sebelum Serah Terima

**Tanggal:** 2026-12-02 · **Sumber:** `~/FP/FP.blend` (read-only, tidak diubah) + `~/FP/export/kos.glb`
**Hasil keseluruhan:** ✅ **PASS** dengan **1 WARNING** (vent_frame — tidak diperbaiki otomatis, lihat Tahap 1).

---

## Tahap 1 — Laporan Geometri (FP.blend, read-only)

| Kategori | Hasil | Detail |
|---|---|---|
| Normal terbalik (solid, menghadap ke dalam) | ⚠️ **WARN** | `vent_frame`: signed volume −0.0042 m³ (negatif). Tapi 24/32 face menghadap keluar dari centroid → **ambigu** (frame non-konveks, 34 vert/32 face). Tidak diubah. Verifikasi manual di Three.js; bila tampak gelap/berlubang, pakai `DoubleSide` atau flip. |
| Non-manifold edge (di luar bidang tipis) | ✅ PASS | Hanya 9 bidang tipis (`room_floor`, `room_wall_*`) yang non-manifold — memang terbuka, dikecualikan. |
| Face luas 0 / vertex duplikat | ✅ PASS | Tidak ada face luas 0; tidak ada vertex koinsiden. |
| Mesh tanpa UV layer | ✅ PASS | Semua 110 mesh punya UV. |
| Mesh masih punya material slot | ✅ PASS | 0 slot di semua mesh (object & data). |
| Scale ≠ 1 / Rotation ≠ 0 (non-pengecualian) | ✅ PASS | Semua scale=1, rot=0. Pengecualian (`canopy_beam_*`, `curtain_rod`, `meter_pipe`, `shower_rail`) tidak dihitung. |

**Total mesh diperiksa: 110.**

---

## Tahap 2 — Validasi kos.glb Independen (import ke scene baru)

| Cek | Hasil | Detail |
|---|---|---|
| Jumlah mesh = 110 | ✅ PASS | 110 mesh ter-import. |
| Nama objek sama dengan FP.blend | ✅ PASS | Selisih nama: **0** (tidak ada yang hanya-di-glb atau hanya-di-FP). |
| Bounding box total scene | ✅ PASS | X −301..251, Y −250..651, Z −1..401 cm (target ≈ −300..251 / −250..651 / −1..401). |
| BBox per objek vs FP.blend (tol 0.1 cm) | ✅ PASS | Semua 110 objek dalam toleransi 0.1 cm. |
| Semua mesh punya UV & normal | ✅ PASS | 0 mesh tanpa UV; 0 mesh tanpa normal. |
| Jumlah material = 0 | ✅ PASS | 0 material di scene hasil import. |
| Tidak ada camera/light | ✅ PASS | 0 camera, 0 light. |

*Scene import ditutup tanpa save; `FP.blend` dibuka kembali (utuh).*

---

## Tahap 3 — Cek Independen di Luar Blender (pygltflib 1.16.5, venv)

| Metrik | Nilai |
|---|---|
| Ukuran file | 255.676 byte (**249.7 KB**) |
| Nodes | 110 |
| Meshes | 110 |
| Materials | 0 |
| Textures | 0 |
| Images | 0 |
| Total primitives | 110 |
| Primitive punya POSITION + NORMAL + TEXCOORD_0 | ✅ **Semua** (110/110) |

---

## Ringkasan

- **Geometri:** bersih (PASS semua) kecuali 1 warning normal di `vent_frame` yang **tidak diperbaiki** sesuai instruksi.
- **kos.glb:** round-trip identik dengan FP.blend (nama, jumlah, bbox ≤0.1 cm), tanpa material/kamera/light, UV+normal lengkap.
- **Independen (pygltflib):** 110 node/mesh, 0 material/texture/image, semua primitive punya POSITION/NORMAL/TEXCOORD_0.

**Satu-satunya butir yang perlu perhatian manusia:** `vent_frame` (jendela bovenlight kamar) — ter-flag normal ambigu. Tidak diubah. Rekomendasi: cek visual di Three.js, aktifkan `DoubleSide` bila perlu.
