import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { curve } from './kelvin.js';
import { getOccluders } from './occluders.js';

// Step 3 (L5): berkas cahaya (light shaft) murah dari geometri. God rays post-processing hanya bekerja bila sumber
// cahaya ada di layar dan mahal, jadi tidak dipakai.
//
// Untuk tiap jendela kamar aktif yang sedang kena sinar langsung (3×3 titik di bidang kaca diuji ke arah matahari,
// geometri penghalang yang sama dengan L4/L6), empat sudut kaca diproyeksikan searah sinar matahari sampai mengenai
// lantai/dinding kamar. Prisma dari bukaan ke petak hasil proyeksi digambar sebagai 4 sisi + 2 irisan dalam
// (bersilang), MeshBasicMaterial aditif tanpa depthWrite, tekstur gradien yang memudar menjauhi jendela dan di tepi.
// Kecerahan per jendela = fraksi titik kaca yang tersinari (warna verteks). Opacity = f(ketinggian matahari): kuat di
// pagi/sore, tipis di siang. Geometri dibangun ulang hanya bila arah matahari bergeser > REBUILD_DEG atau kamar aktif
// berganti. Opsional: ±150 partikel debu melayang pelan di dalam prisma.
const KINDS = ['jendela-selatan', 'jendela-barat', 'jendela-koridor', 'bovenlight'];

