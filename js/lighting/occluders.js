import * as THREE from 'three';
import { HIDDEN } from '../render/mergeStatic.js';

// Geometri penghalang cahaya untuk raycast (Step 3: L4 faktor pandang langit jendela, L6 jam sinar langsung).
//
// Octree collision tidak bisa dipakai: kotak col_* dinding padat dan ikut menutupi jendela. Di sini dipakai bidang
// VISUAL yang sudah berlubang (L3): dinding, kusen, plafon, lantai, atap, tangga, pagar, ditambah tanah halaman.
// Kaca, daun pintu (bergerak), perabot (bisa diacak ulang), lapisan cat, dan collider tidak ikut. Kriterianya sama
// dengan peta bayangan: yang memberi bayangan di layar juga menghalangi sinar di analisis.
//
// Struktur: BVH biner (median sumbu terpanjang, daun ≤ LEAF segitiga) di atas array datar. Uji segitiga
// Möller–Trumbore DUA SISI (dinding kit berupa bidang DoubleSide dengan arah lilitan sembarang; Octree three.js
// memakai backface culling). anyHit = berhenti di tabrakan pertama (cukup untuk "terhalang atau tidak").
const LEAF = 6;
const EPS = 1e-7;

export const GROUND_RE = /^ext_(ground|gravel)/;

function collectMeshes(world) {
    const out = [];
    const doorNodes = new Set((world.doors || []).map((d) => d.node));
    const furniture = new Set((world.roomGroups || []).map((rg) => rg.slotContainer).filter(Boolean));
    const walk = (o) => {
        if (doorNodes.has(o) || (o.userData && o.userData.isDoor) || furniture.has(o)) return;
        if (o.isMesh && !o.userData.merged && !(o.name && o.name.startsWith('col_')) && !o.userData.isCollider
            && !o.userData.isGlass && !o.userData.isRoomPaint && !o.userData.isSwitch && o.geometry && o.geometry.attributes.position) {
            const disp = o.userData.mergedInto || o;
            const mat = o.userData.origMaterial || o.material;
            const opaque = mat && mat !== HIDDEN && !Array.isArray(mat) && !mat.transparent && mat.visible !== false;
            if (disp.castShadow && opaque) out.push(o);
        }
        for (const c of o.children) walk(c);
    };
    walk(world.root);
    return out;
}

