// Planner tata letak kamar (Fase D) — murni 2D, tanpa Three.js (bisa diuji di Node: tools/planner_bench.mjs).
//
// Pendekatan: PCG berbasis pencarian. Simulated annealing dengan penerimaan Metropolis–Hastings atas pose perabot,
// mengikuti Yu dkk. 2011 "Make it Home" (doi 10.1145/2010324.1964981), dengan suku biaya ala Merrell dkk. 2011
// "Interactive Furniture Layout Using Interior Design Guidelines" (clearance, sirkulasi/aksesibilitas, relasi
// berpasangan, keseimbangan visual).
//
// Konvensi: semua aset sudah dinormalisasi (origin = tengah-belakang-bawah, depan = +Z lokal, lihat assetCatalog.js).
// rot ∈ {0, 90, 180, 270}° (rotasi sumbu Y): lokal (x, z) → dunia (x·cosθ + z·sinθ, −x·sinθ + z·cosθ).
// Dinding: N (z = minZ, depan aset rot 0), E (x = maxX, rot 270), S (z = maxZ, rot 180), W (x = minX, rot 90).
//
// State per perabot:
//   tempel dinding → (wall, t sepanjang dinding, mode 'back' | 'sideL' | 'sideR'); pose (x, z, rot) diturunkan
//   bebas (kursi)   → (cx, cz, rot)
// Biaya = Σ bobot·suku (CONFIG.LAYOUT.WEIGHTS), tiap suku dicatat:
//   hard       tumpang tindih footprint (dengan rentang tinggi yang beririsan), keluar batas, zona terlarang
//   clearance  sisi ranjang 0,6 · depan lemari 0,7 · depan meja 0,7 (fraksi pita yang terhalang)
//   wall       mode tempel yang kurang disukai (ranjang dari samping), jarak AC dari unit luar
//   relation   nakas di samping kepala ranjang · kursi menghadap meja ≤ 0,4 m · panel di belakang ranjang twin ·
//              ranjang twin sejajar
//   access     fraksi titik akses yang tak terjangkau dari pintu (BFS grid 10 cm, rintangan dimekarkan 0,3 m)
//   balance    jarak titik berat footprint dari pusat kamar (dinormalkan)
// Suku access (BFS) mahal, jadi dievaluasi tertunda ("delayed acceptance"): usulan yang sudah pasti ditolak oleh
// suku murah tidak perlu BFS. Keputusannya identik dengan Metropolis penuh.
import { CONFIG } from '../config.js';

