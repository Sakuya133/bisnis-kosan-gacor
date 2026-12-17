import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getMaterial } from './materials.js';
import { plasterTexture, wallpaperTexture, sheetTexture } from './textures.js';

// Kustomisasi kamar (Fase H): cat/wallpaper dinding + seprai, per kamar, tersimpan di localStorage.
//
// Dinding kit adalah bidang TANPA TEBAL yang dipakai bersama: dinding utara kamar k sekaligus dinding selatan kamar
// k+1, dinding timur = dinding koridor, dinding barat = dinding KM; semuanya memakai satu material bersama
// `wallDefault` (DoubleSide) dan sudah digabung per material (Fase F). Mewarnai material itu akan mewarnai semua
// kamar sekaligus. Karena itu tiap kamar mendapat LAPISAN CAT sendiri:
//   - salinan segitiga dinding milik kamar (room_wall_*, rNN_wall_S; termasuk lubang pintu/jendela/boven), plus
//     persegi penuh untuk sisi yang dindingnya milik tetangga (selatan kamar 02–04/06–08, pengisi lantai 2 di 05);
//   - winding diputar supaya semua normal menghadap ke dalam kamar; material FrontSide → hanya terlihat dari dalam;
//   - berada di bidang yang sama dengan dinding asli dan menang uji kedalaman lewat polygonOffset;
//   - UV dalam meter (u sepanjang dinding dari kiri ke kanan bila dilihat dari dalam, v = tinggi).
// Material lapisan = wallDefault.clone() per kamar (room.custom.wallMat). Seprai: material kain kasur dari kitLoader
// adalah material BERSAMA → per kamar dibuat clone (room.custom.sheetMats[]), map diganti tekstur prosedural.
const CU = CONFIG.CUSTOM;
export const WALL_OPTIONS = CU.WALL_OPTIONS;
export const SHEET_OPTIONS = CU.SHEET_OPTIONS;
const wallOpt = (id) => WALL_OPTIONS.find((o) => o.id === id) || null;
const sheetOpt = (id) => SHEET_OPTIONS.find((o) => o.id === id) || null;

const OWN_WALL_RE = /^(room_wall_|r\d+_wall_)/;

function findMesh(root, name) {
    let m = null;
    root.traverse((o) => { if (!m && o.isMesh && o.name === name) m = o; });
    return m;
}

