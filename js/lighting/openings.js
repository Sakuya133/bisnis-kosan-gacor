import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getMaterial } from '../world/materials.js';

// Bukaan cahaya (Step 3, Fase L3). Dijalankan SEBELUM collision & mergeWorld, supaya mesh gabungan dan lapisan cat
// (Fase H, menyalin segitiga dinding asli) ikut berlubang.
//   1. Lubang prosedural di dinding visual yang di kit hanya "ditempel" jendela:
//        room_wall_W_b (jendela barat, quad 2 segitiga) → ShapeGeometry + lubang
//        bath_wall_back (roster KM, kotak 1 cm)        → ExtrudeGeometry + lubang
//      Geometri kit dipakai bersama oleh 8 kamar: SATU geometri baru dipasang ke semua mesh, geometri lama tidak
//      di-dispose (cache kitLoader). UV mengikuti pemetaan asli lewat fit affine kuadrat terkecil (posisi → uv) per
//      arah normal, jadi tekstur dinding tidak bergeser. Collider col_* tidak diubah.
//   2. Kaca: castShadow = false (kaca tidak menghalangi matahari), tidak masuk octree (sudah: bukan pola collider).
//   3. Gorden kamar 01 dikumpulkan ke ujung rel (fitur kamar & tata letak sudah dihitung dari posisi tertutup).
//   4. Daftar bukaan per kamar (pusat, normal keluar, sumbu, ukuran kaca) untuk L4 (isi cahaya jendela),
//      L5 (berkas cahaya), dan L6 (analisis jam matahari).
const EPS = 1e-4;

// ---------------------------------------------------------------- geometri
// Fit affine uv = c0 + c1·s + c2·t (s, t = koordinat dalam bidang) dari titik-titik asli (kuadrat terkecil 3×3).
function fitAffine(samples) {
    // samples: [[s, t, u, v], ...]
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0];
    for (const [s, t, u, v] of samples) {
        const r = [1, s, t];
        for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j];
            bu[i] += r[i] * u; bv[i] += r[i] * v;
        }
    }
    const solve = (M, b) => {
        const m = M.map((row, i) => [...row, b[i]]);
        for (let c = 0; c < 3; c++) {
            let p = c;
            for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
            [m[c], m[p]] = [m[p], m[c]];
            if (Math.abs(m[c][c]) < 1e-12) return null;
            for (let r = 0; r < 3; r++) {
                if (r === c) continue;
                const f = m[r][c] / m[c][c];
                for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k];
            }
        }
        return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
    };
    const cu = solve(A, bu), cv = solve(A, bv);
    if (!cu || !cv) return null;
    return (s, t) => [cu[0] + cu[1] * s + cu[2] * t, cv[0] + cv[1] * s + cv[2] * t];
}

// Basis tangan-kanan (a × b = n) untuk sumbu tipis n (indeks 0/1/2, tanda ±1)
function planeBasis(axis, sign) {
    const n = new THREE.Vector3().setComponent(axis, sign);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    if (axis === 0) { a.set(0, 1, 0); b.set(0, 0, 1); }        // Y × Z = X
    else if (axis === 1) { a.set(0, 0, 1); b.set(1, 0, 0); }   // Z × X = Y
    else { a.set(1, 0, 0); b.set(0, 1, 0); }                   // X × Y = Z
    if (sign < 0) b.negate();                                  // a × (−b) = −n
    return { n, a, b };
}

function rectPath(r, cw) {
    const p = new THREE.Path();
    const pts = [[r.a0, r.b0], [r.a1, r.b0], [r.a1, r.b1], [r.a0, r.b1]];
    if (cw) pts.reverse();
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) p.lineTo(pts[i][0], pts[i][1]);
    p.closePath();
    return p;
}
function rectShape(r, holes) {
    const s = new THREE.Shape();
    s.moveTo(r.a0, r.b0); s.lineTo(r.a1, r.b0); s.lineTo(r.a1, r.b1); s.lineTo(r.a0, r.b1); s.closePath();
    for (const h of holes) s.holes.push(rectPath(h, true));
    return s;
}

