// Ukur performa app di Chrome headless (GPU asli via Vulkan/ANGLE).
// ?uji = langsung tur tanpa menu utama & penghalang pointer lock (Fase I).
// Pemakaian (server statis harus sudah jalan, mis. python3 -m http.server 8123):
//   node tools/perf.mjs [--url http://127.0.0.1:8123/?uji] [--shots dir] [--label nama] [--nogpu] [--quality rendah|sedang|tinggi] [--init "js"]
//   --poses '[{"name":"kamar-02","x":0,"y":0,"z":-4,"yaw":0},{"name":"menu","menu":"main"},{"name":"denah-lt2","menu":"denah","floor":2}]'
//   --jam 07:00,12:00,16:30,20:00   (Step 3) ukur tiap pose di jam-jam itu lewat window.__kos.time; tanpa sistem waktu
//                                    (sebelum Fase L1) tiap pose diukur sekali dan kolom jam diberi tanda "—".
//   --set step3                      pose Step 3: koridor-spawn, kamar-01, denah-lt1
//   --set cuaca                      (Step 4 F7) pose Step 3 + halaman-depan; pakai bersama --weather
//   --set foto                       (Step 4 F6) Mode Foto Asli: orbit awal, terbang di dalam kamar, Bandingkan 50 %
//   --vsync                          frame dipacu 60 Hz (seperti jendela) — bawaan tanpa vsync, frame secepat mungkin
//   --cool 10000                     jeda (ms) antara burst render-ms dan jendela fps berikutnya (Step 3 L8; clock GPU)
// --quality menulis preset ke localStorage SEBELUM halaman dimuat (antialias hanya bisa diatur saat renderer dibuat).
// --init menjalankan JS sebelum halaman dimuat (mis. localStorage kustomisasi kamar 'kos.custom.v1').
// --weather cerah|berawan|hujan|badai (Step 4 F7): set cuaca seketika setelah halaman siap (permukaan basah penuh).
// --mobile (Step 4 F8): emulasi HP layar sentuh (mobile: true + touch → (pointer: coarse)); pakai bersama --w/--h/--dpr,
//   mis. --mobile --w 844 --h 390 --dpr 3. Tanpa --quality game memilih preset mode sentuh sendiri (Rendah, DPR 1).
// Resolusi dinamis dimatikan selama pengukuran supaya angka antar-run sebanding (pixel ratio = preset).
// Untuk tiap pose: fps rAF rata-rata (tanpa --vsync: frame berurutan tanpa batas; dengan --vsync: maks 60), waktu render+gl.finish (ms),
// draw calls & segitiga (renderer.info.render), jumlah PointLight aktif, dan error console.
import { launchChrome, sleep } from './cdp.mjs';
import { mkdirSync } from 'node:fs';

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const URL_ = opt('--url', 'http://127.0.0.1:8123/?uji');
const SHOTS = opt('--shots', null);
const LABEL = opt('--label', 'run');
const GPU = !argv.includes('--nogpu');
const QUALITY = opt('--quality', null);
const INIT = opt('--init', null);          // JS yang dijalankan sebelum halaman dimuat (mis. isi localStorage)
const WEATHER = opt('--weather', null);    // Step 4 (F7): cuaca selama pengukuran
// Pose dalam koordinat KIT (sebelum ARCH.SCALE). x/z dikali skala arsitektur halaman (window.__kos.archScale),
// jadi "kamar-02" tetap di tengah kamar 02 sebelum dan sesudah Fase C.
const SETS = {
    step2: [
        { name: 'koridor-spawn', x: 2.0, y: 0, z: 2.4, yaw: 0 },
        { name: 'kamar-02', x: 0.0, y: 0, z: -4.0, yaw: 0 },
        { name: 'halaman-depan', x: 1.5, y: 0, z: 4.6, yaw: 0 },
    ],
    step3: [
        { name: 'koridor-spawn', x: 2.0, y: 0, z: 2.4, yaw: 0 },
        { name: 'kamar-01', x: 0.0, y: 0, z: 0.0, yaw: 0 },
        { name: 'denah-lt1', menu: 'denah', floor: 1 },
    ],
    // Step 4 (F7): pose Step 3 + halaman depan (hujan paling banyak terlihat)
    cuaca: [
        { name: 'koridor-spawn', x: 2.0, y: 0, z: 2.4, yaw: 0 },
        { name: 'kamar-01', x: 0.0, y: 0, z: 0.0, yaw: 0 },
        { name: 'denah-lt1', menu: 'denah', floor: 1 },
        { name: 'halaman-depan', x: 1.5, y: 0, z: 4.6, yaw: 0 },
    ],
    // Step 4 (F6): Mode Foto Asli. Kamera dalam koordinat dunia (bukan kit), sama dengan screenshot laporan.
    // Batas splat dari --quality (Rendah 150 rb / Sedang 300 rb / Tinggi 600 rb); berkas 600 rb lewat ?splat=… di --url.
    foto: [
        { name: 'foto-orbit', foto: { mode: 'orbit' } },
        { name: 'foto-dalam', foto: { mode: 'fly', cam: [1.7, 1.55, 0, -0.12, Math.PI / 2] } },
        { name: 'foto-bandingkan', foto: { mode: 'fly', cam: [1.7, 1.55, 0, -0.12, Math.PI / 2], compare: 0.5 } },
    ],
};
const POSES = JSON.parse(opt('--poses', 'null')) || SETS[opt('--set', 'step2')] || SETS.step2;
const JAM = (opt('--jam', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
// Step 3 L8: 30 render + gl.finish (pengukur render ms) menaikkan clock GPU (nvidia-smi: ±1,0 → 2,06 GHz) dan butuh
// ±10 s untuk turun lagi. Jendela fps yang mulai dalam waktu itu ikut terdongkrak ±5–10 fps. Sebelum L8, slot jam ke-2
// dst. tiap pose diukur hanya ±1,2 s setelah burst slot sebelumnya, jadi angkanya terlalu tinggi. Kini tiap jendela fps
// menunggu --cool ms (bawaan 10000) sejak burst terakhir, sehingga semua slot diukur dalam keadaan tunak yang sama.
const COOL = +opt('--cool', '10000');
let lastBurst = 0;
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };

// Driver: pakai window.__kos (Step 2) bila ada; jika tidak, impor modul lama langsung (Step 1).
const DRIVER = `(async () => {
  if (window.__kos) return window.__kos;
  const sc = await import('/js/core/sceneSetup.js');
  const pl = await import('/js/core/player.js');
  return {
    renderer: sc.renderer, scene: sc.scene, camera: sc.camera, legacy: true,
    setPose(p) { const c = pl.playerCollider; const r = c.radius;
      c.start.set(p.x, p.y + r, p.z); c.end.set(p.x, p.y + 1.0, p.z); pl.playerVelocity.set(0,0,0); },
  };
})()`;

const W = +opt('--w', 1920), H = +opt('--h', 1080), DPR = +opt('--dpr', 1.25);
const VSYNC = argv.includes('--vsync');
const MOBILE = argv.includes('--mobile');
const browser = await launchChrome({ port: 9351, gpu: GPU, width: W, height: H, vsync: VSYNC });
const page = await browser.newPage();
await page.init();
await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: MOBILE,
    ...(MOBILE ? { screenOrientation: W > H ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } } : {}) });