const LC = CONFIG.LAYOUT;
const W = LC.WEIGHTS;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function gauss(rng) {
    let u = 0;
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
function weightedPick(rng, weights) {
    const keys = Object.keys(weights);
    let tot = 0;
    for (const k of keys) tot += weights[k];
    let r = rng() * tot;
    for (const k of keys) { r -= weights[k]; if (r <= 0) return k; }
    return keys[keys.length - 1];
}

// ------------------------------------------------------------------ aturan per aset
const WARDROBE = { cat: 'wardrobe', wall: true, modes: ['back'], clear: 'front', swap: 'floor' };
export const RULES = {
    bed_single: { cat: 'bed', wall: true, modes: ['back', 'sideL', 'sideR'], clear: 'bed1', swap: 'floor' },
    bed_double: { cat: 'bed', wall: true, modes: ['back'], clear: 'bed2', swap: 'floor' },
    nightstand: { cat: 'nightstand', wall: true, modes: ['back'], swap: 'floor' },
    headboard_panel: { cat: 'headboard', wall: true, modes: ['back'], swap: null },
    wardrobe_2door: WARDROBE,
    wardrobe_tall: WARDROBE,
    wardrobe_sliding: WARDROBE,
    desk: { cat: 'desk', wall: true, modes: ['back'], clear: 'front', swap: 'floor' },
    chair: { cat: 'chair', wall: false, modes: [] },
    wall_shelf: { cat: 'shelf', wall: true, modes: ['back'], swap: 'shelf' },
    shelf_floating: { cat: 'shelf', wall: true, modes: ['back'], swap: 'shelf' },
    ac_split: { cat: 'ac', wall: true, modes: ['back'], acOnly: true, swap: null },
};
// Pasangan yang boleh beririsan: panel di belakang ranjang/nakas (mereka digeser ke depan panel), kursi di bawah meja.
const EXEMPT = new Set(['headboard|bed', 'headboard|nightstand', 'chair|desk']);
const isExempt = (a, b) => EXEMPT.has(a.cat + '|' + b.cat) || EXEMPT.has(b.cat + '|' + a.cat);

export function makeWalls(b) {
    const lx = b.maxX - b.minX, lz = b.maxZ - b.minZ;
    return [
        { id: 'N', rot: 0, nx: 0, nz: 1, ax: 1, az: 0, ox: b.minX, oz: b.minZ, len: lx },
        { id: 'E', rot: 270, nx: -1, nz: 0, ax: 0, az: 1, ox: b.maxX, oz: b.minZ, len: lz },
        { id: 'S', rot: 180, nx: 0, nz: -1, ax: 1, az: 0, ox: b.minX, oz: b.maxZ, len: lx },
        { id: 'W', rot: 90, nx: 1, nz: 0, ax: 0, az: 1, ox: b.minX, oz: b.minZ, len: lz },
    ];
}
const WALL_INDEX = { N: 0, E: 1, S: 2, W: 3 };
const PRESET_WALL_SNAP = 0.25;   // preset: punggung ≤ 25 cm dari dinding = item dinding

function rot2(theta, x, z, out) {
    switch (theta) {
        case 0: out[0] = x; out[1] = z; break;
        case 90: out[0] = z; out[1] = -x; break;
        case 180: out[0] = -x; out[1] = -z; break;
        default: out[0] = -z; out[1] = x; // 270
    }
    return out;
}

// ------------------------------------------------------------------ isi kamar (grammar berbobot)
export function generateContent(rng, catalog, features) {
    const type = weightedPick(rng, LC.ROOM_TYPES);
    const g = LC.GRAMMAR[type];
    const names = [...g.required];
    for (const [name, p] of g.optional) if (rng() < p) names.push(name);
    const out = [];
    for (const n of names) {
        const asset = n === 'wardrobe' ? weightedPick(rng, LC.WARDROBES) : n;
        if (asset === 'ac_split' && features.acWall == null) continue;
        if (!catalog[asset] || !RULES[asset]) continue;
        out.push(asset);
    }
    return { type, assets: out };
}

function makeItem(id, asset, dims) {
    const rule = RULES[asset];
    const mounted = dims.mountY !== undefined && dims.mountY > 0.01;
    const y0 = mounted ? dims.mountY : 0;
    const y1 = y0 + dims.h;
    return {
        id, asset, cat: rule.cat, rule, w: dims.w, d: dims.d, h: dims.h, y0, y1, mounted,
        tall: y0 < 0.5 && y1 > LC.WINDOW_BLOCK_H,          // berdiri di lantai & lebih tinggi dari 1,2 m
        floorish: y0 < LC.CLEAR_BLOCK_MAX_Y,               // menghalangi pita clearance
        blocksWalk: y0 < CONFIG.PLAYER.HEIGHT,             // rintangan BFS
        wall: -1, t: 0, mode: 'back', off: 0,
        x: 0, z: 0, rot: 0, cx: 0, cz: 0, hx: 0, hz: 0,
    };
}

// ------------------------------------------------------------------ penempatan
const _v = [0, 0];
function alongHalf(it) { return it.mode === 'back' ? it.w / 2 : it.d / 2; }
function placeItem(it, walls) {
    if (it.wall >= 0) {
        const wl = walls[it.wall];
        const side = it.mode !== 'back';
        const ah = side ? it.d / 2 : it.w / 2;
        const nh = side ? it.w / 2 : it.d / 2;
        const tMin = ah, tMax = wl.len - ah;
        it.t = tMax < tMin ? wl.len / 2 : Math.min(tMax, Math.max(tMin, it.t));
        const px = wl.ox + wl.ax * it.t, pz = wl.oz + wl.az * it.t;
        it.cx = px + wl.nx * (it.off + nh);
        it.cz = pz + wl.nz * (it.off + nh);
        it.rot = side ? (wl.rot + (it.mode === 'sideL' ? 90 : 270)) % 360 : wl.rot;
        if (wl.ax !== 0) { it.hx = ah; it.hz = nh; } else { it.hx = nh; it.hz = ah; }
    } else {
        const sw = it.rot === 90 || it.rot === 270;
        it.hx = sw ? it.d / 2 : it.w / 2;
        it.hz = sw ? it.w / 2 : it.d / 2;
    }
    rot2(it.rot, 0, it.d / 2, _v);           // origin (tengah-belakang) = pusat − R·(0, d/2)
    it.x = it.cx - _v[0];
    it.z = it.cz - _v[1];
}

// Panel kepala ditempatkan dulu; ranjang/nakas di dinding yang sama & beririsan sepanjang dinding digeser
// ke depan setebal panel.
function placeAll(st) {
    const hb = st.headboard;
    if (hb) { hb.off = 0; placeItem(hb, st.walls); }
    for (const it of st.items) {
        if (it === hb) continue;
        it.off = 0;
        if (hb && (it.cat === 'bed' || it.cat === 'nightstand') && it.wall === hb.wall && it.mode === 'back') {
            const ah = it.w / 2, bh = hb.w / 2;
            if (it.t + ah > hb.t - bh && it.t - ah < hb.t + bh) it.off = hb.d;
        }
        placeItem(it, st.walls);
    }
}

// ------------------------------------------------------------------ geometri biaya
function rectOverlap(a0x, a1x, a0z, a1z, b0x, b1x, b0z, b1z) {
    const ox = Math.min(a1x, b1x) - Math.max(a0x, b0x);
    if (ox <= 0) return 0;
    const oz = Math.min(a1z, b1z) - Math.max(a0z, b0z);
    if (oz <= 0) return 0;
    return ox * oz;
}
function itemRectOverlap(it, x0, x1, z0, z1) {
    return rectOverlap(it.cx - it.hx, it.cx + it.hx, it.cz - it.hz, it.cz + it.hz, x0, x1, z0, z1);
}
const vOverlap = (a0, a1, b0, b1) => Math.min(a1, b1) > Math.max(a0, b0);

// Pita lokal (x0, x1, z0, z1) di ruang aset → AABB dunia (rot kelipatan 90° → tetap AABB).
const _r = [0, 0, 0, 0];
const _p = [0, 0], _q = [0, 0];
function localRect(it, lx0, lx1, lz0, lz1, out = _r) {
    rot2(it.rot, lx0, lz0, _p); rot2(it.rot, lx1, lz1, _q);
    out[0] = it.x + Math.min(_p[0], _q[0]); out[1] = it.x + Math.max(_p[0], _q[0]);
    out[2] = it.z + Math.min(_p[1], _q[1]); out[3] = it.z + Math.max(_p[1], _q[1]);
    return out;
}
function localPoint(it, lx, lz, out) {
    rot2(it.rot, lx, lz, out);
    out[0] += it.x; out[1] += it.z;
    return out;
}

// Pita clearance per perabot (dalam ruang lokal aset), dipakai biaya & overlay.
function clearanceStrips(it) {
    const C = LC.CLEARANCE;
    switch (it.rule.clear) {
        case 'bed1':
        case 'bed2':
            return [[-it.w / 2 - C.bed, -it.w / 2, 0, it.d], [it.w / 2, it.w / 2 + C.bed, 0, it.d]];
        case 'front': {
            const c = it.cat === 'desk' ? C.desk : C.wardrobe;
            return [[-it.w / 2, it.w / 2, it.d, it.d + c]];
        }
        default: return null;
    }
}

function blockedFraction(st, it, x0, x1, z0, z1) {
    const b = st.bounds;
    const area = (x1 - x0) * (z1 - z0);
    if (area <= 0) return 0;
    let blocked = area - rectOverlap(x0, x1, z0, z1, b.minX, b.maxX, b.minZ, b.maxZ);
    for (const o of st.items) {
        if (o === it || !o.floorish) continue;
        if (it.cat === 'desk' && o.cat === 'chair') continue;      // kursi memang di depan meja
        if (it.cat === 'bed' && o.cat === 'nightstand') continue;  // nakas memang di samping kepala ranjang
        blocked += itemRectOverlap(o, x0, x1, z0, z1);
    }
    return Math.min(1, blocked / area);
}

// ------------------------------------------------------------------ fungsi biaya (suku murah)
function evaluateCheap(st, terms) {
    const items = st.items, n = items.length, b = st.bounds;
    // hard
    let hard = 0;
    const P = LC.HARD_PENALTY;
    for (let i = 0; i < n; i++) {
        const a = items[i];
        const area = 4 * a.hx * a.hz;
        const inside = itemRectOverlap(a, b.minX, b.maxX, b.minZ, b.maxZ);
        if (area - inside > 1e-9) hard += area - inside + P;
        for (let j = i + 1; j < n; j++) {
            const c = items[j];
            if (st.exempt[i * n + j] || !vOverlap(a.y0, a.y1, c.y0, c.y1)) continue;
            const o = itemRectOverlap(a, c.cx - c.hx, c.cx + c.hx, c.cz - c.hz, c.cz + c.hz);
            if (o > 1e-9) hard += o + P;
        }
        for (const zn of st.zones) {
            if (zn.tallOnly && !a.tall) continue;
            if (!vOverlap(a.y0, a.y1, zn.y0, zn.y1)) continue;
            const o = itemRectOverlap(a, zn.minX, zn.maxX, zn.minZ, zn.maxZ);
            if (o > 1e-9) hard += o + P;
        }
    }
    // clearance
    let clearance = 0;
    for (const it of items) {
        const strips = clearanceStrips(it);
        if (!strips) continue;
        if (strips.length === 2) {
            const r0 = localRect(it, ...strips[0], [0, 0, 0, 0]);
            const f0 = blockedFraction(st, it, r0[0], r0[1], r0[2], r0[3]);
            const r1 = localRect(it, ...strips[1], [0, 0, 0, 0]);
            const f1 = blockedFraction(st, it, r1[0], r1[1], r1[2], r1[3]);
            clearance += it.rule.clear === 'bed2' ? (f0 + f1) / 2 : Math.min(f0, f1);
        } else {
            const r0 = localRect(it, ...strips[0], [0, 0, 0, 0]);
            clearance += blockedFraction(st, it, r0[0], r0[1], r0[2], r0[3]);
        }
    }
    // wall
    let wall = 0;
    for (const it of items) {
        if (it.wall >= 0 && it.mode !== 'back') wall += LC.SIDE_MODE_COST;
        if (it.cat === 'ac' && st.acRef != null && it.wall >= 0) wall += Math.abs(it.t - st.acRef) / st.walls[it.wall].len;
    }
    // relation
    let relation = 0;
    const beds = st.beds, desk = st.desk;
    const ideal = [0, 0], cen = [0, 0];
    for (const ns of st.nightstands) {
        let best = 3;
        for (const bd of beds) {
            const f = rot2(bd.rot, 0, 1, [0, 0]);
            if (bd.mode === 'back') {
                for (const s of [-1, 1]) {
                    localPoint(bd, s * (bd.w / 2 + ns.w / 2 + 0.03), ns.d / 2 + ns.off - bd.off, ideal);
                    const dd = Math.hypot(ns.cx - ideal[0], ns.cz - ideal[1]);
                    if (dd < best) best = dd;
                }
            } else if (bd.wall >= 0) {
                const wl = st.walls[bd.wall];
                ideal[0] = bd.x - f[0] * (ns.w / 2 + 0.03) + wl.nx * (ns.d / 2 - bd.w / 2);
                ideal[1] = bd.z - f[1] * (ns.w / 2 + 0.03) + wl.nz * (ns.d / 2 - bd.w / 2);
                const dd = Math.hypot(ns.cx - ideal[0], ns.cz - ideal[1]);
                if (dd < best) best = dd;
            }
        }
        relation += Math.min(3, best);
    }
    if (st.chair && desk) {
        const ch = st.chair;
        localPoint(desk, 0, desk.d + ch.d / 2 - LC.CHAIR_TUCK, ideal);
        const dd = Math.hypot(ch.cx - ideal[0], ch.cz - ideal[1]);
        const q = (((ch.rot - (desk.rot + 180)) % 360) + 360) % 360 / 90;
        relation += Math.min(3, Math.max(0, dd - LC.CHAIR_DESK_MAX)) + (q === 0 ? 0 : q === 2 ? 1 : 0.5);
    }
    if (st.headboard && beds.length) {
        const hb = st.headboard;
        let mx = 0, mz = 0, onWall = 0;
        for (const bd of beds) { mx += bd.x; mz += bd.z; if (bd.wall === hb.wall && bd.mode === 'back') onWall++; }
        mx /= beds.length; mz /= beds.length;
        // pusat panel ideal: di dinding panel, sejajar titik tengah kepala ranjang (panel lepas: titik tengah itu sendiri)
        const wl = hb.wall >= 0 ? st.walls[hb.wall] : null;
        cen[0] = !wl || wl.ax ? mx : hb.cx; cen[1] = !wl || wl.az ? mz : hb.cz;
        relation += Math.min(3, Math.hypot(hb.cx - cen[0], hb.cz - cen[1])) + (beds.length - onWall);
    }
    if (beds.length === 2) {
        const [b1, b2] = beds;
        let c = (b1.rot === b2.rot ? 0 : 1) + (b1.wall === b2.wall ? 0 : 1);
        if (b1.wall === b2.wall && b1.mode === 'back' && b2.mode === 'back') {
            const gapIdeal = st.nightstands.length ? st.nightstands[0].w + 0.06 : 0.6;
            const gap = Math.abs(b1.t - b2.t) - (b1.w / 2 + b2.w / 2);
            c += Math.min(2, Math.abs(gap - gapIdeal));
        }
        relation += c;
    }
    // balance
    let ax = 0, az = 0, at = 0;
    for (const it of items) {
        if (!it.floorish) continue;
        const a = 4 * it.hx * it.hz;
        ax += it.cx * a; az += it.cz * a; at += a;
    }
    let balance = 0;
    if (at > 0) {
        const mx = (b.minX + b.maxX) / 2, mz = (b.minZ + b.maxZ) / 2;
        balance = Math.hypot(ax / at - mx, az / at - mz) / (0.5 * Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ));
    }
    terms.hard = hard; terms.clearance = clearance; terms.wall = wall; terms.relation = relation; terms.balance = balance;
    return W.hard * hard + W.clearance * clearance + W.wall * wall + W.relation * relation + W.balance * balance;
}

