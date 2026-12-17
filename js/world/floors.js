import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { visualBoxIn } from './colliders.js';
import { boxMinMax, merge, visualMesh, colliderBox, railing } from './procGeom.js';

// Lantai 2 (Fase E). Kit hanya berisi satu lantai; lantai 2 dirakit di kode:
//   - kamar 05–08 = shell yang sama di y = FLOORS.HEIGHT, seed = seed kamar di bawahnya + SEED_OFFSET
//     (r01_extras & spawn tidak diduplikasi)
//   - koridor lantai 2 = clone koridor, dinding luarnya diganti pagar 1,0 m (balkon)
//   - atap kamar & atap KM naik satu lantai; celah eksterior diisi kotak prosedural
//   - batas utara halaman dipindah ke belakang menara tangga

export function upperFloorDefs(rooms) {
    const F = CONFIG.FLOORS;
    const out = [];
    for (let f = 2; f <= F.COUNT; f++) {
        for (const r of rooms) {
            out.push({
                ...r,
                number: String(Number(r.number) + rooms.length * (f - 1)).padStart(2, '0'),
                offset: [r.offset[0], r.offset[1] + F.HEIGHT * (f - 1), r.offset[2]],
                seed: r.seed + F.SEED_OFFSET * (f - 1),
                has_exit: false,
                floor: f,
                below: r.number,
            });
        }
    }
    return out;
}

const box = (o, space) => visualBoxIn(o, space, new THREE.Box3());
function findMesh(root, name) {
    let m = null;
    root.traverse((o) => { if (!m && o.isMesh && o.name === name) m = o; });
    return m;
}

