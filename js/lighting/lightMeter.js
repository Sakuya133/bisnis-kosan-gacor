import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { dateKey } from './sunAnalysis.js';
import { formatClock } from './timeOfDay.js';

// Step 3 (L6): pengukur terang — INDEKS RELATIF HASIL RENDER, BUKAN LUX.
//
// Dari tengah lantai kamar (1,2 m) dirender 4 arah horizontal (FOV 90°) ke render target 64×64, dibaca dengan
// readRenderTargetPixels, lalu rata-rata luma tampilnya dipetakan ke 0–100. Diukur di 07:00, 12:00, 16:30, 20:00
// dengan lampu sesuai otomatis, on-demand per kamar, di-cache per tanggal + preset kualitas.
//
// Supaya hasil bisa dibandingkan antarkamar dan antarjam:
// - exposure = adaptasi mata di dalam kamar pada jam itu (METER.EXPOSURE null; sama untuk semua kamar pada jam yang
//   sama), terlepas dari zona pemain saat ini; bisa diganti exposure tetap;
// - perabot kamar disembunyikan (tata letak acak tidak mengubah profil kamar; kamera tidak terjebak di dalam lemari),
//   pintu kamar ditutup, lapisan cat kamar tetap tampil, berkas cahaya L5 (efek visual) disembunyikan;
// - status pencahayaan disetel seperti pemain berada di kamar itu (zona, bayangan, isi cahaya jendela, pool lampu);
// - tanpa bidang potong denah dan tanpa penguat hemisphere denah.
// Semua dikembalikan dalam satu tugas JS yang sama (pemain tidak melihat apa pun berubah).
//
// Render target ditandai isXRRenderTarget dengan colorSpace sRGB: three.js r163 lalu memakai tone mapping + enkode
// sRGB yang sama dengan layar (WebGLPrograms.getParameters), jadi pengukuran memakai program shader yang sudah ada,
// tanpa kompilasi baru. Tipe float mencegah enkode sRGB ganda (SRGB8_ALPHA8 hanya untuk UnsignedByte).
export function createLightMeter({ renderer, scene, camera, sys, time, world, zones, lighting, quality }) {
    const M = CONFIG.LIGHTING.METER;
    const S = M.SIZE;
    const rt = new THREE.WebGLRenderTarget(S, S, { type: THREE.FloatType, depthBuffer: true, stencilBuffer: false });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    rt.texture.generateMipmaps = false;
    rt.isXRRenderTarget = true;
    const cam = new THREE.PerspectiveCamera(M.FOV, 1, 0.05, 80);
    cam.name = 'pengukur_terang';
    const buf = new Float32Array(S * S * 4);
    const cache = new Map();
    const pending = new Map();
    let queue = Promise.resolve();
    const st = { measurements: 0, steps: 0, lastStepMs: 0, lastRoomMs: 0, busy: false };
    const HIDE_NAMES = ['pemain', 'player_blob_shadow', 'denah_sorotan'];
    let hideObjs = null;

    // titik ukur: tengah lantai kamar tidur (bukan KM), 1,2 m di atasnya
    const eyes = new Map();
    for (const rg of world.roomGroups) {
        const f = rg.group.getObjectByName('room_floor');
        if (!f) continue;
        const b = new THREE.Box3().setFromObject(f, true);
        const c = b.getCenter(new THREE.Vector3());
        eyes.set(rg.def.number, { rg, eye: new THREE.Vector3(c.x, b.max.y + M.EYE, c.z) });
    }

    const labelOf = (index) => { let l = M.LABELS[0][1]; for (const [t, name] of M.LABELS) if (index >= t) l = name; return l; };
    const keyOf = (n, date) => `${dateKey(date)}|${quality ? quality.name : '-'}|${n}`;

    function begin(n) {
        const info = eyes.get(n);
        if (!info) throw new Error(`pengukur terang: kamar ${n} tidak dikenal`);
        if (!hideObjs) hideObjs = HIDE_NAMES.map((nm) => scene.getObjectByName(nm)).filter(Boolean);
        const saved = {
            n, info,
            minutes: time.minutes, date: time.date,
            clip: renderer.clippingPlanes, boost: lighting.hemi.userData.boost,
            adapt: sys.sky.adaptState(), rt: renderer.getRenderTarget(),
            vis: [], doors: [],
        };
        const setVis = (o, v) => { if (o && o.visible !== v) { saved.vis.push([o, o.visible]); o.visible = v; } };
        setVis(info.rg.slotContainer, false);
        setVis(info.rg.customContainer, true);
        for (const o of hideObjs) setVis(o, false);
        for (const d of world.doors || []) {
            if (d.roomNumber !== n || d.node.rotation.y === d.closedRotY) continue;
            saved.doors.push([d.node, d.node.rotation.y]);
            d.node.rotation.y = d.closedRotY;
            d.node.updateMatrixWorld(true);
        }
        saved.setVis = setVis;
        renderer.clippingPlanes = [];
        lighting.hemi.userData.boost = 1;
        sys.beginMeasure(n);
        return saved;
    }

    function measureAt(saved, minutes, date) {
        const t0 = performance.now();
        time.set({ minutes, date, silent: true });
        sys.settle();
        // berkas cahaya hanya efek visual: tidak ikut diukur
        saved.setVis(sys.shafts.mesh, false);
        saved.setVis(sys.shafts.dust, false);
        lighting.pool.assign(saved.info.eye);
        if (typeof M.EXPOSURE === 'number') renderer.toneMappingExposure = M.EXPOSURE;
        const exposure = renderer.toneMappingExposure;
        let sum = 0;
        const dirs = [];
        cam.position.copy(saved.info.eye);
        for (let k = 0; k < 4; k++) {
            cam.rotation.set(0, k * Math.PI / 2, 0);
            cam.updateMatrixWorld();
            renderer.setRenderTarget(rt);
            renderer.render(scene, cam);
            renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf);
            let s = 0;
            for (let i = 0; i < buf.length; i += 4) s += 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
            s /= S * S;
            dirs.push(+s.toFixed(4));
            sum += s;
        }
        const luma = sum / 4;
        const index = Math.round(100 * Math.min(1, Math.max(0, luma / M.FULL)));
        st.steps++;
        st.lastStepMs = performance.now() - t0;
        return { min: minutes, clock: formatClock(minutes), luma: +luma.toFixed(4), index, label: labelOf(index), dirs, exposure: +exposure.toFixed(3), lampsOn: sys.interior.state.lampsOn };
    }

    function end(saved) {
        for (let i = saved.vis.length - 1; i >= 0; i--) saved.vis[i][0].visible = saved.vis[i][1];
        for (const [node, rotY] of saved.doors) { node.rotation.y = rotY; node.updateMatrixWorld(true); }
        time.set({ minutes: saved.minutes, date: saved.date, silent: true });
        sys.endMeasure();
        renderer.clippingPlanes = saved.clip;
        lighting.hemi.userData.boost = saved.boost;
        renderer.setRenderTarget(saved.rt);
        sys.settle();
        sys.sky.restoreAdapt(saved.adapt);
        lighting.pool.assign(camera.position);
    }

    // satu langkah = satu jam ukur, utuh dalam satu tugas JS (status pemain dikembalikan sebelum frame berikutnya)
    function step(n, minutes, date) {
        const saved = begin(n);
        try { return measureAt(saved, minutes, date); } finally { end(saved); }
    }

    const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));

    async function run(n, date, sync) {
        const t0 = performance.now();
        const values = [];
        let busyMs = 0;
        for (const m of M.TIMES) {
            if (!sync) await nextFrame();                 // tersebar 1 jam ukur per frame
            const s0 = performance.now();
            values.push(step(n, m, date));
            busyMs += performance.now() - s0;
        }
        const res = { room: n, date: { ...date }, preset: quality ? quality.name : null, values, ms: +busyMs.toFixed(1), wallMs: +(performance.now() - t0).toFixed(1) };
        st.measurements++;
        st.lastRoomMs = busyMs;
        return res;
    }

    return {
        renderTarget: rt, camera: cam, eyes,
        get state() { return st; },
        labelOf,
        // hasil tersimpan (null bila belum diukur)
        get(n, date = time.date) { return cache.get(keyOf(n, date)) || null; },
        // ukur on-demand (Promise). sync: semua jam dalam satu tugas (alat uji/screenshot)
        measure(n, { date = time.date, sync = false } = {}) {
            const key = keyOf(n, date);
            if (cache.has(key)) return Promise.resolve(cache.get(key));
            if (pending.has(key)) return pending.get(key);
            const p = (queue = queue.catch(() => {}).then(async () => {
                st.busy = true;
                try {
                    const r = await run(n, date, sync);
                    cache.set(key, r);
                    return r;
                } finally { st.busy = false; pending.delete(key); }
            }));
            pending.set(key, p);
            return p;
        },
        // satu pengukuran tanpa cache (uji)
        measureOnce(n, minutes, date = time.date) { return step(n, minutes, date); },
        clear() { cache.clear(); },
        cacheKeys() { return [...cache.keys()]; },
    };
}