// ------------------------------------------------------------------ aksesibilitas (BFS grid)
function makeGrid(st) {
    const b = st.bounds, G = LC.GRID, I = LC.INFLATE;
    const nx = Math.max(3, Math.round((b.maxX - b.minX) / G));
    const nz = Math.max(3, Math.round((b.maxZ - b.minZ) / G));
    const stat = new Uint8Array(nx * nz);
    for (let k = 0; k < nz; k++) {
        const z = b.minZ + (k + 0.5) * G;
        for (let i = 0; i < nx; i++) {
            const x = b.minX + (i + 0.5) * G;
            const border = i === 0 || k === 0 || i === nx - 1 || k === nz - 1;   // cincin tepi selalu tertutup:
            if (border || x < b.minX + I || x > b.maxX - I || z < b.minZ + I || z > b.maxZ - I) stat[k * nx + i] = 1; // BFS tanpa cek batas
        }
    }
    return { nx, nz, G, minX: b.minX, minZ: b.minZ, stat, cells: new Uint8Array(nx * nz), queue: new Int32Array(nx * nz) };
}
function cellOf(g, x, z) {
    const i = Math.floor((x - g.minX) / g.G), k = Math.floor((z - g.minZ) / g.G);
    if (i < 0 || k < 0 || i >= g.nx || k >= g.nz) return -1;
    return k * g.nx + i;
}
function markRect(g, x0, x1, z0, z1) {
    const i0 = Math.max(0, Math.ceil((x0 - g.minX) / g.G - 0.5)), i1 = Math.min(g.nx - 1, Math.floor((x1 - g.minX) / g.G - 0.5));
    const k0 = Math.max(0, Math.ceil((z0 - g.minZ) / g.G - 0.5)), k1 = Math.min(g.nz - 1, Math.floor((z1 - g.minZ) / g.G - 0.5));
    if (i1 < i0) return;
    for (let k = k0; k <= k1; k++) g.cells.fill(1, k * g.nx + i0, k * g.nx + i1 + 1);
}

