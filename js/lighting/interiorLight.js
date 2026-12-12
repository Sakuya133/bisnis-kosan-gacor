import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { CONFIG } from '../config.js';
import { kelvinColor, curve } from './kelvin.js';
import { getOccluders } from './occluders.js';
import { setSwitchState, setLampOn } from '../world/props.js';
import { requestLightRefresh } from '../world/lighting.js';

// Step 3 (L4): cahaya dalam ruangan siang & malam.
//
// 1. Isi cahaya jendela. Tanpa global illumination kamar gelap walau di luar terang. Pool tetap FILL_COUNT
//    RectAreaLight dipasang di muka dalam jendela kamar yang SEDANG DITEMPATI, menghadap ke dalam. Kamar lain 0.
//    - Intensitas = luminansi langit (kurva ketinggian matahari) × faktor pandang langit jendela × transmisi kaca,
//      ditambah sedikit bila matahari di depan jendela (halaman di depannya tersinari). Warna = warna langit
//      (warna hemisphere langit dari skySystem).
//    - Faktor pandang langit dihitung sekali per jendela: 3×3 titik di muka luar kusen × sinar hemisfer berbobot
//      kosinus, diuji ke geometri visual berlubang (occluders.js). Lolos ke langit = 1, mengenai tanah = pantulan.
//      Jendela koridor lantai 1 (koridor tertutup) hampir 0; jendela koridor lantai 2 (balkon terbuka) besar.
//    - Dua jendela dengan bobot luas × pandang langit × transmisi terbesar per kamar dipakai.
//    - RectAreaLight hanya memengaruhi MeshStandardMaterial. Dinding & plafon memakai Lambert (Fase F, demi fps),
//      jadi permukaan Lambert kamar aktif (mesh gabungan + lapisan cat) ditukar ke kembaran Standard selama kamar
//      itu ditempati. Kembaran dikompilasi saat muat (tidak ada kompilasi mendadak saat masuk kamar).
//    - RectAreaLight tidak memberi bayangan: cahayanya ikut sampai ke permukaan Standard di belakang dinding
//      (mis. KM kamar itu). Dicatat sebagai batasan di laporan.
// 2. Lampu malam otomatis: matahari < LAMPS_AUTO_BELOW → lampu kamar/KM/koridor menyala (2700–3000 K, bohlam
//    emissive). Saklar kamar menimpa (override) sampai pergantian siang ↔ malam berikutnya. Siang lampu mati kecuali
//    dinyalakan manual. Jumlah PointLight tetap (pool Fase F): yang berubah hanya lampu logis yang dipasang.
// 3. Jendela menyala dari luar: kaca kamar yang lampunya hidup (material kaca per kamar, openings.js) diberi
//    emissive hangat saat malam; dari dalam kamar itu sendiri hanya tipis (pantulan).
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const AXES = ['x', 'y', 'z'];

// arah hemisfer berbobot kosinus, deterministik: titik spiral Fibonacci di cakram satuan diangkat ke hemisfer
function cosineDirs(n) {
    const out = [];
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
        const r = Math.sqrt((i + 0.5) / n), a = i * ga;
        out.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(Math.max(0, 1 - r * r))]);
    }
    return out;
}

function normalAxis(n) {
    const i = Math.abs(n.x) >= Math.abs(n.y) && Math.abs(n.x) >= Math.abs(n.z) ? 0 : Math.abs(n.y) >= Math.abs(n.z) ? 1 : 2;
    return { axis: AXES[i], sign: Math.sign(n.getComponent(i)) || 1 };
}

// faktor pandang langit satu bukaan (0–1)
export function skyViewFactor(op, occ, { rays = 48, groundReflect = 0.3 } = {}) {
    const dirs = cosineDirs(rays);
    const { axis, sign } = normalAxis(op.normal);
    const outer = sign > 0 ? op.frameBox.max[axis] : op.frameBox.min[axis];
    const p = new THREE.Vector3(), d = new THREE.Vector3();
    let sum = 0, cnt = 0;
    for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
            p.copy(op.center).addScaledVector(op.u, op.halfU * a * 2 / 3).addScaledVector(op.v, op.halfV * b * 2 / 3);
            p[axis] = outer + sign * 0.01;
            for (const [x, y, z] of dirs) {
                d.set(0, 0, 0).addScaledVector(op.u, x).addScaledVector(op.v, y).addScaledVector(op.normal, z).normalize();
                const r = occ.intersect(p.x, p.y, p.z, d.x, d.y, d.z, 1e-3, 400, false);
                if (r.t === Infinity) sum += d.y >= 0 ? 1 : groundReflect;
                else if (occ.isGround(r.tri)) sum += groundReflect;
                cnt++;
            }
        }
    }
    return sum / cnt;
}

