import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { visualBoxIn } from './colliders.js';
import { switchPoseFor } from './props.js';

// Fitur kamar untuk planner (Fase D), dalam ruang lokal grup kamar (= ruang slotContainer), dalam meter:
//   bounds        persegi lantai (room_floor, sudah ikut ARCH.SCALE)
//   zones         kotak 3D terlarang { kind, minX..maxZ, y0, y1, tallOnly }:
//                   door_swing (ayunan pintu kamar, membuka ke dalam), door_clear (0,7 m di depan pintu KM /
//                   pintu keluar yang membuka menjauhi kamar), opening (pita di depan bukaan pintu termasuk
//                   boven), window (perabot > 1,2 m tidak boleh di depan jendela), window_opening (pita setinggi
//                   jendela untuk benda tempel dinding), obstacle (gorden, saklar)
//   entry         titik mulai BFS tepat di dalam pintu kamar
//   accessFixed   titik akses tetap (pintu KM, pintu keluar)
//   acWall/acRef  dinding & posisi (t) terdekat ke unit AC luar (ac_out_* di koridor)
// Semua posisi pintu/jendela diambil dari mesh & empty shell, tidak ada yang di-hardcode.

const LC = CONFIG.LAYOUT;
const WALLS = ['N', 'E', 'S', 'W'];
const INWARD = { N: [0, 1], E: [-1, 0], S: [0, -1], W: [1, 0] };

function nearestWall(b, cx, cz) {
    const d = { N: Math.abs(cz - b.minZ), E: Math.abs(cx - b.maxX), S: Math.abs(cz - b.maxZ), W: Math.abs(cx - b.minX) };
    return WALLS.reduce((a, w) => (d[w] < d[a] ? w : a), 'N');
}

// Pita sedalam `depth` di dinding `wall`, rentang [a, b] sepanjang dinding.
function band(bounds, wall, a, b, depth) {
    switch (wall) {
        case 'N': return { minX: a, maxX: b, minZ: bounds.minZ, maxZ: bounds.minZ + depth };
        case 'S': return { minX: a, maxX: b, minZ: bounds.maxZ - depth, maxZ: bounds.maxZ };
        case 'E': return { minX: bounds.maxX - depth, maxX: bounds.maxX, minZ: a, maxZ: b };
        default: return { minX: bounds.minX, maxX: bounds.minX + depth, minZ: a, maxZ: b };
    }
}
const spanOf = (box, wall) => (wall === 'N' || wall === 'S' ? [box.min.x, box.max.x] : [box.min.z, box.max.z]);
const tOf = (bounds, wall, x, z) => (wall === 'N' || wall === 'S' ? x - bounds.minX : z - bounds.minZ);
function pointOnWall(bounds, wall, along, depth) {
    const n = INWARD[wall];
    const base = wall === 'N' ? [along, bounds.minZ] : wall === 'S' ? [along, bounds.maxZ] : wall === 'E' ? [bounds.maxX, along] : [bounds.minX, along];
    return [base[0] + n[0] * depth, base[1] + n[1] * depth];
}

function find(root, re) {
    const out = [];
    root.traverse((o) => { if (o.name && re.test(o.name)) out.push(o); });
    return out;
}

