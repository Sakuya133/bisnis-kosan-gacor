# SunCalc (vendored)

- Sumber: https://github.com/mourner/suncalc, tag **v2.1.4** (`index.js`, disalin apa adanya sebagai `suncalc.js`)
- Lisensi: BSD-2-Clause (lihat `LICENSE`), © Volodymyr Agafonkin
- sha256 `suncalc.js`: c6d9b43a0ff321751f5c8bb8149328036b3114ab538682ca9e94d72c1a30dd7c
- ES module tanpa dependensi; dimuat lewat importmap `"suncalc": "./vendor/suncalc/suncalc.js"`.
- Konvensi v2: derajat, azimuth searah jarum jam dari utara, ketinggian *apparent* (dengan refraksi).
  `js/lighting/timeOfDay.js` menormalkan v1/v2 (lihat `docs/STEP3_REPORT.md`, Fase L1).
