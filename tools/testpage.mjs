// Jalankan test.html (uji sistem waktu, Step 3 L1) di Chrome headless dan cetak hasilnya.
//   node tools/testpage.mjs [--url http://127.0.0.1:8123/test.html]
// Keluar dengan kode 1 bila ada uji gagal atau error di console.
import { launchChrome } from './cdp.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const URL_ = opt('--url', 'http://127.0.0.1:8123/test.html');

const browser = await launchChrome({ port: 9391, gpu: false, width: 1200, height: 900 });
const page = await browser.newPage();
await page.init();
await page.goto(URL_);
const res = await page.waitFor('window.__testResults', 60000);
for (const r of res.results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name} — ${r.detail}`);
const errors = page.errors();
console.log(`\n${res.passed}/${res.total} lolos dalam ${res.ms.toFixed(0)} ms · error console: ${errors.length}`);
for (const e of errors.slice(0, 10)) console.log('  console:', e.type, e.text);
await browser.close();
process.exit(res.passed === res.total && errors.length === 0 ? 0 : 1);