// Target akses: titik tetap (pintu KM, pintu keluar) + titik per perabot (offset lokal dihitung sekali di
// buildState). Target terjangkau bila salah satu titiknya terjangkau.
function buildTargets(st) {
    const A = LC.ACCESS_OFFSET;
    const defs = [];
    for (const t of st.fixedTargets) defs.push({ label: t.label, item: null, pts: t.pts.map((p) => [p[0], p[1]]) });
    for (const it of st.items) {
        if (it.cat === 'bed') {
            const l = [-it.w / 2 - A, it.d / 2], r = [it.w / 2 + A, it.d / 2];
            if (it.rule.clear === 'bed2') defs.push({ label: 'sisi kiri ranjang', item: it, pts: [l] }, { label: 'sisi kanan ranjang', item: it, pts: [r] });
            else defs.push({ label: 'sisi ranjang', item: it, pts: [l, r] });
        } else if (it.cat === 'wardrobe') defs.push({ label: 'depan lemari', item: it, pts: [[0, it.d + A]] });
        else if (it.cat === 'desk') defs.push({ label: 'depan meja', item: it, pts: [[0, it.d + 0.5 + A]] });
    }
    let n = 0;
    for (const d of defs) n += d.pts.length;
    st.targets = defs;
    st.tCells = new Int32Array(n);
    st.tOwner = new Int32Array(n);
    st.tReached = new Uint8Array(defs.length);
}
const _tp = [0, 0];
function targetCells(st) {
    const g = st.grid;
    let j = 0;
    st.targets.forEach((d, k) => {
        for (const p of d.pts) {
            if (d.item) localPoint(d.item, p[0], p[1], _tp); else { _tp[0] = p[0]; _tp[1] = p[1]; }
            st.tCells[j] = cellOf(g, _tp[0], _tp[1]);
            st.tOwner[j++] = k;
        }
    });
}

