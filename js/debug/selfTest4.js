import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { currentModal } from '../ui/uiState.js';
import { pressKey, closeAllDoors } from './selfTest.js';
import { runRoomTests } from '../data/__tests__.js';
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

export const TESTS4 = {
    postfx: (kos) => testPostfx(kos),
    ao: (kos) => testAO(kos),
    booking: (kos) => testBooking(kos),
};

export { nextFrames };