// posisi & ukuran RectAreaLight di muka dalam kusen
function fillGeometry(op, inset) {
    const { axis, sign } = normalAxis(op.normal);
    const gb = op.glass.length ? op.glassBox : op.frameBox;
    const inner = sign > 0 ? op.frameBox.min[axis] : op.frameBox.max[axis];
    const pos = gb.getCenter(new THREE.Vector3());
    pos[axis] = inner - sign * inset;
    const size = gb.getSize(new THREE.Vector3());
    const width = axis === 'x' ? size.z : axis === 'z' ? size.x : size.x;
    const height = axis === 'y' ? size.z : size.y;
    return { pos, width, height, target: pos.clone().sub(op.normal) };
}

export function createInteriorLight({ scene, world, zones, sky, time, hemi, quality, getMode }) {
    const I = CONFIG.LIGHTING.INTERIOR;
    RectAreaLightUniformsLib.init();

    // ---------------------------------------------------------------- pool isi cahaya jendela (tetap sejak muat)
    const fills = [];
    for (let i = 0; i < I.FILL_COUNT; i++) {
        const l = new THREE.RectAreaLight(0xffffff, 0, 1, 1);
        l.name = `isi_jendela_${i}`;
        l.userData.opening = null;
        scene.add(l);
        fills.push(l);
    }

    // ---------------------------------------------------------------- pandang langit & pilihan jendela per kamar
    const t0 = performance.now();
    const occ = getOccluders(world);
    const skyViews = new Map();
    const choices = new Map();          // nomor kamar → [{ op, view, weight, geom }]
    for (const op of world.openings || []) {
        if (!I.FILL_KINDS.includes(op.kind)) continue;
        const view = skyViewFactor(op, occ, { rays: I.SKY_VIEW_RAYS, groundReflect: I.GROUND_REFLECT });
        skyViews.set(op.id, view);
        const trans = op.glass.length ? I.FILL_GLASS : 1;
        const area = 4 * op.halfU * op.halfV;
        const c = { op, view, trans, area, weight: area * Math.max(view, I.FILL_MIN_VIEW) * trans, geom: fillGeometry(op, I.FILL_INSET) };
        if (!choices.has(op.room)) choices.set(op.room, []);
        choices.get(op.room).push(c);
    }
    for (const [n, list] of choices) choices.set(n, list.sort((a, b) => b.weight - a.weight).slice(0, I.FILL_COUNT));
    const analysisMs = performance.now() - t0;

    // ---------------------------------------------------------------- kembaran Standard untuk permukaan Lambert
    const twinCache = new Map();
    function twinOf(m) {
        let t = twinCache.get(m.uuid);
        if (!t) {
            t = new THREE.MeshStandardMaterial({ roughness: I.TWIN_ROUGHNESS, metalness: 0 });
            t.name = `${m.name || 'lambert'}_std`;
            t.side = m.side;
            t.transparent = m.transparent;
            t.depthWrite = m.depthWrite;
            t.alphaTest = m.alphaTest;
            syncTwin(m, t);
            twinCache.set(m.uuid, t);
        }
        return t;
    }
    function syncTwin(src, dst) {
        dst.color.copy(src.color);
        dst.emissive.copy(src.emissive);
        dst.opacity = src.opacity;
        dst.polygonOffset = src.polygonOffset;
        dst.polygonOffsetFactor = src.polygonOffsetFactor;
        dst.polygonOffsetUnits = src.polygonOffsetUnits;
        if (dst.map !== src.map) { dst.map = src.map; dst.needsUpdate = true; }
    }
    const rgOf = (n) => world.roomGroups.find((rg) => rg.def.number === n);
    function roomSurfaces(n) {
        const rg = rgOf(n);
        if (!rg) return [];
        const out = [];
        for (const c of rg.group.children) if (c.userData.merged && c.material && c.material.isMeshLambertMaterial) out.push(c);
        if (rg.custom && rg.custom.paintMesh) out.push(rg.custom.paintMesh);       // lapisan cat (dibuat setelah sistem ini)
        return out;
    }
    // kembaran semua kamar dibuat sekarang & dipasang di mesh tersembunyi → ikut renderer.compile() saat muat
    const warm = new THREE.Group();
    warm.name = 'pemanasan_kembaran_standard';
    warm.visible = false;
    const warmGeo = new THREE.PlaneGeometry(0.01, 0.01);
    const addWarm = (mat) => { const m = new THREE.Mesh(warmGeo, mat); m.receiveShadow = true; m.castShadow = true; warm.add(m); };
    for (const rg of world.roomGroups) for (const s of roomSurfaces(rg.def.number)) addWarm(twinOf(s.material));
    // varian lapisan cat (Standard + map + FrontSide): material catnya dibuat customizer setelah sistem ini
    const wallLam = world.roomGroups.map((rg) => roomSurfaces(rg.def.number).find((s) => s.material.map)).find(Boolean);
    if (wallLam) {
        const paintProbe = new THREE.MeshStandardMaterial({ roughness: I.TWIN_ROUGHNESS, metalness: 0, map: wallLam.material.map, side: THREE.FrontSide, polygonOffset: true });
        addWarm(paintProbe);
    }
    scene.add(warm);                    // tetap di scene (tak terlihat): renderer.compile() berikutnya ikut mencakupnya

    const swapped = [];                 // [{ mesh, lambert, obr }]
    function restoreTwins() {
        for (const s of swapped) {
            if (s.mesh.material !== s.lambert) s.mesh.material = s.lambert;
            s.mesh.onBeforeRender = s.obr;
        }
        swapped.length = 0;
    }
    function applyTwins(n) {
        restoreTwins();
        for (const mesh of roomSurfaces(n)) {
            const lambert = mesh.material;
            if (!lambert.isMeshLambertMaterial) continue;
            const twin = twinOf(lambert);
            mesh.material = twin;
            const obr = mesh.onBeforeRender;
            // cat bisa diganti kapan saja (panel kustomisasi): salin warna/tekstur tepat sebelum tiap render, termasuk
            // render probe/alat ukur di luar loop utama
            mesh.onBeforeRender = function (...args) { if (this.material === twin) syncTwin(lambert, twin); return obr.apply(this, args); };
            swapped.push({ mesh, lambert, obr });
        }
    }

    // ---------------------------------------------------------------- lampu otomatis & kaca menyala
    const switchLamps = new Set();
    for (const sw of world.switches || []) for (const L of sw.lights) switchLamps.add(L);
    const freeLamps = world.lights.filter((L) => !switchLamps.has(L));      // koridor & tangga: ikut otomatis saja
    const glowColor = kelvinColor(I.GLOW_KELVIN);
    for (const m of (world.roomGlass || new Map()).values()) m.emissive.copy(glowColor);
    const switchOf = new Map((world.switches || []).map((sw) => [sw.roomNumber, sw]));

    let fillEnabled = true;
    let activeRoom = null, forcedRoom = undefined;
    let lastAuto = null;
    const st = { activeRoom: null, autoOn: false, fill: [], glow: {}, lampsOn: 0, transitions: 0 };
    const _s = new THREE.Vector3();

    function setFillEnabled(on) {
        fillEnabled = !!on;
        for (const l of fills) l.visible = fillEnabled;    // Rendah: tanpa RectAreaLight (ganti preset memang mengompilasi ulang)
        activeRoom = undefined;                            // pasang ulang di update berikutnya
    }

    // L6 pengukur terang: lampu murni otomatis selama pengukuran, tanpa menyentuh pilihan saklar pemain; status
    // lampu & saklar dikembalikan persis sesudahnya
    let measuring = null;
    function beginMeasure() {
        measuring = {
            sw: (world.switches || []).map((sw) => [sw, sw.on, sw.override]),
            free: freeLamps.map((L) => [L, L.on]),
            lastAuto, transitions: st.transitions,
        };
    }
    function endMeasure() {
        const m = measuring;
        measuring = null;
        if (!m) return;
        for (const [sw, on, ov] of m.sw) { if (sw.on !== on) setSwitchState(sw, on); sw.override = ov; }
        for (const [L, on] of m.free) if (L.on !== on) setLampOn(L, on);
        lastAuto = m.lastAuto;
        st.transitions = m.transitions;
        requestLightRefresh();
        st.lampsOn = world.lights.reduce((k, L) => k + (L.on ? 1 : 0), 0);
    }

    function updateLamps(sunAlt) {
        const autoOn = sunAlt < I.LAMPS_AUTO_BELOW;
        if (measuring) {
            for (const sw of world.switches || []) if (sw.on !== autoOn) setSwitchState(sw, autoOn);
            let changed = false;
            for (const L of freeLamps) if (L.on !== autoOn) { setLampOn(L, autoOn); changed = true; }
            if (changed) requestLightRefresh();
            st.autoOn = autoOn;
            st.lampsOn = world.lights.reduce((k, L) => k + (L.on ? 1 : 0), 0);
            return;
        }
        if (lastAuto === null || autoOn !== lastAuto) {
            for (const sw of world.switches || []) sw.override = null;    // pergantian siang ↔ malam: saklar ikut otomatis lagi
            if (lastAuto !== null) st.transitions++;
        }
        lastAuto = autoOn;
        st.autoOn = autoOn;
        for (const sw of world.switches || []) {
            const want = sw.override ?? autoOn;
            if (sw.on !== want) setSwitchState(sw, want);
        }
        let changed = false;
        for (const L of freeLamps) if (L.on !== autoOn) { setLampOn(L, autoOn); changed = true; }
        if (changed) requestLightRefresh();
        st.lampsOn = world.lights.reduce((k, L) => k + (L.on ? 1 : 0), 0);
    }

    function currentRoom() {
        if (forcedRoom !== undefined) return forcedRoom;
        const mode = getMode ? getMode() : 'play';
        if (mode !== 'play') return null;
        const h = zones.here;
        return h && h.kind === 'kamar' ? h.number : null;
    }

    function update() {
        const sunAlt = sky.state.sunAlt;
        updateLamps(sunAlt);

        // kamar aktif: kembaran Standard + posisi lampu isi
        const room = fillEnabled ? currentRoom() : null;
        if (room !== activeRoom) {
            activeRoom = room;
            if (room) applyTwins(room); else restoreTwins();
            const list = (room && choices.get(room)) || [];
            fills.forEach((l, i) => {
                const c = list[i];
                l.userData.opening = c ? c.op.id : null;
                if (!c) { l.intensity = 0; return; }
                l.position.copy(c.geom.pos);
                l.width = c.geom.width;
                l.height = c.geom.height;
                l.lookAt(c.geom.target);
                l.updateMatrixWorld();
            });
        }
        for (const s of swapped) if (s.mesh.material !== s.lambert) syncTwin(s.lambert, s.mesh.material);   // cat bisa diganti saat di kamar
        st.activeRoom = activeRoom || null;

        // intensitas & warna lampu isi
        const lum = curve(I.FILL_LUMINANCE, sunAlt);
        _s.copy(time.sun.direction);
        const list = (activeRoom && choices.get(activeRoom)) || [];
        st.fill.length = 0;
        fills.forEach((l, i) => {
            const c = list[i];
            if (!c || !fillEnabled) { l.intensity = 0; return; }
            const facing = sunAlt > 0 ? Math.max(0, c.op.normal.dot(_s)) : 0;
            l.intensity = lum * Math.max(c.view, I.FILL_MIN_VIEW) * c.trans * (1 + I.FILL_SUN_BOOST * facing);
            l.color.copy(hemi.color);
            st.fill.push({ id: c.op.id, intensity: l.intensity, view: c.view });
        });

        // kaca menyala dari luar
        const night = 1 - smoothstep(I.GLOW_FADE[0], I.GLOW_FADE[1], sunAlt);
        const here = currentRoom();
        for (const [n, m] of world.roomGlass || []) {
            const sw = switchOf.get(n);
            const on = sw ? sw.on : false;
            const g = on ? I.GLOW * night * (n === here ? I.GLOW_INSIDE : 1) : 0;
            m.emissiveIntensity = g;
            st.glow[n] = g;
        }
    }

    if (quality) {
        setFillEnabled(quality.preset.windowFill !== false);
        quality.onChange((name, preset) => setFillEnabled(preset.windowFill !== false));
    }
    update();

    return {
        fills, skyViews, choices, warm,
        get analysisMs() { return analysisMs; },
        get state() { return st; },
        get activeRoom() { return activeRoom || null; },
        get fillEnabled() { return fillEnabled; },
        twinOf,
        update,
        settle() { update(); },
        // alat ukur (L6 pengukur terang): paksa kamar aktif tanpa memindah pemain; undefined = kembali ke zona pemain
        forceRoom(n) { forcedRoom = n; update(); },
        beginMeasure, endMeasure,
        get measuring() { return !!measuring; },
    };
}
