# 3-ami — Ami: Pencahayaan pagi, siang, sore, malam

Dibangun di atas: `2-jorrel`.

## Yang ditambahkan branch ini

- Jam dunia (WIB, Surabaya) + posisi matahari & bulan dari SunCalc (`js/lighting/timeOfDay.js`).
- Langit Preetham, warna & kekuatan cahaya berubah pagi → siang → sore → malam (`js/lighting/skySystem.js`, `kelvin.js`).
- Bayangan matahari per zona, cahaya jendela masuk ke kamar, lampu otomatis menyala saat gelap (`shadows.js`, `interiorLight.js`, `openings.js`).
- Berkas cahaya matahari dari jendela (`lightShafts.js`) dan analisis jam sinar matahari per kamar (`sunAnalysis.js`, `lightMeter.js`).
- UI waktu: HUD jam, panel waktu (T), [ / ] maju-mundur 30 menit, kartu profil cahaya kamar (`js/ui/timeUI.js`).

## File yang perlu dibaca dulu

- `js/lighting/lightingSystem.js`
- `js/lighting/timeOfDay.js`
- `js/lighting/skySystem.js`
- `js/lighting/interiorLight.js`
- `js/ui/timeUI.js`

## Sebelum vs sesudah

Sebelum: cahaya diam (selalu siang). Sesudah: tekan T, geser jam ke 07:00 / 12:00 / 16:30 / 20:00 dan lihat langit, matahari, bayangan, dan lampu berubah.

Lihat semua perubahannya: `git diff 2-jorrel 3-ami`.
