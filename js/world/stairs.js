import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { boxMinMax, beamGeo, merge, visualMesh, colliderBox, colliderQuad, railing } from './procGeom.js';

// Tangga U di ujung utara koridor (Fase E), seluruhnya prosedural dan diturunkan dari bbox lantai koridor:
//
//   tampak atas (utara di atas)          lajur A = segaris koridor, flight 1 naik ke utara
//   ┌──────────────────────────┐         lajur B = di timurnya, flight 2 naik kembali ke selatan
//   │      bordes  (y 2,05)    │         dinding tengah di antara lajur, setinggi pagar di lantai 2
//   ├─────────┬──┬─────────────┤
//   │ flight1 │▓▓│  flight2    │
//   │   ↑     │▓▓│    ↓ (naik) │
//   ├─────────┴──┴─────────────┤ ← pagar di atas lajur A (lantai 2)
//   │   hall (lt1 y 0 / lt2 y 4,1)        │
//   └──┤ ujung koridor ├───────┘
//
// Satu mesh gabungan per flight. Collider tiap flight = bidang miring tak terlihat (≈34°, normal.y ≈ 0,82 ≥ 0,15
// sehingga dihitung lantai), diturunkan RAMP_DROP·tinggi anak tangga dari garis hidung tangga supaya kaki tidak
// melayang. Ruang di bawah flight diisi padat (tidak ada kolong yang membentur kepala).