// Lapisan cat kamar dalam koordinat dunia → { positions, normals, uvs }
function paintGeometry(rg, inner) {
    const pos = [], nor = [], uv = [];
    const c = inner.getCenter(new THREE.Vector3());
    const y0 = inner.min.y;
    const up = new THREE.Vector3(0, 1, 0);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    const n = new THREE.Vector3(), right = new THREE.Vector3();
    const sides = { minX: false, maxX: false, minZ: false, maxZ: false };
    const EPS = 0.03;

    const pushTri = (p0, p1, p2, inward) => {
        right.crossVectors(up, inward);                       // kanan pengamat yang menghadap dinding dari dalam
        for (const p of [p0, p1, p2]) {
            pos.push(p.x, p.y, p.z);
            nor.push(inward.x, inward.y, inward.z);
            uv.push(p.dot(right), p.y - y0);
        }
    };

    const pieces = [];
    rg.group.traverse((o) => {
        if (o.isMesh && !o.userData.merged && OWN_WALL_RE.test(o.name)) pieces.push(o);
    });
    rg.group.updateMatrixWorld(true);
    for (const m of pieces) {
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();   // geometri kit dibagi: salin
        g.applyMatrix4(m.matrixWorld);
        const box = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
        const size = box.getSize(new THREE.Vector3());
        const inward = new THREE.Vector3();
        if (size.x < 0.02) {
            const x = (box.min.x + box.max.x) / 2;
            inward.set(Math.sign(c.x - x), 0, 0);
            if (Math.abs(x - inner.min.x) < EPS) sides.minX = true;
            if (Math.abs(x - inner.max.x) < EPS) sides.maxX = true;
        } else if (size.z < 0.02) {
            const z = (box.min.z + box.max.z) / 2;
            inward.set(0, 0, Math.sign(c.z - z));
            if (Math.abs(z - inner.min.z) < EPS) sides.minZ = true;
            if (Math.abs(z - inner.max.z) < EPS) sides.maxZ = true;
        } else continue;                                       // bukan bidang dinding tipis
        const P = g.attributes.position;
        for (let i = 0; i < P.count; i += 3) {
            const p0 = new THREE.Vector3().fromBufferAttribute(P, i);
            const p1 = new THREE.Vector3().fromBufferAttribute(P, i + 1);
            const p2 = new THREE.Vector3().fromBufferAttribute(P, i + 2);
            n.crossVectors(a.subVectors(p1, p0), d.subVectors(p2, p0));
            if (n.lengthSq() < 1e-12) continue;
            if (n.dot(inward) >= 0) pushTri(p0, p1, p2, inward);
            else pushTri(p0, p2, p1, inward);
        }
        g.dispose();
    }

    // sisi tanpa potongan dinding milik kamar ini (dinding tetangga / pengisi lantai 2): persegi penuh, tanpa lubang
    const quad = (pA, pB, pC, pD, inward) => { pushTri(pA, pB, pC, inward); pushTri(pA, pC, pD, inward); };
    const { min, max } = inner;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    if (!sides.maxZ) quad(V(max.x, min.y, max.z), V(min.x, min.y, max.z), V(min.x, max.y, max.z), V(max.x, max.y, max.z), V(0, 0, -1));
    if (!sides.minZ) quad(V(min.x, min.y, min.z), V(max.x, min.y, min.z), V(max.x, max.y, min.z), V(min.x, max.y, min.z), V(0, 0, 1));
    if (!sides.maxX) quad(V(max.x, min.y, min.z), V(max.x, min.y, max.z), V(max.x, max.y, max.z), V(max.x, max.y, min.z), V(-1, 0, 0));
    if (!sides.minX) quad(V(min.x, min.y, max.z), V(min.x, min.y, min.z), V(min.x, max.y, min.z), V(min.x, max.y, max.z), V(1, 0, 0));
    // segitiga yang dibuat quad() ber-winding CCW dilihat dari dalam bila urutan titiknya benar; perbaiki bila tidak
    for (let i = 0; i < pos.length; i += 9) {
        const p0 = V(pos[i], pos[i + 1], pos[i + 2]), p1 = V(pos[i + 3], pos[i + 4], pos[i + 5]), p2 = V(pos[i + 6], pos[i + 7], pos[i + 8]);
        n.crossVectors(a.subVectors(p1, p0), d.subVectors(p2, p0));
        if (n.dot(V(nor[i], nor[i + 1], nor[i + 2])) < 0) {
            for (const arr of [pos, nor]) for (let k = 0; k < 3; k++) { const t = arr[i + 3 + k]; arr[i + 3 + k] = arr[i + 6 + k]; arr[i + 6 + k] = t; }
            const j = (i / 9) * 6;
            for (let k = 0; k < 2; k++) { const t = uv[j + 2 + k]; uv[j + 2 + k] = uv[j + 4 + k]; uv[j + 4 + k] = t; }
        }
    }
    return { pos, nor, uv, sides };
}

