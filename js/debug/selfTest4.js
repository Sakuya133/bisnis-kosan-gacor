import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Uji Step 4 (F0–F8). Dimuat oleh selfTest.js dan digabung ke TESTS, jadi ikut tools/selftest.mjs.
const nextFrames = (n = 1) => new Promise((res) => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });

export function countLights(scene) {
    const c = {};
    scene.traverse((o) => { if (o.isLight) c[o.type] = (c[o.type] || 0) + 1; });
    return c;
}

// ---------------------------------------------------------------- F0: pipeline render & flag fitur
async function testPostfx(kos) {
    const out = [];
    const pf = kos.postfx;
    const F = CONFIG.FEATURES || {};
    const keys = ['ao', 'booking', 'admin', 'sus', 'cinematic', 'splat', 'weather', 'touch'];
    out.push({ name: 'CONFIG.FEATURES berisi 8 flag fitur Step 4', pass: keys.every((k) => typeof F[k] === 'boolean'),
        detail: keys.map((k) => `${k}=${F[k]}`).join(', ') });
    await nextFrames(2);
    // draw call satu frame lewat postfx sama dengan yang dibaca alat lama bila tidak ada efek aktif
    const r = kos.renderer;
    pf.render();
    const viaPf = r.info.render.calls;
    const active = pf.active;
    r.render(kos.scene, kos.camera);
    const direct = r.info.render.calls;
    out.push({ name: 'postfx.render() = satu-satunya render layar; autoReset info tetap aktif di luar composer',
        pass: typeof pf.render === 'function' && r.info.autoReset === true && (active || viaPf === direct),
        detail: `efek aktif: ${active}; draw call postfx ${viaPf}, renderer.render ${direct}; autoReset ${r.info.autoReset}` });
    return out;
}


// ---------------------------------------------------------------- F1: ambient occlusion
// Render sinkron (satu task JS) lalu gl.readPixels framebuffer layar: isi masih valid sebelum dikomposit browser.
function meanLuma(renderer) {
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let s = 0;
    for (let i = 0; i < px.length; i += 16) s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    return s / (px.length / 16);
}

// Kamera di dalam kamar 01 menghadap sudut berperabot (posisi dari kotak zona, bukan angka tetap).
function roomView(kos, number = '01') {
    const r = kos.zones.rooms.find((x) => x.rg.def.number === number);
    const c = r.box.getCenter(new THREE.Vector3());
    const cam = kos.camera;
    const saved = { p: cam.position.clone(), q: cam.quaternion.clone() };
    cam.position.set(c.x + (r.box.max.x - c.x) * 0.6, r.box.min.y + 1.9, c.z + (r.box.max.z - c.z) * 0.6);
    cam.lookAt(r.box.min.x + 0.3, r.box.min.y + 0.6, r.box.min.z + 0.3);
    cam.updateMatrixWorld(true);
    kos.zones.update(cam.position, cam.position);
    return () => { cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.updateMatrixWorld(true); };
}

