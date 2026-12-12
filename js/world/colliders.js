import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Aturan sumber collider (Fase B). Collider = mesh yang segitiganya masuk octree.
//  1. Collider kit arsitektur:   col_room_*, col_bath_*, col_r01_*, col_ext_*   (bukan bagian perabot)
//  2. Mesh visual tanpa collider: lantai/plafon, dinding & ujung koridor, tanah/kerikil halaman, planter,
//     pagar/gerbang, batang pohon, jalur keluar R01, kotak meteran & unit AC luar (kamera TPS juga butuh ini)
//  3. Collider buatan kode:      userData.isCollider (kotak perabot, pintu keluar, tangga, pagar, pengisi celah)
// Collider pintu (col_door_*) masuk doorOctree, bukan staticOctree.

const KIT_ARCH_COLLIDER_RE = /^col_(room|bath|r01|ext)_/;
const VISUAL_COLLIDER_RE = new RegExp('^(' + [
    '(room|bath|corr)_(floor|ceiling)',
    'corr_wall_.+', 'corr_end_.+',
    'ext_ground', 'ext_gravel', 'ext_planter', 'ext_fence_[LR]', 'ext_gate', 'ext_tree_trunk',
    'r01_exit_path', 'meter_box_\\d+', 'ac_out_\\d+',
].join('|') + ')$');

const COLLIDER_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
const _box = new THREE.Box3();
const _tmp = new THREE.Box3();
const _inv = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

export function isDoorColliderMesh(o) {
    return !!(o.isMesh && o.name && o.name.startsWith('col_door'));
}

export function isStaticColliderMesh(o) {
    if (!o.isMesh || !o.name) return false;
    if (o.userData.noCollide) return false;
    if (isDoorColliderMesh(o) || o.userData.isDoorCollider) return false;
    if (o.userData.isCollider) return true;
    if (o.userData.inFurniture) return false;         // col_* bawaan perabot tidak dipakai (lihat buildFurnitureCollider)
    return KIT_ARCH_COLLIDER_RE.test(o.name) || VISUAL_COLLIDER_RE.test(o.name);
}

export function collectStaticColliderMeshes(root) {
    const out = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
        if (!isStaticColliderMesh(o)) return;
        if (!isEffectivelyEnabled(o)) return;
        out.push(o);
    });
    return out;
}

// Objek yang leluhurnya ditandai userData.collisionDisabled (mis. lantai yang belum dibangun) dilewati.
function isEffectivelyEnabled(o) {
    for (let n = o; n; n = n.parent) if (n.userData && n.userData.collisionDisabled) return false;
    return true;
}

// Box3 semua mesh visual (bukan col_*) di bawah `root`, dinyatakan dalam ruang lokal `space`.
// bbox dari posisi verteks DASAR. geometry.boundingBox ikut menghitung morph target (baskom.glb: 1,21 × 1,84 m,
// padahal embernya 1,01 × 0,92 m), jadi tidak dipakai. Di-cache di geometry.userData: geometri dipakai bersama
// antar-clone, dan cache bbox tidak mengubah verteks.
const _bv = new THREE.Vector3();
export function geometryBaseBox(g) {
    if (g.userData.baseBox) return g.userData.baseBox;
    const box = new THREE.Box3();
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) box.expandByPoint(_bv.fromBufferAttribute(pos, i));
    g.userData.baseBox = box;
    return box;
}

export function visualBoxIn(root, space, target = new THREE.Box3()) {
    space.updateWorldMatrix(true, true);
    _inv.copy(space.matrixWorld).invert();
    target.makeEmpty();
    root.traverse((o) => {
        if (!o.isMesh || (o.name && o.name.startsWith('col_')) || o.userData.isCollider) return;
        _m.multiplyMatrices(_inv, o.matrixWorld);
        _tmp.copy(geometryBaseBox(o.geometry)).applyMatrix4(_m);
        target.union(_tmp);
    });
    return target;
}

function makeBoxCollider(box, name, extra = {}) {
    box.getSize(_size);
    box.getCenter(_center);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(_size.x, 0.01), Math.max(_size.y, 0.01), Math.max(_size.z, 0.01)), COLLIDER_MATERIAL);
    mesh.position.copy(_center);
    mesh.name = name;
    mesh.visible = false;
    mesh.userData.isCollider = true;
    Object.assign(mesh.userData, extra);
    return mesh;
}

// Collider perabot = kotak dari Box3 mesh visual di ruang lokal aset (ikut posisi/rotasi induk aset).
// `col_*` bawaan aset diperiksa: yang > BUILTIN_COLLIDER_MAX_RATIO × bbox visual dicatat sebagai rusak.
export function buildFurnitureCollider(asset, assetName, report) {
    const CC = CONFIG.COLLISION;
    const vis = visualBoxIn(asset, asset, new THREE.Box3());
    if (vis.isEmpty()) return null;
    const vsize = vis.getSize(new THREE.Vector3());

    _inv.copy(asset.matrixWorld).invert();
    asset.traverse((o) => {
        if (!o.isMesh || !o.name || !o.name.startsWith('col_')) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        _m.multiplyMatrices(_inv, o.matrixWorld);
        const s = _tmp.copy(o.geometry.boundingBox).applyMatrix4(_m).getSize(new THREE.Vector3());
        const ratio = Math.max(s.x / Math.max(vsize.x, 0.01), s.y / Math.max(vsize.y, 0.01), s.z / Math.max(vsize.z, 0.01));
        if (ratio > CC.BUILTIN_COLLIDER_MAX_RATIO && report) {
            report.set(o.name, { asset: assetName, size: s.toArray().map((v) => +v.toFixed(2)), visual: vsize.toArray().map((v) => +v.toFixed(2)), ratio: +ratio.toFixed(1) });
        }
    });

    if (vsize.y < CC.FURNITURE_COLLIDER_MIN_HEIGHT) return null; // keset dsb: tidak perlu collider
    const col = makeBoxCollider(vis, `col_gen_${assetName}`, { interactProxy: true, inFurniture: true });
    asset.add(col);
    return col;
}

// Pintu keluar (door_exit) tidak punya col_door_exit di kit → kotak dari bbox daun pintu, child daun (ikut berputar).
export function ensureDoorCollider(doorNode) {
    let has = false;
    doorNode.traverse((o) => { if (isDoorColliderMesh(o)) has = true; });
    if (has) return null;
    const box = visualBoxIn(doorNode, doorNode, new THREE.Box3());
    if (box.isEmpty()) return null;
    // tebalkan sisi tipis supaya kapsul cepat tidak menembus
    const s = box.getSize(new THREE.Vector3());
    const minT = CONFIG.COLLISION.DOOR_COLLIDER_MIN_THICKNESS;
    const axis = s.x < s.z ? 'x' : 'z';
    if (s[axis] < minT) { const c = (box.min[axis] + box.max[axis]) / 2; box.min[axis] = c - minT / 2; box.max[axis] = c + minT / 2; }
    const col = makeBoxCollider(box, `col_${doorNode.name}_gen`, { isDoorCollider: true });
    doorNode.add(col);
    return col;
}

export { COLLIDER_MATERIAL, makeBoxCollider };
