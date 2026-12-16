import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { CONFIG } from '../config.js';
import { collectStaticColliderMeshes, isDoorColliderMesh, ensureDoorCollider } from './colliders.js';

// Segitiga besar dipecah sampai sisi terpanjang ≤ MAX_EDGE. Octree three.js menaruh segitiga ke setiap
// sub-oktan yang diirisnya; segitiga raksasa (mis. ext_ground 16×35 m) membuat duplikasi meledak.
function addTriangleSubdivided(octree, a, b, c, depth, maxEdge2) {
    const ab = a.distanceToSquared(b), bc = b.distanceToSquared(c), ca = c.distanceToSquared(a);
    if (depth <= 0 || Math.max(ab, bc, ca) <= maxEdge2) {
        octree.addTriangle(new THREE.Triangle(a.clone(), b.clone(), c.clone()));
        return 1;
    }
    const mab = a.clone().add(b).multiplyScalar(0.5);
    const mbc = b.clone().add(c).multiplyScalar(0.5);
    const mca = c.clone().add(a).multiplyScalar(0.5);
    return addTriangleSubdivided(octree, a, mab, mca, depth - 1, maxEdge2)
        + addTriangleSubdivided(octree, mab, b, mbc, depth - 1, maxEdge2)
        + addTriangleSubdivided(octree, mca, mbc, c, depth - 1, maxEdge2)
        + addTriangleSubdivided(octree, mab, mbc, mca, depth - 1, maxEdge2);
}

// Bangun octree dari daftar mesh (koordinat dunia). `debugOut` menerima segitiga sumber untuk wireframe F4.
function octreeFromMeshes(meshes, debugOut) {
    const CC = CONFIG.COLLISION;
    const maxEdge2 = CC.MAX_TRIANGLE_EDGE * CC.MAX_TRIANGLE_EDGE;
    const octree = new Octree();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let count = 0;
    const badMeshes = new Set();
    for (const mesh of meshes) {
        mesh.updateWorldMatrix(true, false);
        let geom = mesh.geometry;
        let temp = false;
        if (geom.index !== null) { geom = geom.toNonIndexed(); temp = true; }
        const pos = geom.getAttribute('position');
        for (let i = 0; i < pos.count; i += 3) {
            a.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            b.fromBufferAttribute(pos, i + 1).applyMatrix4(mesh.matrixWorld);
            c.fromBufferAttribute(pos, i + 2).applyMatrix4(mesh.matrixWorld);
            // segitiga tak hingga/NaN memotong SEMUA oktan → Octree.split tidak pernah berhenti (halaman hang)
            if (!(Number.isFinite(a.x + a.y + a.z + b.x + b.y + b.z + c.x + c.y + c.z))) {
                if (!badMeshes.has(mesh.name)) { badMeshes.add(mesh.name); console.warn(`[collision] segitiga tidak hingga dilewati: ${mesh.name}`); }
                continue;
            }
            if (debugOut) debugOut.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
            count += addTriangleSubdivided(octree, a, b, c, CC.MAX_SUBDIV, maxEdge2);
        }
        if (temp) geom.dispose(); // hanya salinan non-indexed sementara; geometri bersama tidak disentuh
    }
    if (octree.triangles.length > 0) {
        // Octree.calcBox() hanya menambah margin 0,01 di sisi MIN. Segitiga yang tepat berada di bidang MAX
        // kotak akar bisa hilang dari semua sub-oktan karena galat pembulatan di Box3.intersectsTriangle
        // (terjadi pada muka timur semua pintu kamar: pintu bisa ditembus). Beri margin di sisi MAX juga,
        // dengan angka "ganjil" supaya bidang belah tidak jatuh tepat di koordinat bulat geometri.
        octree.bounds.max.addScalar(CC.OCTREE_MAX_PAD);
        octree.build();
    }
    octree.triangleCount = count;
    return octree;
}

function doorColliderMeshes(doorNode) {
    const out = [];
    doorNode.traverse((o) => { if (isDoorColliderMesh(o)) out.push(o); });
    return out;
}

// Tiga octree:
//   staticOctree    arsitektur (dinding, lantai, tanah, tangga…) — dibangun sekali saat muat
//   furnitureOctree kotak collider perabot — dibangun ulang saat isi kamar diacak (R), cepat
//   doorOctree      collider pintu yang tertutup penuh — dibangun ulang saat pintu mulai membuka/selesai menutup
export function createCollisionSystem(world) {
    for (const d of world.doors) ensureDoorCollider(d.node);

    const listeners = new Set();
    const notify = () => { for (const fn of listeners) fn(); };
    const isFurnitureCol = (o) => !!o.userData.inFurniture;
    const sys = {
        staticOctree: new Octree(),
        furnitureOctree: new Octree(),
        doorOctree: new Octree(),
        debugTriangles: { static: [], doors: [] },
        _dbgArch: [], _dbgFurn: [],
        stats: { staticMeshes: 0, staticTriangles: 0, staticBuildMs: 0, furnitureMeshes: 0, furnitureTriangles: 0, furnitureBuildMs: 0, doorTriangles: 0 },
        rebuildStatic() {
            const t0 = performance.now();
            world.root.updateMatrixWorld(true);
            const meshes = collectStaticColliderMeshes(world.root).filter((o) => !isFurnitureCol(o));
            const dbg = [];
            this.staticOctree = octreeFromMeshes(meshes, dbg);
            this._dbgArch = dbg;
            this.debugTriangles.static = dbg.concat(this._dbgFurn);
            this.stats.staticMeshes = meshes.length;
            this.stats.staticTriangles = this.staticOctree.triangleCount;
            this.stats.staticBuildMs = +(performance.now() - t0).toFixed(1);
            notify();
        },
        rebuildFurniture() {
            const t0 = performance.now();
            world.root.updateMatrixWorld(true);
            const meshes = collectStaticColliderMeshes(world.root).filter(isFurnitureCol);
            const dbg = [];
            this.furnitureOctree = octreeFromMeshes(meshes, dbg);
            this._dbgFurn = dbg;
            this.debugTriangles.static = this._dbgArch.concat(dbg);
            this.stats.furnitureMeshes = meshes.length;
            this.stats.furnitureTriangles = this.furnitureOctree.triangleCount;
            this.stats.furnitureBuildMs = +(performance.now() - t0).toFixed(1);
            notify();
        },
        rebuildDoors() {
            world.root.updateMatrixWorld(true);
            const meshes = [];
            for (const d of world.doors) {
                const closed = d.target === 0 && d.t <= 0.001;
                if (closed && !d.disabled) meshes.push(...doorColliderMeshes(d.node));
            }
            const dbg = [];
            this.doorOctree = octreeFromMeshes(meshes, dbg);
            this.debugTriangles.doors = dbg;
            this.stats.doorTriangles = this.doorOctree.triangleCount;
            notify();
        },
        octrees() { return [this.staticOctree, this.furnitureOctree, this.doorOctree]; },
        onRebuild(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
    sys.rebuildStatic();
    sys.rebuildFurniture();
    sys.rebuildDoors();
    return sys;
}
