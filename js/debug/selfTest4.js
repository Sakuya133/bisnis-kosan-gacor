import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { currentModal } from '../ui/uiState.js';
import { pressKey, closeAllDoors } from './selfTest.js';
import { runRoomTests } from '../data/__tests__.js';
import { runSusTests } from '../eval/__tests__.js';
import { fromCSV, toCSV, SUS_ITEMS } from '../eval/sus.js';
import { validateData, shareLink, STATUS_LIST } from '../data/roomStore.js';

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

export const TESTS4 = {
    postfx: (kos) => testPostfx(kos),
    ao: (kos) => testAO(kos),
    booking: (kos) => testBooking(kos),
    admin: (kos) => testAdmin(kos),
    sus: (kos) => testSus(kos),
};

export { nextFrames };
