import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { currentModal } from '../ui/uiState.js';
import { pressKey, closeAllDoors } from './selfTest.js';
import { runRoomTests } from '../data/__tests__.js';
import { runSusTests } from '../eval/__tests__.js';
import { fromCSV, toCSV, SUS_ITEMS } from '../eval/sus.js';
import { validateData, shareLink, STATUS_LIST } from '../data/roomStore.js';
import { runWeatherTests } from '../weather/__tests__.js';
import { createWeatherAudio } from '../weather/audio.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { runTourTests } from '../tour/__tests__.js';
import { TOUR_SCRIPT } from '../data/tourScript.js';
import { formatHarga } from '../data/roomStore.js';
import { runTouchTests } from '../input/__tests__.js';
import { rectsOverlap, touchPresetName } from '../input/touchMath.js';
import { isTouchMode, setTouchMode } from '../ui/uiState.js';
import { runSplatTests } from '../splat/__tests__.js';
import { createSplatMesh } from '../splat/splatMesh.js';
import { writeSplat } from '../splat/splatMath.js';

// Uji Step 4 (F0–F8, F6). Dimuat oleh selfTest.js dan digabung ke TESTS, jadi ikut tools/selftest.mjs.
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
    const q0 = quality.name;
    // F9: mode sentuh memaksa ao 'off' lewat override (CONFIG.TOUCH.OVERRIDE) di preset mana pun → pass AO tidak dibuat
    if (kos.touch && kos.touch.active && CONFIG.TOUCH.OVERRIDE.ao === 'off') {
        quality.apply('sedang', { persist: false }); await nextFrames(2);
        const st = { ao: ao.enabled, postfx: postfx.active, n8ao: !!ao.n8ao };
        quality.apply(q0, { persist: false }); await nextFrames(2);
        out.push({ name: 'Mode sentuh: AO mati di semua preset (override), render langsung tanpa composer',
            pass: !st.ao && !st.postfx && !ao.enabled && !postfx.active, detail: `Sedang + override: ${JSON.stringify(st)}; kembali ${q0}` });
        return out;
    }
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

    // 6. F6 membandingkan nyala/mati; tidak menambah lampu/program setelah warmup.
    // F9: warmup saat muat hanya mencakup preset muat; ganti preset di Pengaturan memang mengompilasi varian sekali dan
    // mengubah ukuran pool PointLight (2/4/6). Jadi toggle diuji di preset muat; bila preset itu tanpa AO (Rendah),
    // di Sedang setelah satu siklus pemanasan.
    const aoPreset = CONFIG.QUALITY.PRESETS[q0].ao !== 'off' ? q0 : 'sedang';
    if (quality.name !== aoPreset) { quality.apply(aoPreset, { persist: false }); await nextFrames(2); }
    if (aoPreset !== q0) for (let i = 0; i < 2; i++) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F6', key: 'F6' })); await nextFrames(2); }
    const lightsA = JSON.stringify(countLights(scene));
    const prog0 = r.info.programs.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F6', key: 'F6' }));
    await nextFrames(2);
    const off = { dbg: ao.debugOn, active: postfx.active };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F6', key: 'F6' }));
    await nextFrames(2);
    out.push({ name: 'Tombol F6 mematikan/menyalakan AO (debug)', pass: off.dbg === false && off.active === false && ao.debugOn && postfx.active,
        detail: `setelah F6: ${JSON.stringify(off)}; F6 lagi: nyala ${ao.debugOn}` });
    out.push({ name: 'AO tidak menambah lampu; toggle tidak memicu program shader baru',
        pass: JSON.stringify(countLights(scene)) === lightsA && r.info.programs.length === prog0,
        detail: `preset ${aoPreset}${aoPreset !== q0 ? ` (muat ${q0}: tanpa AO, dipanaskan dulu)` : ''}: lampu ${JSON.stringify(countLights(scene))}; program ${prog0} → ${r.info.programs.length} (warmup AO saat muat: ${ao.warmedPrograms})` });

    if (quality.name !== q0) quality.apply(q0, { persist: false });
    return out;
}


