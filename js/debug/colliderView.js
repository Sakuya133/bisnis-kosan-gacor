import * as THREE from 'three';
import { OctreeHelper } from 'three/addons/helpers/OctreeHelper.js';
import { CONFIG } from '../config.js';

// F4: tampilkan collider. Mode bergiliran: "dekat" (segitiga collider ≤ NEAR m dari kamera) → "semua"
// (+ OctreeHelper, kotak node octree seperti games_fps) → mati. Warna: cyan = statis & perabot,
// magenta = pintu tertutup (doorOctree). Wireframe digambar tanpa depth test supaya terlihat menembus dinding.
export function createColliderView(scene, collision, camera) {
    const D = CONFIG.DEBUG;
    const group = new THREE.Group();
    group.name = 'debug_colliders';
    group.visible = false;
    scene.add(group);

    const wireMat = (color) => new THREE.MeshBasicMaterial({
        color, wireframe: true, transparent: true, opacity: 0.55, depthTest: false, toneMapped: false,
    });
    const staticWire = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(D.COLLIDER_WIRE_COLOR));
    const doorWire = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(D.DOOR_WIRE_COLOR));
    staticWire.renderOrder = doorWire.renderOrder = 999;
    staticWire.frustumCulled = doorWire.frustumCulled = false;
    group.add(staticWire, doorWire);

    let helpers = [];
    let mode = 0; // 0 mati, 1 dekat, 2 semua
    let timer = 0;

    function setPositions(mesh, arr, near) {
        mesh.geometry.dispose();
        const g = new THREE.BufferGeometry();
        let src = arr || [];
        if (near && src.length) {
            const p = camera.position, r2 = D.COLLIDER_NEAR * D.COLLIDER_NEAR;
            const out = [];
            for (let i = 0; i < src.length; i += 9) {
                const cx = (src[i] + src[i + 3] + src[i + 6]) / 3 - p.x;
                const cy = (src[i + 1] + src[i + 4] + src[i + 7]) / 3 - p.y;
                const cz = (src[i + 2] + src[i + 5] + src[i + 8]) / 3 - p.z;
                if (cx * cx + cy * cy + cz * cz <= r2) for (let k = 0; k < 9; k++) out.push(src[i + k]);
            }
            src = out;
        }
        if (src.length) g.setAttribute('position', new THREE.Float32BufferAttribute(src, 3));
        mesh.geometry = g;
    }

    function refresh() {
        if (mode === 0) return;
        for (const h of helpers) { group.remove(h); h.geometry.dispose(); }
        helpers = [];
        if (mode === 2) {
            const a = new OctreeHelper(collision.staticOctree, D.OCTREE_HELPER_COLOR);
            const b = new OctreeHelper(collision.furnitureOctree, D.OCTREE_HELPER_COLOR);
            const c = new OctreeHelper(collision.doorOctree, D.DOOR_WIRE_COLOR);
            for (const h of [a, b, c]) { h.material.transparent = true; h.material.opacity = 0.25; group.add(h); helpers.push(h); }
        }
        setPositions(staticWire, collision.debugTriangles.static, mode === 1);
        setPositions(doorWire, collision.debugTriangles.doors, mode === 1);
    }

    collision.onRebuild(refresh);

    return {
        group,
        get mode() { return mode; },
        get visible() { return mode !== 0; },
        // Tanpa argumen: mode berikutnya. Dengan angka: set mode langsung.
        toggle(force) {
            mode = force === undefined ? (mode + 1) % 3 : force;
            group.visible = mode !== 0;
            refresh();
            return ['mati', 'dekat', 'semua'][mode];
        },
        update(dt) {
            if (mode !== 1) return;
            timer += dt;
            if (timer >= 0.5) { timer = 0; refresh(); }
        },
    };
}