async function testAO(kos) {
    const out = [];
    const { ao, postfx, renderer: r, quality, scene } = kos;
    const lights0 = JSON.stringify(countLights(scene));
    const q0 = quality.name;
    if (q0 !== 'sedang') quality.apply('sedang', { persist: false });
    ao.setDebug(true);
    await nextFrames(3);

    // 1. struktur pipeline
    const names = ao.passes.map((p) => (p === ao.n8ao ? 'N8AOPass' : p.constructor.name));
    const noRenderPass = !ao.passes.some((p) => p.constructor.name === 'RenderPass');
    out.push({ name: 'Pipeline: EffectComposer → N8AOPass (menggantikan RenderPass) → OutputPass → overlay berkas cahaya → FXAA',
        pass: names.join(',') === 'N8AOPass,OutputPass,OverlayPass,ShaderPass' && noRenderPass && ao.n8ao.scene === scene && ao.n8ao.camera === kos.camera,
        detail: `${names.join(' → ')}; RenderPass: ${noRenderPass ? 'tidak ada' : 'ADA'}` });

    // 2. konfigurasi
    const c = ao.n8ao.configuration;
    const cfgOk = c.gammaCorrection === false && c.aoRadius === 0.5 && c.distanceFalloff === 1 && c.intensity === 2.5 &&
        c.aoSamples === 16 && c.denoiseSamples === 8 && c.screenSpaceRadius === false &&
        c.transparencyAware === false && ao.n8ao.autoDetectTransparency === false;
    out.push({ name: 'Konfigurasi N8AO: gammaCorrection=false, radius 0,5 m, falloff 1, intensitas 2,5, mode Medium, tanpa deteksi transparansi per frame',
        pass: cfgOk, detail: `gamma ${c.gammaCorrection}, radius ${c.aoRadius}, falloff ${c.distanceFalloff}, intensitas ${c.intensity}, sampel ${c.aoSamples}/${c.denoiseSamples}, transparencyAware ${c.transparencyAware} (deteksi otomatis ${ao.n8ao.autoDetectTransparency})` });

    // 3. warna: tanpa AO lewat composer ('No AO') ≈ render langsung; dengan AO hanya menggelapkan sedikit
    const restoreCam = roomView(kos);
    ao.setDisplayMode('No AO');
    postfx.render(0); const lumNoAO = meanLuma(r);
    ao.setDisplayMode('Combined');
    postfx.render(0); postfx.render(0); const lumAO = meanLuma(r);
    ao.setDebug(false);
    postfx.render(0); const lumDirect = meanLuma(r);
    ao.setDebug(true);
    restoreCam();
    const dGamma = Math.abs(lumNoAO - lumDirect) / lumDirect;
    const ratio = lumAO / lumNoAO;
    out.push({ name: 'Warna tidak pucat/gelap: composer tanpa AO ≈ render langsung (gamma tidak dobel)',
        pass: dGamma < 0.03, detail: `luminans rata-rata langsung ${lumDirect.toFixed(1)}, composer tanpa AO ${lumNoAO.toFixed(1)} (selisih ${(dGamma * 100).toFixed(1)} %)` });
    out.push({ name: 'AO hanya menggelapkan sudut/sela (luminans turun 1–20 %)',
        pass: ratio < 0.99 && ratio > 0.8, detail: `dengan AO ${lumAO.toFixed(1)} vs tanpa ${lumNoAO.toFixed(1)} → ${(ratio * 100).toFixed(1)} %` });

    // 3b. berkas cahaya (Step 3 L5) tetap tampil di jalur AO: kamar 01, 21 Des 16:30, menghadap jendela barat
    const t = kos.time;
    const tSaved = { minutes: t.minutes, speed: t.speed, date: t.date };
    t.set({ date: { y: 2026, m: 12, d: 21 }, minutes: 990, speed: 0 });
    kos.lightingSys.settle();
    await nextFrames(3);
    const r01 = kos.zones.rooms.find((x) => x.rg.def.number === '01');
    const cc = r01.box.getCenter(new THREE.Vector3());
    const cam = kos.camera;
    const camSaved = { p: cam.position.clone(), q: cam.quaternion.clone() };
    cam.position.set(cc.x + 1.2, r01.box.min.y + 0.3 + 1.6, cc.z - 0.6);
    cam.rotation.set(-0.22, Math.PI - 0.55, 0, 'YXZ');
    cam.updateMatrixWorld(true);
    kos.zones.update(cam.position, cam.position);
    kos.lightingSys.update(0);
    const shafts = kos.lightingSys.shafts;
    const nShafts = shafts.state.shafts.length;
    // kontribusi berkas = luminans dengan berkas − tanpa berkas, di jalur composer ('No AO') dan render langsung
    const setShaft = (v) => { shafts.mesh.visible = v; shafts.dust.visible = v; };
    ao.setDisplayMode('No AO');
    postfx.render(0); const pfOn = meanLuma(r);
    setShaft(false); postfx.render(0); const pfOff = meanLuma(r); setShaft(true);
    ao.setDisplayMode('Combined');
    ao.setDebug(false);
    postfx.render(0); const dOn = meanLuma(r);
    setShaft(false); postfx.render(0); const dOff = meanLuma(r); setShaft(true);
    ao.setDebug(true);
    cam.position.copy(camSaved.p); cam.quaternion.copy(camSaved.q); cam.updateMatrixWorld(true);
    t.set(tSaved);
    kos.lightingSys.settle();
    const cPf = pfOn - pfOff, cD = dOn - dOff;
    const dC = Math.abs(cPf - cD) / Math.max(cD, 1e-6);
    out.push({ name: 'Berkas cahaya tetap tampil dengan AO (digambar setelah OutputPass, di ruang tampilan seperti Step 3)',
        pass: nShafts > 0 && cD > 2 && dC < 0.15,
        detail: `${nShafts} berkas; kontribusi berkas ke luminans rata-rata: render langsung +${cD.toFixed(2)}, composer +${cPf.toFixed(2)} (selisih ${(dC * 100).toFixed(1)} %); ` +
            `tanpa berkas: langsung ${dOff.toFixed(1)} vs composer ${pfOff.toFixed(1)} (kaca di-blend di ruang linear)` });

    // 4. ukuran ikut resolusi dinamis (pixel ratio)
    const pr0 = r.getPixelRatio();
    r.setPixelRatio(pr0 * 0.8);
    postfx.render(0);
    const gl = r.getContext();
    const wOk = ao.n8ao.width === gl.drawingBufferWidth && ao.n8ao.height === gl.drawingBufferHeight;
    const detailW = `${ao.n8ao.width}×${ao.n8ao.height} vs buffer ${gl.drawingBufferWidth}×${gl.drawingBufferHeight}`;
    r.setPixelRatio(pr0);
    postfx.render(0);
    out.push({ name: 'Ukuran pass AO ikut pixel ratio / resolusi dinamis', pass: wOk && ao.n8ao.width === gl.drawingBufferWidth, detail: detailW });

    // 5. preset: Rendah mati, Sedang setengah resolusi, Tinggi penuh
    quality.apply('rendah', { persist: false }); await nextFrames(2);
    const rendah = { en: ao.enabled, active: postfx.active };
    quality.apply('tinggi', { persist: false }); await nextFrames(2);
    const tinggi = { en: ao.enabled, half: ao.n8ao.configuration.halfRes };
    quality.apply('sedang', { persist: false }); await nextFrames(2);
    const sedang = { en: ao.enabled, half: ao.n8ao.configuration.halfRes };
    out.push({ name: 'Preset: Rendah AO mati (render langsung), Sedang halfRes, Tinggi resolusi penuh',
        pass: !rendah.en && !rendah.active && tinggi.en && !tinggi.half && sedang.en && sedang.half,
        detail: `Rendah ${JSON.stringify(rendah)}, Sedang ${JSON.stringify(sedang)}, Tinggi ${JSON.stringify(tinggi)}` });

    // 6. F6 membandingkan nyala/mati; tidak menambah lampu/program setelah warmup
    const prog0 = r.info.programs.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F6', key: 'F6' }));
    await nextFrames(2);
    const off = { dbg: ao.debugOn, active: postfx.active };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F6', key: 'F6' }));
    await nextFrames(2);
    out.push({ name: 'Tombol F6 mematikan/menyalakan AO (debug)', pass: off.dbg === false && off.active === false && ao.debugOn && postfx.active,
        detail: `setelah F6: ${JSON.stringify(off)}; F6 lagi: nyala ${ao.debugOn}` });
    out.push({ name: 'AO tidak menambah lampu; toggle tidak memicu program shader baru',
        pass: JSON.stringify(countLights(scene)) === lights0 && r.info.programs.length === prog0,
        detail: `lampu ${JSON.stringify(countLights(scene))}; program ${prog0} → ${r.info.programs.length} (warmup AO: ${ao.warmedPrograms})` });

    if (q0 !== 'sedang') quality.apply(q0, { persist: false });
    return out;
}

export const TESTS4 = {
    postfx: (kos) => testPostfx(kos),
    ao: (kos) => testAO(kos),
};

export { nextFrames };
