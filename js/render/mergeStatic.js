import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Gabung mesh statis per material (Fase F), dijalankan SETELAH collider dibangun.
//
// Mesh asli TIDAK dibuang, hanya tidak digambar (daun: visible=false; yang punya anak: material HIDDEN supaya
// anaknya, mis. pelat nomor, tetap tampil). Pencarian nama (room_floor, corr_wall_*, …), bbox, raycast penghalang
// interaksi, dan pembangunan ulang collider tetap memakai mesh asli.
// Geometri kit dibagi dengan cache kitLoader, jadi yang digabung adalah CLONE geometri (aturan tetap #3);
// clone sementara di-dispose, geometri asli tidak disentuh.
export const HIDDEN = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
HIDDEN.name = 'merged_hidden';

const _rel = new THREE.Matrix4();
const _inv = new THREE.Matrix4();

function attrSignature(g) {
    return Object.keys(g.attributes).sort().map((k) => `${k}:${g.attributes[k].itemSize}`).join(',')
        + (g.index ? '|i' : '|n') + (Object.keys(g.morphAttributes).length ? '|m' : '');
}

function flipWinding(g) {
    if (g.index) {
        const a = g.index.array;
        for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
        g.index.needsUpdate = true;
    } else {
        for (const attr of Object.values(g.attributes)) {
            const n = attr.itemSize, arr = attr.array;
            for (let v = 0; v < attr.count; v += 3) {
                for (let c = 0; c < n; c++) {
                    const i1 = (v + 1) * n + c, i2 = (v + 2) * n + c;
                    const t = arr[i1]; arr[i1] = arr[i2]; arr[i2] = t;
                }
            }
            attr.needsUpdate = true;
        }
    }
}

function effectivelyVisible(o, stop) {
    for (let q = o; q && q !== stop; q = q.parent) if (!q.visible) return false;
    return true;
}

// container: induk tempat mesh gabungan dipasang (geometri dalam ruang lokal container).
// Material transparan ikut digabung: kaca kit memakai satu material (warna & opacity sama), dan pencampuran "over"
// dua lapis identik tidak bergantung urutan, jadi urutan segitiga di dalam satu mesh gabungan tidak terlihat.
// skip(o): true → objek ini beserta seluruh turunannya tidak digabung (pintu, saklar, perabot, …).
export function mergeStatic(container, { skip = () => false, label = container.name, minGroup = 2 } = {}) {
    container.updateMatrixWorld(true);
    _inv.copy(container.matrixWorld).invert();
    const groups = new Map();
    const visit = (o) => {
        if (o !== container && skip(o)) return;
        if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.userData.merged
            && !(o.name && o.name.startsWith('col_')) && !o.userData.isCollider && !o.userData.noMerge
            && o.material && !Array.isArray(o.material) && o.material.visible !== false
            && o.geometry && o.geometry.attributes.position && effectivelyVisible(o, container)) {
            const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${attrSignature(o.geometry)}`;
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(o);
        }
        for (const c of o.children) visit(c);
    };
    visit(container);

    const merged = [];
    let before = 0;
    for (const list of groups.values()) {
        if (list.length < minGroup) continue;
        const geos = [];
        for (const o of list) {
            const g = o.geometry.clone();
            _rel.multiplyMatrices(_inv, o.matrixWorld);
            g.applyMatrix4(_rel);
            if (_rel.determinant() < 0) flipWinding(g);
            geos.push(g);
        }
        const mg = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (!mg) continue;                    // atribut tidak cocok: biarkan mesh asli
        const m = new THREE.Mesh(mg, list[0].material);
        m.name = `merged_${label}_${merged.length}`;
        m.castShadow = list[0].castShadow;
        m.receiveShadow = list[0].receiveShadow;
        Object.assign(m.userData, { merged: true, noCollide: true, preserveMaterials: true, mergedCount: list.length,
            sourceNames: list.map((o) => o.name), roomNumber: list[0].userData.roomNumber, floor: list[0].userData.floor });
        container.add(m);
        for (const o of list) {
            o.userData.mergedInto = m;
            o.userData.preserveMaterials = true;   // applyMaterials berikutnya tidak memunculkannya lagi
            if (o.children.length === 0) {
                // daun: cukup disembunyikan (renderer melewatinya sepenuhnya; raycast & Box3 tidak peduli visible)
                o.visible = false;
            } else {
                // punya anak (mis. pelat nomor): visible=false akan ikut menyembunyikan anak → material tak terlihat
                o.userData.origMaterial = o.material;
                o.material = HIDDEN;
                o.castShadow = false;
            }
        }
        before += list.length;
        merged.push(m);
    }
    return { merged, before, after: merged.length };
}

// Mesh yang tampil untuk sebuah mesh asli (mesh gabungannya bila sudah digabung).
export function displayMeshOf(o) { return (o && o.userData.mergedInto) || o; }

// Rencana penggabungan untuk seluruh kos: per kamar (tanpa perabot, pintu, saklar), per koridor, eksterior,
// tangga, pengisi lantai 2, dan dudukan lampu (satu mesh; bohlam tetap terpisah karena emisifnya diubah saklar).
export function mergeWorld(world) {
    const doorNodes = new Set(world.doors.map((d) => d.node));
    const interactive = (o) => doorNodes.has(o) || o.userData.isDoor || o.userData.isSwitch || o.userData.noMerge;
    const report = [];
    let before = 0, after = 0;
    const run = (container, opts) => {
        const r = mergeStatic(container, opts);
        before += r.before; after += r.after;
        report.push({ name: opts.label, before: r.before, after: r.after });
    };
    const roomGroups = new Set(world.roomGroups.map((rg) => rg.group));
    for (const rg of world.roomGroups) {
        run(rg.group, { label: `kamar_${rg.def.number}`, skip: (o) => o === rg.slotContainer || interactive(o) });
    }
    // isi daun pintu digabung di dalam node pintunya sendiri (ikut berputar bersama pintu)
    for (const d of world.doors) {
        run(d.node, { label: `pintu_${d.kind}_${d.roomNumber || ''}`, skip: (o) => o.userData.isSwitch || o.userData.noMerge });
    }
    for (const top of [...world.root.children]) {
        if (roomGroups.has(top) || top.name.startsWith('lamp_') || top.userData.merged) continue;
        run(top, { label: top.name || 'tanpa_nama', skip: interactive });
    }
    // dudukan lampu: satu mesh untuk semua grup lamp_* (bohlam punya material sendiri → tidak tergabung)
    run(world.root, { label: 'lampu', skip: (o) => o.parent === world.root && !o.name.startsWith('lamp_') });
    return { before, after, report };
}