// Proyeksi kotak dunia ke ruang lokal mesh → persegi (a, b) di bidang
function projectBox(boxWorld, invMatrix, basis) {
    const r = { a0: Infinity, a1: -Infinity, b0: Infinity, b1: -Infinity };
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? boxWorld.max.x : boxWorld.min.x, i & 2 ? boxWorld.max.y : boxWorld.min.y, i & 4 ? boxWorld.max.z : boxWorld.min.z).applyMatrix4(invMatrix);
        const a = v.dot(basis.a), b = v.dot(basis.b);
        r.a0 = Math.min(r.a0, a); r.a1 = Math.max(r.a1, a); r.b0 = Math.min(r.b0, b); r.b1 = Math.max(r.b1, b);
    }
    return r;
}
const clipRect = (h, o, m = 0.002) => ({ a0: Math.max(h.a0, o.a0 + m), a1: Math.min(h.a1, o.a1 - m), b0: Math.max(h.b0, o.b0 + m), b1: Math.min(h.b1, o.b1 - m) });
const validRect = (r) => r.a1 - r.a0 > 0.01 && r.b1 - r.b0 > 0.01;
// lubang yang bertumpuk (mis. kaca dalam & luar bovenlight) digabung: triangulasi Shape butuh lubang terpisah
function unionRects(rects) {
    const out = rects.map((r) => ({ ...r }));
    for (let again = true; again;) {
        again = false;
        for (let i = 0; i < out.length && !again; i++) {
            for (let j = i + 1; j < out.length; j++) {
                const a = out[i], b = out[j];
                if (a.a0 < b.a1 && b.a0 < a.a1 && a.b0 < b.b1 && b.b0 < a.b1) {
                    out[i] = { a0: Math.min(a.a0, b.a0), a1: Math.max(a.a1, b.a1), b0: Math.min(a.b0, b.b0), b1: Math.max(a.b1, b.b1) };
                    out.splice(j, 1);
                    again = true;
                    break;
                }
            }
        }
    }
    return out;
}

// Quad datar → quad datar berlubang (ruang lokal mesh). holesWorld: Box3 dunia.
export function holedPlaneGeometry(mesh, holesWorld) {
    const g = mesh.geometry;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const bb = new THREE.Box3().setFromBufferAttribute(pos);
    const size = bb.getSize(new THREE.Vector3());
    const axis = size.x < 1e-4 ? 0 : size.y < 1e-4 ? 1 : size.z < 1e-4 ? 2 : -1;
    if (axis < 0 || !nor) return null;
    const sign = Math.sign(nor.getComponent(0, axis)) || 1;
    const basis = planeBasis(axis, sign);
    const plane = bb.min.getComponent(axis);
    const outer = { a0: Infinity, a1: -Infinity, b0: Infinity, b1: -Infinity };
    const v = new THREE.Vector3();
    const samples = [];
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const a = v.dot(basis.a), b = v.dot(basis.b);
        outer.a0 = Math.min(outer.a0, a); outer.a1 = Math.max(outer.a1, a); outer.b0 = Math.min(outer.b0, b); outer.b1 = Math.max(outer.b1, b);
        if (uv) samples.push([a, b, uv.getX(i), uv.getY(i)]);
    }
    mesh.updateWorldMatrix(true, false);
    const inv = mesh.matrixWorld.clone().invert();
    const holes = holesWorld.map((hb) => clipRect(projectBox(hb, inv, basis), outer)).filter(validRect);
    if (!holes.length) return null;
    const sg = new THREE.ShapeGeometry(rectShape(outer, holes));
    const uvFn = uv ? fitAffine(samples) : null;
    const sp = sg.attributes.position;
    const out = new Float32Array(sp.count * 3), on = new Float32Array(sp.count * 3), ou = new Float32Array(sp.count * 2);
    for (let i = 0; i < sp.count; i++) {
        const a = sp.getX(i), b = sp.getY(i);
        v.copy(basis.a).multiplyScalar(a).addScaledVector(basis.b, b).setComponent(axis, plane);
        out.set([v.x, v.y, v.z], i * 3);
        on.set([basis.n.x, basis.n.y, basis.n.z], i * 3);
        if (uvFn) ou.set(uvFn(a, b), i * 2);
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.BufferAttribute(out, 3));
    ng.setAttribute('normal', new THREE.BufferAttribute(on, 3));
    if (uv) ng.setAttribute('uv', new THREE.BufferAttribute(ou, 2));
    ng.setIndex(sg.index ? Array.from(sg.index.array) : [...Array(sp.count).keys()]);
    ng.name = `${g.name || mesh.name}_berlubang`;
    sg.dispose();
    return { geometry: ng, holes, outer, basis, axis, plane };
}

