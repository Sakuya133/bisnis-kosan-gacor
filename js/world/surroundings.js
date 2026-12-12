import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

// Lingkungan sekitar kos: rumah tetangga sederhana, jalan, trotoar, dan tanah luas.
// Hanya visual, tanpa collider: semuanya di luar batas halaman (col_ext_boundary_*), jadi pemain tidak bisa menjangkaunya.
// Dipasang ke scene (BUKAN world.root) supaya tidak ikut mergeWorld / zona / collision (lihat main.js).
// Semua angka ada di CONFIG.SURROUNDINGS.
//
// Arah (dunia): selatan = +Z (sisi gerbang & jalan), utara = -Z (belakang kos), barat = -X, timur = +X.
// Rumah: pusat di (0,0,0) lokal, alas y = 0, MUKA DEPAN = +Z lokal (pintu + jendela). rotY memutar muka depan:
//   rotY = 0       -> menghadap selatan (+Z)
//   rotY = PI      -> menghadap utara   (-Z)
const C = CONFIG.SURROUNDINGS;
const UP = new THREE.Vector3(0, 1, 0);
const FLAT = -Math.PI / 2;          // PlaneGeometry (menghadap +Z) -> menghadap atas (+Y)
const IDENTITY = new THREE.Matrix4();

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Material dibagi lewat cache per kunci (satu material per warna). Lambert: murah, cukup untuk latar.
const _mats = new Map();
function mat(key, color, extra = {}) {
    if (!_mats.has(key)) {
        const m = new THREE.MeshLambertMaterial({ color, ...extra });
        m.name = `surr_${key}`;
        _mats.set(key, m);
    }
    return _mats.get(key);
}

// Kumpulkan geometri per material lalu gabung jadi satu mesh per material (hemat draw call).
function createBucket() {
    const map = new Map();
    return {
        add(material, geometry, matrix = IDENTITY) {
            geometry.applyMatrix4(matrix);
            if (!map.has(material)) map.set(material, []);
            map.get(material).push(geometry);
        },
        flush(group) {
            let triangles = 0;
            for (const [material, geos] of map) {
                const merged = mergeGeometries(geos, false);
                geos.forEach((g) => g.dispose());
                triangles += merged.index.count / 3;
                const mesh = new THREE.Mesh(merged, material);
                mesh.name = material.name;
                mesh.userData.noMerge = true;
                group.add(mesh);
            }
            const meshes = map.size;
            map.clear();
            return { triangles, meshes };
        },
    };
}

// Satu rumah: badan kotak + atap limas + pintu + jendela di muka depan. Sisi dan belakang polos.
function addHouse(bucket, h) {
    const H = C.HOUSE;
    const bodyH = h.floors * H.FLOOR_H;
    const base = new THREE.Matrix4().compose(
        new THREE.Vector3(h.x, 0, h.z),
        new THREE.Quaternion().setFromAxisAngle(UP, h.rotY),
        new THREE.Vector3(1, 1, 1),
    );
    const put = (m, g, x, y, z) => bucket.add(m, g.translate(x, y, z), base);

    // Badan diperpanjang 0,2 m ke bawah tanah supaya tidak ada celah di bawah dinding (tanah luas di y = -0,08).
    put(mat(h.wallKey, h.wallColor), new THREE.BoxGeometry(h.w, bodyH + 0.2, h.d), 0, (bodyH - 0.2) / 2, 0);

    // Atap limas: kerucut 4 sisi diputar 45 derajat (alas persegi sejajar sumbu), lalu diskala ke ukuran rumah.
    const roof = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    roof.rotateY(Math.PI / 4);
    roof.scale(h.w + 2 * H.OVERHANG, H.ROOF_H, h.d + 2 * H.OVERHANG);
    put(mat(h.roofKey, h.roofColor), roof, 0, bodyH + H.ROOF_H / 2, 0);

    // Pintu & jendela hanya di muka depan (+Z lokal).
    const fz = h.d / 2 + 0.03;
    put(mat('door', C.DOOR_COLOR), new THREE.BoxGeometry(1.0, 2.1, 0.08), 0, 1.05, fz);
    for (let f = 0; f < h.floors; f++) {
        const xs = f === 0 ? [-0.3, 0.3] : [-0.3, 0, 0.3];
        for (const k of xs) {
            put(mat('window', C.WINDOW_COLOR), new THREE.BoxGeometry(1.2, 1.1, 0.08), k * h.w, f * H.FLOOR_H + 1.7, fz);
        }
    }
}