export function roomFeatures(world, rg) {
    const g = rg.group;
    g.updateMatrixWorld(true);
    const floor = find(g, /^room_floor$/)[0];
    const fb = visualBoxIn(floor, g, new THREE.Box3());
    // Dinding kamar di kit adalah bidang tanpa tebal tepat di tepi lantai, dan dinding utara satu kamar adalah
    // dinding selatan kamar berikutnya. Perabot yang menempel persis di bidang itu z-fighting dan terlihat dari
    // kamar sebelah, jadi area rencana = lantai dikurangi WALL_GAP di tiap sisi.
    const gap = LC.WALL_GAP;
    const bounds = { minX: fb.min.x + gap, maxX: fb.max.x - gap, minZ: fb.min.z + gap, maxZ: fb.max.z - gap };
    const zones = [];
    const accessFixed = [];
    let entry = null;
    const clip = (z) => ({
        ...z,
        minX: Math.max(bounds.minX, z.minX), maxX: Math.min(bounds.maxX, z.maxX),
        minZ: Math.max(bounds.minZ, z.minZ), maxZ: Math.min(bounds.maxZ, z.maxZ),
    });

    // ---------------------------------------------------------------- pintu
    for (const d of world.doors.filter((x) => x.roomNumber === rg.def.number)) {
        const node = d.node;
        const closed = visualBoxIn(node, g, new THREE.Box3());
        const rot0 = node.rotation.y;
        node.rotation.y = d.closedRotY + d.openAngle;
        node.updateMatrixWorld(true);
        const open = visualBoxIn(node, g, new THREE.Box3());
        node.rotation.y = rot0;
        node.updateMatrixWorld(true);
        const c = closed.getCenter(new THREE.Vector3());
        const wall = nearestWall(bounds, c.x, c.z);
        const [a, b] = spanOf(closed, wall);
        const top = closed.max.y;
        const oc = open.getCenter(new THREE.Vector3());
        const inward = oc.x > bounds.minX && oc.x < bounds.maxX && oc.z > bounds.minZ && oc.z < bounds.maxZ;
        const mid = (a + b) / 2;
        if (inward) {
            const u = closed.clone().union(open).expandByScalar(LC.DOOR_SWING_PAD);
            zones.push(clip({ kind: 'door_swing', label: `ayunan pintu ${d.kind}`, minX: u.min.x, maxX: u.max.x, minZ: u.min.z, maxZ: u.max.z, y0: 0, y1: top + 0.1, tallOnly: false }));
        }
        // pintu KM & pintu keluar: ruang bebas 0,7 m di depannya, ke mana pun daunnya membuka
        if (d.kind !== 'room') {
            zones.push({ kind: 'door_clear', label: `depan pintu ${d.kind}`, ...band(bounds, wall, a, b, LC.DOOR_CLEARANCE), y0: 0, y1: top, tallOnly: false });
        }
        // bukaan pintu (+ boven di atasnya) tidak boleh tertutup benda tempel dinding
        zones.push({ kind: 'opening', label: `bukaan pintu ${d.kind}`, ...band(bounds, wall, a - 0.05, b + 0.05, LC.OPENING_DEPTH), y0: 0, y1: top + 0.8, tallOnly: false });
        const p = pointOnWall(bounds, wall, mid, LC.ENTRY_DEPTH);
        if (d.kind === 'room') entry = p;
        else accessFixed.push({ label: d.kind === 'bath' ? 'pintu KM' : 'pintu keluar', pts: [p] });
    }

    // ---------------------------------------------------------------- jendela, gorden
    for (const w of find(g, /^(win_.*_frame|r01_win_frame)$/)) {
        const box = visualBoxIn(w, g, new THREE.Box3());
        const c = box.getCenter(new THREE.Vector3());
        const wall = nearestWall(bounds, c.x, c.z);
        const [a, b] = spanOf(box, wall);
        zones.push({ kind: 'window', label: 'zona jendela', ...band(bounds, wall, a, b, LC.WINDOW_DEPTH), y0: 0, y1: box.max.y, tallOnly: true });
        zones.push({ kind: 'window_opening', label: 'bukaan jendela', ...band(bounds, wall, a, b, LC.OPENING_DEPTH), y0: box.min.y, y1: box.max.y, tallOnly: false });
    }
    for (const cu of find(g, /curtain$/)) {
        const box = visualBoxIn(cu, g, new THREE.Box3());
        zones.push(clip({ kind: 'obstacle', label: 'gorden', minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, y0: box.min.y, y1: box.max.y, tallOnly: false }));
    }

    // ---------------------------------------------------------------- saklar (dihitung dengan fungsi yang sama dgn props.js)
    const sw = switchPoseFor(rg);
    if (sw) {
        const wall = nearestWall(bounds, sw.pos.x, sw.pos.z);
        const along = wall === 'N' || wall === 'S' ? sw.pos.x : sw.pos.z;
        const H = CONFIG.PROPS.SWITCH.HEIGHT;
        zones.push({ kind: 'obstacle', label: 'saklar', ...band(bounds, wall, along - 0.12, along + 0.12, 0.1), y0: H - 0.12, y1: H + 0.12, tallOnly: false });
    }

    // ---------------------------------------------------------------- dinding AC: terdekat ke unit luar di koridor
    let acWall = null, acRef = null;
    const v = new THREE.Vector3();
    let bestD = Infinity;
    for (const ac of find(world.root, /^ac_out_\d+$/)) {
        ac.getWorldPosition(v);
        g.worldToLocal(v);
        if (v.z < bounds.minZ || v.z > bounds.maxZ) continue;
        const wall = nearestWall(bounds, v.x, v.z);
        const dist = Math.min(Math.abs(v.x - bounds.minX), Math.abs(v.x - bounds.maxX));
        if (dist < bestD) { bestD = dist; acWall = wall; acRef = tOf(bounds, wall, v.x, v.z); }
    }

    if (!entry) {
        console.warn(`[roomFeatures] kamar ${rg.def.number}: pintu kamar tidak ditemukan, titik masuk = pusat kamar`);
        entry = [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2];
    }
    const r = (x) => Math.round(x * 1e4) / 1e4;
    for (const z of zones) for (const k of ['minX', 'maxX', 'minZ', 'maxZ', 'y0', 'y1']) z[k] = r(z[k]);
    return {
        number: rg.def.number,
        bounds: { minX: r(bounds.minX), maxX: r(bounds.maxX), minZ: r(bounds.minZ), maxZ: r(bounds.maxZ) },
        zones, entry: entry.map(r), accessFixed: accessFixed.map((t) => ({ ...t, pts: t.pts.map((p) => p.map(r)) })),
        acWall, acRef: acRef == null ? null : r(acRef),
    };
}