// ---------------------------------------------------------------- F2: harga, status, booking WhatsApp
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
function plateRGB(world, n) {
    const p = world.root.getObjectByName(`plate_number_${n}`);
    const c = p.material.map.image;
    const d = c.getContext('2d').getImageData(c.width / 2, c.height - 6 - CONFIG.BOOKING.PLATE_STRIP_PX / 2, 1, 1).data;
    return '#' + [d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function roomCenter(kos, n) {
    const z = kos.zones.rooms.find((x) => x.rg.def.number === n).box;
    return { x: (z.min.x + z.max.x) / 2, y: z.min.y + 0.35, z: (z.min.z + z.max.z) / 2 + 1.0, yaw: 0, pitch: 0 };
}

async function testBooking(kos) {
    const out = [];
    const { roomStore: st, roomCard: rc, menus, world, time, renderer } = kos;
    if (!st || !rc) return [{ name: 'Data kamar & kartu kamar dimuat (FEATURES.booking)', pass: false, detail: 'kos.roomStore / kos.roomCard kosong' }];
    const COL = CONFIG.BOOKING.STATUS_COLORS;
    const snap = st.snapshot();
    const t0 = time.minutes;
    const realOpen = window.open;
    const opened = [];
    window.open = (url) => { opened.push(url); return null; };
    try {
        // 1. uji unit murni (sama dengan test.html)
        const unit = runRoomTests();
        const uf = unit.filter((r) => !r.pass);
        out.push({ name: `Uji unit data kamar (js/data/__tests__.js): ${unit.length} uji`, pass: !uf.length,
            detail: uf.length ? uf.map((r) => `${r.name}: ${r.detail}`).join(' | ') : unit.map((r) => r.name.split(':')[0]).join(', ') });

        // 2. berkas bawaan: skema sah, nomor kamar = gedung, placeholder tampil sebagai [ISI …]
        const numbers = world.roomGroups.map((rg) => rg.def.number).sort();
        const errs = validateData(st.defaults, { knownNumbers: numbers });
        const nullPrice = st.defaults.rooms.filter((r) => r.price_month === null).map((r) => r.number);
        out.push({ name: 'rooms_info.json: skema sah, 8 kamar = kamar di gedung, kontak & harga kosong = placeholder (bukan karangan)',
            pass: !errs.length && JSON.stringify(st.numbers()) === JSON.stringify(numbers) && typeof st.defaults.contact.wa_number === 'string'
                && (st.waNumber === null) === /X/.test(st.defaults.contact.wa_number),
            detail: `${errs.length ? errs.join('; ') : 'skema ok'}; kamar ${st.numbers().join(',')}; WA "${st.defaults.contact.wa_number}" → ${st.waNumber}; harga placeholder: ${nullPrice.join(',') || '-'}` });

        // 3. plat pintu: strip warna status, ikut berubah saat data berubah, tanpa program shader baru
        renderer.render(kos.scene, kos.camera);
        const prog0 = renderer.info.programs.length;
        const before = numbers.map((n) => plateRGB(world, n) === COL[st.get(n).status]);
        st.update('03', { status: 'terisi' });
        st.update('04', { status: 'dipesan' });
        const c3 = plateRGB(world, '03'), c4 = plateRGB(world, '04'), c1 = plateRGB(world, '01');
        renderer.render(kos.scene, kos.camera);
        const prog1 = renderer.info.programs.length;
        out.push({ name: 'Plat pintu: strip hijau tersedia / kuning dipesan / merah terisi, diperbarui langsung saat data berubah',
            pass: before.every(Boolean) && c3 === COL.terisi && c4 === COL.dipesan && c1 === COL.tersedia && prog1 === prog0,
            detail: `awal ${before.filter(Boolean).length}/8 sesuai; 03 terisi ${c3}, 04 dipesan ${c4}, 01 ${c1}; program ${prog0} → ${prog1}` });

        // 4. kartu ringkas di tur: sekali per kamar per tur, X menutup, tur baru muncul lagi
        closeAllDoors(kos);
        rc.setAutoCard(true);
        menus.startTour(); await nextFrames(2);
        kos.setPose(roomCenter(kos, '03')); await nextFrames(3);
        const miniTxt = rc.mini.hidden ? '' : rc.mini.textContent.replace(/\s+/g, ' ').trim();
        const badge = rc.mini.querySelector('.rc-badge');
        kos.setPose({ x: 2.7, y: 0, z: -6, yaw: 0, pitch: 0 }); await nextFrames(3);
        const hidOut = rc.mini.hidden && rc.miniRoom === null;
        kos.setPose(roomCenter(kos, '03')); await nextFrames(3);
        const again = !rc.mini.hidden;
        menus.startTour(); kos.setPose(roomCenter(kos, '03')); await nextFrames(3);
        const newTour = !rc.mini.hidden && rc.miniRoom === '03';
        pressKey('KeyX'); await nextFrames(1);
        const closedX = rc.mini.hidden;
        out.push({ name: 'Kartu kamar di tur: muncul sekali saat masuk kamar (harga, status, tanggal), X menutup, tur baru muncul lagi',
            pass: /Kamar 03/.test(miniTxt) && /\/ bulan/.test(miniTxt) && /Tersedia mulai/.test(miniTxt) && badge && badge.dataset.status === 'terisi'
                && hidOut && !again && newTour && closedX,
            detail: `"${miniTxt.slice(0, 90)}"; keluar sembunyi ${hidOut}; masuk lagi tampil ${again}; tur baru ${newTour}; X ${closedX}` });

        // 5. B → kartu detail (modal), Esc menutup tanpa membuka menu jeda
        menus.startTour(); kos.setPose(roomCenter(kos, '05')); await nextFrames(3);
        pressKey('KeyB'); await nextFrames(1);
        const dOpen = rc.detailRoom === '05' && currentModal() === 'kamar' && !rc.modal.hidden && rc.mini.hidden;
        const dTxt = rc.modal.textContent.replace(/\s+/g, ' ');
        pressKey('Escape'); await nextFrames(1);
        const dClosed = rc.detailRoom === null && currentModal() === null && menus.screen === null && menus.mode === 'play';
        out.push({ name: 'B di kamar → kartu detail (harga, ukuran, deposit, fasilitas, catatan, form booking); Esc menutup kembali ke tur',
            pass: dOpen && /Lantai/.test(dTxt) && /Ukuran/.test(dTxt) && /Deposit/.test(dTxt) && /Tersedia mulai/.test(dTxt) && /KM dalam/.test(dTxt) && dClosed,
            detail: `buka ${dOpen}; "${dTxt.slice(0, 120)}…"; Esc → modal ${currentModal()}, layar ${menus.screen}, mode ${menus.mode}` });

        // 6. booking WhatsApp: nomor placeholder → tombol mati; nomor sah → wa.me + pesan template; terisi → daftar tunggu
        rc.openDetail('03', { from: 'denah' });
        const btn = () => rc.modal.querySelector('[data-rm="book"]');
        const form = () => rc.modal.querySelector('[data-rm="form"]');
        const disabledPh = btn().disabled && /placeholder/.test(rc.modal.querySelector('[data-rm="msg"]').textContent);
        st.setContact({ owner_name: 'Pemilik Uji', wa_number: '+62 812-3456-7890' });
        const enabled = !btn().disabled && /Tanya daftar tunggu/.test(btn().textContent);
        st.update('03', { status: 'tersedia', price_month: 1350000, available_from: '2030-01-15' });
        const label = btn().textContent;
        form().elements.nama.value = '';
        click(btn()); const noName = opened.length === 0 && /Isi nama/.test(rc.modal.querySelector('[data-rm="msg"]').textContent);
        form().elements.nama.value = 'Uji Coba';
        const dateDefault = form().elements.tanggal.value;
        click(btn());
        const url1 = opened[0] || '';
        const text1 = url1 ? decodeURIComponent(url1.split('?text=')[1] || '') : '';
        st.update('03', { status: 'terisi' });
        const keptName = form().elements.nama.value;
        click(btn());
        const text2 = opened[1] ? decodeURIComponent(opened[1].split('?text=')[1] || '') : '';
        out.push({ name: 'Booking via WhatsApp: tombol mati bila nomor placeholder; wa.me/628… + pesan template (nama, tanggal); terisi → "Tanya daftar tunggu"',
            pass: disabledPh && enabled && label.includes('Booking via WhatsApp') && noName && dateDefault === '2030-01-15'
                && url1.startsWith('https://wa.me/6281234567890?text=')
                && text1 === 'Halo Pemilik Uji, saya tertarik dengan Kamar 03 (Rp1.350.000/bulan) mulai 15 Januari 2030. Nama saya Uji Coba.'
                && keptName === 'Uji Coba' && /daftar tunggu/.test(text2) && opened.length === 2,
            detail: `placeholder → tombol mati ${disabledPh}; tanpa nama ditolak ${noName}; tanggal awal ${dateDefault}; ${url1.slice(0, 48)}…; "${text1}"; daftar tunggu: "${text2.slice(0, 60)}…"` });

        // 7. bagikan kamar: link ?room=&time= (clipboard atau salin manual)
        time.set({ minutes: 990 });
        const sh = await rc.share('03');
        const box = rc.modal.querySelector('[data-rm="sharebox"]');
        out.push({ name: 'Bagikan kamar ini: link ?room=03&time=16:30 disalin (atau ditampilkan untuk disalin manual)',
            pass: sh.link === shareLink('03', 990) && /\?room=03&time=16:30$/.test(sh.link) && !box.hidden && box.querySelector('input').value === sh.link,
            detail: `${sh.link} · clipboard ${sh.copied}; pesan "${box.querySelector('[data-rm="sharemsg"]').textContent}"` });
        rc.closeDetail();

        // 8. Daftar Kamar dari menu jeda: 8 baris, urut harga (placeholder di bawah) & status, klik baris → detail
        st.update('05', { price_month: 900000 });
        st.update('07', { price_month: 1100000 });
        menus.openPause(); await nextFrames(1);
        const rbtn = menus.root.querySelector('[data-screen="pause"] button[data-action="rooms"]');
        click(rbtn); await nextFrames(1);
        const rows = () => [...rc.list.querySelectorAll('tr[data-room]')].map((tr) => tr.dataset.room);
        const listOk = rc.listOpen && currentModal() === 'daftar' && rows().length === 8;
        click(rc.list.querySelector('th[data-sort="price"]'));
        const asc = rows().join(',');
        click(rc.list.querySelector('th[data-sort="price"]'));
        const desc = rows().join(',');
        click(rc.list.querySelector('th[data-sort="status"]'));
        const byStatus = rows().map((n) => st.get(n).status);
        const statusSorted = byStatus.every((s, i) => i === 0 || STATUS_LIST.indexOf(byStatus[i - 1]) <= STATUS_LIST.indexOf(s));
        click(rc.list.querySelector('tr[data-room="06"]'));
        const rowDetail = rc.detailRoom === '06' && currentModal() === 'kamar';
        pressKey('Escape'); const backList = rc.listOpen && currentModal() === 'daftar';
        pressKey('Escape'); const backPause = !rc.listOpen && currentModal() === 'pause' && menus.screen === 'pause';
        out.push({ name: 'Daftar Kamar (menu jeda): tabel 8 kamar, urut harga naik/turun (placeholder di bawah) & status; klik baris → detail; Esc bertahap',
            pass: !!rbtn && listOk && asc.startsWith('05,07,03,') && desc.startsWith('03,07,05,') && statusSorted && rowDetail && backList && backPause,
            detail: `naik ${asc}; turun ${desc}; status ${byStatus.join('/')}; baris 06 → ${rowDetail}; Esc → daftar ${backList}, jeda ${backPause}` });
        menus.resume(); await nextFrames(1);

        // 9. denah: klik kamar → detail; "Masuk tur di depan pintu"
        menus.openDenah(); await nextFrames(2);
        rc.openDetail('02', { from: 'denah' });
        const inDenah = currentModal() === 'kamar' && !!rc.modal.querySelector('[data-rm="tour"]');
        pressKey('Escape'); const backDenah = currentModal() === 'denah' && menus.mode === 'denah';
        rc.openDetail('02', { from: 'denah' });
        click(rc.modal.querySelector('[data-rm="tour"]')); await nextFrames(2);
        const pose = kos.denah.doorPose('02');
        const f = kos.player.getState().feet;
        const atDoor = menus.mode === 'play' && currentModal() === null && Math.hypot(f.x - pose.x, f.z - pose.z) < 0.05;
        out.push({ name: 'Denah: kartu detail di atas denah (Esc kembali ke denah); "Masuk tur di depan pintu" → berdiri di depan pintu 02',
            pass: inDenah && backDenah && atDoor, detail: `detail ${inDenah}; Esc → ${backDenah}; di depan pintu ${atDoor} (${f.x.toFixed(2)}, ${f.z.toFixed(2)})` });

        // 10. deep link ?room=07 (jalur menus.start) + localStorage gagal tidak merusak
        menus.start({ room: '07' }); await nextFrames(2);
        const p7 = kos.denah.doorPose('07');
        const f7 = kos.player.getState().feet;
        const atDoor7 = menus.mode === 'play' && Math.hypot(f7.x - p7.x, f7.z - p7.z) < 0.05;
        const realSet = Storage.prototype.setItem;
        let threw = false;
        Storage.prototype.setItem = () => { throw new Error('QuotaExceededError (uji)'); };
        try { st.update('08', { status: 'dipesan' }); } catch (e) { threw = true; } finally { Storage.prototype.setItem = realSet; }
        const lsOk = !threw && st.get('08').status === 'dipesan' && plateRGB(world, '08') === COL.dipesan;
        out.push({ name: 'Deep link ?room=07 → tur di depan pintu 07; localStorage melempar error → perubahan tetap berlaku di sesi ini',
            pass: atDoor7 && lsOk, detail: `pintu 07 ${atDoor7}; localStorage gagal: ${lsOk ? 'tetap jalan' : 'RUSAK'}` });
    } finally {
        window.open = realOpen;
        if (rc.detailRoom) rc.closeDetail({ restore: false });
        if (rc.listOpen) rc.closeList({ restore: false });
        rc.hideMini();
        rc.setAutoCard(false);
        st.restore(snap);
        time.set({ minutes: t0 });
        if (menus.mode === 'denah') menus.exitDenah();
        if (menus.screen) menus.resume();
    }
    return out;
}


// ---------------------------------------------------------------- F3: Mode Pemilik
async function testAdmin(kos) {
    const out = [];
    const { ownerPanel: op, roomStore: st, roomCard: rc, menus, world } = kos;
    if (!op || !st) return [{ name: 'Mode Pemilik dimuat (FEATURES.admin)', pass: false, detail: 'kos.ownerPanel kosong' }];
    const COL = CONFIG.BOOKING.STATUS_COLORS;
    const snap = st.snapshot();
    const realSave = op.api.save;
    const saved = [];
    op.api.save = (name, text) => saved.push({ name, text });
    const pane = () => op.pane;
    const f = (sel) => pane().querySelector(sel);
    const setVal = (form, name, v) => { const i = form.elements[name]; i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); };
    try {
        // 1. akses dari Pengaturan + PIN salah/benar + teks jujur "bukan pengaman"
        op.lock();
        menus.openPause(); await nextFrames(1);
        click(menus.root.querySelector('[data-screen="pause"] button[data-action="settings"]')); await nextFrames(1);
        const btn = menus.root.querySelector('[data-screen="settings"] button[data-action="owner"]');
        click(btn); await nextFrames(1);
        const lockShown = op.isOpen && !op.unlocked && currentModal() === 'pemilik' && !op.el.querySelector('[data-op="lockform"]').hidden;
        const honest = /bukan pengaman/.test(op.el.textContent) && /browser ini saja/.test(op.el.textContent);
        const wrong = op.tryPin('0000');
        const wrongMsg = op.el.querySelector('[data-op="pinmsg"]').textContent;
        const right = op.tryPin(CONFIG.ADMIN.PIN);
        // tampilan terhitung (bukan atribut hidden saja): form PIN benar-benar hilang, panel utama tampil
        const shownLock = getComputedStyle(op.el.querySelector('[data-op="lockform"]')).display;
        const shownMain = getComputedStyle(op.el.querySelector('[data-op="main"]')).display;
        const tabsTxt = [...op.el.querySelectorAll('[data-op="tabs"] button')].map((b) => b.textContent).join(',');
        pressKey('Escape'); await nextFrames(1);
        const backSettings = !op.isOpen && currentModal() === 'settings' && menus.screen === 'settings';
        out.push({ name: 'Akses Pengaturan → "Mode Pemilik" → PIN (salah ditolak, benar membuka); UI jujur: PIN bukan pengaman, data hanya di browser ini; Esc kembali ke Pengaturan',
            pass: !!btn && lockShown && honest && !wrong && wrongMsg === 'PIN salah.' && right && op.unlocked && shownLock === 'none' && shownMain !== 'none'
                && tabsTxt.startsWith('Kamar,Kontak,Data') && backSettings,
            detail: `tombol ${!!btn}; layar PIN ${lockShown}; jujur ${honest}; PIN salah → "${wrongMsg}"; benar → ${right} (form PIN display ${shownLock}, panel ${shownMain}); tab ${tabsTxt}; Esc → ${currentModal()}` });
        menus.resume(); await nextFrames(1);

        // 2. #admin
        op.lock();
        location.hash = CONFIG.ADMIN.HASH;
        await new Promise((r) => setTimeout(r, 50));
        const viaHash = op.isOpen && currentModal() === 'pemilik';
        op.hide();
        const hashCleared = location.hash === '';
        out.push({ name: '#admin membuka Mode Pemilik (layar PIN); menutup panel menghapus #admin dari URL',
            pass: viaHash && hashCleared, detail: `buka ${viaHash}; hash setelah tutup "${location.hash}"` });

        // 3. validasi form kamar
        op.show(); op.tryPin(CONFIG.ADMIN.PIN); op.setTab('kamar'); op.selectRoom('06');
        let form = f('[data-op="roomform"]');
        const attempt = (patch) => {
            op.selectRoom('06'); form = f('[data-op="roomform"]');
            for (const [k, v] of Object.entries(patch)) setVal(form, k, v);
            const ok = op.saveRoom();
            return { ok, msg: f('[data-op="roommsg"]').textContent };
        };
        const before = JSON.stringify(st.get('06'));
        const v0 = attempt({ price_month: '0', available_from: '2030-02-01' });
        const vNeg = attempt({ price_month: '-5', available_from: '2030-02-01' });
        const vTxt = attempt({ price_month: '1,5 juta', available_from: '2030-02-01' });
        const vDate = attempt({ price_month: '1.250.000', available_from: '' });
        op.selectRoom('06'); form = f('[data-op="roomform"]');
        const opt = document.createElement('option'); opt.value = 'kosong'; form.elements.status.appendChild(opt); form.elements.status.value = 'kosong';
        setVal(form, 'price_month', '1250000'); setVal(form, 'available_from', '2030-02-01');
        const vStatus = { ok: op.saveRoom(), msg: f('[data-op="roommsg"]').textContent };
        const unchanged = JSON.stringify(st.get('06')) === before && !st.isOverridden('06');
        out.push({ name: 'Form kamar menolak: harga 0, negatif, teks ("1,5 juta"), tanggal kosong, status di luar daftar; data tidak berubah',
            pass: !v0.ok && !vNeg.ok && !vTxt.ok && !vDate.ok && !vStatus.ok && /harga per bulan/.test(v0.msg) && /tanggal tersedia wajib/.test(vDate.msg)
                && /status harus/.test(vStatus.msg) && unchanged,
            detail: `0: ${v0.msg.slice(0, 50)} | teks: ${vTxt.msg.slice(0, 60)} | tgl: ${vDate.msg.slice(0, 50)} | status: ${vStatus.msg.slice(0, 50)} | tak berubah ${unchanged}` });

        // 4. simpan sah → kartu, plat, denah, daftar langsung berubah + localStorage; kembalikan kamar ke bawaan
        const okSave = attempt({ status: 'dipesan', price_month: 'Rp 1.250.000', price_week: '', deposit: '500.000', size_m2: '12,5',
            available_from: '2030-02-01', facilities: 'KM dalam\nkasur single', notes: 'catatan uji' });
        const r6 = st.get('06');
        const plate = (() => { const p = world.root.getObjectByName('plate_number_06'); const c = p.material.map.image;
            const d = c.getContext('2d').getImageData(c.width / 2, c.height - 6 - CONFIG.BOOKING.PLATE_STRIP_PX / 2, 1, 1).data;
            return '#' + [d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join(''); })();
        const tip = kos.denah.tipInfo('06');
        rc.openList(); const listRow = rc.list.querySelector('tr[data-room="06"]').textContent; rc.closeList({ restore: false });
        let ls = null; try { ls = JSON.parse(localStorage.getItem(CONFIG.BOOKING.STORAGE_KEY)); } catch (e) { /* abaikan */ }
        const marked = !!pane().querySelector('.op-rooms button[data-room="06"] sup');
        click(f('[data-op="roomdefault"]'));
        const restored = !st.isOverridden('06') && st.get('06').price_month === st.defaults.rooms.find((r) => r.number === '06').price_month;
        out.push({ name: 'Simpan kamar 06: harga "Rp 1.250.000" → 1250000, deposit, ukuran "12,5"; plat, tooltip denah, Daftar Kamar berubah langsung; tersimpan di localStorage; "Kembalikan ke bawaan"',
            pass: okSave.ok && r6.price_month === 1250000 && r6.deposit === 500000 && r6.size_m2 === 12.5 && r6.status === 'dipesan' && r6.price_week === null
                && JSON.stringify(r6.facilities) === '["KM dalam","kasur single"]' && plate === COL.dipesan && /Rp1\.250\.000/.test(tip) && /Dipesan/.test(tip)
                && /Rp1\.250\.000/.test(listRow) && ls && ls.rooms && ls.rooms['06'] && ls.rooms['06'].price_month === 1250000 && marked && restored,
            detail: `"${okSave.msg.slice(0, 70)}"; plat ${plate}; localStorage ${ls ? JSON.stringify(ls.rooms['06']).slice(0, 80) : '-'}; bawaan lagi ${restored}` });

        // 5. kontak: pratinjau link wa.me, nomor salah ditolak, simpan → tombol booking aktif
        op.setTab('kontak');
        form = f('[data-op="contactform"]');
        setVal(form, 'wa_number', '0812 3456 789x');
        const badPrev = f('[data-op="wapreview"]').className.includes('err');
        const badSave = op.saveContact();
        setVal(form, 'owner_name', 'Pemilik Uji');
        setVal(form, 'wa_number', '+62 812-3456-7890');
        const prevHtml = f('[data-op="wapreview"]').innerHTML;
        const goodSave = op.saveContact();
        rc.openDetail('01', { from: 'daftar' });
        const bookOn = !rc.modal.querySelector('[data-rm="book"]').disabled;
        rc.closeDetail({ restore: false });
        out.push({ name: 'Kontak: nomor WA dinormalisasi + pratinjau link wa.me; nomor salah ditolak; simpan → tombol booking aktif',
            pass: badPrev && !badSave && /6281234567890/.test(prevHtml) && /https:\/\/wa\.me\/6281234567890/.test(prevHtml) && goodSave
                && st.contact().wa_number === '6281234567890' && st.contact().owner_name === 'Pemilik Uji' && bookOn,
            detail: `salah → ${badPrev ? 'merah' : '?'}, simpan ${badSave}; pratinjau "${prevHtml.replace(/<[^>]+>/g, '').slice(0, 70)}"; tombol booking aktif ${bookOn}` });

        // 6. ekspor → impor (salah JSON, skema salah, sah) → reset dua langkah
        op.setTab('data');
        st.update('02', { status: 'terisi', price_month: 1400000, available_from: '2030-03-01' });
        click(f('[data-op="export"]'));
        const exp = saved[0] ? JSON.parse(saved[0].text) : null;
        st.reset();
        const fileOf = (text, name) => new File([text], name, { type: 'application/json' });
        const syntax = await op.importFile(fileOf('{ rusak', 'rusak.json'));
        const schemaBad = JSON.parse(saved[0].text); schemaBad.rooms[0].status = 'kosong'; schemaBad.rooms[1].price_month = -1;
        const schema = await op.importFile(fileOf(JSON.stringify(schemaBad), 'salah.json'));
        const stillDefault = !st.isOverridden('02');
        // impor lewat <input type=file> (DataTransfer) seperti pengguna
        const input = f('[data-op="import"]');
        const dt = new DataTransfer(); dt.items.add(fileOf(saved[0].text, 'rooms_info.json'));
        input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
        for (let i = 0; i < 20 && !st.isOverridden('02'); i++) await new Promise((r) => setTimeout(r, 10));
        const imported = st.get('02').status === 'terisi' && st.get('02').price_month === 1400000 && st.contact().wa_number === '6281234567890';
        const r1 = op.resetClick();
        const armed = /Yakin/.test(f('[data-op="reset"]').textContent) && st.isOverridden('02');
        const r2 = op.resetClick();
        let lsAfter = 'x'; try { lsAfter = localStorage.getItem(CONFIG.BOOKING.STORAGE_KEY); } catch (e) { /* abaikan */ }
        out.push({ name: 'Data: Ekspor JSON (Blob, skema sah) → Impor: JSON rusak & skema salah ditolak utuh, berkas sah lewat <input type=file> diterapkan → Reset dua klik',
            pass: !!exp && saved[0].name === 'rooms_info.json' && validateData(exp).length === 0 && exp.rooms.find((r) => r.number === '02').price_month === 1400000
                && !syntax.ok && !schema.ok && schema.errors.length >= 2 && stillDefault && imported && !r1 && armed && r2 && !st.isOverridden('02') && lsAfter === null,
            detail: `ekspor ${saved[0] ? saved[0].text.length : 0} B; rusak: ${syntax.errors}; skema: ${schema.errors.slice(0, 2).join(' / ')}; impor file ${imported}; reset 1 → siaga ${armed}, 2 → ${r2}; localStorage ${lsAfter}` });
        // 7. jalur unduh asli: Blob + <a download> (createObjectURL & klik anchor ditiru agar tidak ada unduhan)
        const realURL = URL.createObjectURL, realClick = HTMLAnchorElement.prototype.click;
        let blob = null, anchor = null;
        URL.createObjectURL = (b) => { blob = b; return 'blob:uji'; };
        HTMLAnchorElement.prototype.click = function () { anchor = { download: this.download, href: this.getAttribute('href'), inDoc: document.body.contains(this) }; };
        try { realSave('rooms_info.json', '{"a":1}\n'); } finally { URL.createObjectURL = realURL; HTMLAnchorElement.prototype.click = realClick; }
        const blobText = blob ? await blob.text() : '';
        out.push({ name: 'Ekspor: berkas dibuat sebagai Blob application/json dan diunduh lewat <a download="rooms_info.json">',
            pass: !!blob && blob.type === 'application/json' && blobText === '{"a":1}\n' && anchor && anchor.download === 'rooms_info.json' && anchor.href === 'blob:uji' && anchor.inDoc,
            detail: `blob ${blob ? blob.type + ', ' + blob.size + ' B' : '-'}; anchor ${JSON.stringify(anchor)}` });
        op.hide({ restore: false });
    } finally {
        op.api.save = realSave;
        if (op.isOpen) op.hide({ restore: false });
        if (rc.detailRoom) rc.closeDetail({ restore: false });
        if (rc.listOpen) rc.closeList({ restore: false });
        st.restore(snap);
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        if (menus.screen) menus.resume();
    }
    return out;
}


// ---------------------------------------------------------------- F4: penilaian SUS
async function testSus(kos) {
    const out = [];
    const { susForm: sf, ownerPanel: op, menus } = kos;
    if (!sf) return [{ name: 'Kuesioner SUS dimuat (FEATURES.sus)', pass: false, detail: 'kos.susForm kosong' }];
    const snap = sf.snapshot();
    const realSave = sf.api.save;
    const saved = [];
    sf.api.save = (name, text, type) => saved.push({ name, text, type });
    const fill = (answers, kosAns = [4, 5, null], role = 'calon', comment = '') => {
        const f = sf.el.querySelector('[data-sus="form"]');
        SUS_ITEMS.forEach((it, i) => { if (answers[i] !== null) f.querySelector(`input[name="${it.id}"][value="${answers[i]}"]`).checked = true; });
        kosAns.forEach((v, i) => { if (v !== null) f.querySelector(`input[name="kos${i + 1}"][value="${v}"]`).checked = true; });
        f.elements.role.value = role; f.elements.comment.value = comment;
        return f;
    };
    try {
        // 1. uji unit
        const unit = runSusTests();
        const uf = unit.filter((r) => !r.pass);
        out.push({ name: `Uji unit SUS (js/eval/__tests__.js): ${unit.length} uji`, pass: !uf.length,
            detail: uf.length ? uf.map((r) => `${r.name}: ${r.detail}`).join(' | ') : unit.map((r) => r.name.split(':')[0]).join(', ') });

        // 2. menu → form (10 butir placeholder + teks Brooke, 3 butir kos, peran, komentar); Esc kembali ke menu jeda
        sf.restore('[]');
        menus.openPause(); await nextFrames(1);
        click(menus.root.querySelector('[data-screen="pause"] button[data-action="sus"]')); await nextFrames(1);
        const items = [...sf.el.querySelectorAll('.sus-item')];
        const legends = items.map((x) => x.querySelector('legend').textContent);
        const formOk = sf.isOpen && currentModal() === 'sus' && items.length === 13 && items.every((x) => x.querySelectorAll('input[type=radio]').length === 5)
            && legends[0].includes('[ISI DARI SHARFINA & SANTOSO 2016 — butir 1]') && legends[0].includes('Brooke 1996') && /I think that I would like/.test(legends[0])
            && !!sf.el.querySelector('select[name="role"]') && !!sf.el.querySelector('textarea[name="comment"]');
        pressKey('Escape'); await nextFrames(1);
        const backPause = !sf.isOpen && currentModal() === 'pause';
        out.push({ name: 'Menu jeda → "Beri Penilaian": 10 butir SUS (placeholder Indonesia + teks asli Brooke) + 3 butir kos, skala 1–5, peran, komentar; Esc kembali ke jeda',
            pass: formOk && backPause, detail: `${items.length} butir; "${legends[0].slice(0, 80)}…"; Esc → ${currentModal()}` });

        // 3. belum lengkap → ditolak, butir ditandai
        sf.show();
        fill([4, 2, null, 2, 4, 2, null, 2, 4, 2], [null, null, null], '');
        const r0 = sf.submit();
        const msg0 = sf.el.querySelector('[data-sus="msg"]').textContent;
        const marked = [...sf.el.querySelectorAll('.sus-item.miss')].map((x) => x.dataset.item).join(',');
        out.push({ name: 'Kirim belum lengkap: ditolak, butir yang kosong ditandai merah, peran wajib; tidak ada yang tersimpan',
            pass: r0 === null && /Butir 3, 7 belum dijawab/.test(msg0) && /Saya adalah/.test(msg0) && marked === 'sus3,sus7' && sf.responses.length === 0,
            detail: `"${msg0}"; ditandai ${marked}` });

        // 4. lengkap → skor 75, layar terima kasih, tersimpan di localStorage; "Isi lagi"
        fill([4, 2, 4, 2, 4, 2, 4, 2, 4, 2], [4, 5, null], 'calon', 'bagus, tapi "lambat"');
        const r1 = sf.submit();
        const thanks = sf.el.textContent.replace(/\s+/g, ' ');
        let ls = null; try { ls = JSON.parse(localStorage.getItem(CONFIG.SUS.STORAGE_KEY)); } catch (e) { /* abaikan */ }
        click(sf.el.querySelector('[data-sus="again"]'));
        const again = !!sf.el.querySelector('[data-sus="form"]') && sf.el.querySelectorAll('input:checked').length === 0;
        fill([5, 1, 5, 1, 5, 1, 5, 1, 5, 1], [5, 5, 5], 'penyewa');
        const r2 = sf.submit();
        sf.hide({ restore: false });
        out.push({ name: 'Kirim lengkap: skor SUS 75 ("di atas rata-rata"), terima kasih, tersimpan di localStorage; "Isi lagi" untuk responden berikutnya',
            pass: !!r1 && sf.state.lastScore === 100 && /75 dari 100/.test(thanks) && /di atas rata-rata/.test(thanks) && /bukan persentase/.test(thanks)
                && Array.isArray(ls) && ls.length === 1 && ls[0].comment === 'bagus, tapi "lambat"' && JSON.stringify(ls[0].kos) === '[4,5,null]'
                && again && !!r2 && sf.responses.length === 2,
            detail: `"${thanks.slice(0, 90)}"; localStorage ${ls ? ls.length : '-'} respons; isi lagi ${again}; total ${sf.responses.length}` });

        // 5. rekap di Mode Pemilik: n, rata-rata, SD, per butir; ekspor CSV; impor beberapa CSV (gabung, ganda dilewati, baris salah dilaporkan); hapus dua klik
        op.show(); op.tryPin(CONFIG.ADMIN.PIN); op.setTab('penilaian');
        const pane = op.pane;
        const kpi = [...pane.querySelectorAll('.sus-kpi b')].map((b) => b.textContent);
        const rowsN = pane.querySelectorAll('.sus-table tbody tr').length;
        click(pane.querySelector('[data-sus="export"]'));
        const csv = saved[0] ? saved[0].text : '';
        const parsed = fromCSV(csv);
        const other = [
            { id: 'perangkat-b-1', at: '2026-12-12T09:00:00.000Z', role: 'calon', sus: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3], kos: [3, 3, 3], comment: '' },
            { id: 'perangkat-b-2', at: '2026-12-12T09:05:00.000Z', role: 'pemilik', sus: [4, 1, 4, 1, 4, 1, 4, 1, 4, 1], kos: [null, null, null], comment: 'oke' },
        ];
        const csvB = toCSV(other) + 'rusak,2026,calon,9,9,9,9,9,9,9,9,9,9,0,,,,x\r\n';
        const input = pane.querySelector('[data-sus="import"]');
        const dt = new DataTransfer();
        dt.items.add(new File([csvB], 'perangkat_b.csv', { type: 'text/csv' }));
        dt.items.add(new File([csv], 'perangkat_a_lagi.csv', { type: 'text/csv' }));
        input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
        const impRes = await sf.state.lastImport;
        const msgImp = pane.querySelector('[data-sus="recapmsg"]').textContent;
        const sum = sf.summary();
        const kpi2 = [...pane.querySelectorAll('.sus-kpi b')].map((b) => b.textContent);
        out.push({ name: 'Rekap di Mode Pemilik (tab Penilaian): n, rata-rata, SD, min–maks, tabel 10+3 butir; Ekspor CSV; Impor 2 CSV sekaligus: gabung, id ganda dilewati, baris salah dilaporkan',
            pass: kpi[0] === '2' && kpi[1] === '87,5' && rowsN === 13 && saved[0].name === 'penilaian_sus.csv' && /text\/csv/.test(saved[0].type) && csv.startsWith('﻿')
                && parsed.responses.length === 2 && parsed.errors.length === 0 && sf.responses.length === 4 && /2 respons ditambahkan/.test(msgImp) && /2 duplikat/.test(msgImp)
                && /baris 4/.test(msgImp) && impRes.added === 2 && impRes.duplicates === 2 && sum.n === 4 && Math.abs(sum.mean - 78.125) < 1e-9 && kpi2[0] === '4',
            detail: `awal [${kpi.join(' | ')}]; ekspor ${csv.length} B; impor: "${msgImp.slice(0, 120)}"; akhir n ${sum.n}, rata-rata ${sum.mean}, SD ${sum.sd && sum.sd.toFixed(2)}` });
        const c1 = sf.clearClick(pane), c2 = sf.clearClick(pane);
        let lsGone = 'x'; try { lsGone = localStorage.getItem(CONFIG.SUS.STORAGE_KEY); } catch (e) { /* abaikan */ }
        out.push({ name: 'Hapus semua penilaian: dua klik; localStorage dikosongkan',
            pass: !c1 && c2 && sf.responses.length === 0 && lsGone === null, detail: `klik 1 ${c1}, klik 2 ${c2}; localStorage ${lsGone}` });
        op.hide({ restore: false });

        // 6. localStorage gagal → tetap bisa mengirim, ada peringatan
        const realSet = Storage.prototype.setItem;
        Storage.prototype.setItem = () => { throw new Error('QuotaExceededError (uji)'); };
        let warn = false, kept = false;
        try {
            sf.show(); fill([3, 3, 3, 3, 3, 3, 3, 3, 3, 3], [null, null, null], 'lain');
            const r = sf.submit();
            warn = /Penyimpanan perangkat penuh/.test(sf.el.textContent); kept = !!r && sf.responses.length === 1;
        } finally { Storage.prototype.setItem = realSet; sf.hide({ restore: false }); }
        out.push({ name: 'localStorage melempar error: penilaian tetap diterima di sesi ini + peringatan ke responden',
            pass: warn && kept, detail: `peringatan ${warn}; tersimpan di memori ${kept}` });
    } finally {
        sf.api.save = realSave;
        if (sf.isOpen) sf.hide({ restore: false });
        if (op && op.isOpen) op.hide({ restore: false });
        sf.restore(snap);
        if (menus.screen) menus.resume();
    }
    return out;
}

// ---------------------------------------------------------------- F7: cuaca
async function testWeather(kos) {
    const out = [];
    const w = kos.weather;
    const W = CONFIG.WEATHER;
    if (!w) { out.push({ name: 'Cuaca dibuat bila FEATURES.weather aktif', pass: !CONFIG.FEATURES.weather, detail: 'tidak ada kos.weather' }); return out; }
    for (const r of runWeatherTests()) out.push({ ...r, name: `[unit] ${r.name}` });
    const { scene, renderer, time, menus, lightingSys: sys, lighting, zones } = kos;
    const saved = { target: w.target, mode: w.mode, minutes: time.minutes, speed: time.speed, vol: getSettings().weatherVolume };
    const toPlay = () => { if (menus.mode !== 'play') { if (menus.mode === 'denah') menus.exitDenah(); menus.startTour(); } };
    const pose = async (p) => { toPlay(); kos.setPose(p); await nextFrames(4); };
    const fresh = (name) => { w.set(name, { instant: true }); w.step(2); sys.update(0); };   // step: kilatan lama selesai
    time.set({ minutes: 720, speed: 0 });
    const yard = { x: 2.5, y: 0, z: 5.6, yaw: Math.PI, pitch: 0.1 };
    const corridor = { x: 2.7, y: 0, z: -8, yaw: -Math.PI / 2, pitch: 0 };
    await pose(yard);
    try {
        // 1. tombol panel waktu & ikon HUD
        const row = kos.timeUI.panel.querySelector('.tp-weather');
        const btn = (k) => row.querySelector(`[data-weather="${k}"]`);
        w.set('cerah', { instant: true });
        btn('hujan').click();
        const afterClick = { target: w.target, active: btn('hujan').classList.contains('active'), icon: !kos.timeUI.hud.querySelector('.th-weather').hidden,
            note: !kos.timeUI.card.querySelector('.lc-weather').hidden, progress: w.progress };
        btn('cerah').click(); w.step(W.TRANSITION_S + 0.1);
        const iconHidden = kos.timeUI.hud.querySelector('.th-weather').hidden && kos.timeUI.card.querySelector('.lc-weather').hidden;
        btn('acak').click();
        const expect = w.weatherAt(time.date, time.minutes);
        const acak = { mode: w.mode, target: w.target, expect, active: btn('acak').classList.contains('active') };
        btn('acak').click();
        out.push({ name: 'Panel waktu: tombol Cerah/Berawan/Hujan/Badai/Acak, tombol aktif ditandai, ikon cuaca di HUD jam & catatan "langit cerah" di kartu profil cahaya (tersembunyi saat cerah)',
            pass: row.querySelectorAll('[data-weather]').length === 5 && afterClick.target === 'hujan' && afterClick.active && afterClick.icon && afterClick.note && afterClick.progress === 0
                && iconHidden && acak.mode === 'acak' && acak.active && acak.target === acak.expect && w.mode === 'manual',
            detail: `klik Hujan → ${afterClick.target}, ikon ${afterClick.icon ? 'tampil' : 'hilang'}; Acak jam ${time.minutes | 0} → ${acak.target} (harusnya ${acak.expect})` });

        // 2. transisi 5–10 s (smoothstep)
        fresh('cerah');
        w.set('badai');
        const sunAt = [];
        for (let t = 0; t <= W.TRANSITION_S + 0.5; t += 0.5) { sunAt.push([t, w.params.sun, w.progress]); w.step(0.5); }
        const mid = sunAt.find(([t]) => Math.abs(t - W.TRANSITION_S / 2) < 0.26);
        const end = sunAt.find(([, , k]) => k >= 1);
        out.push({ name: `Transisi cuaca ${W.TRANSITION_S} s (5–10 s): mulus & monoton, separuh jalan di tengah waktu, selesai tepat di akhir`,
            pass: W.TRANSITION_S >= 5 && W.TRANSITION_S <= 10 && sunAt.every(([, v], i) => i === 0 || v <= sunAt[i - 1][1] + 1e-12)
                && Math.abs(mid[1] - (1 + W.STATES.badai.sun) / 2) < 0.08 && end && end[0] >= W.TRANSITION_S - 0.5 && end[0] <= W.TRANSITION_S + 0.5,
            detail: `matahari t=0 ${sunAt[0][1].toFixed(2)} · t=${mid[0]} ${mid[1].toFixed(2)} · selesai t=${end ? end[0] : '—'} s` });

        // 3. pengali sistem cahaya (hasil Step 3 cerah × parameter cuaca, tidak menumpuk antar-frame)
        fresh('cerah');
        const clear = { sun: lighting.sun.intensity, hemi: lighting.hemi.intensity, turb: sys.sky.uniforms.turbidity.value, far: scene.fog.far,
            env: scene.environmentIntensity, skyI: sys.sky.state.intensity, exp: renderer.toneMappingExposure };
        fresh('badai');
        sys.update(0); sys.update(0);
        const B = W.STATES.badai;
        const storm = { sun: lighting.sun.intensity, hemi: lighting.hemi.intensity, turb: sys.sky.uniforms.turbidity.value, far: scene.fog.far,
            env: scene.environmentIntensity, skyI: sys.sky.state.intensity, exp: renderer.toneMappingExposure };
        const rel = (a, b, k) => Math.abs(a - b * k) <= 1e-6 + 1e-4 * Math.abs(b * k);
        out.push({ name: 'Badai: matahari, hemisphere, env map, intensitas untuk berkas cahaya, jarak kabut & exposure = nilai cerah × pengali; turbiditas naik (3 frame, tidak menumpuk)',
            pass: rel(storm.sun, clear.sun, B.sun) && rel(storm.hemi, clear.hemi, B.hemi) && rel(storm.env, clear.env, B.env) && rel(storm.skyI, clear.skyI, B.sun)
                && rel(storm.far, clear.far, B.fog) && Math.abs(storm.turb - clear.turb - B.turbidity) < 1e-6 && rel(storm.exp, clear.exp, B.exposure) && clear.sun > 0,
            detail: `matahari ${clear.sun.toFixed(2)} → ${storm.sun.toFixed(3)} · hemi ${clear.hemi.toFixed(2)} → ${storm.hemi.toFixed(2)} · turbiditas ${clear.turb.toFixed(1)} → ${storm.turb.toFixed(1)} · kabut ${clear.far} → ${storm.far.toFixed(0)} m` });

        // 4. hujan hanya di luar & koridor; tidak di kamar & denah; menu utama di sekitar gedung
        fresh('hujan');
        const vis = {};
        await pose(yard); sys.update(0); vis.luar = [zones.here.kind, w.rain.mesh.visible];
        await pose(corridor); sys.update(0); vis.koridor = [zones.here.kind, w.rain.mesh.visible];
        await pose(roomCenter(kos, '01')); sys.update(0); vis.kamar = [zones.here.kind, w.rain.mesh.visible];
        menus.openDenah(); await nextFrames(3); sys.update(0); vis.denah = [menus.mode, w.rain.mesh.visible];
        menus.exitDenah(); menus.openMain(); await nextFrames(3); sys.update(0); vis.menu = [menus.mode, w.rain.mesh.visible];
        await pose(yard);
        out.push({ name: 'Hujan tampil di luar & koridor, tidak di kamar & denah; menu utama: hujan di sekitar gedung',
            pass: vis.luar[0] === 'luar' && vis.luar[1] && vis.koridor[0] === 'koridor' && vis.koridor[1] && vis.kamar[0] === 'kamar' && !vis.kamar[1]
                && vis.denah[0] === 'denah' && !vis.denah[1] && vis.menu[0] === 'orbit' && vis.menu[1],
            detail: Object.entries(vis).map(([k, [z, v]]) => `${k} (${z}) ${v ? 'hujan' : '—'}`).join(' · ') });

        // 5. masker atap DI GPU: render tetes hujan saja dari atas (kamera ortografis) ke render target, semua tetes,
        //    kotak hujan setinggi 0–8 m (di bawah batas atap) → tidak boleh ada piksel hujan di dalam jejak gedung
        sys.update(0);
        const R = w.rain, U = R.uniforms, m = U.uMask.value, top = U.uMaskTop.value;
        const keep = { amount: U.uAmount.value, center: U.uCenter.value.clone(), box: U.uBox.value.clone(), fade: U.uFade.value,
            wind: U.uWind.value.clone(), len: U.uLen.value, color: U.uColor.value.clone(), op: U.uOpacity.value, count: R.drawCount, vis: R.mesh.visible };
        const roof = w.roofed;
        const cx = (roof.min.x + roof.max.x) / 2, cz = (roof.min.z + roof.max.z) / 2;
        const half = 26, N = 208, px = (2 * half) / N;
        U.uAmount.value = 1; U.uCenter.value.set(cx, 4, cz); U.uBox.value.set(2 * half, 8, 2 * half); U.uFade.value = 1e4;
        U.uWind.value.set(2, 0); U.uLen.value = 1; U.uColor.value.setRGB(1, 1, 1); U.uOpacity.value = 1;
        R.setDrawCount(R.maxDrops); R.mesh.visible = true;
        const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 100);
        cam.up.set(0, 0, -1); cam.position.set(cx, 60, cz); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld(true);
        const rt = new THREE.WebGLRenderTarget(N, N);
        const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
        const buf = new Uint8Array(N * N * 4);
        try {
            renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
            renderer.render(R.mesh, cam);
            renderer.readRenderTargetPixels(rt, 0, 0, N, N, buf);
        } finally {
            renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevAlpha); rt.dispose();
            U.uAmount.value = keep.amount; U.uCenter.value.copy(keep.center); U.uBox.value.copy(keep.box); U.uFade.value = keep.fade;
            U.uWind.value.copy(keep.wind); U.uLen.value = keep.len; U.uColor.value.copy(keep.color); U.uOpacity.value = keep.op;
            R.setDrawCount(keep.count); R.mesh.visible = keep.vis;
        }
        // piksel (i, j dari bawah) → dunia: kanan = +x, atas layar = −z
        const margin = 1.5;      // ekor tetes (angin) boleh menjorok ±1,3 m dari kepala tetes yang di luar
        let inside = 0, outside = 0, outsideCells = 0;
        for (let j = 0; j < N; j++) {
            for (let i = 0; i < N; i++) {
                const x = cx - half + (i + 0.5) * px, z = cz + half - (j + 0.5) * px;
                const lit = buf[(j * N + i) * 4] > 40;
                let inner = false, near = false;
                for (let k = 0; k < 2; k++) {
                    if (top[k] < 8) continue;
                    if (x > m[k].x + margin && x < m[k].z - margin && z > m[k].y + margin && z < m[k].w - margin) inner = true;
                    if (x > m[k].x - margin && x < m[k].z + margin && z > m[k].y - margin && z < m[k].w + margin) near = true;
                }
                if (inner && lit) inside++;
                if (!near) { outsideCells++; if (lit) outside++; }
            }
        }
        out.push({ name: 'Masker hujan di GPU (vertex shader): render tetes dari atas → 0 piksel hujan di dalam jejak kamar/koridor/tangga, hujan ada di luar; batas atap ≥ puncak gedung',
            pass: inside === 0 && outside > outsideCells * 0.05 && top[0] >= roof.max.y && keep.count === kos.quality.preset.rainDrops,
            detail: `piksel hujan: dalam gedung ${inside}, luar ${outside}/${outsideCells}; batas ${top[0].toFixed(1)} m ≥ ${roof.max.y.toFixed(1)} m; ${keep.count} tetes (preset ${kos.quality.name})` });

        // 6. permukaan basah: clone, asli utuh, lebih gelap & licin, kembali kering (kedua varian preset)
        const before = w.wetTargets.map((t) => ({ hex: t.dry.color.getHex(), type: t.dry.type, rough: t.dry.roughness }));
        const P = kos.quality.preset;
        const wasPbr = P.wetPbr;
        let darker, lite;
        try {
            P.wetPbr = true; fresh('hujan');
            darker = w.wetTargets.every((t) => t.mesh.material === t.pbr && t.pbr.isMeshStandardMaterial && t.pbr.color.r < t.base.color.r
                && Math.abs(t.pbr.roughness - W.WET.ROUGHNESS) < 1e-6);
            P.wetPbr = false; sys.update(0);
            lite = w.wetTargets.every((t) => t.mesh.material === t.lite && t.lite !== t.dry && t.lite.type === t.dry.type && t.lite.color.r < t.dry.color.r);
        } finally { P.wetPbr = wasPbr; }
        fresh('cerah');
        const dry = w.wetTargets.every((t) => t.mesh.material === t.dry);
        const untouched = w.wetTargets.every((t, i) => t.dry.color.getHex() === before[i].hex && t.dry.type === before[i].type && t.dry.roughness === before[i].rough);
        out.push({ name: `Permukaan basah (${w.wetTargets.length} mesh luar): material clone (Sedang/Tinggi: Standard gelap & roughness ${W.WET.ROUGHNESS}; Rendah: clone lebih gelap), material asli tidak berubah, cerah → kering`,
            pass: w.wetTargets.length >= 4 && darker && lite && dry && untouched,
            detail: `${w.wetTargets.map((t) => `${t.name} ${t.dry.type.replace('Mesh', '').replace('Material', '')}`).join(', ')} · PBR ${darker} · Rendah ${lite} · kering ${dry} · asli utuh ${untouched}` });
        out.push({ name: 'Basah naik cepat saat hujan, kering perlahan setelah cerah (tidak langsung kering)',
            pass: (() => { w.set('hujan', { instant: true }); w.set('cerah'); w.step(W.TRANSITION_S + 0.5); const a = w.wetness; w.step(W.WET.DRY_S); const b = w.wetness; w.step(W.WET.DRY_S * 6); return a > 0.5 && b < a && b > 0.05 && w.wetness === 0; })(),
            detail: `kering τ = ${W.WET.DRY_S} s, basah τ = ${W.WET.UP_S} s` });

        // 7. kilat: tanpa lampu tambahan, tanpa program shader baru, tanpa update peta bayangan, di dalam far plane
        w.setPaused(true);
        fresh('badai');
        await pose(yard);
        w.step(2); sys.update(0);
        kos.postfx.render();
        const lights0 = countLights(scene), prog0 = renderer.info.programs.length;
        const shadow0 = kos.shadowRequests();
        const hemi0 = lighting.hemi.intensity;
        const s1 = w.strike({ distance: 686, azimuth: 0.4 });
        w.step(0.02); sys.update(0);
        const hemiFlash = lighting.hemi.intensity;
        const bolt = w.bolt.mesh;
        const pos = bolt.geometry.attributes.position, nv = bolt.geometry.drawRange.count;
        const camInv = kos.camera.matrixWorldInverse, q = new THREE.Vector3();
        let maxDepth = 0;
        for (let i = 0; i < nv; i++) { q.fromBufferAttribute(pos, i).applyMatrix4(camInv); maxDepth = Math.max(maxDepth, -q.z); }
        const visibleDuring = bolt.visible && bolt.material.opacity > 0.5;
        kos.postfx.render();
        await nextFrames(3);
        w.step(1); sys.update(0);
        w.setPaused(false);
        kos.postfx.render();
        const lights1 = countLights(scene), prog1 = renderer.info.programs.length, shadow1 = kos.shadowRequests();
        out.push({ name: 'Kilat (midpoint displacement): tanpa lampu tambahan, tanpa shader baru, tanpa update peta bayangan; hemisphere berkedip; pita di dalam far plane',
            pass: JSON.stringify(lights0) === JSON.stringify(lights1) && prog0 === prog1 && shadow1 === shadow0 && hemiFlash > hemi0 * 1.5
                && visibleDuring && !bolt.visible && maxDepth > 1 && maxDepth < kos.camera.far && s1.points === 2 ** W.LIGHTNING.DEPTH + 1,
            detail: `lampu ${JSON.stringify(lights1)} · program ${prog0}→${prog1} · update bayangan ${shadow0}→${shadow1} · hemi ×${(hemiFlash / hemi0).toFixed(2)} · kedalaman maks ${maxDepth.toFixed(0)} m < far ${kos.camera.far}` });
        out.push({ name: 'Guntur dijadwalkan jarak / 343 s setelah kilat (686 m → 2 s); kilat digambar dengan sudut sambaran sungguhan',
            pass: Math.abs(s1.thunderDelay - 2) < 1e-9 && s1.distance === 686 && s1.renderDistance <= kos.camera.far && Math.abs(s1.angleDeg - Math.atan(W.LIGHTNING.CLOUD_BASE / 686) * 180 / Math.PI) < 0.1,
            detail: `tunda ${s1.thunderDelay.toFixed(3)} s · digambar ${s1.renderDistance} m, sudut ${s1.angleDeg}°` });

        // 8. semua cuaca: jumlah lampu & program shader tetap (material basah & objek cuaca sudah dikompilasi saat muat)
        const progs = [];
        const lightsAll = [];
        for (const k of ['cerah', 'berawan', 'hujan', 'badai', 'cerah']) {
            fresh(k);
            for (const p of [yard, corridor]) { await pose(p); kos.postfx.render(); }
            progs.push(renderer.info.programs.length);
            lightsAll.push(JSON.stringify(countLights(scene)));
        }
        out.push({ name: 'Ganti cuaca tidak menambah lampu maupun program shader (tanpa kompilasi saat bermain)',
            pass: progs.every((x) => x === progs[0]) && lightsAll.every((x) => x === lightsAll[0]),
            detail: `program: ${progs.join(' → ')} · lampu ${lightsAll[0]}` });

        // 9. pengukur terang L6: cuaca dinetralkan (analisis mengasumsikan langit cerah)
        fresh('cerah');
        const mc = sys.meter.measureOnce('01', 600);
        fresh('badai');
        const mb = sys.meter.measureOnce('01', 600);
        sys.update(0);
        // F9: preset tanpa wetPbr (Rendah) memakai material basah Lambert (t.lite)
        const wetMat = (t) => (kos.quality.preset.wetPbr !== false ? t.pbr : t.lite);
        const restored = w.rain.mesh.visible && w.wetTargets.every((t) => t.mesh.material === wetMat(t));
        out.push({ name: 'Pengukur terang (L6) saat badai = saat cerah: cuaca dinetralkan selama pengukuran, lalu kembali',
            pass: Math.abs(mc.luma - mb.luma) < 1e-6 && mc.index === mb.index && restored,
            detail: `kamar 01 10:00 cerah ${mc.luma} / badai ${mb.luma} (indeks ${mb.index}); setelahnya hujan & basah kembali ${restored}` });

        // 10. suara: AudioContext baru dibuat setelah gesture, guntur tertunda, slider volume
        const au = createWeatherAudio({ A: W.AUDIO });
        const beforeGesture = au.ctx === null;
        window.dispatchEvent(new PointerEvent('pointerdown'));
        const ctx = au.ctx;
        let audioOk = false, detail = 'AudioContext tidak tersedia';
        if (ctx) {
            au.update({ rain: 1, indoor: true, volume: 0.5 });
            const th = au.thunder(343);
            audioOk = th.delay === 1 && Math.abs(th.at - (ctx.currentTime + 1)) < 0.1 && !!au.nodes.rain && au.state.created;
            detail = `sebelum gesture: ${beforeGesture ? 'belum ada' : 'ADA'} · sesudah: ${ctx.state} · guntur 343 m mulai +${(th.at - ctx.currentTime).toFixed(2)} s`;
            ctx.close();
        }
        out.push({ name: 'Suara hujan/guntur WebAudio: AudioContext dibuat setelah gesture pertama, guntur dijadwalkan +jarak/343 s',
            pass: beforeGesture && audioOk, detail });
        const slider = document.querySelector('[data-set="weatherVolume"]');
        let volOk = false;
        if (slider) {
            slider.value = '25'; slider.dispatchEvent(new Event('input', { bubbles: true }));
            volOk = getSettings().weatherVolume === 25;
        }
        out.push({ name: 'Pengaturan: slider "Volume suara cuaca" tersimpan di settings', pass: volOk,
            detail: slider ? `nilai ${getSettings().weatherVolume}` : 'slider tidak ada' });
    } finally {
        updateSettings({ weatherVolume: saved.vol });
        w.setPaused(false);
        if (saved.mode === 'acak') w.setMode('acak'); else w.set(saved.target, { instant: true });
        w.step(W.WET.DRY_S * 8);
        time.set({ minutes: saved.minutes, speed: saved.speed });
        toPlay();
        kos.player.respawn();
        sys.settle();
    }
    return out;
}

