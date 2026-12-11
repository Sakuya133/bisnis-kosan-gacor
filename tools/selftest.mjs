// Jalankan uji deterministik di Chrome headless.
// ?uji = langsung tur tanpa menu utama & penghalang pointer lock (Fase I).
//   node tools/selftest.mjs [--url http://127.0.0.1:8123/?uji] [--groups collision,stairs] [--shot file.png]
// Keluar dengan kode 1 bila ada uji gagal atau error di console.
import { launchChrome } from './cdp.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const URL_ = opt('--url', 'http://127.0.0.1:8123/?uji');
const groups = opt('--groups', null);

const browser = await launchChrome({ port: 9381, gpu: true, width: 1280, height: 720 });
const page = await browser.newPage();
await page.init();
await page.goto(URL_);
await page.waitFor('window.__kos && window.__kos.ready', 180000);
const res = await page.eval(`(async () => {
  const m = await import('/js/debug/selfTest.js');
  return m.runAll(window.__kos${groups ? `, ${JSON.stringify(groups.split(','))}` : ''});
})()`);
const extra = await page.eval(`(() => {
  const k = window.__kos; const w = k.world;
  return { collision: k.collision.stats, brokenColliders: w.brokenColliders ? [...w.brokenColliders.entries()] : [] };
})()`);
const shot = opt('--shot', null);
if (shot) await page.screenshot(shot);
const errors = page.errors();
for (const r of res.results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  [${r.group}] ${r.name} — ${r.detail}`);
console.log(`\n${res.passed}/${res.total} lolos dalam ${res.ms} ms · error console: ${errors.length}`);
console.log('collision:', JSON.stringify(extra.collision));
if (extra.brokenColliders.length) console.log('collider bawaan rusak:', JSON.stringify(extra.brokenColliders));
for (const e of errors.slice(0, 10)) console.log('  console:', e.type, e.text);
await browser.close();
process.exit(res.passed === res.total && errors.length === 0 ? 0 : 1);