if (MOBILE) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
if (QUALITY) {
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { const k = 'kos.settings.v1'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.quality = ${JSON.stringify(QUALITY)}; localStorage.setItem(k, JSON.stringify(s)); } catch (e) {}` });
}
if (INIT) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { ${INIT} } catch (e) {}` });
await page.goto(URL_);
const t0 = Date.now();
await page.waitFor(`(() => { if (window.__kos && window.__kos.ready) return true; const ls = document.getElementById('loading-screen'); return !window.__kos && ls && ls.style.display === 'none'; })()`, 180000, 250);
const loadMs = Date.now() - t0;
await page.eval(`(() => { const q = window.__kos && window.__kos.quality; if (q) q.setDynamic(false); return true; })()`);
if (WEATHER) {
    const ok = await page.eval(`(() => { const w = window.__kos && window.__kos.weather; if (!w) return false;
      w.set(${JSON.stringify(WEATHER)}, { instant: true }); w.step(120); return w.target; })()`);
    if (ok !== WEATHER) { console.error(`--weather ${WEATHER}: cuaca tidak tersedia (${ok})`); process.exit(2); }
}
await page.eval(`window.__drv = ${DRIVER}; true`);
const gpuName = await page.eval(`(async () => { const d = await window.__drv; const gl = d && d.renderer && d.renderer.getContext(); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : (gl ? gl.getParameter(gl.RENDERER) : '?'); })()`);
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
const ARCH_S = await page.eval(`(window.__kos && window.__kos.archScale) || 1`);
const HAS_TIME = await page.eval(`!!(window.__kos && window.__kos.time)`);
for (const pose of POSES) {
    if (pose.foto) {
        // Step 4 (F6): masuk Mode Foto Asli (sekali), atur kamera & Bandingkan, tunggu satu urutan splat untuk pose ini
        const ok = await page.eval(`(async () => { const k = window.__kos, f = k.foto; if (!f) return 'tidak ada kos.foto';
          if (!f.active) { const ok = await f.start(); if (!ok) return 'gagal: ' + f.state.lastError; }
          const o = ${JSON.stringify(pose.foto)}, c = k.camera;
          if (o.cam) { c.position.set(o.cam[0], o.cam[1], o.cam[2]); c.rotation.set(o.cam[3], o.cam[4], 0, 'YXZ'); c.updateMatrixWorld(); }
          f.setMode(o.mode || 'orbit');
          f.setCompare(!!o.compare); if (o.compare) f.setOpacity(o.compare);
          await f.splat.sortNow(c); return 'ok'; })()`);
        if (ok !== 'ok') throw new Error(`pose ${pose.name}: ${ok}`);
    } else if (pose.menu) {
        // Fase I: { menu: 'main' } = latar menu utama (kamera orbit); { menu: 'denah', floor } = Denah 3D
        await page.eval(`(() => { const k = window.__kos, m = k && k.menus; if (!m) return false;
          if (${JSON.stringify(pose.menu)} === 'main') m.openMain();
          else { if (m.mode !== 'denah') m.openDenah(); k.denah.setFloor(${+pose.floor || 1}); }
          return true; })()`);
    } else {
        const p = { ...pose, x: pose.x * ARCH_S, z: pose.z * ARCH_S };
        await page.eval(`(async () => { const m = window.__kos && window.__kos.menus;
          if (window.__kos.foto && window.__kos.foto.active) window.__kos.foto.exit();
          if (m && m.mode !== 'play') { if (m.mode === 'denah') m.exitDenah(); m.startTour(); }
          const d = await window.__drv; d.setPose(${JSON.stringify(p)}); })()`);
    }
    await sleep(2500);
    const jams = HAS_TIME && JAM.length ? JAM : [null];
    for (const jam of jams) {
    if (jam) {
        // Step 3: lompat ke jam itu, paksa env map & peta bayangan diperbarui, lalu tunggu frame stabil
        await page.eval(`(() => { const k = window.__kos; k.time.set({ minutes: ${toMin(jam)}, speed: 0 });
          if (k.lightingSys && k.lightingSys.settle) k.lightingSys.settle(); return true; })()`);
        await sleep(1200);
    }
    { const wait = lastBurst + COOL - Date.now(); if (wait > 0) await sleep(wait); }
    const m = await page.eval(`(async () => {
      const d = await window.__drv; const r = d.renderer; const gl = r.getContext();
      const fps = await new Promise((res) => { let n = 0; const t0 = performance.now();
        const f = () => { n++; const dt = performance.now() - t0; if (dt < 3000) requestAnimationFrame(f); else res(n * 1000 / dt); };
        requestAnimationFrame(f); });
      // Step 4 (F0): frame layar = postfx.render() (scene + pass efek seperti AO); sebelum Step 4 = renderer.render
      const pf = window.__kos && window.__kos.postfx;
      // Step 4 (F6): di Mode Foto Asli frame = foto.render (splat saja, atau model + splat saat Bandingkan)
      const fo = window.__kos && window.__kos.foto && window.__kos.foto.active ? window.__kos.foto : null;
      const frameRender = () => (fo ? fo.render(0) : pf ? pf.render() : r.render(d.scene, d.camera));
      const times = [];
      for (let i = 0; i < 30; i++) { const a = performance.now(); frameRender(); gl.finish(); times.push(performance.now() - a); }
      times.sort((x, y) => x - y);
      frameRender();
      const info = r.info.render;
      // PointLight aktif = slot pool yang sedang menyala (intensitas > 0; Step 3 L4: siang lampu mati, jumlah slot tetap)
      let lights = 0, allLights = 0; d.scene.traverse((o) => { if (o.isLight) allLights++; if (o.isPointLight && o.visible && o.intensity > 0) lights++; });
      let meshes = 0; d.scene.traverse((o) => { if (o.isMesh) meshes++; });
      const snap = d.probe && d.probe.snapshot();
      const cpu = snap ? Object.fromEntries(Object.entries(snap.cpu).map(([k, v]) => [k, +v.toFixed(2)])) : null;
      const k = window.__kos || {};
      return { fps: +fps.toFixed(1), cpu, renderMsMedian: +times[15].toFixed(2), renderMsP90: +times[27].toFixed(2),
               calls: info.calls, triangles: info.triangles, pointLights: lights, lightsTotal: allLights, meshes,
               pixelRatio: r.getPixelRatio(), cam: d.camera.position.toArray().map((v) => +v.toFixed(2)),
               quality: k.quality ? k.quality.name : null, zone: k.zones ? k.zones.zone : null,
               furnitureRooms: k.zones ? k.zones.visibleRooms.length : null,
               shadowAuto: r.shadowMap.autoUpdate, shadowEnabled: r.shadowMap.enabled,
               splat: fo && fo.splat ? { count: fo.splat.count, visible: fo.splat.stats.instances, sortMs: +fo.splat.stats.lastSortMs.toFixed(1),
                 sorts: fo.splat.stats.sorts, total: fo.splat.total } : null };
    })()`);
    lastBurst = Date.now();
    results.push({ pose: pose.name, jam: jam || (JAM.length ? '—' : null), ...m });
    if (SHOTS) await page.screenshot(`${SHOTS}/${LABEL}-${pose.name}${jam ? '-' + jam.replace(':', '') : ''}.png`);
    }
}
const errors = page.errors();
console.log(JSON.stringify({ label: LABEL, viewport: `${W}x${H}@${DPR}${MOBILE ? ' mobile+touch' : ''}`, vsync: VSYNC, gpu: gpuName, loadMs, results, errors: errors.slice(0, 20), errorCount: errors.length }, null, 2));
console.log(`\npreset: ${results[0] && results[0].quality} · pixel ratio ${results[0] && results[0].pixelRatio}`);
const withJam = results.some((r) => r.jam !== null);
console.log(`| Pose |${withJam ? ' jam |' : ''} fps (rAF) | render ms (med/p90) | draw calls | segitiga | PointLight aktif | lampu total | zona (kamar berperabot) | CPU ms/frame |`);
console.log(`|---|${withJam ? '---|' : ''}---|---|---|---|---|---|---|---|`);
for (const r of results) {
    const cpu = r.cpu ? Object.entries(r.cpu).map(([k, v]) => `${k} ${v}`).join(', ') : '-';
    console.log(`| ${r.pose} |${withJam ? ` ${r.jam} |` : ''} ${r.fps} | ${r.renderMsMedian} / ${r.renderMsP90} | ${r.calls} | ${r.triangles.toLocaleString('id-ID')} | ${r.pointLights} | ${r.lightsTotal} | ${r.zone || '-'} (${r.furnitureRooms ?? '-'}) | ${cpu} |`);
}
for (const r of results) if (r.splat) console.log(`splat ${r.pose}: ${r.splat.count.toLocaleString('id-ID')} dari ${r.splat.total.toLocaleString('id-ID')}, terlihat ${r.splat.visible.toLocaleString('id-ID')}, urut ${r.splat.sortMs} ms (worker)`);
const OUT = opt('--out', null);
if (OUT) { const { writeFileSync } = await import('node:fs'); writeFileSync(OUT, JSON.stringify({ label: LABEL, viewport: `${W}x${H}@${DPR}`, vsync: VSYNC, gpu: gpuName, loadMs, results, errorCount: errors.length }, null, 2)); }
await browser.close();
process.exit(0);