// ---------------------------------------------------------------- F5: tur sinematik + rekam
async function testTour(kos) {
    const out = [];
    const c = kos.cinematic;
    if (!c) { out.push({ name: 'Tur sinematik dibuat bila FEATURES.cinematic aktif', pass: !CONFIG.FEATURES.cinematic, detail: 'tidak ada kos.cinematic' }); return out; }
    for (const r of runTourTests()) out.push({ ...r, name: `[unit] ${r.name}` });
    const { menus, time, camera, renderer, interaction } = kos;
    const w = kos.weather;
    const S = TOUR_SCRIPT;
    const n = S.SHOTS.length;
    const saved = { minutes: time.minutes, speed: time.speed, paused: time.paused, wTarget: w && w.target, wMode: w && w.mode, save: c.api.save };
    const until = async (fn, max = 400) => { for (let i = 0; i < max && !fn(); i++) await nextFrames(1); return fn(); };
    const disp = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).display : 'tidak ada'; };
    const sus = kos.susForm;
    const closeSus = () => { if (sus && sus.isOpen) sus.hide({ restore: false }); };
    try {
        // keadaan dunia sebelum tur (dipulihkan setelahnya)
        closeAllDoors(kos);
        time.set({ minutes: 780, speed: 1, paused: false });
        if (w) w.set('berawan', { instant: true });
        menus.openMain();
        await nextFrames(2);

        // 1. tombol menu → tur dimulai tanpa kendali pemain
        const btnT = menus.root.querySelector('[data-action="cinematic"]');
        const btnR = menus.root.querySelector('[data-action="record"]');
        const canRec = c.recordSupported();
        if (btnT) btnT.click();
        await nextFrames(3);
        const s1 = { active: c.active, modal: currentModal(), sim: menus.simulate, mode: menus.mode, ui: !c.ui.hidden, fov: camera.fov,
            hud: disp('#time-hud'), stats: disp('#stats-container'), cross: disp('#crosshair'), speed: time.speed, paused: time.paused };
        out.push({ name: 'Menu utama: "Tur Sinematik" (+ "Rekam Tur" bila browser bisa merekam) memulai tur; modal tur, HUD jam/Stats/crosshair disembunyikan, simulasi pemain berhenti',
            pass: !!btnT && !!btnR === canRec && s1.active && s1.modal === 'tur' && !s1.sim && s1.mode === 'play' && s1.ui && s1.fov === CONFIG.TOUR.FOV
                && s1.hud === 'none' && s1.stats === 'none' && s1.cross === 'none',
            detail: `modal ${s1.modal}, simulate ${s1.sim}, HUD ${s1.hud}, Stats ${s1.stats}, fov ${s1.fov}, rekam ${canRec ? 'didukung' : 'tidak didukung'}` });

        // 2. kamera mengikuti kurva; tombol gerak tidak berpengaruh
        const feet0 = kos.player.getState().feet.clone();
        const t0 = c.t;
        document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
        await nextFrames(20);
        document.body.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
        const { pos, look, map } = c.curves;
        const u = map(c.t) / (n - 1);
        const ep = pos.getPoint(u), el = look.getPoint(u);
        const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
        const wantDir = el.clone().sub(ep).normalize();
        const moved = kos.player.getState().feet.distanceTo(feet0);
        out.push({ name: 'Kamera mengikuti CatmullRomCurve3 posisi + kurva target terpisah; W ditekan 20 frame → pemain tidak bergerak',
            pass: c.t > t0 && camera.position.distanceTo(ep) < 1e-6 && dir.angleTo(wantDir) < 1e-4 && moved < 1e-6 && pos.isCatmullRomCurve3 && look.isCatmullRomCurve3 && pos !== look,
            detail: `t ${t0.toFixed(2)} → ${c.t.toFixed(2)} s, selisih posisi ${camera.position.distanceTo(ep).toExponential(1)} m, pemain bergeser ${moved.toFixed(4)} m` });

        // 3. Jeda (tombol) & Lanjut (Spasi)
        c.ui.querySelector('[data-tr="pause"]').click();
        const tp = c.t;
        await nextFrames(10);
        const pausedOk = c.paused && c.t === tp && /Lanjut/.test(c.ui.querySelector('[data-tr="pause"]').textContent);
        pressKey('Space');
        await nextFrames(6);
        out.push({ name: 'Jeda/Lanjut: tombol Jeda menghentikan waktu tur, Spasi melanjutkan',
            pass: pausedOk && !c.paused && c.t > tp, detail: `dijeda di ${tp.toFixed(2)} s, sesudah Spasi ${c.t.toFixed(2)} s` });

        // 4. peristiwa: pintu dibuka saat detiknya lewat (animasi), jam, kartu harga & caption dari data
        const D = c.doors;
        c.seek(15.1);
        const shut = D.room.target === 0;
        await until(() => c.t > 15.45);
        const doorOk = shut && D.room.target === 1 && (D.room.moving || D.room.t > 0);
        c.seek(22);
        await nextFrames(2);
        const r = kos.roomStore ? kos.roomStore.get(S.ROOM) : null;
        const card = c.ui.querySelector('.tr-card');
        const cardOk = c.cardVisible && !card.hidden && (!r || card.textContent.includes(formatHarga(r.price_month)));
        const capFac = c.caption || '';
        const facOk = !r || (r.facilities || []).filter((f) => !/toilet|shower|^KM/i.test(f)).every((f) => capFac.includes(f));
        c.seek(33);
        const capKm = c.caption || '';
        const kmOk = !r || (r.facilities || []).filter((f) => /toilet|shower/i.test(f)).every((f) => capKm.includes(f));
        const mins = [0, 47.5, 75].map((tt) => { c.seek(tt); return Math.round(time.minutes); });
        c.seek(40);
        const sinar = c.caption || '';
        out.push({ name: 'Peristiwa: pintu kamar beranimasi terbuka saat detiknya lewat; jam 07:00 → 16:30 → 20:00; kartu harga & caption fasilitas/KM dari data kamar; caption sinar dari analisis Step 3',
            pass: doorOk && cardOk && facOk && kmOk && mins.join() === '420,990,1200' && sinar.length > 10 && sinar === (c.tokens.sinar || ''),
            detail: `pintu ${doorOk ? 'membuka' : 'TIDAK'}; jam ${mins.join(' → ')} menit; kartu "${card.textContent.replace(/\s+/g, ' ').trim()}"; caption 22 s "${capFac}"` });

        // 5. hujan di akhir: dimulai (transisi, bukan seketika) saat detiknya lewat
        let rainOk = true, rainDetail = 'tanpa cuaca';
        if (w) {
            const at = S.WEATHER[S.WEATHER.length - 1][0];
            c.seek(at - 0.2);
            const pre = w.target;
            await until(() => c.t > at + 0.1);
            rainOk = pre === 'cerah' && w.target === 'hujan' && w.progress < 1;
            rainDetail = `${pre} → ${w.target} (transisi ${(w.progress * 100).toFixed(0)} %)`;
        }
        out.push({ name: 'Cuaca: cerah sepanjang tur, hujan mulai di bagian akhir dengan transisi', pass: rainOk, detail: rainDetail });

        // 6. selesai: keadaan dipulihkan, menu utama, kuesioner SUS (reason 'tur')
        c.seek(S.DURATION - 0.25);
        await until(() => !c.active, 200);
        await nextFrames(2);
        const susOk = !sus || (sus.isOpen && /Tur sinematik selesai/.test(sus.el.textContent));
        const after = { minutes: Math.round(time.minutes), speed: time.speed, w: w && w.target, door: D.room.target, mode: menus.mode, screen: menus.screen, sim: menus.simulate,
            ui: c.ui.hidden, tourOn: document.body.classList.contains('tour-on'), fin: c.state.finished };
        closeSus();
        out.push({ name: 'Tur selesai: jam/cuaca/pintu kembali seperti sebelum tur, kembali ke menu utama, kuesioner "Beri Penilaian" terbuka (alasan: tur)',
            pass: !c.active && susOk && after.minutes === 780 && after.speed === 1 && (!w || after.w === 'berawan') && after.door === 0 && after.mode === 'orbit'
                && after.screen === 'menu' && after.ui && !after.tourOn,
            detail: `jam ${after.minutes}, kecepatan ${after.speed}, cuaca ${after.w}, pintu ${after.door}, mode ${after.mode}/${after.screen}, SUS ${susOk ? 'terbuka' : 'TIDAK'}` });

        // 7. Lewati (Esc): langsung pulih, tanpa kuesioner
        menus.openMain();
        const m7 = time.minutes;
        c.start();
        await nextFrames(3);
        c.seek(30);
        await nextFrames(2);
        const skipped0 = c.state.skipped;
        pressKey('Escape');
        await nextFrames(3);
        const skipOk = !c.active && c.state.skipped === skipped0 + 1 && (!sus || !sus.isOpen) && menus.mode === 'orbit' && menus.screen === 'menu'
            && Math.abs(time.minutes - m7) < 0.5 && D.bath.target === 0;
        closeSus();
        out.push({ name: 'Lewati (Esc): tur berhenti, keadaan dipulihkan, kembali ke menu utama tanpa kuesioner', pass: skipOk,
            detail: `aktif ${c.active}, dilewati ${c.state.skipped}, mode ${menus.mode}/${menus.screen}, jam ${m7.toFixed(2)} → ${time.minutes.toFixed(2)}` });

        // 8. jalur tidak menembus geometri (octree tabrakan, bola 0,12 m; dinding batas lahan yang tak terlihat diabaikan),
        //    untuk tata letak saat ini + beberapa tata letak acak kamar tur (perabot bisa diacak dengan R)
        const boundary = [];
        kos.world.root.traverse((o) => { if (o.name && o.name.startsWith('col_ext_boundary')) boundary.push(new THREE.Box3().setFromObject(o).expandByScalar(0.2)); });
        const sph = new THREE.Sphere(new THREE.Vector3(), 0.12);
        const checkPath = () => {
            const bad = [];
            for (let tt = 0; tt <= S.DURATION + 1e-6; tt += 0.1) {
                c.seek(tt);
                sph.center.copy(camera.position);
                if (boundary.some((b) => b.containsPoint(sph.center))) continue;
                const which = kos.collision.octrees().findIndex((o) => o.sphereIntersect(sph));
                if (which >= 0) {
                    const names = [];
                    kos.world.root.traverse((o) => { if (o.isMesh && o.name && o.name.startsWith('col_') && new THREE.Box3().setFromObject(o).intersectsSphere(sph)) names.push(o.name); });
                    bad.push(`${tt.toFixed(1)} (${['statis', 'perabot', 'pintu'][which]}: ${names.slice(0, 2).join('/') || '?'})`);
                }
            }
            return bad;
        };
        const layouts = [null, 3, 17, 29, 41, 58, 77];
        const res8 = [];
        let replanned = false;
        try {
            for (const seed of layouts) {
                if (seed !== null && kos.replanRoom) { await kos.replanRoom(S.ROOM, seed); replanned = true; }
                c.start();
                const bad = checkPath();
                res8.push({ seed, bad, moved: c.state.avoid ? c.state.avoid.moved : 0 });
                c.skip();
            }
        } finally {
            if (replanned && kos.setLayoutMode) await kos.setLayoutMode(kos.world.layoutMode);
        }
        const fails = res8.filter((r) => r.bad.length);
        out.push({ name: `Jalur kamera tidak menembus dinding/perabot/pintu tertutup (per 0,1 s, bola 0,12 m) di ${res8.length} tata letak kamar ${S.ROOM}; titik tengah kamar digeser menjauhi perabot`,
            pass: res8.length === layouts.length && fails.length === 0,
            detail: fails.length ? fails.map((r) => `seed ${r.seed ?? 'awal'}: ${r.bad.slice(0, 4).join(', ')}`).join(' | ')
                : `${res8.length} × ${Math.round(S.DURATION / 0.1) + 1} titik bersih; titik digeser: ${res8.map((r) => r.moved).join('/')}; ${boundary.length} dinding batas lahan diabaikan` });

        // 9. rekam: 1920×1080 terkunci, komposit + MediaRecorder VP9/VP8, unduhan tur-kos.webm, ukuran pulih; Batal = dibuang
        if (canRec) {
            let saves = [];
            c.api.save = (blob, name) => { saves.push({ size: blob.size, type: blob.type, name }); };
            menus.openMain();
            c.start({ record: true });
            await nextFrames(3);
            const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
            window.dispatchEvent(new Event('resize'));
            await nextFrames(2);
            const buf2 = renderer.getDrawingBufferSize(new THREE.Vector2());
            c.seek(22);
            await nextFrames(3);
            const o = c.overlay;
            const capA = o ? o.main.g.getImageData(960, 995, 1, 1).data[3] : 0;          // latar caption di video
            const s9 = { rec: c.recording, buf: `${buf.x}×${buf.y}`, buf2: `${buf2.x}×${buf2.y}`, aspect: camera.aspect, pr: renderer.getPixelRatio(),
                ov: o ? `${o.main.canvas.width}×${o.main.canvas.height}` : '—', capA, draws: o ? o.draws : 0, uploads: o ? o.uploads : 0,
                domCap: getComputedStyle(c.ui.querySelector('.tr-cap')).display, badge: !c.ui.querySelector('.tr-rec').hidden };
            c.seek(S.DURATION - 1.2);
            await until(() => saves.length > 0, 400);
            for (let i = 0; i < 60 && !saves.length; i++) await new Promise((res) => setTimeout(res, 50));
            await nextFrames(2);
            const v = c.state.lastVideo || {};
            const fullBuf = renderer.getDrawingBufferSize(new THREE.Vector2());
            const restored = Math.abs(fullBuf.x - Math.round(window.innerWidth * renderer.getPixelRatio())) <= 1 && renderer.domElement.style.position !== 'fixed'
                && Math.abs(camera.aspect - window.innerWidth / window.innerHeight) < 1e-6 && kos.quality.lockedPixelRatio === null;
            const susAfter = !!(sus && sus.isOpen);
            closeSus();
            // Batal saat merekam: video dibuang, tidak diunduh
            const nSaves = saves.length;
            menus.openMain();
            c.start({ record: true });
            await nextFrames(3);
            await c.skip();
            const discarded = saves.length === nSaves && c.state.lastVideo && c.state.lastVideo.discarded === true;
            out.push({ name: 'Rekam Tur: kanvas dikunci 1920×1080 (pixel ratio 1, tahan resize), caption/jam/kartu sebagai overlay WebGL, captureStream + MediaRecorder VP9/VP8 → tur-kos.webm; ukuran layar pulih; Batal = video dibuang',
                pass: s9.rec && s9.buf === '1920×1080' && s9.buf2 === '1920×1080' && Math.abs(s9.aspect - 16 / 9) < 1e-6 && s9.pr === 1 && s9.ov === '1920×1080'
                    && s9.capA > 100 && s9.draws >= 6 && s9.uploads <= s9.draws && s9.domCap === 'none' && s9.badge
                    && saves.length === 1 && saves[0].name === 'tur-kos.webm' && saves[0].size > 10000 && /^video\/webm/.test(saves[0].type) && /vp9|vp8|^video\/webm$/.test(v.mime || '')
                    && restored && !susAfter && discarded,
                detail: `buffer ${s9.buf} (setelah resize ${s9.buf2}); overlay ${s9.draws} frame, ${s9.uploads} unggah tekstur, alfa latar caption ${s9.capA}; video ${saves[0] ? `${saves[0].size} B, ${v.seconds} s, ${v.mime}${v.audio ? ' + audio' : ''}` : 'TIDAK ADA'}; layar ${restored ? 'pulih' : 'TIDAK pulih'}; batal ${discarded ? 'dibuang' : 'GAGAL'}` });
            // preset Rendah (tourRecord false): tombol nonaktif, start({ record }) menolak; flag preset kembali saat ganti
            const q0 = kos.quality.name;
            kos.quality.apply('rendah');
            const btn = menus.root.querySelector('[data-action="record"]');
            const low = { disabled: btn.disabled, title: btn.title, started: c.start({ record: true }), active: c.active };
            kos.quality.apply(q0);
            const back = !btn.disabled;
            out.push({ name: 'Preset kualitas: Rendah mematikan Rekam Tur (tombol nonaktif + keterangan, start ditolak); Sedang/Tinggi menyalakannya lagi',
                pass: CONFIG.QUALITY.PRESETS.rendah.tourRecord === false && low.disabled && /Rendah/.test(low.title) && low.started === false && !low.active && back,
                detail: `Rendah: tombol ${low.disabled ? 'nonaktif' : 'AKTIF'}, start → ${low.started}; ${q0}: tombol ${back ? 'aktif' : 'NONAKTIF'}` });
        } else {
            out.push({ name: 'Rekam Tur: browser tanpa MediaRecorder/captureStream → tombol disembunyikan', pass: !menus.root.querySelector('[data-action="record"]'), detail: 'tidak didukung' });
        }
    } finally {
        if (c.active) await c.skip();
        closeSus();
        c.api.save = saved.save;
        time.set({ minutes: saved.minutes, speed: saved.speed, paused: saved.paused });
        if (w) { if (saved.wMode === 'acak') w.setMode('acak'); else w.set(saved.wTarget, { instant: true }); }
        closeAllDoors(kos);
        if (menus.mode !== 'play') menus.startTour();
        kos.player.respawn();
        kos.lightingSys.settle();
    }
    return out;
}