// cells: 0 bebas, 1 rintangan, 2 terjangkau.
function accessibility(st, keepMaps = false) {
    const g = st.grid, I = LC.INFLATE, a = g.cells, q = g.queue, nx = g.nx;
    a.set(g.stat);
    for (const it of st.items) {
        if (!it.blocksWalk) continue;
        markRect(g, it.cx - it.hx - I, it.cx + it.hx + I, it.cz - it.hz - I, it.cz + it.hz + I);
    }
    const blockedCopy = keepMaps ? a.slice() : null;
    targetCells(st);
    const nT = st.targets.length, tc = st.tCells, to = st.tOwner, tr = st.tReached;
    tr.fill(0);
    const start = cellOf(g, st.entry[0], st.entry[1]);
    let head = 0, tail = 0, left = nT;
    if (start >= 0 && a[start] === 0) { a[start] = 2; q[tail++] = start; }
    while (head < tail) {
        const c = q[head++];
        let m = c - 1; if (a[m] === 0) { a[m] = 2; q[tail++] = m; }
        m = c + 1; if (a[m] === 0) { a[m] = 2; q[tail++] = m; }
        m = c - nx; if (a[m] === 0) { a[m] = 2; q[tail++] = m; }
        m = c + nx; if (a[m] === 0) { a[m] = 2; q[tail++] = m; }
        if (!keepMaps && (head & 63) === 0) {
            for (let j = 0; j < tc.length; j++) {
                const k = to[j];
                if (!tr[k] && tc[j] >= 0 && a[tc[j]] === 2) { tr[k] = 1; left--; }
            }
            if (left === 0) break;
        }
    }
    let unreached = 0;
    tr.fill(0);
    for (let j = 0; j < tc.length; j++) if (tc[j] >= 0 && a[tc[j]] === 2) tr[to[j]] = 1;
    for (let k = 0; k < nT; k++) if (!tr[k]) unreached++;
    const cost = nT ? unreached / nT : 0;
    if (!keepMaps) return cost;
    const targets = st.targets.map((d, k) => ({
        label: d.label, reached: !!tr[k],
        pts: d.pts.map((p) => (d.item ? localPoint(d.item, p[0], p[1], [0, 0]) : [p[0], p[1]])),
    }));
    const reach = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) reach[i] = a[i] === 2 ? 1 : 0;
    return { cost, targets, cells: blockedCopy, reach };
}