export function buildStairs(world, corrBox, { topY, corrTop }) {
    const ST = CONFIG.STAIRS, R = CONFIG.RAILING;
    const H = CONFIG.FLOORS.HEIGHT;
    if (Math.abs(ST.LANDING_Y * 2 - H) > 1e-6) console.warn('[stairs] LANDING_Y harus setengah FLOORS.HEIGHT');
    const g = new THREE.Group();
    g.name = 'stairs';
    g.userData.floor = 0;

    const n = ST.RISERS, T = ST.TREAD, W = ST.WIDTH, Wt = ST.WALL;
    const h = ST.LANDING_Y / n;
    const y0 = corrBox.max.y, yL = y0 + ST.LANDING_Y, y2 = y0 + H;
    const xA0 = corrBox.min.x, xA1 = xA0 + W, xC1 = xA1 + ST.CORE_WALL, xB1 = xC1 + W;
    const zEnd = corrBox.min.z;                    // ujung utara koridor
    const zHall = zEnd - ST.HALL_DEPTH;            // kaki flight 1 = puncak flight 2
    const zLand = zHall - (n - 1) * T;             // tepi bordes
    const zBack = zLand - ST.LANDING_DEPTH;
    const d = ST.RAMP_DROP;

    const add = (o) => { g.add(o); return o; };
    const geos = { tile1: [], tile2: [], wall: [], floor: [], metal: [] };

    // ------------------------------------------------ anak tangga (padat sampai lantai)
    for (let k = 1; k < n; k++) {
        geos.tile1.push(boxMinMax([xA0, y0, zHall - k * T], [xA1, y0 + k * h, zHall - (k - 1) * T]));
        geos.tile2.push(boxMinMax([xC1, y0, zLand + (k - 1) * T], [xB1, yL + k * h, zLand + k * T]));
    }
    add(visualMesh('stair_flight_1', merge(geos.tile1), 'tile'));
    add(visualMesh('stair_flight_2', merge(geos.tile2), 'tile'));
    add(visualMesh('stair_landing', boxMinMax([xA0, y0, zBack], [xB1, yL, zLand]), 'tile'));
    add(colliderBox('col_proc_stair_landing', [xA0, y0, zBack], [xB1, yL, zLand]));

    // bidang miring: flight 1 (naik ke utara) & flight 2 (naik ke selatan)
    const zb1 = zHall + T * (1 - d), zt1 = zHall - T * (n - 1 + d);
    add(colliderQuad('col_proc_stair_ramp_1', [xA0, y0, zb1], [xA1, y0, zb1], [xA1, yL, zt1], [xA0, yL, zt1], { isRamp: true }));
    const zb2 = zLand - T * (1 - d), zt2 = zLand + T * (n - 1 + d);
    add(colliderQuad('col_proc_stair_ramp_2', [xC1, yL, zb2], [xB1, yL, zb2], [xB1, y2, zt2], [xC1, y2, zt2], { isRamp: true }));
    // muka selatan flight 2 (menghadap hall lantai 1): dinding
    add(colliderBox('col_proc_stair_under_2', [xC1, y0, zHall - 0.1], [xB1, y2 - ST.SLAB, zHall]));

    // ------------------------------------------------ dinding tengah, pelat hall lantai 2, menara
    geos.wall.push(boxMinMax([xA1, y0, zLand], [xC1, y2 + R.HEIGHT, zHall]));
    add(colliderBox('col_proc_stair_core', [xA1, y0, zLand], [xC1, y2 + R.COLLIDER_HEIGHT, zHall]));
    geos.wall.push(boxMinMax([xA0, y2 - ST.SLAB, zHall], [xB1, y2 - 0.015, zEnd]));
    geos.floor.push(boxMinMax([xA0, y2 - 0.015, zHall], [xB1, y2, zEnd]));
    add(colliderBox('col_proc_stair_hall_2', [xA0, y2 - ST.SLAB, zHall], [xB1, y2, zEnd]));

    const walls = [
        ['w', [xA0 - Wt, y0, zBack - Wt], [xA0, topY, zEnd]],
        ['n', [xA0 - Wt, y0, zBack - Wt], [xB1 + Wt, topY, zBack]],
        ['e', [xB1, y0, zBack - Wt], [xB1 + Wt, topY, zEnd + Wt]],
        ['se', [corrBox.max.x, y0, zEnd], [xB1 + Wt, topY, zEnd + Wt]],
        // di atas koridor lantai 2 (puncak koridor → atap menara): tanpa ini langit terlihat dari tangga
        ['su', [xA0 - Wt, y2 + corrTop - y0 - 0.02, zEnd], [corrBox.max.x, topY, zEnd + Wt]],
    ];
    for (const [id, a, b] of walls) {
        geos.wall.push(boxMinMax(a, b));
        add(colliderBox(`col_proc_stair_wall_${id}`, a, b));
    }
    geos.floor.push(boxMinMax([xA0 - Wt, y0 - 0.02, zBack - Wt], [xB1 + Wt, y0, zEnd]));
    add(colliderBox('col_proc_stair_floor_1', [xA0 - Wt, y0 - 0.2, zBack - Wt], [xB1 + Wt, y0, zEnd]));
    add(visualMesh('stair_roof', boxMinMax([xA0 - Wt - 0.1, topY, zBack - Wt - 0.1], [xB1 + Wt + 0.1, topY + 0.15, zEnd + Wt]), 'roof'));
    add(visualMesh('stair_tower_walls', merge(geos.wall), 'wallDefault'));
    add(visualMesh('stair_floors', merge(geos.floor), 'floorCorr'));

    // ------------------------------------------------ pagar & pegangan
    const rl = railing('stair_rail_hall', [xA0, zHall + 0.04], [xA1, zHall + 0.04], y2);
    geos.metal.push(...rl.geos);
    add(rl.collider);
    const hr = 0.9, inset = 0.06;
    geos.metal.push(beamGeo([xA0 + inset, y0 + h + hr, zHall], [xA0 + inset, yL + hr, zLand], R.BAR));
    geos.metal.push(beamGeo([xA1 - inset, y0 + h + hr, zHall], [xA1 - inset, yL + hr, zLand], R.BAR));
    geos.metal.push(beamGeo([xB1 - inset, yL + h + hr, zLand], [xB1 - inset, y2 + hr, zHall], R.BAR));
    geos.metal.push(beamGeo([xC1 + inset, yL + h + hr, zLand], [xC1 + inset, y2 + hr, zHall], R.BAR));
    add(visualMesh('stair_railings', merge(geos.metal), 'metalDark'));

    // ------------------------------------------------ lampu (dikumpulkan collectRefs sebagai lampu koridor)
    const cx = (xA0 + xB1) / 2;
    const lamps = [
        ['light_stairs_hall_1', cx, y2 - ST.SLAB - 0.3, (zHall + zEnd) / 2],
        ['light_stairs_landing', cx, yL + 2.4, zBack + 0.35],
        ['light_stairs_hall_2', cx, topY - 0.4, (zHall + zEnd) / 2],
    ];
    for (const [name, x, y, z] of lamps) {
        const e = new THREE.Object3D();
        e.name = name;
        e.position.set(x, y, z);
        add(e);
    }

    g.traverse((o) => { if (o !== g) o.userData.floor = 0; });
    const info = {
        group: g, y0, yL, y2, h, T, d,
        laneA: [xA0, xA1], laneB: [xC1, xB1], zEnd, zHall, zLand, zBack,
        box: new THREE.Box3(new THREE.Vector3(xA0 - Wt, y0, zBack - Wt), new THREE.Vector3(xB1 + Wt, topY, zEnd + Wt)),
        // permukaan jalan (untuk uji headroom): y bidang miring di (lajur, z)
        rampY(lane, z) {
            if (lane === 'A') return Math.min(yL, Math.max(y0, y0 + h * (1 - d + (zHall - z) / T)));
            return Math.min(y2, Math.max(yL, yL + h * (1 - d + (z - zLand) / T)));
        },
    };
    return info;
}
