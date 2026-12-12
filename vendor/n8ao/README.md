# N8AO (vendor)

- Sumber: paket npm `n8ao` versi **2.1.1**, berkas `dist/N8AO.js` (tidak diubah). Repo: https://github.com/N8python/n8ao
- Lisensi: berkas `LICENSE` di paket = **CC0 1.0 Universal** (package.json menulis "ISC"; keduanya lisensi bebas).
- Import di `N8AO.js`: `three`, `three/examples/jsm/postprocessing/Pass.js` (dipetakan ke `vendor/three/addons/` lewat
  importmap) dan `postprocessing` (dipetakan ke `postprocessing-stub.js`, karena hanya dipakai `N8AOPostPass`).
