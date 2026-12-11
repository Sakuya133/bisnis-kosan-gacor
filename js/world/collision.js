import * as THREE from 'three';
import { Octree } from 'three/addons/math/Octree.js';
import { collectStaticColliderMeshes } from './assembleKos.js';

const MAX_EDGE2 = 2.0 * 2.0;
const MAX_SUBDIV = 7;

function addTriangleSubdivided(octree, a, b, c, depth) {
    const ab = a.distanceToSquared(b), bc = b.distanceToSquared(c), ca = c.distanceToSquared(a);
    if (depth <= 0 || Math.max(ab, bc, ca) <= MAX_EDGE2) {
        octree.addTriangle(new THREE.Triangle(a.clone(), b.clone(), c.clone()));
        return;
    }
    const mab = a.clone().add(b).multiplyScalar(0.5);
    const mbc = b.clone().add(c).multiplyScalar(0.5);
    const mca = c.clone().add(a).multiplyScalar(0.5);
    addTriangleSubdivided(octree, a, mab, mca, depth - 1);
    addTriangleSubdivided(octree, mab, b, mbc, depth - 1);
    addTriangleSubdivided(octree, mca, mbc, c, depth - 1);
    addTriangleSubdivided(octree, mab, mbc, mca, depth - 1);
}

// Bangun octree dari daftar mesh (koordinat dunia). `debugOut` (opsional) menerima posisi
// segitiga sumber untuk wireframe F4.
function octreeFromMeshes(meshes, debugOut) {
    const octree = new Octree();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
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
            if (debugOut) debugOut.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
            addTriangleSubdivided(octree, a, b, c, MAX_SUBDIV);
        }
        if (temp) geom.dispose();
    }
    if (octree.triangles.length > 0) octree.build();
    return octree;
}

function doorColliderMeshes(doorNode) {
    const out = [];
    doorNode.traverse((o) => { if (o.isMesh && o.name.startsWith('col_door')) out.push(o); });
    return out;
}

export function createCollisionSystem(world) {
    const listeners = new Set();
    const notify = () => { for (const fn of listeners) fn(); };
    const sys = {
        staticOctree: new Octree(),
        doorOctree: new Octree(),
        debugTriangles: { static: [], doors: [] },
        rebuildStatic() {
            world.root.updateMatrixWorld(true);
            const dbg = [];
            this.staticOctree = octreeFromMeshes(collectStaticColliderMeshes(world), dbg);
            this.debugTriangles.static = dbg;
            notify();
        },
        rebuildDoors() {
            world.root.updateMatrixWorld(true);
            const meshes = [];
            for (const d of world.doors) {
                const closed = d.target === 0 && d.t <= 0.001;
                if (closed) meshes.push(...doorColliderMeshes(d.node));
            }
            const dbg = [];
            this.doorOctree = octreeFromMeshes(meshes, dbg);
            this.debugTriangles.doors = dbg;
            notify();
        },
        octrees() { return [this.staticOctree, this.doorOctree]; },
        onRebuild(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    };
    sys.rebuildStatic();
    sys.rebuildDoors();
    return sys;
}