// ---------------------------------------------------------------- F8: kontrol layar sentuh (HP)
// Chrome uji memakai mouse (pointer: fine), jadi mode sentuh dinyalakan lewat Pengaturan → Nyala. Joystick & swipe diuji
// dengan PointerEvent sintetis (pointerType 'touch') ke zona yang sama yang dipakai jari; uji ujung-ke-ujung dengan
// Input.dispatchTouchEvent di emulasi HP ada di laporan (docs/STEP4_REPORT.md, F8).
async function testHp(kos) {
    const out = [];
    const tc = kos.touch;
    if (!tc) { out.push({ name: 'Kontrol sentuh dibuat bila FEATURES.touch aktif', pass: !CONFIG.FEATURES.touch, detail: 'tidak ada kos.touch' }); return out; }
    for (const r of runTouchTests()) out.push({ ...r, name: `[unit] ${r.name}` });
    const { menus, quality, renderer, interaction, zones } = kos;
    const P = kos.player;
    const sel = menus.root.querySelector('[data-set="touchMode"]');
    const s0 = { ...getSettings() };
    const q0 = quality.name;
    const pr0 = renderer.getPixelRatio();
    const fs0 = tc.api.requestFullscreen;
    const touch0 = tc.active;       // F9: di perangkat sentuh (selftest --mobile) mode sentuh dipulihkan setelah grup ini
    const setMode = (v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
    const ptr = (el, type, x, y, id = 41) => el.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: true,
        clientX: x, clientY: y, screenX: x, screenY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.5,
    }));
    const feet = () => { const f = P.getState().feet; return { x: f.x, z: f.z }; };
    try {
        // 1. desktop: mati, tanpa override
        const desk = { active: tc.active, body: document.body.classList.contains('touch'), hidden: tc.root.hidden, ov: quality.override, lock: isTouchMode() };
        out.push({ name: 'Desktop (pointer: fine, Pengaturan Otomatis): mode sentuh mati, tanpa override kualitas, tombol sentuh tersembunyi',
            pass: s0.touchMode === 'auto' && !matchMedia(CONFIG.TOUCH.QUERY).matches && !desk.active && !desk.body && desk.hidden && desk.ov === null && !desk.lock && !!sel,
            detail: `touchMode ${s0.touchMode}, preset ${q0}, pixel ratio ${pr0}` });

        // 2. Pengaturan → Nyala: preset Rendah + DPR ≤ 1, AO & berkas mati, pointer lock tidak dipakai, setelan desktop utuh
        setMode('on');
        await nextFrames(3);
        const want = touchPresetName(getSettings());
        const on = { active: tc.active, body: document.body.classList.contains('touch'), name: quality.name, pr: renderer.getPixelRatio(),
            ao: kos.ao.enabled, aoMode: kos.ao.mode, shafts: kos.lightingSys.shafts.enabled, lock: isTouchMode(), deskQ: getSettings().quality,
            ui: !tc.root.hidden, blocker: menus.blocker.hidden, joy: !!tc.manager };
        out.push({ name: 'Mode sentuh nyala: preset Rendah, pixel ratio ≤ 1, AO & berkas cahaya mati, tanpa pointer lock/penghalang, joystick dibuat',
            pass: on.active && on.body && on.name === want && want === 'rendah' && on.pr <= 1 + 1e-6 && !on.ao && on.aoMode === 'off' && !on.shafts
                && on.lock && on.deskQ === q0 && on.ui && on.blocker && on.joy && getSettings().touchMode === 'on',
            detail: `preset ${on.name}, pixel ratio ${on.pr.toFixed(2)}, AO ${on.aoMode}, berkas ${on.shafts ? 'NYALA' : 'mati'}, setelan desktop tetap ${on.deskQ}` });

        // 3. pilihan preset di mode sentuh disimpan terpisah; override tetap berlaku di preset tinggi
        quality.apply('tinggi');
        await nextFrames(2);
        const hi = { name: quality.name, tq: getSettings().touchQuality, q: getSettings().quality, pr: renderer.getPixelRatio(), ao: quality.preset.ao, sh: quality.preset.shafts };
        quality.apply('rendah');
        await nextFrames(1);
        out.push({ name: 'Ganti kualitas di mode sentuh: tersimpan di touchQuality (setelan desktop tidak berubah), DPR 1 & AO/berkas mati tetap dipaksa',
            pass: hi.name === 'tinggi' && hi.tq === 'tinggi' && hi.q === q0 && hi.pr <= 1 + 1e-6 && hi.ao === 'off' && hi.sh === false && getSettings().touchQuality === 'rendah',
            detail: `Tinggi di HP: touchQuality ${hi.tq}, quality ${hi.q}, pixel ratio ${hi.pr.toFixed(2)}, ao ${hi.ao}` });

        // 4. joystick (nipplejs) → jalan maju searah kamera
        menus.startTour();
        P.respawn();
        await nextFrames(20);
        const mz = rect(tc.moveZone);
        const cx = mz.left + mz.w * 0.35, cy = mz.bottom - mz.h * 0.35;
        const yaw = P.getState().yaw;
        const f0 = feet();
        ptr(tc.moveZone, 'pointerdown', cx, cy);
        for (let i = 1; i <= 6; i++) { ptr(document, 'pointermove', cx, cy - i * 9); await nextFrames(1); }
        const an = P.getAnalogMove();
        await nextFrames(45);
        const f1 = feet();
        ptr(document, 'pointerup', cx, cy - 54);
        await nextFrames(2);
        const anEnd = P.getAnalogMove();
        const dx = f1.x - f0.x, dz = f1.z - f0.z, dist = Math.hypot(dx, dz);
        const fwd = dist > 0 ? (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / dist : 0;
        out.push({ name: 'Joystick kiri (nipplejs): dorong ke atas → pemain jalan maju searah kamera; lepas → berhenti',
            pass: an.y > 0.5 && Math.abs(an.x) < 0.05 && dist > 0.5 && fwd > 0.9 && anEnd.x === 0 && anEnd.y === 0 && tc.state.moves > 0,
            detail: `vektor (${an.x.toFixed(2)}, ${an.y.toFixed(2)}), ${dist.toFixed(2)} m, kosinus arah ${fwd.toFixed(3)}` });

        // 5. swipe zona kanan → lihat (sama dengan mouse × LOOK_SCALE); ketuk singkat tidak memutar
        const lz = rect(tc.lookZone);
        const lx = lz.left + lz.w * 0.7, ly = lz.top + lz.h * 0.4;
        const before = P.getState();
        ptr(tc.lookZone, 'pointerdown', lx, ly, 42);
        for (let i = 1; i <= 5; i++) ptr(tc.lookZone, 'pointermove', lx + i * 10, ly + i * 2, 42);
        ptr(tc.lookZone, 'pointerup', lx + 50, ly + 10, 42);
        const after = P.getState();
        const sens = CONFIG.CAMERA.MOUSE_SENSITIVITY * (getSettings().sensitivity || 1) * CONFIG.TOUCH.LOOK_SCALE;
        const expYaw = -50 * sens, dYaw = after.yaw - before.yaw, dPitch = after.pitch - before.pitch;
        const taps0 = tc.state.taps;
        ptr(tc.lookZone, 'pointerdown', lx, ly, 43);
        ptr(tc.lookZone, 'pointerup', lx + 2, ly + 1, 43);
        const tapYaw = P.getState().yaw;
        out.push({ name: 'Swipe kanan: geser 50 px → yaw berubah = 50 × sensitivitas mouse × LOOK_SCALE; ketuk singkat dihitung ketuk, kamera diam',
            pass: Math.abs(dYaw - expYaw) < 1e-6 && dPitch < 0 && tc.state.taps === taps0 + 1 && tapYaw === after.yaw,
            detail: `Δyaw ${dYaw.toFixed(4)} (harap ${expYaw.toFixed(4)}), Δpitch ${dPitch.toFixed(4)}` });

        // 6. tombol: Interaksi (label kata kerja, = E), Kamera (= V), kontekstual, Menu
        closeAllDoors(kos);
        kos.setPose(kos.denah.doorPose('01'));
        await nextFrames(6);
        const btn = (k) => tc.root.querySelector(`[data-tc="${k}"]`);
        const it = interaction.current;
        const label = btn('interact').textContent, ready = btn('interact').classList.contains('ready');
        const door = kos.world.doors.find((d) => d.kind === 'room' && d.roomNumber === '01');
        btn('interact').click();
        await nextFrames(2);
        const opened = door.target === 1;
        const v0 = P.getState().viewMode;
        btn('camera').click();
        await nextFrames(2);
        const v1 = P.getState().viewMode;
        btn('camera').click();
        await nextFrames(2);
        const ctxOut = btn('context').textContent;
        btn('context').click();
        await nextFrames(2);
        const panel = currentModal();
        await nextFrames(1);
        const hiddenOnModal = tc.root.hidden;
        if (kos.timeUI) kos.timeUI.closePanel();
        await nextFrames(1);
        const r1 = kos.zones.rooms.find((r) => r.rg.def.number === '01');
        const c1 = r1.box.getCenter(new THREE.Vector3());
        kos.setPose({ x: c1.x, y: r1.box.min.y + 0.3, z: c1.z, yaw: P.getState().yaw });
        await nextFrames(4);
        const ctxIn = btn('context').textContent;
        btn('context').click();
        await nextFrames(2);
        const detail = kos.roomCard ? kos.roomCard.detailRoom : null;
        const detailModal = currentModal();
        if (kos.roomCard) kos.roomCard.closeDetail({ restore: false });
        await nextFrames(1);
        btn('menu').click();
        await nextFrames(1);
        const pause = menus.screen;
        const hiddenOnPause = tc.root.hidden;
        menus.resume();
        await nextFrames(2);
        out.push({ name: 'Tombol: Interaksi = E (label "Buka pintu kamar", membuka pintu), Kamera = V, kontekstual Waktu ↔ Kamar 0N (kontrol sembunyi selama panel), Menu → jeda',
            pass: !!it && /^Buka pintu/.test(label) && ready && opened && v1 !== v0 && P.getState().viewMode === v0 && ctxOut === 'Waktu' && panel === 'waktu' && hiddenOnModal
                && ctxIn === 'Kamar 01' && detail === '01' && !!detailModal && pause === 'pause' && hiddenOnPause && !tc.root.hidden,
            detail: `"${label}", pintu ${opened ? 'terbuka' : 'TIDAK'}, kamera ${v0}→${v1}, luar "${ctxOut}"→${panel}, dalam "${ctxIn}"→${detail}, menu → ${pause}` });

        // 7. tata letak: kartu kamar pindah dari kiri bawah, tidak menabrak joystick/tombol/jam; tombol ≥ 44 px
        kos.roomCard.showMini('01');
        await nextFrames(2);
        const card = rect(document.getElementById('room-card'));
        const others = { joystick: rect(tc.moveZone), tombol: rect(tc.root.querySelector('.tc-cluster')), menu: rect(btn('menu')), jam: rect(document.getElementById('time-hud')) };
        const hits = Object.entries(others).filter(([, r]) => rectsOverlap(card, r)).map(([k]) => k);
        const small = ['interact', 'camera', 'context', 'menu'].filter((k) => { const r = rect(btn(k)); return r.w < 44 || r.h < 42; });
        const ta = [getComputedStyle(renderer.domElement).touchAction, getComputedStyle(tc.lookZone).touchAction, getComputedStyle(tc.moveZone).touchAction];
        const pos = [getComputedStyle(tc.moveZone).position, getComputedStyle(tc.lookZone).position];
        out.push({ name: 'Tata letak sentuh: kartu kamar ke kanan atas (tidak menabrak joystick, tombol, Menu, jam), tombol ≥ 44 px, touch-action none, zona non-static',
            pass: card.w > 0 && card.left > window.innerWidth / 2 && hits.length === 0 && small.length === 0 && ta.every((v) => v === 'none') && pos.every((v) => v !== 'static'),
            detail: `kartu (${Math.round(card.left)}, ${Math.round(card.top)})–(${Math.round(card.right)}, ${Math.round(card.bottom)})${hits.length ? ', menabrak ' + hits.join(', ') : ''}; touch-action ${ta.join('/')}` });
        kos.roomCard.hideMini();

        // 8. modal / tur sinematik: kontrol sentuh tidak bekerja; layar penuh diminta saat Mulai Tur dari menu
        const calls = [];
        tc.api.requestFullscreen = () => { calls.push(1); return Promise.resolve(false); };
        menus.openPause();
        await nextFrames(1);
        const yawP = P.getState().yaw;
        ptr(tc.lookZone, 'pointerdown', lx, ly, 44);
        ptr(tc.lookZone, 'pointermove', lx + 40, ly, 44);
        ptr(tc.lookZone, 'pointerup', lx + 40, ly, 44);
        const blockedLook = P.getState().yaw === yawP;
        menus.root.querySelector('[data-action="resume"]').click();
        await nextFrames(2);
        let cineHidden = null;
        if (kos.cinematic) {
            kos.cinematic.start({ record: false });
            await nextFrames(3);
            cineHidden = tc.root.hidden;
            await kos.cinematic.skip();
            if (kos.susForm && kos.susForm.isOpen) kos.susForm.hide({ restore: false });
            await nextFrames(2);
            menus.startTour();
            await nextFrames(2);
        }
        out.push({ name: 'Menu jeda/modal memblokir swipe; tombol Lanjut meminta layar penuh + landscape; tur sinematik menyembunyikan kontrol sentuh',
            pass: blockedLook && calls.length >= 1 && (cineHidden === null || cineHidden === true) && !tc.root.hidden,
            detail: `swipe saat jeda ${blockedLook ? 'diabaikan' : 'MEMUTAR'}, permintaan layar penuh ${calls.length}×, tur → kontrol ${cineHidden ? 'tersembunyi' : 'TAMPAK'}` });

        // 9. Pengaturan → Mati: semua dipulihkan (preset desktop, pixel ratio, kelas, joystick)
        setMode('off');
        await nextFrames(3);
        const offS = { active: tc.active, body: document.body.classList.contains('touch'), name: quality.name, ov: quality.override, joy: !!tc.manager,
            lock: isTouchMode(), hidden: tc.root.hidden, an: P.getAnalogMove() };
        out.push({ name: 'Pengaturan → Mati: preset desktop & pixel ratio kembali, override & joystick dilepas, pointer lock dipakai lagi',
            pass: !offS.active && !offS.body && offS.name === q0 && offS.ov === null && !offS.joy && !offS.lock && offS.hidden && offS.an.x === 0 && offS.an.y === 0,
            detail: `preset ${offS.name}, pixel ratio ${renderer.getPixelRatio().toFixed(2)}` });
    } finally {
        tc.api.requestFullscreen = fs0;
        updateSettings({ touchMode: s0.touchMode, touchQuality: s0.touchQuality });
        if (touch0 && !tc.active) tc.enable(); else if (!touch0 && tc.active) tc.disable();
        if (quality.name !== q0) quality.apply(q0, { persist: false });
        if (kos.roomCard) { kos.roomCard.closeDetail({ restore: false }); kos.roomCard.hideMini(); }
        if (kos.timeUI) kos.timeUI.closePanel();
        if (menus.screen) menus.resume();
        closeAllDoors(kos);
        P.respawn();
        await nextFrames(2);
    }
    return out;
}

