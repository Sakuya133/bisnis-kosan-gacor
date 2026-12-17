// Tangkapan layar dari posisi kamera tertentu (piksel kanvas langsung; screenshot halaman headless punya artefak).
//   node tools/shots.mjs <outdir> '[{"name":"x","cam":{"p":[x,y,z],"t":[x,y,z]},"pre":"js","wait":500}, ...]'
// env: W, H (ukuran), URL, PRE (js sekali setelah siap)
import { launchChrome, sleep } from './cdp.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const [outdir, specJson] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });
const b = await launchChrome({ port: 9421, gpu: true, width: +(process.env.W || 1280), height: +(process.env.H || 720) });
const p = await b.newPage(); await p.init();
await p.goto(process.env.URL || 'http://127.0.0.1:8123/?uji');
await p.waitFor('window.__kos && window.__kos.ready', 120000);
if (process.env.PRE) await p.eval(process.env.PRE);
for (const s of JSON.parse(specJson)) {
    if (s.pre) await p.eval(s.pre);
    if (s.pose) await p.eval(`__kos.setPose(${JSON.stringify(s.pose)}); true`);
    await sleep(s.wait || 600);
    if (s.post) console.log(s.name, JSON.stringify(await p.eval(s.post)));
    const camJs = s.cam ? `k.camera.position.set(${s.cam.p}); k.camera.lookAt(${s.cam.t}); k.camera.updateMatrixWorld(true);
        if (k.world.lightPool) k.world.lightPool.assign(k.camera.position);
        if (k.zones) k.zones.update(k.camera.position, k.camera.position);` : '';
    const url = await p.eval(`(() => { const k = __kos; ${camJs} k.renderer.render(k.scene, k.camera); return k.renderer.domElement.toDataURL('image/png'); })()`);
    writeFileSync(`${outdir}/${s.name}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
const errs = p.errors();
if (errs.length) console.log('ERR', JSON.stringify(errs.slice(0, 5)));
await b.close();