// Kotak tipis (dinding 1 cm) → slab berlubang dengan tebal sama (ExtrudeGeometry, tertutup rapat).
export function holedSlabGeometry(mesh, holesWorld) {
    const g = mesh.geometry;
    const pos = g.attributes.position, uv = g.attributes.uv;
    const bb = new THREE.Box3().setFromBufferAttribute(pos);
    const size = bb.getSize(new THREE.Vector3());
    const axis = size.x <= size.y && size.x <= size.z ? 0 : size.y <= size.z ? 1 : 2;
    const basis = planeBasis(axis, 1);
    const outer = { a0: bb.min.dot(basis.a), a1: bb.max.dot(basis.a), b0: bb.min.dot(basis.b), b1: bb.max.dot(basis.b) };
    if (outer.a0 > outer.a1) [outer.a0, outer.a1] = [outer.a1, outer.a0];
    if (outer.b0 > outer.b1) [outer.b0, outer.b1] = [outer.b1, outer.b0];
    mesh.updateWorldMatrix(true, false);
    const inv = mesh.matrixWorld.clone().invert();
    const holes = unionRects(holesWorld.map((hb) => clipRect(projectBox(hb, inv, basis), outer)).filter(validRect));
    if (!holes.length) return null;
    const depth = size.getComponent(axis);
    const eg = new THREE.ExtrudeGeometry(rectShape(outer, holes), { depth, bevelEnabled: false, steps: 1, curveSegments: 1 });
    // shape (x, y, z) → lokal: a·x + b·y + n·(min + z)
    const m = new THREE.Matrix4().makeBasis(basis.a, basis.b, basis.n);
    m.setPosition(basis.n.clone().multiplyScalar(bb.min.getComponent(axis)));
    eg.applyMatrix4(m);
    eg.clearGroups();
    // UV: fit affine per arah normal dari segitiga asli
    const fits = [];
    if (uv) {
        const idx = g.index ? g.index.array : null;
        const tri = (k) => (idx ? idx[k] : k);
        const n = (idx ? idx.length : pos.count);
        const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), fn = new THREE.Vector3();
        const groups = new Map();
        for (let k = 0; k < n; k += 3) {
            p0.fromBufferAttribute(pos, tri(k)); p1.fromBufferAttribute(pos, tri(k + 1)); p2.fromBufferAttribute(pos, tri(k + 2));
            fn.subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)).normalize();
            const key = fn.toArray().map((x) => Math.round(x)).join(',');
            if (!groups.has(key)) groups.set(key, { n: fn.clone().round(), pts: [] });
            for (const i of [tri(k), tri(k + 1), tri(k + 2)]) groups.get(key).pts.push(i);
        }
        for (const { n: gn, pts } of groups.values()) {
            const ax = Math.abs(gn.x) > 0.5 ? 0 : Math.abs(gn.y) > 0.5 ? 1 : 2;
            const bs = planeBasis(ax, 1);
            const f = fitAffine(pts.map((i) => { const q = new THREE.Vector3().fromBufferAttribute(pos, i); return [q.dot(bs.a), q.dot(bs.b), uv.getX(i), uv.getY(i)]; }));
            if (f) fits.push({ n: gn, bs, f });
        }
        const en = eg.attributes.normal, ep = eg.attributes.position, eu = eg.attributes.uv;
        const q = new THREE.Vector3(), nn = new THREE.Vector3();
        for (let i = 0; i < ep.count; i++) {
            nn.fromBufferAttribute(en, i);
            let best = null, bd = -2;
            for (const F of fits) { const d = F.n.dot(nn); if (d > bd) { bd = d; best = F; } }
            if (!best) continue;
            q.fromBufferAttribute(ep, i);
            const [u, vv] = best.f(q.dot(best.bs.a), q.dot(best.bs.b));
            eu.setXY(i, u, vv);
        }
    }
    // atribut sama dengan geometri kit (position/normal/uv + index) supaya tetap bisa digabung per material
    const ng = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) if (g.attributes[k] && eg.attributes[k]) ng.setAttribute(k, eg.attributes[k]);
    ng.setIndex([...Array(eg.attributes.position.count).keys()]);
    ng.name = `${g.name || mesh.name}_berlubang`;
    return { geometry: ng, holes, outer, basis, axis };
}