// ---------------------------------------------------------------- F6: Gaussian splat (Mode Foto Asli)
// Render satu set splat ke render target N×N dan ukur momen alpha (pusat, σ sumbu panjang/pendek, sudut).
async function splatMoments(renderer, camera, splats, N) {
    const buf = new ArrayBuffer(32 * splats.length);
    splats.forEach((sp, i) => writeSplat(buf, i, sp));
    const sm = createSplatMesh({ buffer: buf });
    const sc = new THREE.Scene();
    sc.add(sm.mesh);
    await sm.sortNow(camera);
    const rt = new THREE.WebGLRenderTarget(N, N);
    const prevT = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, camera);
    const px = new Uint8Array(N * N * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
    renderer.setRenderTarget(prevT); renderer.setClearColor(cc, ca);
    sm.dispose(); rt.dispose();
    let w = 0, mx = 0, my = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = px[(y * N + x) * 4 + 3] / 255; w += a; mx += a * (x + 0.5); my += a * (y + 0.5); }
    mx /= w; my /= w;
    let sxx = 0, syy = 0, sxy = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const a = px[(y * N + x) * 4 + 3] / 255, dx = x + 0.5 - mx, dy = y + 0.5 - my;
        sxx += a * dx * dx; syy += a * dy * dy; sxy += a * dx * dy;
    }
    sxx /= w; syy /= w; sxy /= w;
    const m = (sxx + syy) / 2, r = Math.hypot((sxx - syy) / 2, sxy);
    return { cx: mx, cy: my, sMaj: Math.sqrt(m + r), sMin: Math.sqrt(m - r), ang: (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI, mass: w };
}
// Momen harapan dari rumus EWA analitik (varian piksel l1, l2 sepanjang sudut ang), dengan pemotongan yang sama dengan
// shader (|p|² ≤ 4 → radius 2√2 σ, α ≥ 1/255) dan kuantisasi 8-bit.
function expectedMoments(l1, l2, angDeg, cx, cy, N) {
    const t = (angDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    let w = 0, sxx = 0, syy = 0, sxy = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * c + dy * s, v = -dx * s + dy * c;
        const p2 = (u * u) / (2 * l1) + (v * v) / (2 * l2);
        if (p2 > 4) continue;
        let a = Math.exp(-p2);
        if (a < 1 / 255) continue;
        a = Math.floor(a * 255 + 0.5) / 255;
        w += a; sxx += a * dx * dx; syy += a * dy * dy; sxy += a * dx * dy;
    }
    sxx /= w; syy /= w; sxy /= w;
    const m = (sxx + syy) / 2, r = Math.hypot((sxx - syy) / 2, sxy);
    return { sMaj: Math.sqrt(m + r), sMin: Math.sqrt(m - r) };
}

