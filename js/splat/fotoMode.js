import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { CONFIG } from '../config.js';
import { openModal, closeModal, unlockPointer, isTouchMode } from '../ui/uiState.js';
import { createSplatMesh } from './splatMesh.js';
import { readSplat, splatCount } from './splatMath.js';

// Step 4 (F6d): "Mode Foto Asli": menampilkan hasil capture Gaussian splat (renderer sendiri, splatMesh.js).
//
// - Menu utama → Mode Foto Asli. File dari CONFIG.SPLAT.FILE (atau ?splat=… untuk uji), batas jumlah splat dari
//   preset kualitas (splatMax: Rendah 150 rb, Sedang 300 rb, Tinggi 600 rb).
// - Kamera: Orbit (OrbitControls: seret putar, roda zoom, klik kanan geser; sentuh: 1 jari putar, 2 jari zoom/geser)
//   atau Terbang (WASD/panah, Q/E turun/naik, Shift cepat, seret = lihat). Terbang butuh keyboard: disembunyikan di HP.
// - Bandingkan: model 3D digambar di bawah, splat di atasnya dengan slider transparansi (0 = model saja).
// - Penyelarasan (lil-gui, desktop): posisi/rotasi/skala splat terhadap model → "Ekspor alignment.json" (unduh), lalu
//   tim menyalinnya ke assets/splat/alignment.json. File itu dibaca setiap mode dimulai.
// - Data uji sintetis (CONFIG.SPLAT.SYNTHETIC) diberi label tetap di layar: bukan foto asli.
const SP = CONFIG.SPLAT;
const DEG = Math.PI / 180;

export function identityAlignment() { return { position: [0, 0, 0], rotationDeg: [0, 0, 0], scale: 1 }; }

// alignment.json → bentuk baku (nilai rusak/hilang → identitas)
export function normalizeAlignment(j) {
    const a = identityAlignment();
    if (!j || typeof j !== 'object') return a;
    const v3 = (x, d) => (Array.isArray(x) && x.length === 3 && x.every((n) => Number.isFinite(+n)) ? x.map(Number) : d);
    a.position = v3(j.position, a.position);
    a.rotationDeg = v3(j.rotationDeg, a.rotationDeg);
    a.scale = Number.isFinite(+j.scale) && +j.scale > 0 ? +j.scale : 1;
    return a;
}

export function alignmentJSON(al, file) {
    return JSON.stringify({
        format: 'kos-splat-alignment/1',
        file,
        position: al.position.map((v) => +v.toFixed(4)),
        rotationDeg: al.rotationDeg.map((v) => +v.toFixed(3)),
        rotationOrder: 'XYZ',
        scale: +al.scale.toFixed(5),
        note: 'Transform splat → koordinat model (meter). Dibuat dari panel Penyelarasan, Mode Foto Asli.',
    }, null, 2) + '\n';
}

// Kotak batas tahan floater: persentil 2–98 % dari sampel ≤ 20 rb splat (ruang lokal splat).
export function robustBounds(buffer, n, lo = 0.02, hi = 0.98) {
    const step = Math.max(1, Math.floor(n / 20000));
    const xs = [[], [], []];
    for (let i = 0; i < n; i += step) { const p = readSplat(buffer, i).pos; for (let k = 0; k < 3; k++) xs[k].push(p[k]); }
    const q = (arr, t) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(t * (arr.length - 1))))];
    const min = [], max = [];
    for (let k = 0; k < 3; k++) { xs[k].sort((a, b) => a - b); min.push(q(xs[k], lo)); max.push(q(xs[k], hi)); }
    return { min, max };
}