export function buildOccluders(world) {
    const t0 = performance.now();
    world.root.updateMatrixWorld(true);
    const meshes = collectMeshes(world);
    let nTri = 0;
    for (const m of meshes) {
        const g = m.geometry;
        nTri += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    const tri = new Float32Array(nTri * 9);
    const ground = new Uint8Array(nTri);
    const owner = new Uint16Array(nTri);
    const names = [];
    const v = new THREE.Vector3();
    let t = 0;
    meshes.forEach((m, mi) => {
        const g = m.geometry, pos = g.attributes.position, idx = g.index;
        const n = (idx ? idx.count : pos.count) / 3;
        const isGround = GROUND_RE.test(m.name) ? 1 : 0;
        names.push(m.name);
        for (let i = 0; i < n; i++) {
            for (let k = 0; k < 3; k++) {
                const vi = idx ? idx.getX(i * 3 + k) : i * 3 + k;
                v.fromBufferAttribute(pos, vi).applyMatrix4(m.matrixWorld);
                tri[t * 9 + k * 3] = v.x; tri[t * 9 + k * 3 + 1] = v.y; tri[t * 9 + k * 3 + 2] = v.z;
            }
            ground[t] = isGround;
            owner[t] = mi;
            t++;
        }
    });

    // ---- BVH
    const cen = new Float32Array(nTri * 3);
    for (let i = 0; i < nTri; i++) {
        for (let a = 0; a < 3; a++) cen[i * 3 + a] = (tri[i * 9 + a] + tri[i * 9 + 3 + a] + tri[i * 9 + 6 + a]) / 3;
    }
    const order = new Uint32Array(nTri);
    for (let i = 0; i < nTri; i++) order[i] = i;
    const maxNodes = Math.max(1, 2 * Math.ceil(nTri / LEAF) * 2);
    let bounds = new Float32Array(maxNodes * 6);
    let left = new Int32Array(maxNodes);     // ≥ 0: anak kiri (kanan = kiri + 1); < 0: daun, −(awal + 1)
    let count = new Int32Array(maxNodes);    // daun: jumlah segitiga
    let nNodes = 0;
    const grow = () => {
        const cap = bounds.length / 6 * 2;
        const b2 = new Float32Array(cap * 6); b2.set(bounds); bounds = b2;
        const l2 = new Int32Array(cap); l2.set(left); left = l2;
        const c2 = new Int32Array(cap); c2.set(count); count = c2;
    };
    const stack = [];
    const alloc = () => { if (nNodes + 2 > left.length) grow(); return nNodes++; };
    const root = alloc();
    stack.push([root, 0, nTri]);
    while (stack.length) {
        const [node, start, end] = stack.pop();
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let i = start; i < end; i++) {
            const b = order[i] * 9;
            for (let k = 0; k < 9; k += 3) {
                const x = tri[b + k], y = tri[b + k + 1], z = tri[b + k + 2];
                if (x < x0) x0 = x; if (x > x1) x1 = x;
                if (y < y0) y0 = y; if (y > y1) y1 = y;
                if (z < z0) z0 = z; if (z > z1) z1 = z;
            }
        }
        bounds.set([x0, y0, z0, x1, y1, z1], node * 6);
        const n = end - start;
        if (n <= LEAF) { left[node] = -(start + 1); count[node] = n; continue; }
        // sumbu terpanjang dari sebaran pusat segitiga, belah di median (quickselect)
        let c0 = [Infinity, Infinity, Infinity], c1 = [-Infinity, -Infinity, -Infinity];
        for (let i = start; i < end; i++) {
            const b = order[i] * 3;
            for (let a = 0; a < 3; a++) { const c = cen[b + a]; if (c < c0[a]) c0[a] = c; if (c > c1[a]) c1[a] = c; }
        }
        const ext = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]];
        const axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
        const mid = (start + end) >> 1;
        let lo = start, hi = end - 1;
        while (lo < hi) {
            const pivot = cen[order[(lo + hi) >> 1] * 3 + axis];
            let i = lo, j = hi;
            while (i <= j) {
                while (cen[order[i] * 3 + axis] < pivot) i++;
                while (cen[order[j] * 3 + axis] > pivot) j--;
                if (i <= j) { const s = order[i]; order[i] = order[j]; order[j] = s; i++; j--; }
            }
            if (mid <= j) hi = j; else if (mid >= i) lo = i; else break;
        }
        const l = alloc(); alloc();
        left[node] = l; count[node] = 0;
        stack.push([l, start, mid], [l + 1, mid, end]);
    }

    const triStack = new Int32Array(128);
    // Sinar (ox, oy, oz) + t·(dx, dy, dz), t ∈ (tMin, tMax). Hasil: t terdekat (atau tabrakan pertama bila anyHit),
    // Infinity bila lolos; tri = indeks segitiga yang ditabrak (untuk membedakan tanah). Objek hasil DIPAKAI ULANG
    // di tiap panggilan (tanpa alokasi): salin t/tri sebelum memanggil intersect lagi.
    const res = { t: Infinity, tri: -1 };
    function intersect(ox, oy, oz, dx, dy, dz, tMin = 1e-4, tMax = Infinity, anyHit = false) {
        const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
        let best = tMax, bestTri = -1, sp = 0;
        triStack[sp++] = 0;
        while (sp > 0) {
            const node = triStack[--sp];
            const b = node * 6;
            // slab test
            let t0x = (bounds[b] - ox) * ix, t1x = (bounds[b + 3] - ox) * ix;
            if (t0x > t1x) { const s = t0x; t0x = t1x; t1x = s; }
            let t0y = (bounds[b + 1] - oy) * iy, t1y = (bounds[b + 4] - oy) * iy;
            if (t0y > t1y) { const s = t0y; t0y = t1y; t1y = s; }
            let t0z = (bounds[b + 2] - oz) * iz, t1z = (bounds[b + 5] - oz) * iz;
            if (t0z > t1z) { const s = t0z; t0z = t1z; t1z = s; }
            const tn = Math.max(t0x, t0y, t0z, tMin), tf = Math.min(t1x, t1y, t1z, best);
            if (!(tn <= tf)) continue;
            const l = left[node];
            if (l >= 0) {
                if (sp + 2 > triStack.length) throw new Error('occluders: tumpukan BVH penuh');
                triStack[sp++] = l; triStack[sp++] = l + 1;
                continue;
            }
            const s0 = -l - 1, s1 = s0 + count[node];
            for (let s = s0; s < s1; s++) {
                const ti = order[s], p = ti * 9;
                const ax = tri[p], ay = tri[p + 1], az = tri[p + 2];
                const e1x = tri[p + 3] - ax, e1y = tri[p + 4] - ay, e1z = tri[p + 5] - az;
                const e2x = tri[p + 6] - ax, e2y = tri[p + 7] - ay, e2z = tri[p + 8] - az;
                const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
                const det = e1x * px + e1y * py + e1z * pz;
                if (det > -EPS && det < EPS) continue;           // sejajar bidang segitiga
                const inv = 1 / det;
                const sx = ox - ax, sy = oy - ay, sz = oz - az;
                const u = (sx * px + sy * py + sz * pz) * inv;
                if (u < 0 || u > 1) continue;
                const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
                const w = (dx * qx + dy * qy + dz * qz) * inv;
                if (w < 0 || u + w > 1) continue;
                const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
                if (tt > tMin && tt < best) {
                    best = tt; bestTri = ti;
                    if (anyHit) { res.t = tt; res.tri = ti; return res; }
                }
            }
        }
        res.t = bestTri >= 0 ? best : Infinity; res.tri = bestTri;
        return res;
    }

    return {
        triangles: nTri, nodes: nNodes, meshes: meshes.length, names, ground, owner,
        buildMs: performance.now() - t0,
        intersect,
        // true bila sinar dari titik ke arah dir terhalang dalam jarak maxDist
        occluded(o, d, maxDist = Infinity, tMin = 1e-4) { return intersect(o.x, o.y, o.z, d.x, d.y, d.z, tMin, maxDist, true).t < Infinity; },
        isGround(ti) { return ti >= 0 && ground[ti] === 1; },
        meshName(ti) { return ti >= 0 ? names[owner[ti]] : null; },
    };
}

// Satu set penghalang per dunia, dibangun saat pertama diminta (setelah merge & lubang L3).
export function getOccluders(world) {
    if (!world.occluders) world.occluders = buildOccluders(world);
    return world.occluders;
}