async function testSplat(kos) {
    const out = [];
    for (const r of runSplatTests()) out.push({ ...r, name: `[unit] ${r.name}` });
    const foto = kos.foto;
    const btn = kos.menus.root.querySelector('[data-action="foto"]');
    if (!foto) { out.push({ name: 'Mode Foto Asli dibuat bila FEATURES.splat aktif', pass: !CONFIG.FEATURES.splat && !btn, detail: 'tidak ada kos.foto' }); return out; }
    const { renderer, camera, quality, menus } = kos;
    const q0 = quality.name;
    const api0 = { save: foto.api.save, fetch: foto.api.fetch };
    const W = renderer.domElement.width, H = renderer.domElement.height;
    // tangkap piksel frame yang benar-benar dirender loop utama (foto.render dibungkus satu frame)
    const grab = (gx = 192, gy = 108) => new Promise((res) => {
        const orig = foto.render, gl = renderer.getContext();
        let n = 0;
        foto.render = function (dt) {
            orig.call(this, dt);
            if (++n < 2) return;
            foto.render = orig;
            const px = new Uint8Array(W * H * 4);
            gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
            const lum = new Float64Array(gx * gy), cnt = new Float64Array(gx * gy);
            for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
                const o = (y * W + x) * 4, k = Math.min(gy - 1, Math.floor((y / H) * gy)) * gx + Math.min(gx - 1, Math.floor((x / W) * gx));
                lum[k] += 0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2]; cnt[k]++;
            }
            for (let k = 0; k < lum.length; k++) lum[k] /= cnt[k];
            res(lum);
        };
    });
    // besaran gradien luminans per sel (beda pusat): tepi tetap tepi walau kecerahan/polaritas beda (lampu, kaca)
    const edges = (L, gx = 192, gy = 108) => {
        const e = new Float64Array((gx - 2) * (gy - 2));
        for (let y = 1; y < gy - 1; y++) for (let x = 1; x < gx - 1; x++) {
            const dx = L[y * gx + x + 1] - L[y * gx + x - 1], dy = L[(y + 1) * gx + x] - L[(y - 1) * gx + x];
            e[(y - 1) * (gx - 2) + x - 1] = Math.hypot(dx, dy);
        }
        return e;
    };
    const pearson = (a, b) => {
        let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma /= a.length; mb /= b.length;
        let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) { const da = a[i] - ma, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
        return sab / Math.sqrt(saa * sbb);
    };
    const mem0 = { tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries };
    // keadaan tetap untuk metrik model vs splat: 12:00 berhenti, cerah (grup lain bisa meninggalkan malam/badai)
    const { time, weather: wx, lightingSys: sys } = kos;
    const env0 = { minutes: time.minutes, speed: time.speed, wx: wx ? wx.target : null };
    time.set({ minutes: 720, speed: 0 });
    if (wx) { wx.set('cerah', { instant: true }); wx.step(2); }
    if (sys) { sys.update(0); sys.settle(); }
    // data uji sintetis dibuat dari tata letak bawaan kamar 01 (LAYOUT.MODE, seed kamar, tanpa acak ulang) dengan pintu
    // tertutup; grup lain bisa mengacak ulang perabot → kembalikan dulu, pulihkan sesudahnya
    const rg1 = kos.world.roomGroups.find((r) => r.def.number === '01');
    const lay0 = { mode: kos.world.layoutMode, seed: rg1 && rg1.plan ? rg1.plan.seed : undefined };
    const relaid = [];
    if (kos.world.layoutMode !== CONFIG.LAYOUT.MODE && kos.setLayoutMode) { await kos.setLayoutMode(CONFIG.LAYOUT.MODE); relaid.push('mode'); }
    if (rg1 && CONFIG.LAYOUT.MODE === 'procedural' && rg1.plan && rg1.plan.seed !== rg1.def.seed >>> 0 && kos.replanRoom) {
        await kos.replanRoom('01', rg1.def.seed); relaid.push(`seed ${lay0.seed}→${rg1.def.seed >>> 0}`);
    }
    closeAllDoors(kos);
    try {
        // 1. tombol menu → mulai: berkas dimuat, mode modal, HUD disembunyikan, simulasi berhenti, label sintetis
        if (quality.name !== 'sedang') quality.apply('sedang', { persist: false });
        const saved = { pos: camera.position.clone(), fov: camera.fov };
        const t0 = performance.now();
        menus.act('foto');
        let waited = 0;
        while (!foto.splat && !foto.state.lastError && waited++ < 600) await nextFrames(1);
        await foto.splat.sortNow(camera);
        await nextFrames(3);
        const sp = foto.splat, st = sp.stats;
        const badge = !foto.ui.querySelector('[data-fo="badge"]').hidden;
        const hud = getComputedStyle(document.getElementById('time-hud')).display;
        out.push({ name: 'Menu "Mode Foto Asli" → berkas .splat dimuat, modal foto, HUD & kontrol game sembunyi, simulasi berhenti, label DATA UJI SINTETIS',
            pass: !!btn && foto.active && currentModal() === 'foto' && document.body.classList.contains('foto-on') && !menus.simulate && hud === 'none'
                && foto.url === (new URLSearchParams(location.search).get(CONFIG.SPLAT.URL_PARAM) || CONFIG.SPLAT.FILE) && st.total > 0
                && badge === CONFIG.SPLAT.SYNTHETIC && foto.alignmentFile === CONFIG.SPLAT.ALIGNMENT,
            detail: `${foto.url}: ${st.total.toLocaleString('id-ID')} splat, ${(foto.state.bytes / 1e6).toFixed(1)} MB dalam ${(performance.now() - t0).toFixed(0)} ms `
                + `(unduh ${foto.state.loadMs.toFixed(0)} ms, tekstur ${st.buildMs.toFixed(0)} ms), label ${badge ? 'tampak' : 'tidak'}` });

        // 2. batas preset: jumlah splat = min(total, splatMax); berkas diurut "terpenting dulu" jadi dipotong dari depan
        const lim = {};
        for (const n of ['rendah', 'sedang', 'tinggi']) {
            quality.apply(n, { persist: false });
            await foto.splat.sortNow(camera);
            lim[n] = { count: foto.splat.count, inst: foto.splat.geometry.instanceCount, tex: foto.splat.texture.image.height };
        }
        quality.apply('sedang', { persist: false });
        await foto.splat.sortNow(camera);
        const P = CONFIG.QUALITY.PRESETS, tot = foto.splat.total;
        out.push({ name: 'Batas preset: Rendah 150 rb, Sedang 300 rb, Tinggi 600 rb splat (dipotong dari splat terpenting), tekstur & instance ikut',
            pass: ['rendah', 'sedang', 'tinggi'].every((n) => lim[n].count === Math.min(tot, P[n].splatMax) && lim[n].inst <= lim[n].count
                && lim[n].tex === Math.ceil((2 * lim[n].count) / 2048)),
            detail: Object.entries(lim).map(([n, v]) => `${n} ${v.count.toLocaleString('id-ID')} (terlihat ${v.inst.toLocaleString('id-ID')})`).join(' · ') + ` dari ${tot.toLocaleString('id-ID')}` });

        // 3. urutan gambar = belakang → depan (selisih ≤ 1 ember 16-bit), tiap indeks sekali, splat di belakang kamera dibuang
        camera.position.set(1.7, 1.55, 0); camera.rotation.set(-0.12, Math.PI / 2, 0, 'YXZ'); camera.updateMatrixWorld();
        foto.setMode('fly');
        await foto.splat.sortNow(camera);
        {
            const s2 = foto.splat, n = s2.geometry.instanceCount, ord = s2.geometry.getAttribute('splatIndex').array;
            const tf = new Float32Array(s2.texture.image.data.buffer);
            const mv = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, s2.mesh.matrixWorld).elements;
            const dist = (i) => -(mv[2] * tf[i * 8] + mv[6] * tf[i * 8 + 1] + mv[10] * tf[i * 8 + 2] + mv[14]);
            let lo = Infinity, hi = -Infinity, ahead = 0;
            for (let i = 0; i < s2.count; i++) { const d = dist(i); if (d > CONFIG.SPLAT.NEAR) { ahead++; lo = Math.min(lo, d); hi = Math.max(hi, d); } }
            const tol = ((hi - lo) / 65535) * 1.01 + 1e-6;
            let mono = true, behind = 0;
            const seen = new Uint8Array(s2.count);
            let dup = 0;
            for (let k = 0; k < n; k++) {
                const i = ord[k];
                if (seen[i]) dup++; seen[i] = 1;
                if (dist(i) <= CONFIG.SPLAT.NEAR) behind++;
                if (k && dist(i) > dist(ord[k - 1]) + tol) mono = false;
            }
            out.push({ name: 'Urutan gambar dari worker: belakang → depan (counting sort 16-bit, selisih ≤ 1 ember), tanpa duplikat, splat di belakang kamera dibuang',
                pass: n === ahead && mono && dup === 0 && behind === 0 && s2.stats.lastSortMs < 200,
                detail: `${n.toLocaleString('id-ID')} terlihat dari ${s2.count.toLocaleString('id-ID')} (harapan ${ahead.toLocaleString('id-ID')}), jarak ${lo.toFixed(2)}–${hi.toFixed(2)} m, `
                    + `ember ${(tol * 1000).toFixed(3)} mm, urut ${s2.stats.lastSortMs.toFixed(1)} ms di worker` });
        }

        // 4. proyeksi EWA: satu Gaussian isotrop & satu anisotrop terputar, momen gambar vs rumus analitik
        {
            const N = 256, cam = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
            cam.updateMatrixWorld(); cam.updateProjectionMatrix();
            const f = (cam.projectionMatrix.elements[5] * N) / 2, D = 5;
            const iso = await splatMoments(renderer, cam, [{ pos: [0, 0, -D], scale: [0.1, 0.1, 0.1], rgba: [255, 255, 255, 255], quat: [1, 0, 0, 0] }], N);
            const lIso = (f * 0.1 / D) ** 2 + 0.3;
            const eIso = expectedMoments(lIso, lIso, 0, N / 2, N / 2, N);
            const h = (15 * Math.PI) / 180;
            const an = await splatMoments(renderer, cam, [{ pos: [0, 0, -D], scale: [0.3, 0.05, 0.05], rgba: [255, 255, 255, 255], quat: [Math.cos(h), 0, 0, Math.sin(h)] }], N);
            const eAn = expectedMoments((f * 0.3 / D) ** 2 + 0.3, (f * 0.05 / D) ** 2 + 0.3, 30, N / 2, N / 2, N);
            const off = await splatMoments(renderer, cam, [{ pos: [1, 0.5, -D], scale: [0.1, 0.1, 0.1], rgba: [255, 255, 255, 255], quat: [1, 0, 0, 0] }], N);
            const ex = { x: N / 2 + (f * 1) / D, y: N / 2 + (f * 0.5) / D };
            const rel = (a, b) => Math.abs(a - b) / b;
            const errs = [rel(iso.sMaj, eIso.sMaj), rel(iso.sMin, eIso.sMin), rel(an.sMaj, eAn.sMaj), rel(an.sMin, eAn.sMin)];
            out.push({ name: 'Proyeksi EWA (Σ\' = J·W·Σ·Wᵀ·Jᵀ + 0,3 px²): pusat ±1 px, σ piksel ≈ f·σ/D dalam 5 %, sudut sumbu panjang ±1°',
                pass: Math.abs(iso.cx - N / 2) < 1 && Math.abs(iso.cy - N / 2) < 1 && Math.abs(off.cx - ex.x) < 1 && Math.abs(off.cy - ex.y) < 1
                    && errs.every((e) => e < 0.05) && Math.abs(an.ang - 30) < 1,
                detail: `isotrop σ ${iso.sMaj.toFixed(2)}/${iso.sMin.toFixed(2)} px (harap ${eIso.sMaj.toFixed(2)}; f·σ/D = ${(f * 0.1 / D).toFixed(2)}), `
                    + `anisotrop ${an.sMaj.toFixed(2)}×${an.sMin.toFixed(2)} px @ ${an.ang.toFixed(2)}° (harap ${eAn.sMaj.toFixed(2)}×${eAn.sMin.toFixed(2)} @ 30°), `
                    + `luar sumbu (${off.cx.toFixed(2)}, ${off.cy.toFixed(2)}) vs (${ex.x.toFixed(2)}, ${ex.y.toFixed(2)}), galat maks ${(Math.max(...errs) * 100).toFixed(2)} %` });
        }

        // 5. model vs splat: korelasi luminans 96×54 dari pose yang sama; geser 15 cm → korelasi turun (metrik peka penyelarasan)
        {
            foto.setCompare(true); foto.setOpacity(0);
            const model = await grab();
            foto.setCompare(false);
            const splat = await grab();
            foto.alignment = { position: [0.15, 0, 0], rotationDeg: [0, 0, 0], scale: 1 };
            await foto.splat.sortNow(camera);
            const shifted = await grab();
            foto.alignment = { position: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 1 };
            await foto.splat.sortNow(camera);
            const eM = edges(model), r0 = pearson(eM, edges(splat)), r1 = pearson(eM, edges(shifted));
            const l0 = pearson(model, splat);
            let mad = 0; for (let i = 0; i < model.length; i++) mad += Math.abs(model[i] - splat[i]); mad /= model.length;
            kos.__splatSimilarity = { rEdge: r0, rEdgeShift: r1, rLum: l0, mad };
            out.push({ name: `Model vs splat (pose sama, korelasi tepi 192×108): tepi splat menimpa tepi model (r ≥ ${CONFIG.SPLAT.TEST_MIN_EDGE_R}); geser 15 cm menurunkan r`,
                pass: r0 >= CONFIG.SPLAT.TEST_MIN_EDGE_R && r1 < r0 - 0.05,
                detail: `r tepi ${r0.toFixed(3)} (selaras) → ${r1.toFixed(3)} (geser 15 cm); korelasi luminans ${l0.toFixed(3)}, beda luminans rata-rata ${mad.toFixed(1)}/255 `
                    + `(data sintetis: tanpa lampu/bayangan game, kaca tidak disampel)${relaid.length ? '; tata letak kamar 01 dikembalikan ke bawaan: ' + relaid.join(', ') : ''}` });
        }

        // 6. Bandingkan + slider transparansi
        {
            foto.setCompare(true);
            const sl = foto.ui.querySelector('[data-fo="opacity"]');
            sl.value = '25'; sl.dispatchEvent(new Event('input', { bubbles: true }));
            const u = foto.splat.material.uniforms.uOpacity.value, op = foto.opacity, shown = !foto.ui.querySelector('[data-fo="op"]').hidden;
            const bgOn = foto.splat.mesh.parent.background;
            foto.setCompare(false);
            const u2 = foto.splat.material.uniforms.uOpacity.value, bgOff = foto.splat.mesh.parent.background;
            out.push({ name: 'Bandingkan: model 3D di bawah + splat dengan slider transparansi; mati → splat penuh di latar polos',
                pass: shown && Math.abs(u - 0.25) < 1e-9 && op === 0.25 && bgOn === null && u2 === 1 && !!bgOff && foto.ui.querySelector('[data-fo="op"]').hidden,
                detail: `slider 25 % → uOpacity ${u}, latar ${bgOn ? 'ada' : 'transparan (model terlihat)'} / mati: uOpacity ${u2}, latar #${bgOff ? bgOff.getHexString() : '-'}` });
        }

        // 7. penyelarasan lil-gui → ekspor alignment.json; transform terpasang ke mesh splat
        {
            const saves = [];
            foto.api.save = (blob, name) => saves.push({ blob, name });
            foto.toggleAlignPanel(true);
            const gui = foto.gui;
            const ctl = gui.controllersRecursive();
            const ry = ctl.find((c) => c.property === 'ry'), sc = ctl.find((c) => c.property === 's'), x = ctl.find((c) => c.property === 'x');
            ry.setValue(12.5); sc.setValue(1.25); x.setValue(-0.4);
            const m = foto.splat.mesh;
            const meshOk = Math.abs(m.rotation.y - (12.5 * Math.PI) / 180) < 1e-9 && m.scale.x === 1.25 && m.position.x === -0.4;
            ctl.find((c) => c.property === 'ekspor').getValue().call();
            const text = saves.length ? await saves[0].blob.text() : '{}';
            const j = JSON.parse(text);
            ctl.find((c) => c.property === 'reset').getValue().call();
            const reset = foto.alignment;
            foto.toggleAlignPanel(false);
            out.push({ name: 'Penyelarasan (lil-gui): posisi/rotasi/skala langsung ke mesh splat; Ekspor → alignment.json (kos-splat-alignment/1); Reset → identitas',
                pass: meshOk && saves.length === 1 && saves[0].name === 'alignment.json' && j.format === 'kos-splat-alignment/1' && j.rotationDeg[1] === 12.5
                    && j.scale === 1.25 && j.position[0] === -0.4 && j.file === foto.url && reset.scale === 1 && reset.position.every((v) => v === 0) && gui._hidden,
                detail: `ekspor ${text.replace(/\s+/g, ' ').slice(0, 150)}…` });
        }

        // 8. kamera: orbit (OrbitControls) & terbang (WASD + seret), HP: terbang disembunyikan
        {
            // F9: di perangkat sentuh (selftest --mobile) Terbang dipaksa Orbit, dan seret sintetis akan mengenai
            // OrbitControls (setPointerCapture menolak pointer palsu) → jalur desktop dulu, mode sentuh dipulihkan
            const touch0 = isTouchMode();
            if (touch0) setTouchMode(false);
            foto.setMode('fly');
            const p0 = camera.position.clone(), fwd = camera.getWorldDirection(new THREE.Vector3());
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
            const t1 = performance.now();
            await nextFrames(20);
            window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
            const dt = (performance.now() - t1) / 1000, moved = camera.position.clone().sub(p0), along = moved.dot(fwd);
            const yaw0 = foto.look.yaw, cv = renderer.domElement;
            cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 77, clientX: 400, clientY: 300, button: 0, buttons: 1 }));
            window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 77, clientX: 450, clientY: 300, buttons: 1 }));
            window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 77, clientX: 450, clientY: 300 }));
            const dyaw = foto.look.yaw - yaw0;
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit1', key: '1', bubbles: true }));
            const orbit = foto.mode === 'orbit' && foto.controls.enabled;
            setTouchMode(true);
            foto.setMode('fly');
            const touchStay = foto.mode === 'orbit' && foto.ui.querySelector('[data-fo="fly"]').hidden && foto.ui.querySelector('[data-fo="align"]').hidden;
            setTouchMode(touch0);
            foto.setMode('orbit');
            out.push({ name: 'Kamera: Terbang (W maju ≈ kecepatan × waktu, seret = lihat), tombol 1 → Orbit (OrbitControls); di HP hanya Orbit',
                pass: along > 0.3 * CONFIG.SPLAT.FLY.SPEED * dt && along < 1.5 * CONFIG.SPLAT.FLY.SPEED * dt + 0.05 && Math.abs(dyaw + 50 * CONFIG.SPLAT.FLY.LOOK) < 1e-9 && orbit && touchStay,
                detail: `maju ${along.toFixed(2)} m dalam ${dt.toFixed(2)} s (kecepatan ${CONFIG.SPLAT.FLY.SPEED} m/s), seret 50 px → Δyaw ${dyaw.toFixed(3)}, orbit ${orbit}, HP ${touchStay ? 'orbit saja' : 'TERBANG TAMPAK'}` });
        }

        // 9. Esc → keluar: splat & worker dibuang, kamera dipulihkan, kembali ke menu utama, memori GPU kembali
        {
            const sp9 = foto.splat, fired = new Set();
            for (const [k, o] of [['tekstur', sp9.texture], ['geometri', sp9.geometry], ['material', sp9.material]]) o.addEventListener('dispose', () => fired.add(k));
            const memIn = renderer.info.memory.textures;
            window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
            const fovNow = camera.fov;          // segera setelah keluar (orbit menu utama lalu mengatur kamera sendiri)
            await nextFrames(3);
            out.push({ name: 'Esc → keluar: tekstur, geometri, material splat di-dispose & worker dihentikan, kamera & kelas HUD dipulihkan, kembali ke menu utama',
                pass: !foto.active && !foto.splat && sp9.disposed && fired.size === 3 && currentModal() !== 'foto' && !document.body.classList.contains('foto-on')
                    && foto.ui.hidden && menus.screen === 'menu' && fovNow === saved.fov,
                detail: `dispose: ${[...fired].join(', ')}, worker ${sp9.disposed ? 'dihentikan' : 'JALAN'}; tekstur GPU ${mem0.tex} → ${memIn} (foto) → ${renderer.info.memory.textures}, layar ${menus.screen}, FOV ${fovNow} (dipulihkan)` });
        }
    } finally {
        foto.api.save = api0.save; foto.api.fetch = api0.fetch;
        if (foto.active) foto.exit();
        time.set({ minutes: env0.minutes, speed: env0.speed });
        if (wx && env0.wx) wx.set(env0.wx, { instant: true });
        if (relaid.includes('mode')) await kos.setLayoutMode(lay0.mode);
        else if (relaid.length && lay0.seed !== undefined) await kos.replanRoom('01', lay0.seed);
        if (sys) sys.settle();
        setTouchMode(false);
        if (quality.name !== q0) quality.apply(q0, { persist: false });
        if (menus.screen) menus.resume();
        kos.player.respawn();
        await nextFrames(2);
    }
    return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Step 4 (F9): kontrak preset kualitas. Tanpa ganti preset: memeriksa bahwa keadaan sistem cocok dengan preset yang