// ---------------------------------------------------------------- daftar bukaan
const KIND_LABEL = {
    'jendela-barat': 'jendela barat',
    'jendela-koridor': 'jendela koridor',
    bovenlight: 'bovenlight pintu',
    'jendela-selatan': 'jendela selatan',
    roster: 'roster KM',
};

function unionBox(meshes) {
    const b = new THREE.Box3();
    for (const m of meshes) b.union(new THREE.Box3().setFromObject(m, true));
    return b;
}

function roomBoxes(world) {
    return world.roomGroups.map((rg) => {
        const b = new THREE.Box3();
        rg.group.traverse((o) => { if (o.isMesh && (o.name === 'room_floor' || o.name === 'bath_floor')) b.union(new THREE.Box3().setFromObject(o, true)); });
        const fy = b.max.y;
        b.min.y = fy - 0.3; b.max.y = fy + CONFIG.FLOORS.HEIGHT - 0.2;
        b.expandByVector(new THREE.Vector3(0.35, 0, 0.35));        // dinding & kusen di tepi kamar ikut
        return { rg, number: rg.def.number, box: b, floorY: fy };
    });
}

function makeOpening({ room, kind, frame, glass, normal, floorY }) {
    const fb = unionBox(frame);
    const gb = glass.length ? unionBox(glass) : fb.clone();
    const n = normal.clone().normalize();
    // sumbu bidang: v = atas, u = v × n (kanan bila dilihat dari dalam ke luar)
    const v = new THREE.Vector3(0, 1, 0);
    const u = new THREE.Vector3().crossVectors(v, n).normalize();
    const size = gb.getSize(new THREE.Vector3());
    const center = gb.getCenter(new THREE.Vector3());
    // pusat di bidang terluar kaca/kusen (sisi luar)
    return {
        id: `${room.number}-${kind}`, room: room.number, kind, label: KIND_LABEL[kind] || kind,
        center, normal: n, u, v,
        halfU: Math.abs(size.dot(u)) / 2, halfV: size.y / 2,
        frameBox: fb, glassBox: gb, glass, frame,
        floorY, sill: gb.min.y - floorY,
    };
}