function gradientTexture() {
    const W = 64, H = 128;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const img = g.createImageData(W, H);
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let y = 0; y < H; y++) {
        const v = y / (H - 1);                                   // 0 = jendela, 1 = petak cahaya
        const along = Math.pow(1 - v, 0.9) * (0.35 + 0.65 * sm(0, 0.06, v)) * (1 - 0.6 * sm(0.7, 1, v));
        for (let x = 0; x < W; x++) {
            const u = x / (W - 1);
            const edge = sm(0, 0.18, u) * sm(1, 0.82, u);
            const k = Math.round(255 * along * edge);
            const i = (y * W + x) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = k; img.data[i + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
}

function dustSprite() {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.4, 'rgba(255,255,255,0.5)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function mulberry32(seed) {
    return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// sudut kaca di muka dalam kusen (urutan keliling), sedikit masuk ke kamar
function innerCorners(op, inset) {
    const ax = Math.abs(op.normal.x) > 0.5 ? 'x' : 'z';
    const s = Math.sign(op.normal[ax]);
    const gb = op.glass.length ? op.glassBox : op.frameBox;
    const inner = (s > 0 ? op.frameBox.min[ax] : op.frameBox.max[ax]) - s * inset;
    const c = gb.getCenter(new THREE.Vector3()); c[ax] = inner;
    const hu = op.halfU, hv = op.halfV;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(op.u, a * hu).addScaledVector(op.v, b * hv));
}

export function createLightShafts({ scene, world, zones, sky, time, sun, quality, getMode }) {
    const S = CONFIG.LIGHTING.SHAFTS;
    const occ = getOccluders(world);
    const byRoom = new Map();
    for (const op of world.openings || []) {
        if (!KINDS.includes(op.kind)) continue;
        if (!byRoom.has(op.room)) byRoom.set(op.room, []);
        byRoom.get(op.room).push(op);
    }

    // ---------------------------------------------------------------- mesh berkas (satu mesh untuk semua jendela)
    const maxQuads = 6 * 8;                     // 6 bidang per jendela × maks 8 jendela
    const pos = new Float32Array(maxQuads * 4 * 3), uv = new Float32Array(maxQuads * 4 * 2), col = new Float32Array(maxQuads * 4 * 3);
    const idx = new Uint16Array(maxQuads * 6);
    for (let q = 0; q < maxQuads; q++) idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
        map: gradientTexture(), color: 0xffffff, vertexColors: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    mat.name = 'berkas_cahaya';
    mat.forceSinglePass = true;                 // aditif tidak bergantung urutan: DoubleSide cukup satu lintasan
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'berkas_cahaya';
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.raycast = () => {};
    mesh.renderOrder = 10;
    mesh.visible = false;
    scene.add(mesh);

    // ---------------------------------------------------------------- debu
    const nDust = S.DUST;
    const dustPos = new Float32Array(nDust * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3).setUsage(THREE.DynamicDrawUsage));
    const dustMat = new THREE.PointsMaterial({
        map: dustSprite(), size: S.DUST_SIZE, sizeAttenuation: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    dustMat.name = 'debu_berkas';
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.name = 'debu_berkas';
    dust.frustumCulled = false;
    dust.raycast = () => {};
    dust.renderOrder = 11;
    dust.visible = false;
    scene.add(dust);
    const rnd = mulberry32(1234);
    const dustP = Array.from({ length: nDust }, () => ({ shaft: 0, a: rnd(), b: rnd(), w: rnd(), va: 0, vb: 0, vw: 0 }));

    // ---------------------------------------------------------------- status
    let enabled = true, allowed = true;
    let lastDir = null, lastRoom, built = [];
    const st = { room: null, shafts: [], rebuilds: 0, lastBuildMs: 0, opacity: 0 };
    const sunDir = new THREE.Vector3(), light = new THREE.Vector3(), tmp = new THREE.Vector3();

    function currentRoom() {
        const mode = getMode ? getMode() : 'play';
        if (mode !== 'play') return null;
        const h = zones.here;
        return h && h.kind === 'kamar' ? h.number : null;
    }

    function litFraction(op) {
        let lit = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
            tmp.copy(op.center).addScaledVector(op.u, op.halfU * a * 2 / 3).addScaledVector(op.v, op.halfV * b * 2 / 3);
            // titik di muka luar kusen (kaca tidak menghalangi), sinar ke arah matahari
            const ax = Math.abs(op.normal.x) > 0.5 ? 'x' : 'z';
            const s = Math.sign(op.normal[ax]);
            tmp[ax] = (s > 0 ? op.frameBox.max[ax] : op.frameBox.min[ax]) + s * 0.01;
            if (!occ.occluded(tmp, sunDir, 300, 1e-3)) lit++;
        }
        return lit / 9;
    }

    function build(room) {
        const t0 = performance.now();
        built = [];
        let q = 0;
        const putQuad = (p0, p1, p2, p3, u0, u1, k) => {
            if (q >= maxQuads) return;
            const P = [p0, p1, p2, p3], U = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
            for (let i = 0; i < 4; i++) {
                pos.set([P[i].x, P[i].y, P[i].z], (q * 4 + i) * 3);
                uv.set(U[i], (q * 4 + i) * 2);
                col.set([k, k, k], (q * 4 + i) * 3);
            }
            q++;
        };
        if (room && sky.state.isSun && sky.state.sunAlt > 0) {
            for (const op of byRoom.get(room) || []) {
                if (op.normal.dot(sunDir) <= 0.02) continue;          // matahari di belakang jendela
                const f = litFraction(op);
                if (f <= 0) continue;
                const W = innerCorners(op, 0.02);
                const P = W.map((w) => {
                    const r = occ.intersect(w.x, w.y, w.z, light.x, light.y, light.z, 0.01, S.MAX_LEN, false);
                    return w.clone().addScaledVector(light, r.t === Infinity ? S.MAX_LEN : r.t);
                });
                const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
                // 4 sisi prisma
                for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; putQuad(W[i], W[j], P[j], P[i], 0, 1, f); }
                // 2 irisan dalam bersilang (volume tampak dari segala arah)
                putQuad(mid(W[0], W[3]), mid(W[1], W[2]), mid(P[1], P[2]), mid(P[0], P[3]), 0, 1, f);
                putQuad(mid(W[0], W[1]), mid(W[3], W[2]), mid(P[3], P[2]), mid(P[0], P[1]), 0, 1, f);
                built.push({ id: op.id, lit: f, W, P, len: W.reduce((s2, w, i) => s2 + w.distanceTo(P[i]), 0) / 4 });
            }
        }
        geo.setDrawRange(0, q * 6);
        geo.attributes.position.needsUpdate = true;
        geo.attributes.uv.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
        geo.computeBoundingSphere();
        // debu dibagi ke berkas sebanding volume kira-kira (luas bukaan × panjang)
        if (built.length) {
            const wts = built.map((b) => b.W[0].distanceTo(b.W[1]) * b.W[1].distanceTo(b.W[2]) * b.len * b.lit);
            const tot = wts.reduce((a, b) => a + b, 0) || 1;
            let acc = 0, k = 0;
            const cum = wts.map((x) => (acc += x / tot));
            for (const d of dustP) { const r = (k++ + 0.5) / nDust; d.shaft = Math.max(0, cum.findIndex((c) => r <= c)); }
        }
        st.shafts = built.map((b) => ({ id: b.id, lit: +b.lit.toFixed(2), len: +b.len.toFixed(2) }));
        st.rebuilds++;
        st.lastBuildMs = performance.now() - t0;
    }

    const bil = (Q, a, b, out) => {
        // bilinear di segiempat Q[0..3] (urutan keliling): a sepanjang 0→1, b sepanjang 0→3
        out.set(0, 0, 0)
            .addScaledVector(Q[0], (1 - a) * (1 - b)).addScaledVector(Q[1], a * (1 - b))
            .addScaledVector(Q[2], a * b).addScaledVector(Q[3], (1 - a) * b);
        return out;
    };
    const _w = new THREE.Vector3(), _p = new THREE.Vector3();
    function animateDust(dt) {
        const sp = S.DUST_SPEED;
        for (let i = 0; i < nDust; i++) {
            const d = dustP[i], b = built[d.shaft];
            if (!b) { dustPos.set([0, -1000, 0], i * 3); continue; }
            // gerak pelan acak (Brown teredam), dibungkus di dalam prisma
            d.va += (rnd() - 0.5) * sp * dt; d.vb += (rnd() - 0.5) * sp * dt; d.vw += (rnd() - 0.5) * sp * dt * 0.5;
            d.va *= 0.98; d.vb *= 0.98; d.vw *= 0.98;
            d.a = (d.a + d.va * dt + 1) % 1; d.b = (d.b + d.vb * dt + 1) % 1; d.w = (d.w + d.vw * dt + 1) % 1;
            const a = 0.1 + 0.8 * d.a, bb = 0.1 + 0.8 * d.b, w = 0.04 + 0.9 * d.w;
            bil(b.W, a, bb, _w); bil(b.P, a, bb, _p);
            _w.lerp(_p, w);
            dustPos.set([_w.x, _w.y, _w.z], i * 3);
        }
        dustGeo.attributes.position.needsUpdate = true;
    }

    function update(dt = 0) {
        const on = enabled && allowed;
        const room = on ? currentRoom() : null;
        sunDir.copy(time.sun.direction).normalize();
        light.copy(sunDir).negate();
        const turned = !lastDir || lastDir.angleTo(sunDir) * 180 / Math.PI > S.REBUILD_DEG;
        if (room !== lastRoom || (room && turned)) {
            lastRoom = room;
            lastDir = sunDir.clone();
            build(room);
        }
        st.room = room;
        const op = room && built.length ? curve(S.OPACITY, sky.state.sunAlt) * Math.min(1, sky.state.intensity / S.FULL_INTENSITY) : 0;
        st.opacity = op;
        mat.opacity = op;
        mat.color.copy(sun.color);
        mesh.visible = op > 0.002;
        dustMat.opacity = op * S.DUST_OPACITY;
        dustMat.color.copy(sun.color);
        dust.visible = S.DUST > 0 && mesh.visible;
        if (dust.visible) animateDust(Math.min(dt, 0.1));
    }

    function applyPreset(preset) { allowed = preset.shafts !== false; lastRoom = undefined; }
    if (quality) { applyPreset(quality.preset); quality.onChange((name, preset) => applyPreset(preset)); }

    return {
        mesh, dust, material: mat,
        get state() { return st; },
        get enabled() { return enabled && allowed; },
        // Pengaturan (L7): berkas cahaya on/off (preset Rendah selalu mati)
        setEnabled(v) { enabled = !!v; lastRoom = undefined; },
        // alat uji: sudut prisma yang sedang dibangun (salinan)
        debugBuilt() { return built.map((b) => ({ id: b.id, lit: b.lit, W: b.W.map((v) => v.clone()), P: b.P.map((v) => v.clone()) })); },
        update,
        settle() { lastRoom = undefined; update(0); },
    };
}