// AKTIF saat halaman dimuat (quality.preset sudah termasuk override mode sentuh). Jalankan per preset:
//   node tools/selftest.mjs --quality rendah|sedang|tinggi   ·   --mobile [--quality …]
async function testPreset(kos) {
    const out = [];
    const { renderer: r, quality, scene, camera, world: w } = kos;
    const P = quality.preset, S = getSettings();
    const touch = !!(kos.touch && kos.touch.active);
    const tag = `${quality.name}${touch ? ' + mode sentuh' : ''}`;
    await nextFrames(2);

    // 1. render: pixel ratio, antialias (ditentukan saat WebGLRenderer dibuat), jarak pandang
    const pr = r.getPixelRatio(), base = Math.min(window.devicePixelRatio || 1, P.dprCap);
    const aa = r.getContext().getContextAttributes().antialias;
    out.push({ name: `Render (${tag}): pixel ratio = min(DPR, dprCap) × skala dinamis [dynMin, 1]; antialias & camera.far sesuai preset`,
        pass: pr <= base + 1e-3 && pr >= base * P.dynMin - 1e-3 && aa === !!P.antialias && camera.far === P.cameraFar,
        detail: `pixel ratio ${pr.toFixed(3)} (dasar ${base.toFixed(2)}, min ${(base * P.dynMin).toFixed(3)}), antialias ${aa} (preset ${!!P.antialias}), far ${camera.far} (preset ${P.cameraFar})` });

    // 2. bayangan
    const sun = kos.lighting.sun;
    const wantMap = S.shadowMap || P.shadowMapSize;
    let furn = 0, furnBad = 0;
    for (const rg of w.roomGroups) rg.slotContainer.traverse((o) => { if (o.isMesh) { furn++; if (o.castShadow !== !!P.furnitureShadows) furnBad++; } });
    out.push({ name: `Bayangan (${tag}): shadowMap & matahari ${P.shadows ? 'nyala' : 'mati'}, peta ${P.shadowMapSize}, bayangan perabot ${P.furnitureShadows ? 'nyala' : 'mati'}`,
        pass: r.shadowMap.enabled === !!P.shadows && sun.castShadow === !!P.shadows && sun.shadow.mapSize.x === wantMap && furnBad === 0,
        detail: `shadowMap ${r.shadowMap.enabled}, matahari ${sun.castShadow}, peta ${sun.shadow.mapSize.x} (harap ${wantMap}), perabot castShadow salah ${furnBad}/${furn}` });

    // 3. lampu: pool PointLight per preset, 2 RectAreaLight tetap ada (isi jendela: visible + intensitas)
    const lights = countLights(scene), sys = kos.lightingSys;
    const fillOn = sys.interior.fillEnabled;
    out.push({ name: `Lampu (${tag}): pool ${P.pointLights} PointLight, 2 RectAreaLight, isi cahaya jendela ${P.windowFill === false ? 'mati' : 'nyala'}`,
        pass: w.lightPool.lights.length === P.pointLights && (lights.PointLight || 0) === P.pointLights && lights.RectAreaLight === 2 && fillOn === (P.windowFill !== false),
        detail: `lampu ${JSON.stringify(lights)}, pool ${w.lightPool.lights.length}, isi jendela ${fillOn}` });

    // 4. langit & berkas cahaya (pengaturan pengguna bawaan: nyala)
    const envWant = P.envMap !== false && S.envMap !== false, shWant = P.shafts !== false && S.shafts !== false;
    out.push({ name: `Langit & berkas (${tag}): env map ${envWant ? 'nyala' : 'mati'}, berkas cahaya ${shWant ? 'nyala' : 'mati'}`,
        pass: sys.sky.envActive === envWant && sys.shafts.enabled === shWant,
        detail: `env map ${sys.sky.envActive} (preset ${P.envMap !== false}, pengaturan ${S.envMap !== false}), berkas ${sys.shafts.enabled} (preset ${P.shafts !== false}, pengaturan ${S.shafts !== false})` });

    // 5. AO
    const ao = kos.ao, aoWant = CONFIG.FEATURES.ao && P.ao !== 'off' && S.ao !== false;
    const half = ao && ao.n8ao ? ao.n8ao.configuration.halfRes : null;
    out.push({ name: `AO (${tag}): ${aoWant ? (P.ao === 'half' ? 'setengah resolusi' : 'resolusi penuh') : 'mati, render langsung'}`,
        pass: !!(ao && ao.enabled) === aoWant && kos.postfx.active === aoWant && (!aoWant || half === (P.ao === 'half')),
        detail: `AO ${ao && ao.enabled}, postfx ${kos.postfx.active}, halfRes ${half} (preset '${P.ao}')` });

    // 6. cuaca: jumlah tetes hujan, material basah PBR / Lambert
    const wt = kos.weather;
    if (wt) {
        const prevW = wt.target;
        const drops = wt.rain.drawCount;
        wt.set('hujan', { instant: true }); wt.step(2); sys.update(0);
        const wetOk = wt.wetTargets.every((t) => t.mesh.material === (P.wetPbr !== false ? t.pbr : t.lite));
        const kinds = [...new Set(wt.wetTargets.map((t) => t.mesh.material.type))].join('/');
        wt.set(prevW, { instant: true }); wt.step(2); sys.update(0);
        out.push({ name: `Cuaca (${tag}): ${P.rainDrops} tetes hujan, material basah ${P.wetPbr !== false ? 'PBR' : 'Lambert ringan'}`,
            pass: drops === P.rainDrops && wetOk,
            detail: `tetes ${drops}, ${wt.wetTargets.length} permukaan basah: ${kinds}; cuaca kembali ${wt.target}` });
    }

    // 7. Rekam Tur & Mode Foto Asli
    const btn = kos.menus.root.querySelector('[data-action="record"]');
    const recWant = P.tourRecord !== false;
    out.push({ name: `Rekam Tur (${tag}): tombol ${recWant ? 'aktif' : 'nonaktif + keterangan'}; batas splat Mode Foto ${P.splatMax.toLocaleString('id-ID')}`,
        pass: !!btn && btn.disabled === !recWant && (recWant || !!btn.title) && P.splatMax === CONFIG.QUALITY.PRESETS[quality.name].splatMax,
        detail: `tombol ${btn ? (btn.disabled ? 'nonaktif' : 'aktif') : 'tidak ada'}${btn && btn.title ? ` ("${btn.title}")` : ''}, splatMax ${P.splatMax}` });

    // 8. mode sentuh: preset dari touchQuality / CONFIG.TOUCH.PRESET + override (DPR 1, AO & berkas mati)
    if (touch) {
        const O = CONFIG.TOUCH.OVERRIDE;
        out.push({ name: `Mode sentuh: preset ${touchPresetName(S)} + override ${JSON.stringify(O)}`,
            pass: quality.name === touchPresetName(S) && Object.entries(O).every(([k, v]) => P[k] === v),
            detail: `preset ${quality.name}, dprCap ${P.dprCap}, ao '${P.ao}', berkas ${P.shafts}` });
    }
    return out;
}

export const TESTS4 = {
    postfx: (kos) => testPostfx(kos),
    ao: (kos) => testAO(kos),
    booking: (kos) => testBooking(kos),
    admin: (kos) => testAdmin(kos),
    sus: (kos) => testSus(kos),
    cuaca: (kos) => testWeather(kos),
    tur: (kos) => testTour(kos),
    hp: (kos) => testHp(kos),
    splat: (kos) => testSplat(kos),
    preset: (kos) => testPreset(kos),
};

export { nextFrames };