export function createFotoMode({ renderer, scene, camera, postfx, menus, quality, setModelHidden = null, testMode = false }) {
    const st = { starts: 0, exits: 0, loads: 0, loadMs: 0, bytes: 0, lastError: null, renders: 0, exports: 0 };
    let active = false, loading = false, buffer = null, bufferUrl = null, splat = null, splatScene = null;
    let mode = 'orbit', compare = false, opacity = SP.COMPARE_OPACITY, saved = null, controls = null, gui = null;
    let align = identityAlignment(), alignFile = null, look = { yaw: 0, pitch: 0 }, keys = new Set(), drag = null;
    const api = {
        save(blob, name) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = name;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        },
        fetch: (url) => fetch(url),
    };

    // ---------------------------------------------------------------- DOM
    const ui = document.createElement('div');
    ui.id = 'foto-ui';
    ui.hidden = true;
    ui.innerHTML = `
        <div class="fo-top">
            <div class="fo-title">Mode Foto Asli</div>
            <div class="fo-badge" data-fo="badge" hidden>DATA UJI SINTETIS · dibuat dari model 3D, bukan foto asli</div>
            <div class="fo-btns">
                <span class="fo-seg"><button type="button" data-fo="orbit" class="on">Orbit</button><button type="button" data-fo="fly">Terbang</button></span>
                <button type="button" data-fo="compare">Bandingkan</button>
                <label class="fo-op" data-fo="op" hidden><span>Splat</span><input type="range" data-fo="opacity" min="0" max="100" step="1"><output data-fo="opout"></output></label>
                <button type="button" data-fo="align">Penyelarasan</button>
                <button type="button" data-fo="exit">Keluar <kbd>Esc</kbd></button>
            </div>
        </div>
        <div class="fo-info" data-fo="info"></div>
        <div class="fo-help" data-fo="help"></div>
        <div class="fo-load" data-fo="load" hidden><div class="fo-load-text" data-fo="loadtext">Memuat splat…</div><div class="fo-bar"><div data-fo="bar"></div></div></div>`;
    document.body.appendChild(ui);
    const $ = (k) => ui.querySelector(`[data-fo="${k}"]`);
    const fmt = (n) => n.toLocaleString('id-ID');

    function syncUi() {
        $('orbit').classList.toggle('on', mode === 'orbit');
        $('fly').classList.toggle('on', mode === 'fly');
        $('fly').hidden = isTouchMode();
        $('align').hidden = isTouchMode();
        $('compare').classList.toggle('on', compare);
        $('op').hidden = !compare;
        $('opacity').value = Math.round(opacity * 100);
        $('opout').textContent = `${Math.round(opacity * 100)} %`;
        $('badge').hidden = !SP.SYNTHETIC || bufferUrl !== SP.FILE;
        $('help').textContent = mode === 'orbit'
            ? (isTouchMode() ? 'Satu jari: putar · dua jari: zoom & geser' : 'Seret: putar · roda: zoom · klik kanan / Shift+seret: geser · 1 Orbit · 2 Terbang · B Bandingkan')
            : 'WASD / panah: jalan · Q/E: turun/naik · Shift: cepat · seret: lihat · 1 Orbit · 2 Terbang · B Bandingkan';
        const al = gui && !gui._hidden;
        $('align').classList.toggle('on', !!al);
        syncInfo();
    }
    function syncInfo() {
        if (!splat) { $('info').textContent = ''; return; }
        const s = splat.stats;
        $('info').textContent = `${fmt(s.count)} dari ${fmt(s.total)} splat · batas preset ${quality.preset.label} ${fmt(quality.preset.splatMax)}`
            + ` · terlihat ${fmt(s.instances)} · urut ${s.lastSortMs.toFixed(1)} ms`;
    }

    ui.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-fo]');
        if (!b) return;
        const k = b.dataset.fo;
        if (k === 'orbit' || k === 'fly') setMode(k);
        else if (k === 'compare') setCompare(!compare);
        else if (k === 'align') toggleAlignPanel();
        else if (k === 'exit') exit();
    });
    $('opacity').addEventListener('input', (e) => { setOpacity(+e.target.value / 100); });

    // ---------------------------------------------------------------- muat data
    async function loadBuffer(url) {
        if (buffer && bufferUrl === url) return buffer;
        const t0 = performance.now();
        const res = await api.fetch(url);
        if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
        const total = +res.headers.get('content-length') || 0;
        let buf;
        if (res.body && res.body.getReader && total) {
            const out = new Uint8Array(total);
            const reader = res.body.getReader();
            let got = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                out.set(value, got);
                got += value.length;
                $('loadtext').textContent = `Memuat splat… ${Math.round((100 * got) / total)} % (${(got / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB)`;
                $('bar').style.width = `${(100 * got) / total}%`;
            }
            buf = out.buffer.slice(0, got);
        } else buf = await res.arrayBuffer();
        if (splatCount(buf.byteLength) < 1) throw new Error(`${url}: berkas kosong / bukan .splat`);
        buffer = buf; bufferUrl = url;
        st.loads++; st.loadMs = performance.now() - t0; st.bytes = buf.byteLength;
        return buf;
    }
    async function loadAlignment() {
        try {
            const r = await api.fetch(SP.ALIGNMENT);
            align = normalizeAlignment(r.ok ? await r.json() : null);
            alignFile = r.ok ? SP.ALIGNMENT : null;
        } catch (e) { align = identityAlignment(); alignFile = null; }
    }
    function applyAlignment() {
        if (!splat) return;
        const m = splat.mesh;
        m.position.fromArray(align.position);
        m.rotation.set(align.rotationDeg[0] * DEG, align.rotationDeg[1] * DEG, align.rotationDeg[2] * DEG, 'XYZ');
        m.scale.setScalar(align.scale);
        m.updateMatrixWorld(true);
    }
    function splatUrl() {
        const p = new URLSearchParams(location.search).get(SP.URL_PARAM);
        return p && /^[\w./-]+\.splat$/.test(p) && !p.includes('..') ? p : SP.FILE;
    }

    // ---------------------------------------------------------------- kamera
    function worldBounds() {
        const b = robustBounds(buffer, splat.count);
        const box = new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
        return box.applyMatrix4(splat.mesh.matrixWorld);
    }
    function startPose() {
        const box = worldBounds();
        const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
        const target = new THREE.Vector3(c.x, box.min.y + Math.min(1.1, size.y * 0.4), c.z);
        const along = size.x >= size.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
        // dari dekat satu ujung ruang, setinggi mata sedikit di atas target: seperti memotret kamar dari ambang pintu
        const pos = target.clone().addScaledVector(along, 0.42 * Math.max(size.x, size.z)).add(new THREE.Vector3(0, 0.5, 0));
        return { pos, target };
    }
    function ensureControls() {
        if (controls) return controls;
        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.12;
        controls.minDistance = SP.ORBIT.MIN;
        controls.maxDistance = SP.ORBIT.MAX;
        controls.enabled = false;
        return controls;
    }
    function setMode(m) {
        if (m === 'fly' && isTouchMode()) m = 'orbit';
        mode = m;
        const c = ensureControls();
        if (mode === 'orbit') {
            const fwd = camera.getWorldDirection(new THREE.Vector3());
            c.target.copy(camera.position).addScaledVector(fwd, Math.max(SP.ORBIT.MIN * 2, Math.min(2.5, c.target.distanceTo(camera.position) || 2)));
            c.enabled = true;
            c.update();
        } else {
            c.enabled = false;
            const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
            look = { yaw: e.y, pitch: e.x };
        }
        keys.clear();
        syncUi();
    }
    function setCompare(on) {
        compare = !!on;
        if (splat) {
            splat.setOpacity(compare ? opacity : 1);
            splatScene.background = compare ? null : new THREE.Color(SP.BACKGROUND);
        }
        syncUi();
    }
    function setOpacity(v) {
        opacity = Math.max(0, Math.min(1, v));
        if (splat && compare) splat.setOpacity(opacity);
        syncUi();
    }

    // terbang: keyboard + seret
    const FLY_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
    function onKeyDown(e) {
        if (!active) return;
        if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); exit(); return; }   // juga membatalkan muat
        if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
        if (e.code === 'Digit1') setMode('orbit');
        else if (e.code === 'Digit2') setMode('fly');
        else if (e.code === 'KeyB') setCompare(!compare);
        else if (mode === 'fly' && FLY_KEYS.has(e.code)) { keys.add(e.code); e.preventDefault(); }
    }
    function onKeyUp(e) { keys.delete(e.code); }
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    renderer.domElement.addEventListener('pointerdown', (e) => {
        if (!active || mode !== 'fly') return;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    window.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY;
        look.yaw -= dx * SP.FLY.LOOK;
        look.pitch = Math.max(-1.5, Math.min(1.5, look.pitch - dy * SP.FLY.LOOK));
    });
    window.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) drag = null; });

    const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Vector3();
    function flyStep(dt) {
        camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
        const sp = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? SP.FLY.FAST : SP.FLY.SPEED) * dt;
        camera.getWorldDirection(_f);
        _r.crossVectors(_f, camera.up).normalize();
        _m.set(0, 0, 0);
        if (keys.has('KeyW') || keys.has('ArrowUp')) _m.add(_f);
        if (keys.has('KeyS') || keys.has('ArrowDown')) _m.sub(_f);
        if (keys.has('KeyD') || keys.has('ArrowRight')) _m.add(_r);
        if (keys.has('KeyA') || keys.has('ArrowLeft')) _m.sub(_r);
        if (keys.has('KeyE')) _m.y += 1;
        if (keys.has('KeyQ')) _m.y -= 1;
        if (_m.lengthSq() > 0) camera.position.addScaledVector(_m.normalize(), sp);
    }

    // ---------------------------------------------------------------- panel penyelarasan (lil-gui)
    function buildGui() {
        if (gui) return gui;
        gui = new GUI({ title: 'Penyelarasan splat → model' });
        gui.domElement.classList.add('fo-gui');
        const p = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1 };
        const sync = () => { [p.x, p.y, p.z] = align.position; [p.rx, p.ry, p.rz] = align.rotationDeg; p.s = align.scale; gui.controllersRecursive().forEach((c) => c.updateDisplay()); };
        const set = () => { align = { position: [p.x, p.y, p.z], rotationDeg: [p.rx, p.ry, p.rz], scale: p.s }; applyAlignment(); };
        const f1 = gui.addFolder('Posisi (m)');
        f1.add(p, 'x', -30, 30, 0.01).name('X').onChange(set);
        f1.add(p, 'y', -10, 10, 0.01).name('Y').onChange(set);
        f1.add(p, 'z', -30, 30, 0.01).name('Z').onChange(set);
        const f2 = gui.addFolder('Rotasi (°)');
        f2.add(p, 'rx', -180, 180, 0.1).name('X').onChange(set);
        f2.add(p, 'ry', -180, 180, 0.1).name('Y').onChange(set);
        f2.add(p, 'rz', -180, 180, 0.1).name('Z').onChange(set);
        gui.add(p, 's', 0.05, 20, 0.001).name('Skala').onChange(set);
        gui.add({ ekspor: () => exportAlignment() }, 'ekspor').name('Ekspor alignment.json');
        gui.add({ reset: () => { align = identityAlignment(); applyAlignment(); sync(); } }, 'reset').name('Reset (identitas)');
        gui.add({ muat: async () => { await loadAlignment(); applyAlignment(); sync(); } }, 'muat').name('Muat ulang dari berkas');
        gui.__sync = sync;
        sync();
        gui.hide();
        return gui;
    }
    function toggleAlignPanel(show) {
        const g = buildGui();
        const want = show === undefined ? g._hidden : !!show;
        if (want) { g.__sync(); g.show(); if (!compare) setCompare(true); } else g.hide();
        syncUi();
    }
    function exportAlignment() {
        const text = alignmentJSON(align, bufferUrl);
        st.exports++;
        api.save(new Blob([text], { type: 'application/json' }), 'alignment.json');
        return text;
    }

    // ---------------------------------------------------------------- mulai / keluar
    async function start() {
        if (active || loading) return false;
        st.starts++;
        active = true; loading = true;
        saved = {
            pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, near: camera.near, far: camera.far,
            model: scene.getObjectByName('pemain') ? scene.getObjectByName('pemain').visible : null,
        };
        menus.beginCinematic();
        openModal('foto');
        unlockPointer();
        document.body.classList.add('foto-on');
        if (setModelHidden) setModelHidden(true);
        ui.hidden = false;
        $('load').hidden = false;
        $('bar').style.width = '0%';
        $('loadtext').textContent = 'Memuat splat…';
        $('info').textContent = '';
        try {
            const url = splatUrl();
            const [buf] = await Promise.all([loadBuffer(url), loadAlignment()]);
            if (!active) return false;
            splat = createSplatMesh({ buffer: buf, maxCount: quality.preset.splatMax, near: SP.NEAR });
            splatScene = new THREE.Scene();
            splatScene.add(splat.mesh);
            applyAlignment();
            camera.fov = SP.FOV; camera.near = 0.05; camera.far = 200; camera.updateProjectionMatrix();
            const p = startPose();
            camera.position.copy(p.pos);
            camera.lookAt(p.target);
            const c = ensureControls();
            c.target.copy(p.target);
            compare = false;
            setCompare(false);
            setMode('orbit');
            c.target.copy(p.target);
            c.update();
            if (gui) gui.__sync();
        } catch (e) {
            st.lastError = String(e.message || e);
            console.warn('[splat] gagal memuat:', st.lastError);
            $('loadtext').textContent = `Gagal memuat splat: ${st.lastError}`;
            loading = false;
            return false;
        }
        loading = false;
        $('load').hidden = true;
        syncUi();
        return true;
    }

    function exit() {
        if (!active) return false;
        st.exits++;
        active = false; loading = false;
        keys.clear(); drag = null;
        if (controls) controls.enabled = false;
        if (gui) gui.hide();
        if (splat) { splat.dispose(); splat = null; }
        splatScene = null;
        ui.hidden = true;
        document.body.classList.remove('foto-on');
        camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat);
        camera.fov = saved.fov; camera.near = saved.near; camera.far = saved.far; camera.updateProjectionMatrix();
        if (setModelHidden && saved.model !== null) setModelHidden(!saved.model);
        closeModal('foto');
        menus.endCinematic();
        return true;
    }

    quality.onChange((name, preset) => {
        if (splat) { splat.setMaxCount(preset.splatMax); syncInfo(); }
    });

    // ---------------------------------------------------------------- per frame
    let infoT = 0;
    const _cc = new THREE.Color();
    function update(dt) {
        if (!active || !splat) return;
        if (mode === 'orbit' && controls) controls.update();
        else flyStep(dt);
        camera.updateMatrixWorld();
        splat.update(camera);
        infoT += dt;
        if (infoT > 0.5) { infoT = 0; syncInfo(); }
    }
    function render(dt) {
        if (!splat) {                      // sedang memuat: latar polos (warna clear renderer dikembalikan)
            renderer.getClearColor(_cc);
            const ca = renderer.getClearAlpha();
            renderer.setClearColor(SP.BACKGROUND, 1);
            renderer.clear();
            renderer.setClearColor(_cc, ca);
            return;
        }
        if (compare) {
            postfx.render(dt);
            const ac = renderer.autoClear;
            renderer.autoClear = false;
            renderer.render(splatScene, camera);
            renderer.autoClear = ac;
        } else renderer.render(splatScene, camera);
        st.renders++;
    }

    return {
        start, exit, update, render, setMode, setCompare, setOpacity, exportAlignment, toggleAlignPanel, api, ui,
        get active() { return active; },
        get loading() { return loading; },
        get splat() { return splat; },
        get mode() { return mode; },
        get compare() { return compare; },
        get opacity() { return opacity; },
        get alignment() { return { ...align, position: [...align.position], rotationDeg: [...align.rotationDeg] }; },
        set alignment(a) { align = normalizeAlignment(a); applyAlignment(); if (gui) gui.__sync(); },
        get alignmentFile() { return alignFile; },
        get url() { return bufferUrl; },
        get gui() { return gui; },
        get controls() { return controls; },
        get state() { return { ...st }; },
        get look() { return { ...look }; },
    };
}