export function buildSurroundings(world) {
    const group = new THREE.Group();
    group.name = 'surroundings';
    if (!C.ENABLED) return group;

    const ground = world.root.getObjectByName('ext_ground');
    if (!ground) {
        console.warn('[surroundings] ext_ground tidak ditemukan; lingkungan sekitar dilewati.');
        return group;
    }

    // Kotak tanah kos (sudah diskala ARCH.SCALE). Semua posisi dihitung relatif terhadap kotak ini.
    world.root.updateMatrixWorld(true);
    const gb = new THREE.Box3().setFromObject(ground);
    const c = gb.getCenter(new THREE.Vector3());

    const H = C.HOUSE;
    const SW = C.SIDEWALK;
    const Y = C.GROUND_Y;
    const R = C.GROUND_HALF;

    // Garis-garis acuan sumbu Z
    const roadNear = gb.max.z + SW.WIDTH;            // tepi jalan sisi kos (trotoar kos: gb.max.z .. roadNear)
    const roadFar = roadNear + C.ROAD.WIDTH;         // tepi jalan sisi seberang (trotoar seberang: roadFar .. +WIDTH)
    const zFarFront = roadFar + SW.WIDTH + SW.YARD;  // muka depan rumah seberang jalan
    const zSideFront = gb.max.z - C.SETBACK;         // muka depan rumah samping (sejajar kos)
    const zBackRear = gb.min.z - C.GAP;              // dinding belakang rumah belakang (sisi yang dekat kos)

    const rnd = mulberry(C.SEED);
    const bucket = createBucket();
    const houses = [];

    function makeSpecs(row, name) {
        const specs = [];
        for (let i = 0; i < row.count; i++) {
            const wi = Math.floor(rnd() * C.WALL_COLORS.length);
            const ri = Math.floor(rnd() * C.ROOF_COLORS.length);
            specs.push({
                row: name,
                w: H.W[0] + (H.W[1] - H.W[0]) * rnd(),
                d: row.D[0] + (row.D[1] - row.D[0]) * rnd(),
                floors: rnd() < H.TWO_FLOOR_CHANCE ? 2 : 1,
                wallKey: `wall${wi}`, wallColor: C.WALL_COLORS[wi],
                roofKey: `roof${ri}`, roofColor: C.ROOF_COLORS[ri],
            });
        }
        return specs;
    }
    const place = (spec, x, z, rotY) => {
        const h = { ...spec, x, z, rotY };
        houses.push(h);
        addHouse(bucket, h);
    };

    // Baris yang diratakan ke tengah tanah kos (arah X): seberang jalan & belakang.
    function centeredRow(name, zOf, rotY) {
        const specs = makeSpecs(C.ROWS[name], name);
        const total = specs.reduce((a, s) => a + s.w, 0) + Math.max(0, specs.length - 1) * H.SPACING;
        let cursor = c.x - total / 2;
        for (const s of specs) {
            place(s, cursor + s.w / 2, zOf(s), rotY);
            cursor += s.w + H.SPACING;
        }
    }
    // Baris tetangga samping: mulai dari celah di sisi tanah kos, tumbuh menjauhi kos (arah X).
    function sideRow(name, dir) {            // dir = -1 (barat) / +1 (timur)
        const specs = makeSpecs(C.ROWS[name], name);
        let cursor = dir < 0 ? gb.min.x - C.GAP : gb.max.x + C.GAP;
        for (const s of specs) {
            place(s, cursor + dir * s.w / 2, zSideFront - s.d / 2, 0);     // menghadap selatan, ke jalan
            cursor += dir * (s.w + H.SPACING);
        }
    }

    // Seberang jalan: menghadap jalan (utara, ke arah kos). Meluas ke selatan dari muka depannya.
    centeredRow('seberang', (s) => zFarFront + s.d / 2, Math.PI);
    // Belakang kos: membelakangi kos (muka depan ke utara, ke "jalan belakang" yang tidak digambar).
    centeredRow('belakang', (s) => zBackRear - s.d / 2, Math.PI);
    // Tetangga samping: arah yang sama dengan kos (menghadap jalan di selatan).
    sideRow('barat', -1);
    sideRow('timur', +1);

    // Jalan, marka, trotoar (digabung bersama rumah per material).
    const roadMat = mat('road', C.ROAD.COLOR, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const markMat = mat('mark', C.ROAD.MARK_COLOR, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const walkMat = mat('sidewalk', SW.COLOR);
    const roadMid = roadNear + C.ROAD.WIDTH / 2;

    bucket.add(roadMat, new THREE.PlaneGeometry(R * 2, C.ROAD.WIDTH).rotateX(FLAT).translate(c.x, Y + 0.03, roadMid));
    const step = C.ROAD.DASH + C.ROAD.DASH_GAP;
    for (let x = c.x - C.ROAD.MARK_HALF; x < c.x + C.ROAD.MARK_HALF; x += step) {
        bucket.add(markMat, new THREE.PlaneGeometry(C.ROAD.DASH, C.ROAD.MARK_W).rotateX(FLAT)
            .translate(x + C.ROAD.DASH / 2, Y + 0.05, roadMid));
    }
    // Trotoar = kotak rendah; dasarnya tenggelam sampai tanah luas, puncaknya SW.HEIGHT di atas y = 0.
    const walkH = SW.HEIGHT - Y;
    for (const zc of [gb.max.z + SW.WIDTH / 2, roadFar + SW.WIDTH / 2]) {
        bucket.add(walkMat, new THREE.BoxGeometry(R * 2, walkH, SW.WIDTH).translate(c.x, Y + walkH / 2, zc));
    }

    const stats = bucket.flush(group);

    // Tanah luas (satu bidang), di bawah ext_ground.
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2).rotateX(FLAT), mat('grass', C.GROUND_COLOR));
    grass.name = 'surr_ground';
    grass.position.set(c.x, Y, c.z);
    grass.userData.noMerge = true;
    group.add(grass);

    group.userData.houses = houses;
    group.userData.stats = { houses: houses.length, triangles: stats.triangles + 2, meshes: stats.meshes + 1 };
    return group;
}