export function collectOpenings(world) {
    world.root.updateMatrixWorld(true);
    const rooms = roomBoxes(world);
    const roomAt = (p) => rooms.find((r) => r.box.containsPoint(p));
    const list = [];
    const byName = (root, re) => { const out = []; root.traverse((o) => { if (o.isMesh && !o.userData.merged && re.test(o.name)) out.push(o); }); return out; };
    const center = (meshes) => unionBox(meshes).getCenter(new THREE.Vector3());

    for (const r of rooms) {
        const g = r.rg.group;
        const wf = byName(g, /^win_W_frame$/);
        if (wf.length) list.push(makeOpening({ room: r, kind: 'jendela-barat', frame: wf, glass: byName(g, /^win_W_glass_\d+$/), normal: new THREE.Vector3(-1, 0, 0), floorY: r.floorY }));
        const rf = byName(g, /^r01_win_frame$/);
        if (rf.length) list.push(makeOpening({ room: r, kind: 'jendela-selatan', frame: rf, glass: byName(g, /^r01_win_(leaf_[LR]|boven)$/), normal: new THREE.Vector3(0, 0, 1), floorY: r.floorY }));
        const ro = byName(g, /^bath_roster$/);
        if (ro.length) list.push(makeOpening({ room: r, kind: 'roster', frame: ro, glass: [], normal: new THREE.Vector3(-1, 0, 0), floorY: r.floorY }));
    }
    // jendela koridor & bovenlight ada di grup koridor: dipasangkan ke kamar lewat posisi
    for (const fr of byName(world.root, /^corr_window_\d+_frame$/)) {
        const r = roomAt(center([fr]));
        if (!r) continue;
        const k = fr.name.match(/^corr_window_(\d+)_frame$/)[1];
        const glass = byName(fr.parent, new RegExp(`^corr_window_${k}_glass_\\d+$`));
        list.push(makeOpening({ room: r, kind: 'jendela-koridor', frame: [fr], glass, normal: new THREE.Vector3(1, 0, 0), floorY: r.floorY }));
    }
    for (const fr of byName(world.root, /^door_vent_\d+_frame$/)) {
        const r = roomAt(center([fr]));
        if (!r) continue;
        const k = fr.name.match(/^door_vent_(\d+)_frame$/)[1];
        const glass = byName(fr.parent, new RegExp(`^door_vent_${k}_glass_(in|out)$`));
        list.push(makeOpening({ room: r, kind: 'bovenlight', frame: [fr], glass, normal: new THREE.Vector3(1, 0, 0), floorY: r.floorY }));
    }
    list.sort((a, b) => a.room.localeCompare(b.room) || a.kind.localeCompare(b.kind));
    return { list, rooms };
}

