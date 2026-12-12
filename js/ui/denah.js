import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from '../config.js';
import { roomInfo } from '../data/rooms_info.js';

// Denah 3D (Fase I): OrbitControls di atas gedung, semua di atas bidang potong (plafon, atap, lantai atas) dibuang
// lewat clipping plane global renderer — mesh statis digabung per material (Fase F) sehingga plafon tidak bisa
// disembunyikan per objek. Hover = info kamar (rooms_info.js), klik = masuk tur di depan pintu kamar itu.
//
// Clipping plane global menambah varian shader (NUM_CLIPPING_PLANES); warmup() mengompilasinya di balik layar muat
// (±0,9 s sekali), sesudah itu keluar-masuk denah hanya ±3 ms. Peta bayangan TIDAK ikut terpotong (three.js
// mematikan clipping global saat merender bayangan), jadi denah menambah cahaya hemisphere supaya isi kamar terbaca.
export function createDenah({ renderer, camera, world, zones, hemi, onPickRoom, renderFrame = null, compileTarget = null }) {
    const D = CONFIG.DENAH;
    const H = CONFIG.FLOORS.HEIGHT;
    const C = CONFIG.CAMERA;
    const scene = world.root.parent;
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);     // simpan y ≤ constant

    // pusat gedung: gabungan kotak kamar + koridor + tangga
    const bounds = new THREE.Box3();
    for (const r of zones.rooms) bounds.union(r.box);
    for (const c of zones.corridors) bounds.union(c.box);
    if (zones.stairsBox) bounds.union(zones.stairsBox);
    const center = bounds.getCenter(new THREE.Vector3());

    // ---------------------------------------------------------------- sorotan kamar (lantai + garis kotak)
    const hl = new THREE.Group();
    hl.name = 'denah_sorotan';
    hl.visible = false;
    const fill = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: D.HIGHLIGHT, transparent: true, opacity: D.HIGHLIGHT_OPACITY, depthWrite: false }),
    );
    fill.renderOrder = 10;
    const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
        new THREE.LineBasicMaterial({ color: D.HIGHLIGHT, transparent: true, opacity: 0.95, depthTest: false }),
    );
    edges.renderOrder = 11;
    hl.add(fill, edges);
    for (const o of [hl, fill, edges]) o.userData.noCollide = true;
    scene.add(hl);

    // ---------------------------------------------------------------- HUD
    const hud = document.createElement('div');
    hud.id = 'denah-hud';
    hud.hidden = true;
    hud.innerHTML = `
        <div class="dn-bar">
            <div class="dn-title">Denah 3D</div>
            <div class="dn-floors">
                <button type="button" data-floor="1">Lantai 1</button>
                <button type="button" data-floor="2">Lantai 2</button>
            </div>
            <button type="button" class="dn-back" data-action="back">Kembali (Esc)</button>
        </div>
        <div class="dn-help">Arahkan kursor ke kamar untuk info · <span data-dn="clickhelp">klik kamar untuk masuk tur di depan pintunya</span> ·
            seret kiri = putar · seret kanan = geser · roda = zoom · 1/2 = pilih lantai</div>`;
    // label nomor kamar (8 elemen HTML, diproyeksikan tiap frame)
    const labels = zones.rooms.map((r) => {
        const el = document.createElement('div');
        el.className = 'dn-label';
        el.textContent = r.rg.def.number;
        el.hidden = true;
        hud.appendChild(el);
        return { r, el, pos: new THREE.Vector3() };
    });
    const tip = document.createElement('div');
    tip.id = 'denah-tip';
    tip.hidden = true;
    document.body.append(hud, tip);
    hud.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.floor) setFloor(+b.dataset.floor);
        if (b.dataset.action === 'back' && api.onBack) api.onBack();
    });

    // ---------------------------------------------------------------- status
    let controls = null;
    let active = false;
    let floor = 1;
    let hovered = null;
    let saved = null;
    let lastPtr = null;
    const down = { x: 0, y: 0, id: -1, t: 0 };
    const raycaster = new THREE.Raycaster();
    const _ndc = new THREE.Vector2();
    const _box = new THREE.Box3();
    const _hit = new THREE.Vector3();
    const focus = { position: new THREE.Vector3() };      // titik acuan pool lampu (kamar yang disorot / pusat)

    const floorY = (f) => (f - 1) * H;
    const cutY = (f) => floorY(f) + D.CUT_ABOVE;

    function ensureControls() {
        if (controls) return controls;
        // konstruktor OrbitControls langsung memanggil update() (kamera menghadap target) → dibuat saat masuk denah
        controls = new OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = D.DAMPING;
        controls.minDistance = D.MIN_DIST;
        controls.maxDistance = D.MAX_DIST;
        controls.maxPolarAngle = D.MAX_POLAR;
        controls.screenSpacePanning = false;        // geser sejajar tanah
        controls.enabled = false;
        return controls;
    }

    function resetView() {
        controls.target.set(center.x, floorY(floor) + D.TARGET_Y, center.z);
        const s = new THREE.Spherical(D.START.DIST, D.START.POLAR, D.START.AZIMUTH);
        camera.position.setFromSpherical(s).add(controls.target);
        controls.update();
    }

    function setFloor(f) {
        f = Math.max(1, Math.min(CONFIG.FLOORS.COUNT, f | 0));
        const dy = floorY(f) - floorY(floor);
        floor = f;
        plane.constant = cutY(f);
        if (controls && dy) { controls.target.y += dy; camera.position.y += dy; controls.update(); }
        for (const b of hud.querySelectorAll('[data-floor]')) b.classList.toggle('active', +b.dataset.floor === f);
        setHover(null);
        if (lastPtr) setHover(pick(lastPtr.x, lastPtr.y));
    }

    // ---------------------------------------------------------------- pemilihan kamar
    function pick(clientX, clientY) {
        const rect = renderer.domElement.getBoundingClientRect();
        _ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(_ndc, camera);
        let best = null, bestD = Infinity;
        for (const r of zones.rooms) {
            if (r.floor !== floor) continue;
            _box.copy(r.box);
            _box.max.y = Math.min(_box.max.y, plane.constant);
            if (!raycaster.ray.intersectBox(_box, _hit)) continue;
            const d = _hit.distanceToSquared(raycaster.ray.origin);
            if (d < bestD) { bestD = d; best = r; }
        }
        return best;
    }

    function setHover(r, clientX, clientY) {
        hovered = r;
        if (!r) {
            hl.visible = false;
            tip.hidden = true;
            renderer.domElement.style.cursor = '';
            focus.position.set(center.x, floorY(floor) + 2, center.z);
            return;
        }
        const pad = CONFIG.ZONES.ROOM_PAD;
        const b = r.box;
        const fy = b.min.y + 0.3;
        const w = b.max.x - b.min.x - 2 * pad, d = b.max.z - b.min.z - 2 * pad, h = D.CUT_ABOVE - 0.08;
        const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
        fill.scale.set(w, 1, d);
        fill.position.set(0, 0.03, 0);
        edges.scale.set(w, h, d);
        edges.position.set(0, h / 2, 0);
        hl.position.set(cx, fy, cz);
        hl.visible = true;
        focus.position.set(cx, fy + 2, cz);
        // Step 4 (F2): tipInfo (roomCard: harga, status, tanggal) menggantikan info tipe bawaan bila data kamar dimuat
        const n = r.rg.def.number;
        const info = roomInfo(n);
        const base = api.tipInfo ? api.tipInfo(n)
            : info ? `<div class="dt-title">Kamar ${info.number} · ${info.label}</div><div class="dt-row">${info.kasur}</div>` +
                (info.catatan ? `<div class="dt-row">${info.catatan}</div>` : '')
                : `<div class="dt-title">Kamar ${n}</div>`;
        tip.innerHTML = base + (api.tipExtra ? api.tipExtra(n) : '') + `<div class="dt-foot">${api.tipFoot}</div>`;
        tip.hidden = false;
        if (clientX !== undefined) placeTip(clientX, clientY);
        renderer.domElement.style.cursor = 'pointer';
    }

    function placeTip(x, y) {
        const pad = 16;
        const w = tip.offsetWidth || 240, h = tip.offsetHeight || 100;
        const left = x + pad + w > window.innerWidth ? x - pad - w : x + pad;
        const top = y + pad + h > window.innerHeight ? y - pad - h : y + pad;
        tip.style.left = `${Math.max(4, left)}px`;
        tip.style.top = `${Math.max(4, top)}px`;
    }

    function onMove(e) {
        if (!active) return;
        lastPtr = { x: e.clientX, y: e.clientY };
        if (e.buttons) { tip.hidden = true; return; }          // sedang memutar/menggeser kamera
        const r = pick(e.clientX, e.clientY);
        if (r !== hovered) setHover(r, e.clientX, e.clientY);
        else if (r) { tip.hidden = false; placeTip(e.clientX, e.clientY); }
    }
    function onDown(e) {
        if (!active) return;
        down.x = e.clientX; down.y = e.clientY; down.id = e.button; down.t = performance.now();
    }
    function onUp(e) {
        if (!active || e.button !== 0 || down.id !== 0) return;
        down.id = -1;
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > D.CLICK_PX) return;   // seret = putar kamera
        const r = pick(e.clientX, e.clientY);
        if (r && onPickRoom) onPickRoom(r.rg.def.number);
    }
    function onLeave() { if (active) { lastPtr = null; setHover(null); } }
    function onKey(e) {
        if (!active || e.repeat) return;
        const m = /^(Digit|Numpad)([12])$/.exec(e.code);
        if (m) setFloor(+m[2]);
    }
    const cv = renderer.domElement;
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointerleave', onLeave);
    window.addEventListener('keydown', onKey);

    // ---------------------------------------------------------------- pose masuk tur
    // Berdiri ENTER_OFFSET m di depan daun pintu kamar (sisi luar), menghadap pintu.
    function doorPose(number) {
        const d = world.doors.find((x) => x.kind === 'room' && x.roomNumber === number);
        const r = zones.rooms.find((x) => x.rg.def.number === number);
        if (!d || !r) return null;
        const rotY = d.node.rotation.y;
        d.node.rotation.y = d.closedRotY;            // bbox daun saat tertutup (pintu mungkin sedang terbuka)
        d.node.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(d.node);
        d.node.rotation.y = rotY;
        d.node.updateMatrixWorld(true);
        const c = b.getCenter(new THREE.Vector3());
        const rc = r.box.getCenter(new THREE.Vector3());
        const dx = c.x - rc.x, dz = c.z - rc.z;
        const out = Math.abs(dx) >= Math.abs(dz) ? new THREE.Vector3(Math.sign(dx), 0, 0) : new THREE.Vector3(0, 0, Math.sign(dz));
        const p = c.addScaledVector(out, D.ENTER_OFFSET);
        // arah pandang = −out: forward kamera (−sin yaw, −cos yaw) = −out → yaw = atan2(out.x, out.z)
        return { x: p.x, y: r.box.min.y + 0.3, z: p.z, yaw: Math.atan2(out.x, out.z), pitch: 0, door: d };
    }

    // ---------------------------------------------------------------- masuk / keluar
    function enter(f = floor) {
        if (active) return;
        active = true;
        saved = { fov: camera.fov, near: camera.near, film: camera.filmOffset, hemi: hemi.intensity };
        zones.setEnabled(false);                      // semua kamar & perabot tampil
        renderer.clippingPlanes = [plane];
        camera.fov = D.FOV;
        camera.near = D.NEAR;
        camera.filmOffset = 0;
        camera.updateProjectionMatrix();
        // Step 3: sistem langit menulis hemi.intensity tiap frame = dasar(waktu) × userData.boost
        hemi.userData.boost = D.HEMI_BOOST;
        hemi.intensity = saved.hemi * D.HEMI_BOOST;
        ensureControls();
        floor = Math.max(1, Math.min(CONFIG.FLOORS.COUNT, f));
        plane.constant = cutY(floor);
        resetView();
        setFloor(floor);
        controls.enabled = true;
        hud.hidden = false;
    }

    function exit() {
        if (!active) return;
        active = false;
        controls.enabled = false;
        renderer.clippingPlanes = [];
        plane.constant = 1e6;
        camera.fov = saved.fov;
        camera.near = saved.near;
        camera.filmOffset = saved.film;
        camera.updateProjectionMatrix();
        hemi.userData.boost = 1;
        hemi.intensity /= D.HEMI_BOOST;
        zones.setEnabled(true);
        setHover(null);
        lastPtr = null;
        for (const L of labels) L.el.hidden = true;
        hud.hidden = true;
        renderer.domElement.style.cursor = '';
    }

    const _p = new THREE.Vector3();
    function updateLabels() {
        const w = window.innerWidth, h = window.innerHeight;
        for (const L of labels) {
            const show = L.r.floor === floor;
            if (show) {
                const b = L.r.box;
                _p.set((b.min.x + b.max.x) / 2, Math.min(b.max.y, plane.constant) + 0.25, (b.min.z + b.max.z) / 2).project(camera);
                const vis = _p.z < 1 && Math.abs(_p.x) < 1.05 && Math.abs(_p.y) < 1.05;
                if (vis) L.el.style.transform = `translate(${((_p.x + 1) / 2 * w).toFixed(1)}px, ${((1 - _p.y) / 2 * h).toFixed(1)}px) translate(-50%, -50%)`;
                if (L.el.hidden === vis) L.el.hidden = !vis;
                L.el.classList.toggle('hot', hovered === L.r);
            } else if (!L.el.hidden) L.el.hidden = true;
        }
    }

    function update() {
        if (!active) return;
        controls.update();
        updateLabels();
    }

    // Varian shader "1 clipping plane" dikompilasi di balik layar muat: render sekali dengan bidang potong
    // (state clipping global three.js diisi di render()), lalu compile() untuk material yang belum tampil
    // (perabot di zona tersembunyi). Bidang ditaruh di atas segalanya: gambar tidak berubah.
    let warmups = 0;
    function warmup() {
        if (active) return null;                       // sedang di denah: varian dipakai langsung
        const t0 = performance.now();
        const before = renderer.info.programs.length;
        plane.constant = 1e6;
        renderer.clippingPlanes = [plane];
        const frame = () => (renderFrame ? renderFrame() : renderer.render(scene, camera));
        // Step 4 (F1): dengan AO, scene dirender ke render target N8AO → varian shader render-target juga disiapkan
        const rtCompile = () => {
            const rt = compileTarget ? compileTarget() : null;
            if (!rt) return;
            const prev = renderer.getRenderTarget();
            renderer.setRenderTarget(rt);
            renderer.compile(scene, camera);
            renderer.setRenderTarget(prev);
        };
        frame();
        renderer.compile(scene, camera);
        rtCompile();
        renderer.clippingPlanes = [];
        frame();
        // varian tanpa bidang potong untuk objek yang belum tampil (bintang/bulan siang hari, kembaran Standard L4):
        // setelah konteks WebGL pulih, compile() saat muat (lightingSystem) sudah hilang bersama semua program
        renderer.compile(scene, camera);
        rtCompile();
        warmups++;
        return { ms: performance.now() - t0, programs: renderer.info.programs.length - before };
    }
    // Konteks WebGL hilang lalu pulih (reset GPU; di Chrome headless terjadi ±1 s setelah kanvas dibuat):
    // three.js membuang semua program → varian denah disiapkan ulang setelah three.js selesai memulihkan state.
    renderer.domElement.addEventListener('webglcontextrestored', () => {
        requestAnimationFrame(() => {
            const w = warmup();
            if (w) console.log(`[denah] Konteks WebGL pulih: shader denah disiapkan ulang (${w.programs} program, ${w.ms.toFixed(0)} ms).`);
        });
    });

    const api = {
        enter, exit, update, setFloor, pick, doorPose, warmup,
        onBack: null,
        // Step 3 L7: HTML tambahan di tooltip kamar (profil cahaya); refreshTip() menggambar ulang tooltip yang terbuka
        tipExtra: null,
        // Step 4 (F2): blok info kamar (harga/status) dan teks kaki tooltip
        tipInfo: null,
        tipFoot: 'Klik untuk masuk tur di pintu kamar ini',
        refreshTip() { if (active && hovered) setHover(hovered); },
        hover(clientX, clientY) { onMove({ clientX, clientY, buttons: 0 }); return hovered ? hovered.rg.def.number : null; },
        get active() { return active; },
        get floor() { return floor; },
        get hovered() { return hovered ? hovered.rg.def.number : null; },
        get controls() { return controls; },
        get warmups() { return warmups; },
        get lightFocus() { return focus; },
        plane, center, hud, tip, highlight: hl,
    };
    return api;
}