export function createRoomCustomizer(world, { onChange } = {}) {
    const rooms = new Map();         // nomor kamar → rg
    const wallBase = getMaterial('wallDefault');

    for (const rg of world.roomGroups) {
        const n = rg.def.number;
        const floor = findMesh(rg.group, 'room_floor');
        const wallN = findMesh(rg.group, 'room_wall_N');
        if (!floor || !wallN) { console.warn(`[custom] kamar ${n}: room_floor/room_wall_N tidak ada`); continue; }
        const fb = new THREE.Box3().setFromObject(floor);
        const top = new THREE.Box3().setFromObject(wallN).max.y;
        const inner = new THREE.Box3(new THREE.Vector3(fb.min.x, fb.max.y, fb.min.z), new THREE.Vector3(fb.max.x, top, fb.max.z));

        const { pos, nor, uv, sides } = paintGeometry(rg, inner);
        // koordinat dunia → lokal grup kamar
        const inv = new THREE.Matrix4().copy(rg.group.matrixWorld).invert();
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.applyMatrix4(inv);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();

        const wallMat = wallBase.clone();                    // material bersama tidak diubah
        wallMat.name = `dinding_kamar_${n}`;
        wallMat.side = THREE.FrontSide;
        wallMat.polygonOffset = true;
        wallMat.polygonOffsetFactor = CU.POLYGON_OFFSET.FACTOR;
        wallMat.polygonOffsetUnits = CU.POLYGON_OFFSET.UNITS;
        const paintMesh = new THREE.Mesh(geo, wallMat);
        paintMesh.name = `cat_kamar_${n}`;
        paintMesh.castShadow = false;
        paintMesh.receiveShadow = true;
        paintMesh.visible = false;
        paintMesh.userData = { noCollide: true, noMerge: true, isRoomPaint: true, roomNumber: n, floor: rg.def.floor || 1 };

        const container = new THREE.Group();
        container.name = `custom_${n}`;
        container.userData = { noMerge: true, floor: rg.def.floor || 1 };
        container.add(paintMesh);
        rg.group.add(container);
        rg.customContainer = container;                      // ikut culling zona (zones.js)

        rg.custom = {
            wall: null, sheet: null, wallMat, sheetMats: [], paintMesh, inner,
            sides, triangles: pos.length / 9,
            wallTarget: { isRoomWallTarget: true, userData: { isRoomWall: true, roomNumber: n } },
        };
        rooms.set(n, rg);
    }

    // ------------------------------------------------------------ dinding
    function applyWall(rg, id) {
        const c = rg.custom, opt = wallOpt(id);
        c.wall = opt ? opt.id : null;
        if (!opt) { c.paintMesh.visible = false; return; }
        const map = opt.type === 'wallpaper' ? wallpaperTexture(opt) : plasterTexture();
        c.wallMat.color.set(opt.type === 'wallpaper' ? '#ffffff' : opt.color);
        if (c.wallMat.map !== map) { c.wallMat.map = map; c.wallMat.needsUpdate = true; }
        c.paintMesh.visible = true;
    }

    // ------------------------------------------------------------ seprai
    function sheetMeshes(rg) {
        const out = [];
        rg.slotContainer.traverse((o) => {
            if (!o.isMesh) return;
            const orig = o.userData.sheetOrig || o.material;
            if (orig && !Array.isArray(orig) && CU.SHEET_MATERIALS[orig.name]) out.push(o);
        });
        return out;
    }

    function cloneFor(rg, orig) {
        let m = rg.custom.sheetMats.find((x) => x.userData.srcUuid === orig.uuid);
        if (!m) {
            m = orig.clone();
            m.name = `${orig.name} · kamar ${rg.def.number}`;
            m.userData = { ...m.userData, srcUuid: orig.uuid, roomNumber: rg.def.number };
            // normal & roughness map kain asli (Fabric055) membawa pola kotak gingham — seprai "polos" akan tetap
            // tampak berkotak. Clone memakai kain matte tanpa kedua map itu; tekstur anyaman ada di map warna.
            // (Map asli tidak di-dispose: masih dipakai material bersama.)
            m.normalMap = null;
            m.roughnessMap = null;
            if ('roughness' in m) m.roughness = CU.SHEET_ROUGHNESS;
            rg.custom.sheetMats.push(m);
        }
        return m;
    }

    function applySheet(rg, id) {
        const c = rg.custom, opt = sheetOpt(id);
        c.sheet = opt ? opt.id : null;
        for (const mesh of sheetMeshes(rg)) {
            if (!mesh.userData.sheetOrig) mesh.userData.sheetOrig = mesh.material;
            const orig = mesh.userData.sheetOrig;
            if (!opt) { mesh.material = orig; continue; }
            const m = cloneFor(rg, orig);
            const uvInfo = CU.SHEET_MATERIALS[orig.name];
            const map = sheetTexture(opt, uvInfo);
            if (m.map !== map) { m.map = map; m.needsUpdate = true; }
            mesh.material = m;
        }
    }

    // ------------------------------------------------------------ simpan / muat
    function save() {
        const data = { v: 1, rooms: {} };
        for (const [n, rg] of rooms) {
            if (rg.custom.wall || rg.custom.sheet) data.rooms[n] = { wall: rg.custom.wall, sheet: rg.custom.sheet };
        }
        try {
            localStorage.setItem(CU.STORAGE_KEY, JSON.stringify(data));
            return true;
        } catch (e) {
            console.warn('[custom] gagal menyimpan kustomisasi:', e && e.message);
            return false;
        }
    }

    function readStored() {
        try {
            const raw = localStorage.getItem(CU.STORAGE_KEY);
            if (!raw) return {};
            const d = JSON.parse(raw);
            return d && typeof d.rooms === 'object' && d.rooms ? d.rooms : {};
        } catch (e) {
            console.warn('[custom] data kustomisasi rusak, diabaikan:', e && e.message);
            return {};
        }
    }

    function load() {
        const stored = readStored();
        for (const [n, rg] of rooms) {
            const s = stored[n] || {};
            applyWall(rg, wallOpt(s.wall) ? s.wall : null);
            applySheet(rg, sheetOpt(s.sheet) ? s.sheet : null);
        }
    }

    const api = {
        rooms,
        wallOptions: WALL_OPTIONS,
        sheetOptions: SHEET_OPTIONS,
        get(n) { const rg = rooms.get(n); return rg ? { wall: rg.custom.wall, sheet: rg.custom.sheet } : null; },
        room(n) { return rooms.get(n) || null; },
        // id null = kembali ke bawaan. persist: tulis localStorage
        setWall(n, id, { persist = true } = {}) {
            const rg = rooms.get(n);
            if (!rg) return false;
            applyWall(rg, id);
            if (persist) save();
            if (onChange) onChange({ room: n, kind: 'wall', id: rg.custom.wall });
            return true;
        },
        setSheet(n, id, { persist = true } = {}) {
            const rg = rooms.get(n);
            if (!rg) return false;
            applySheet(rg, id);
            if (persist) save();
            if (onChange) onChange({ room: n, kind: 'sheet', id: rg.custom.sheet });
            return true;
        },
        // perabot dibangun ulang (R / replan): mesh kasur baru memakai material bersama lagi → pasang ulang clone
        reapply() { for (const rg of rooms.values()) applySheet(rg, rg.custom.sheet); },
        load, save, readStored,
        resetAll({ persist = true } = {}) {
            for (const rg of rooms.values()) { applyWall(rg, null); applySheet(rg, null); }
            if (persist) save();
        },
        // kamar yang memuat titik p (kotak dalam kamar), atau null
        roomAt(p, pad = 0.05) {
            for (const rg of rooms.values()) {
                const b = rg.custom.inner;
                if (p.x >= b.min.x - pad && p.x <= b.max.x + pad && p.z >= b.min.z - pad && p.z <= b.max.z + pad
                    && p.y >= b.min.y - 0.3 && p.y <= b.max.y) return rg;
            }
            return null;
        },
        // dipanggil interaksi saat sinar mengenai collider dinding duluan: dinding kamar tempat kepala pemain berada?
        pickWall(point, head) {
            const rg = api.roomAt(head);
            if (!rg) return null;
            const b = rg.custom.inner, P = CU.WALL_PICK_PAD;
            const inside = point.x >= b.min.x - P && point.x <= b.max.x + P && point.z >= b.min.z - P && point.z <= b.max.z + P
                && point.y >= b.min.y - 0.1 && point.y <= b.max.y + 0.1;
            return inside ? rg.custom.wallTarget : null;
        },
    };
    load();
    return api;
}