// ------------------------------------------------------------------ state
function buildState(features, catalog, assets) {
    const bounds = features.bounds;
    const st = {
        bounds, walls: makeWalls(bounds), zones: features.zones || [],
        entry: features.entry, acWall: features.acWall != null ? WALL_INDEX[features.acWall] : null,
        acRef: features.acRef != null ? features.acRef : null,
        fixedTargets: features.accessFixed || [],
        items: [], beds: [], nightstands: [], desk: null, chair: null, headboard: null,
    };
    assets.forEach((a, i) => {
        const it = makeItem(i, a, catalog[a]);
        st.items.push(it);
        if (it.cat === 'bed') st.beds.push(it);
        else if (it.cat === 'nightstand') st.nightstands.push(it);
        else if (it.cat === 'desk') st.desk = it;
        else if (it.cat === 'chair') st.chair = it;
        else if (it.cat === 'headboard') st.headboard = it;
    });
    const n = st.items.length;
    st.exempt = new Uint8Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) st.exempt[i * n + j] = isExempt(st.items[i], st.items[j]) ? 1 : 0;
    st.grid = makeGrid(st);
    buildTargets(st);
    return st;
}

function allowedWalls(st, it) {
    if (it.rule.acOnly) return st.acWall != null ? [st.acWall] : [];
    return [0, 1, 2, 3];
}

function randomizeItem(st, it, rng) {
    const b = st.bounds;
    if (it.rule.wall) {
        const ws = allowedWalls(st, it);
        it.wall = ws[Math.floor(rng() * ws.length)];
        it.mode = it.rule.modes[Math.floor(rng() * it.rule.modes.length)];
        it.t = rng() * st.walls[it.wall].len;
    } else {
        it.wall = -1;
        it.rot = [0, 90, 180, 270][Math.floor(rng() * 4)];
        it.cx = b.minX + rng() * (b.maxX - b.minX);
        it.cz = b.minZ + rng() * (b.maxZ - b.minZ);
    }
}

// Gerakan kelompok (hierarki relasi seperti Yu 2011): ranjang kembar + nakas di antaranya + panel kepala
// dipindah bersama ke dinding/posisi acak. Tanpa ini SA sering terjebak dengan dua ranjang di dinding berbeda.
function placeTwinGroup(st, rng, save) {
    const [a, b] = st.beds;
    const ns = st.nightstands[0], hb = st.headboard;
    const gap = ns ? ns.w + 0.06 : 0.6;
    const ws = allowedWalls(st, a);
    const wi = ws[Math.floor(rng() * ws.length)];
    const len = st.walls[wi].len;
    const span = a.w + b.w + gap;
    const t = span / 2 + rng() * Math.max(0, len - span);
    for (const x of [a, b, ns, hb]) if (x && save) save(x);
    const flip = rng() < 0.5;
    a.wall = b.wall = wi; a.mode = b.mode = 'back';
    a.t = t + (flip ? 1 : -1) * (gap / 2 + a.w / 2);
    b.t = t - (flip ? 1 : -1) * (gap / 2 + b.w / 2);
    if (ns) { ns.wall = wi; ns.mode = 'back'; ns.t = t; }
    if (hb) { hb.wall = wi; hb.mode = 'back'; hb.t = t; }
}

function poseOf(it) { return [it.wall, it.t, it.mode, it.cx, it.cz, it.rot]; }
function setPose(it, p) { it.wall = p[0]; it.t = p[1]; it.mode = p[2]; it.cx = p[3]; it.cz = p[4]; it.rot = p[5]; }
function snapshot(st) { return st.items.map(poseOf); }
function restore(st, snap) {
    st.items.forEach((it, i) => setPose(it, snap[i]));
    placeAll(st);
}