// corridor2: clone koridor yang sudah diskala (belum dipasang). stairs: hasil buildStairs.
export function buildUpperFloor(world, corridor, corridor2, exterior, stairs) {
    const F = CONFIG.FLOORS, H = F.HEIGHT, eps = F.FILL_EPS;
    const root = world.root;
    root.updateMatrixWorld(true);
    const g = new THREE.Group();
    g.name = 'floor2_extras';
    const add = (o) => { g.add(o); return o; };
    const wallGeos = [], metalGeos = [];

    // ------------------------------------------------ koridor lantai 2
    corridor2.name = 'corridor_2';
    corridor2.position.y = H;
    const drop = [];
    corridor2.traverse((o) => {
        if (o.name === 'corr_wall_W' || o.name === 'spawn_player') drop.push(o);
        o.userData.floor = 2;
    });
    for (const o of drop) o.parent.remove(o);       // objek clone (geometri bersama tidak di-dispose)
    root.add(corridor2);
    root.updateMatrixWorld(true);

    const cf = box(findMesh(corridor, 'corr_floor'), root);
    const cc = box(findMesh(corridor, 'corr_ceiling'), root);
    const cw = box(findMesh(corridor, 'corr_wall_W'), root);
    const yF2 = cf.max.y + H;
    // pagar: tepi luar (timur) sepanjang koridor + ujung selatan
    const inset = 0.04;
    for (const [name, a, b] of [
        ['corr2_rail_e', [cf.max.x - inset, cf.min.z], [cf.max.x - inset, cf.max.z - inset]],
        ['corr2_rail_s', [cf.min.x, cf.max.z - inset], [cf.max.x - inset, cf.max.z - inset]],
    ]) {
        const r = railing(name, a, b, yF2);
        metalGeos.push(...r.geos);
        add(r.collider);
    }

    // ------------------------------------------------ pengisi celah
    // pelat koridor lantai 2 (di atas plafon koridor lantai 1 sampai di bawah lantai koridor 2)
    wallGeos.push(boxMinMax([cf.min.x + eps, cc.max.y + eps, cf.min.z], [cw.max.x + eps, cf.min.y + H - eps, cf.max.z]));

    const lower = world.roomGroups.filter((rg) => (rg.def.floor || 1) === 1);
    const roomsBox = new THREE.Box3();
    let wallTop = 0;
    for (const rg of lower) {
        roomsBox.union(box(findMesh(rg.group, 'room_floor'), root));
        wallTop = Math.max(wallTop, box(findMesh(rg.group, 'room_wall_N'), root).max.y);
        // di bawah KM lantai 2: dari puncak dinding KM lantai 1 sampai di bawah lantai KM lantai 2
        const bb = new THREE.Box3();
        for (const n of ['bath_floor', 'bath_wall_back', 'bath_wall_N', 'bath_wall_S']) {
            const m = findMesh(rg.group, n);
            if (m) bb.union(box(m, root));
        }
        if (!bb.isEmpty()) {
            const bf = box(findMesh(rg.group, 'bath_floor'), root);
            wallGeos.push(boxMinMax([bb.min.x + eps, bb.max.y + eps, bb.min.z + eps], [bb.max.x - eps, bf.min.y + H - eps, bb.max.z - eps]));
        }
    }
    // sabuk di garis lantai antar-lantai, di luar dinding (menutup celah puncak dinding lt1 ↔ lantai lt2)
    const B = F.BELT, yb0 = wallTop - B.BELOW, yb1 = roomsBox.min.y + H + B.ABOVE;
    const r0 = roomsBox.min, r1 = roomsBox.max;
    wallGeos.push(boxMinMax([r0.x - B.OUT, yb0, r0.z - B.OUT], [r0.x - eps, yb1, r1.z + B.OUT]));
    wallGeos.push(boxMinMax([r0.x - B.OUT, yb0, r0.z - B.OUT], [r1.x, yb1, r0.z - eps]));
    wallGeos.push(boxMinMax([r0.x - B.OUT, yb0, r1.z + eps], [r1.x, yb1, r1.z + B.OUT]));
    // dinding selatan kamar lantai 2 paling selatan (di lantai 1 dinding ini datang dari r01_extras)
    const sw0 = [r0.x - B.OUT, r0.y + H, r1.z], sw1 = [r1.x, r0.y + H + wallTop, r1.z + 0.15];
    wallGeos.push(boxMinMax(sw0, sw1));
    add(colliderBox('col_proc_floor2_wall_s', sw0, sw1));

    add(visualMesh('floor2_fill', merge(wallGeos), 'wallDefault'));
    add(visualMesh('floor2_railings', merge(metalGeos), 'metalDark'));

    // ------------------------------------------------ atap naik satu lantai
    exterior.traverse((o) => {
        if (/^ext_roof_(rooms|bath_\d+)$/.test(o.name)) o.position.y += H;
    });

    // ------------------------------------------------ batas halaman utara dipindah ke belakang menara tangga
    const bN = findMesh(exterior, 'col_ext_boundary_N');
    const bE = findMesh(exterior, 'col_ext_boundary_E');
    const bW = findMesh(exterior, 'col_ext_boundary_W');
    if (bN && bE && bW) {
        // visualBoxIn melewati mesh col_* → pakai bbox geometri langsung
        const wbox = (m) => new THREE.Box3().setFromObject(m);
        const nb = wbox(bN), eb = wbox(bE), wb = wbox(bW);
        bN.userData.noCollide = true;
        const zN = stairs.box.min.z - 0.6;
        add(colliderBox('col_proc_boundary_N', [nb.min.x, nb.min.y, zN - (nb.max.z - nb.min.z)], [nb.max.x, nb.max.y, zN]));
        add(colliderBox('col_proc_boundary_E', [eb.min.x, eb.min.y, zN], [eb.max.x, eb.max.y, nb.max.z]));
        add(colliderBox('col_proc_boundary_W', [wb.min.x, wb.min.y, zN], [wb.max.x, wb.max.y, nb.max.z]));
    }

    g.traverse((o) => { if (o !== g) o.userData.floor = 2; });
    root.add(g);
    return { group: g, corridor: corridor2, yFloor: yF2, roomsBox, wallTop };
}
