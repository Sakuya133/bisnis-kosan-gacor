import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG } from '../config.js';

// Geometri prosedural (Fase E): kotak dengan UV skala dunia, balok miring, pagar, collider kotak/bidang.
// Mesh visual hanya diberi userData.materialKey; materialnya dipasang applyMaterials (materials.js) supaya
// satu material dipakai bersama dengan arsitektur kit.

const COLLIDER_MAT = new THREE.MeshBasicMaterial({ visible: false });
const PLACEHOLDER = new THREE.MeshBasicMaterial({ color: 0xff00ff });

// BoxGeometry dengan UV skala dunia (1 unit UV = 1 m) supaya tekstur tidak melar di kotak panjang.
// Urutan muka BoxGeometry: +x, −x, +y, −y, +z, −z (4 verteks per muka).
export function boxGeo(sx, sy, sz, cx = 0, cy = 0, cz = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    const uv = g.attributes.uv;
    const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let f = 0; f < 6; f++) {
        for (let i = 0; i < 4; i++) {
            const k = f * 4 + i;
            uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]);
        }
    }
    g.translate(cx, cy, cz);
    return g;
}

// Kotak dari sudut min/max [x, y, z] (dunia).
export function boxMinMax(min, max) {
    return boxGeo(max[0] - min[0], max[1] - min[1], max[2] - min[2],
        (min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
}

// Balok penampang t×t dari titik a ke b (arah bebas), mis. pegangan tangga miring.
const _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _upZ = new THREE.Vector3(0, 0, 1);
export function beamGeo(a, b, t) {
    _a.fromArray(a); _b.fromArray(b);
    const len = _a.distanceTo(_b);
    const g = boxGeo(t, t, len);
    const dir = _b.clone().sub(_a).normalize();
    _m.lookAt(_a, _b, Math.abs(dir.y) > 0.99 ? _upZ : _up);
    g.applyMatrix4(_m);          // sumbu −Z lokal → arah a→b; kotak simetris, jadi tanda tidak penting
    g.translate((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2);
    return g;
}

export function merge(geos) {
    const g = mergeGeometries(geos, false);
    for (const x of geos) x.dispose();          // geometri sementara milik kode ini (bukan cache kitLoader)
    return g;
}

export function visualMesh(name, geo, materialKey, extra = {}) {
    const m = new THREE.Mesh(geo, PLACEHOLDER);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    Object.assign(m.userData, { materialKey, procedural: true }, extra);
    return m;
}

// Collider kotak tak terlihat (masuk staticOctree lewat userData.isCollider).
export function colliderBox(name, min, max, extra = {}) {
    const m = new THREE.Mesh(boxMinMax(min, max), COLLIDER_MAT);
    m.name = name;
    m.visible = false;
    Object.assign(m.userData, { isCollider: true, procedural: true }, extra);
    return m;
}

// Collider bidang (quad) dari 4 titik dunia berurutan. Normal selalu diarahkan ke atas: Octree three.js
// mendorong kapsul searah normal segitiga, jadi bidang yang menghadap ke bawah justru menarik pemain menembusnya.
export function colliderQuad(name, p0, p1, p2, p3, extra = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p3], 3));
    const n = new THREE.Vector3().subVectors(new THREE.Vector3(...p1), new THREE.Vector3(...p0))
        .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...p2), new THREE.Vector3(...p0)));
    g.setIndex(n.y >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, COLLIDER_MAT);
    m.name = name;
    m.visible = false;
    Object.assign(m.userData, { isCollider: true, procedural: true }, extra);
    return m;
}

// Pagar lurus dari a=[x,z] ke b=[x,z] di lantai y0: tiang tiap ≤ POST_SPACING, pegangan atas & tengah.
// Mengembalikan daftar geometri (digabung pemanggil) + collider kotak setinggi COLLIDER_HEIGHT.
export function railing(name, a, b, y0, { height = CONFIG.RAILING.HEIGHT, thick = 0.08 } = {}) {
    const R = CONFIG.RAILING;
    const t = R.BAR;
    const geos = [];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / R.POST_SPACING));
    for (let i = 0; i <= n; i++) {
        const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n;
        geos.push(boxGeo(t, height, t, x, y0 + height / 2, z));
    }
    geos.push(beamGeo([a[0], y0 + height, a[1]], [b[0], y0 + height, b[1]], t * 1.2));
    geos.push(beamGeo([a[0], y0 + height * 0.5, a[1]], [b[0], y0 + height * 0.5, b[1]], t * 0.6));
    geos.push(beamGeo([a[0], y0 + 0.08, a[1]], [b[0], y0 + 0.08, b[1]], t * 0.6));
    const h = thick / 2;
    const min = [Math.min(a[0], b[0]) - h, y0, Math.min(a[1], b[1]) - h];
    const max = [Math.max(a[0], b[0]) + h, y0 + R.COLLIDER_HEIGHT, Math.max(a[1], b[1]) + h];
    return { geos, collider: colliderBox(`col_proc_${name}`, min, max, { isRailing: true }) };
}