// Gerakan SA. Mengembalikan true bila gerakan menyentuh perabot yang menghalangi jalan (perlu BFS ulang).
function propose(st, rng, saved) {
    const items = st.items;
    const it = items[Math.floor(rng() * items.length)];
    const M = LC.MOVES;
    let r = rng() * (M.shift + M.snap + M.rotate + M.swap);
    const save = (x) => saved.push(x, poseOf(x));
    if ((r -= M.shift) < 0) {
        save(it);
        if (it.wall >= 0) it.t += gauss(rng) * LC.SHIFT_SIGMA;
        else { it.cx += gauss(rng) * LC.SHIFT_SIGMA; it.cz += gauss(rng) * LC.SHIFT_SIGMA; }
        return it.blocksWalk;
    }
    if ((r -= M.snap) < 0) {
        save(it);
        if (it.wall >= 0) {
            // nakas: separuh waktu langsung ke samping kepala ranjang; panel: ke belakang ranjang
            if (it.cat === 'nightstand' && st.beds.length && rng() < 0.5) {
                const bd = st.beds[Math.floor(rng() * st.beds.length)];
                it.wall = bd.wall; it.mode = 'back';
                it.t = bd.t + (rng() < 0.5 ? -1 : 1) * (alongHalf(bd) + it.w / 2 + 0.03);
            } else if ((it.cat === 'bed' || it.cat === 'headboard') && st.beds.length === 2 && rng() < 0.5) {
                placeTwinGroup(st, rng, save);
                return true;
            } else if (it.cat === 'headboard' && st.beds.length) {
                const bd = st.beds[Math.floor(rng() * st.beds.length)];
                it.wall = bd.wall;
                it.t = st.beds.length === 2 && st.beds[0].wall === st.beds[1].wall ? (st.beds[0].t + st.beds[1].t) / 2 : bd.t;
            } else {
                const ws = allowedWalls(st, it).filter((w) => w !== it.wall);
                if (ws.length) it.wall = ws[Math.floor(rng() * ws.length)];
                it.t = rng() * st.walls[it.wall].len;
            }
        } else if (it.cat === 'chair' && st.desk) {
            // kursi: langsung ke depan meja, menghadap meja
            const p = localPoint(st.desk, 0, st.desk.d + it.d / 2 - LC.CHAIR_TUCK, [0, 0]);
            it.cx = p[0] + gauss(rng) * 0.05; it.cz = p[1] + gauss(rng) * 0.05;
            it.rot = (st.desk.rot + 180) % 360;
        } else {
            const b = st.bounds;
            it.cx = b.minX + rng() * (b.maxX - b.minX); it.cz = b.minZ + rng() * (b.maxZ - b.minZ);
        }
        return it.blocksWalk;
    }
    if ((r -= M.rotate) < 0) {
        save(it);
        if (it.wall >= 0) {
            const ms = it.rule.modes;
            if (ms.length > 1) it.mode = ms[(ms.indexOf(it.mode) + 1 + Math.floor(rng() * (ms.length - 1))) % ms.length];
        } else it.rot = (it.rot + (rng() < 0.5 ? 90 : 270)) % 360;
        return it.blocksWalk;
    }
    // swap: tukar (dinding, t) dua perabot sekelas
    const cls = it.rule.swap;
    if (cls) {
        const others = items.filter((o) => o !== it && o.rule.swap === cls);
        if (others.length) {
            const o = others[Math.floor(rng() * others.length)];
            save(it); save(o);
            const w = it.wall, t = it.t;
            it.wall = o.wall; it.t = o.t; o.wall = w; o.t = t;
            return it.blocksWalk || o.blocksWalk;
        }
    }
    save(it);
    if (it.wall >= 0) it.t += gauss(rng) * LC.SHIFT_SIGMA;
    return it.blocksWalk;
}

function anneal(features, catalog, seed, opts) {
    const rng = mulberry32(seed);
    const content = opts.assets ? { type: opts.type || '—', assets: opts.assets } : generateContent(rng, catalog, features);
    const st = buildState(features, catalog, content.assets);
    for (const it of st.items) randomizeItem(st, it, rng);
    if (st.beds.length === 2) placeTwinGroup(st, rng, null);
    placeAll(st);
    const iterations = opts.iterations || LC.ITERATIONS;
    const terms = {};
    let cheap = evaluateCheap(st, terms);
    let access = accessibility(st);
    let cur = cheap + W.access * access;
    let best = cur, bestSnap = snapshot(st), bestTerms = { ...terms, access };
    let T = opts.T0 !== undefined ? opts.T0 : LC.T0;
    const cooling = opts.cooling !== undefined ? opts.cooling : LC.COOLING;
    let accepted = 0, bfs = 1, early = 0;
    const saved = [];
    const tmp = {};
    for (let k = 0; k < iterations; k++) {
        saved.length = 0;
        const walkChanged = propose(st, rng, saved);
        placeAll(st);
        const cheapNew = evaluateCheap(st, tmp);
        const thr = -T * Math.log(Math.max(rng(), 1e-12)); // terima bila Δ < thr
        let accessNew = access, ok;
        const dCheap = cheapNew - cheap;
        if (walkChanged) {
            if (dCheap - W.access * access >= thr) { ok = false; early++; }
            else { accessNew = accessibility(st); bfs++; ok = dCheap + W.access * (accessNew - access) < thr; }
        } else ok = dCheap < thr;
        if (ok) {
            accepted++;
            cheap = cheapNew; access = accessNew; cur = cheap + W.access * access;
            if (cur < best - 1e-12) { best = cur; bestSnap = snapshot(st); bestTerms = { ...tmp, access }; }
        } else {
            for (let i = saved.length - 2; i >= 0; i -= 2) setPose(saved[i], saved[i + 1]);
            placeAll(st);
        }
        T *= cooling;
    }
    restore(st, bestSnap);
    return { st, type: content.type, terms: bestTerms, total: best, iterations, accepted, bfs, early };
}