// ---------------------------------------------------------------- persiapan (sebelum collision & merge)
export function prepareOpenings(world) {
    const O = CONFIG.LIGHTING.OPENINGS;
    world.root.updateMatrixWorld(true);
    const report = { cutWalls: 0, cutBath: 0, glassNoShadow: 0, curtain: false };

    // 1. kaca tidak menghalangi matahari
    const glassMat = getMaterial('glass');
    world.root.traverse((o) => {
        if (o.isMesh && o.material === glassMat) { o.castShadow = false; o.userData.isGlass = true; report.glassNoShadow++; }
    });

    // 2. lubang jendela barat & roster: geometri baru per geometri kit (dipakai bersama), dihitung dari kamar pertama
    const cache = new Map();
    for (const rg of world.roomGroups) {
        const g = rg.group;
        const wall = g.getObjectByName('room_wall_W_b');
        const frame = g.getObjectByName('win_W_frame');
        if (wall && frame && wall.isMesh) {
            const key = wall.geometry.uuid;
            if (!cache.has(key)) cache.set(key, holedPlaneGeometry(wall, [new THREE.Box3().setFromObject(frame, true)]));
            const res = cache.get(key);
            if (res) { wall.geometry = res.geometry; wall.userData.holed = 'jendela-barat'; report.cutWalls++; }
        }
        const bw = g.getObjectByName('bath_wall_back');
        const roster = g.getObjectByName('bath_roster');
        if (bw && roster && bw.isMesh) {
            const key = bw.geometry.uuid;
            if (!cache.has(key)) cache.set(key, holedSlabGeometry(bw, [new THREE.Box3().setFromObject(roster, true)]));
            const res = cache.get(key);
            if (res) { bw.geometry = res.geometry; bw.userData.holed = 'roster'; report.cutBath++; }
        }
        const bp = g.getObjectByName('bath_platform');
        const squat = rg.slotContainer && rg.slotContainer.children.find((c) => c.userData.assetName === 'toilet_jongkok');
        if (bp && squat && bp.isMesh) {
            const key = `bp_${bp.geometry.uuid}`;
            if (!cache.has(key)) {
                const hole = new THREE.Box3().setFromObject(squat, true).expandByVector(new THREE.Vector3(-0.04, 0, -0.04));
                cache.set(key, holedSlabGeometry(bp, [hole]));
            }
            const res = cache.get(key);
            if (res) { bp.geometry = res.geometry; bp.userData.holed = 'toilet-jongkok'; }
        }
    }

    // 2b. jendela koridor & bovenlight pintu: kusen di kit berupa balok pejal, kaca hanya ditempel di mukanya →
    //     balok diganti kusen berlubang (satu lubang per panel kaca, jadi jeruji di antara panel tetap ada)
    const frames = [];
    world.root.traverse((o) => { if (o.isMesh && /^(corr_window|door_vent)_\d+_frame$/.test(o.name)) frames.push(o); });
    for (const fr of frames) {
        const base = fr.name.replace(/_frame$/, '');
        const glass = fr.parent.children.filter((c) => c.isMesh && c.name.startsWith(base + '_glass_'));
        if (!glass.length) continue;
        const key = fr.geometry.uuid;
        if (!cache.has(key)) cache.set(key, holedSlabGeometry(fr, glass.map((gm) => new THREE.Box3().setFromObject(gm, true))));
        const res = cache.get(key);
        if (res) { fr.geometry = res.geometry; fr.userData.holed = base.startsWith('door_vent') ? 'bovenlight' : 'jendela-koridor'; report.cutFrames = (report.cutFrames || 0) + 1; }
        if (base.startsWith('corr_window')) fr.position.x += 0.003;
    }

    // 3. gorden kamar 01 dikumpulkan ke ujung rel (kiri), sedikit menebal seperti kain yang terkumpul
    world.root.traverse((o) => {
        if (!o.isMesh || !/^r01_curtain$/.test(o.name) || report.curtain) return;
        const rod = o.parent && o.parent.getObjectByName('r01_curtain_rod');
        const inv = o.parent.matrixWorld.clone().invert();
        const cb = new THREE.Box3().setFromObject(o, true).applyMatrix4(inv);
        const left = rod ? new THREE.Box3().setFromObject(rod, true).applyMatrix4(inv).min.x + 0.02 : cb.min.x;
        // sumbu lokal gorden yang searah x induk = arah lebar kain; skala di sumbu itu, tepi kiri ke ujung rel
        const e = o.matrix.elements;
        const cols = [0, 1, 2].map((i) => new THREE.Vector3(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]).normalize());
        const wide = [0, 1, 2].reduce((bi, i) => (Math.abs(cols[i].x) > Math.abs(cols[bi].x) ? i : bi), 0);
        const thin = [0, 1, 2].reduce((bi, i) => (Math.abs(cols[i].z) > Math.abs(cols[bi].z) ? i : bi), 0);
        o.scale.setComponent(wide, o.scale.getComponent(wide) * O.CURTAIN_GATHER);
        if (thin !== wide) o.scale.setComponent(thin, o.scale.getComponent(thin) * O.CURTAIN_THICKEN);
        o.updateMatrixWorld(true);
        const nb = new THREE.Box3().setFromObject(o, true).applyMatrix4(inv);
        o.position.x += left - nb.min.x;
        o.updateMatrixWorld(true);
        o.userData.gathered = true;
        report.curtain = true;
    });

    const { list } = collectOpenings(world);
    report.openings = list.length;
    world.openings = list;

    // 4. (L4) kaca jendela per kamar = salinan material kaca bersama (aturan #3), supaya kaca kamar yang lampunya
    //    hidup bisa menyala hangat di malam hari. Dijalankan sebelum merge: kaca koridor/bovenlight tergabung per kamar.
    world.roomGlass = new Map();
    for (const op of list) {
        if (!op.glass.length) continue;
        if (!world.roomGlass.has(op.room)) {
            const m = glassMat.clone();
            m.name = `kaca_kamar_${op.room}`;
            m.emissiveIntensity = 0;
            // kaca transparan DoubleSide digambar three.js dalam 2 lintasan (belakang lalu depan). Panel kaca datar tidak
            // menutupi dirinya sendiri, jadi 1 lintasan cukup: 8 mesh kaca per kamar × 1 < 2 mesh koridor + 8 × 2 (L3)
            m.forceSinglePass = true;
            world.roomGlass.set(op.room, m);
        }
        const m = world.roomGlass.get(op.room);
        for (const g of op.glass) { g.material = m; g.userData.glowRoom = op.room; }
    }
    report.roomGlass = world.roomGlass.size;
    return { list, report };
}
