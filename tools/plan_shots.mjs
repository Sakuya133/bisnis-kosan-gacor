// Tangkapan layar planner: render 3D tampak atas (dipotong bidang klip 2,6 m di atas lantai seperti Denah 3D, tanpa
// bayangan matahari, zona culling mati) + overlay denah (L), digabung berdampingan. Server statis harus sudah jalan.
// (Sejak Fase F mesh statis digabung per material, jadi plafon/atap tidak bisa lagi disembunyikan per nama.)
//   node tools/plan_shots.mjs <outdir> '[{"room":"02","seed":6089,"name":"x"}, ...]'  [env MODE=preset]
import { launchChrome } from './cdp.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const [outdir, specJson] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });
const b = await launchChrome({ port: 9441, gpu: true, width: 1280, height: 800 });
const p = await b.newPage(); await p.init();
await p.goto(process.env.URL || 'http://127.0.0.1:8123/?uji');
await p.waitFor('window.__kos && window.__kos.ready', 120000);
if (process.env.MODE) await p.eval(`__kos.setLayoutMode(${JSON.stringify(process.env.MODE)})`);
for (const s of JSON.parse(specJson)) {
    const res = await p.eval(`(async () => {
    const k = __kos, THREE = await import('three'), { CONFIG } = await import('/js/config.js');
    const rg = k.world.roomGroups.find((r) => r.def.number === ${JSON.stringify(s.room)});
    let plan = rg.plan;
    ${s.seed !== undefined ? `plan = await k.replanRoom(${JSON.stringify(s.room)}, ${s.seed});` : ''}
    const suns = [];
    k.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) { o.castShadow = false; suns.push(o); } });
    k.zones.setEnabled(false);
    const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), rg.group.position.y + CONFIG.DENAH.CUT_ABOVE);
    k.renderer.clippingPlanes = [cut];
    const f = rg.features.bounds, m = 0.35;
    const w = f.maxX - f.minX + 2 * m, d = f.maxZ - f.minZ + 2 * m;
    const H = 700, W = Math.round(H * w / d);
    const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.1, 50);
    const c = new THREE.Vector3((f.minX + f.maxX) / 2, 0, (f.minZ + f.maxZ) / 2).add(rg.group.position);
    cam.position.set(c.x, 12, c.z); cam.up.set(0, 0, -1); cam.lookAt(c.x, 0, c.z); cam.updateMatrixWorld(true);
    const size = k.renderer.getSize(new THREE.Vector2()), pr = k.renderer.getPixelRatio();
    k.renderer.setPixelRatio(1); k.renderer.setSize(W, H, false);
    k.renderer.render(k.scene, cam);
    const shot = k.renderer.domElement.toDataURL('image/png');
    k.renderer.setPixelRatio(pr); k.renderer.setSize(size.x, size.y, false);
    k.renderer.clippingPlanes = []; k.zones.setEnabled(true); suns.forEach((o) => { o.castShadow = true; });
    k.layoutOverlay.draw(rg);
    const ov = k.layoutOverlay.canvas;
    const img = new Image(); img.src = shot; await img.decode();
    const out = document.createElement('canvas'); out.width = W + ov.width + 10; out.height = Math.max(H, ov.height);
    const g = out.getContext('2d'); g.fillStyle = '#0c0e12'; g.fillRect(0, 0, out.width, out.height);
    g.drawImage(img, 0, 0); g.drawImage(ov, W + 10, 0);
    g.fillStyle = '#fff'; g.font = 'bold 14px system-ui'; g.fillText('Kamar ' + rg.def.number + ' · tampak atas (dipotong 2,6 m di atas lantai)', 10, 20);
    return { url: out.toDataURL('image/png'), type: plan.type, seed: plan.seedUsed, total: +plan.total.toFixed(2), ms: plan.ms && +plan.ms.toFixed(1), preset: !!plan.preset };
  })()`);
    writeFileSync(`${outdir}/${s.name}.png`, Buffer.from(res.url.split(',')[1], 'base64'));
    delete res.url;
    console.log(s.name, JSON.stringify(res));
}
const errs = p.errors(); if (errs.length) console.log('ERR', JSON.stringify(errs.slice(0, 5)));
await b.close();