function weightedTerms(t) {
    const out = {};
    for (const k of Object.keys(W)) out[k] = (t[k] || 0) * W[k];
    return out;
}

function exportPlan(st, res, extra) {
    const acc = accessibility(st, true);
    const items = st.items.map((it) => ({
        id: it.id, asset: it.asset, cat: it.cat, x: it.x, z: it.z, y: it.y0, rot: it.rot,
        wall: it.wall >= 0 ? st.walls[it.wall].id : null, mode: it.mode, t: it.t,
        w: it.w, d: it.d, h: it.h, cx: it.cx, cz: it.cz, hx: it.hx, hz: it.hz,
        strips: (clearanceStrips(it) || []).map((s) => Array.from(localRect(it, s[0], s[1], s[2], s[3], [0, 0, 0, 0]))),
    }));
    const terms = { ...res.terms, access: acc.cost };
    const weighted = weightedTerms(terms);
    const total = Object.values(weighted).reduce((a, b) => a + b, 0);
    return {
        ...extra, type: res.type, items, terms, weighted, total,
        iterations: res.iterations, accepted: res.accepted, bfs: res.bfs, earlyRejects: res.early,
        debug: {
            bounds: st.bounds, zones: st.zones, entry: st.entry, targets: acc.targets,
            grid: { nx: st.grid.nx, nz: st.grid.nz, G: st.grid.G, minX: st.grid.minX, minZ: st.grid.minZ, cells: acc.cells, reach: acc.reach },
        },
    };
}

// API utama. Suku hard ≠ 0 → ulang dengan seed+1 (maks. MAX_RETRIES kali) → valid=false (pemanggil memakai preset).
// Validasi (spec): hard ≠ 0 → ulang dengan seed+1 (maks MAX_RETRIES kali), lalu fallback preset (valid:false).
// Tambahan: rencana sah yang masih punya titik akses tak terjangkau juga diulang; kalau semua percobaan begitu,
// rencana sah dengan akses terbaik yang dipakai (bukan preset).
export function planRoom(features, catalog, seed, opts = {}) {
    const t0 = now();
    let best = null, bestValid = null;
    for (let attempt = 0; attempt <= LC.MAX_RETRIES; attempt++) {
        const s = (seed + attempt) >>> 0;
        const res = anneal(features, catalog, s, opts);
        const ok = res.terms.hard <= 1e-9;
        if (ok && res.terms.access <= 1e-9) return exportPlan(res.st, res, { seed, seedUsed: s, attempts: attempt + 1, valid: true, ms: now() - t0 });
        const cand = { res, s };
        if (ok && (!bestValid || res.terms.access < bestValid.res.terms.access)) bestValid = cand;
        if (!best || res.terms.hard < best.res.terms.hard) best = cand;
    }
    const pick = bestValid || best;
    return exportPlan(pick.res.st, pick.res, { seed, seedUsed: pick.s, attempts: LC.MAX_RETRIES + 1, valid: !!bestValid, ms: now() - t0 });
}

// Evaluasi tata letak tetap (preset/slot) dengan fungsi biaya yang sama, untuk overlay & perbandingan.
// entries: [{ asset, x, z, rot }] dengan (x, z) = origin aset (tengah-belakang).
export function evaluateLayout(features, catalog, entries, extra = {}) {
    const st = buildState(features, catalog, entries.map((e) => e.asset));
    entries.forEach((e, i) => {
        const it = st.items[i];
        it.wall = -1; it.mode = 'back'; it.off = 0;
        it.rot = ((Math.round(e.rot / 90) * 90) % 360 + 360) % 360;
        // origin → pusat
        rot2(it.rot, 0, it.d / 2, _v);
        it.cx = e.x + _v[0]; it.cz = e.z + _v[1];
        // punggung menempel dinding yang arahnya sama → item dinding (suku dinding/relasi bisa dihitung)
        st.walls.forEach((wl, wi) => {
            if (it.wall >= 0 || wl.rot !== it.rot) return;
            const dist = (e.x - wl.ox) * wl.nx + (e.z - wl.oz) * wl.nz;
            if (dist < -0.05 || dist > PRESET_WALL_SNAP) return;
            it.wall = wi; it.off = Math.max(0, dist);
            it.t = (e.x - wl.ox) * wl.ax + (e.z - wl.oz) * wl.az;
        });
        placeItem(it, st.walls);
    });
    const terms = {};
    evaluateCheap(st, terms);
    return exportPlan(st, { type: extra.type || 'preset', terms, iterations: 0, accepted: 0, bfs: 1, early: 0 }, { valid: terms.hard <= 1e-9, ...extra });
}
