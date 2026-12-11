import * as THREE from 'three';
import { OctreeHelper } from 'three/addons/helpers/OctreeHelper.js';
import { CONFIG } from '../config.js';

// F4: tampilkan collider. Isinya OctreeHelper (kotak node octree, pola games_fps) untuk staticOctree
// dan doorOctree, ditambah wireframe segitiga collider yang sebenarnya masuk ke octree.
export function createColliderView(scene, collision) {
    const group = new THREE.Group();
    group.name = 'debug_colliders';
    group.visible = false;
    scene.add(group);

    const wireMat = (color) => new THREE.MeshBasicMaterial({
        color, wireframe: true, transparent: true, opacity: 0.45, depthTest: false, toneMapped: false,
    });
    const staticWire = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(CONFIG.DEBUG.COLLIDER_WIRE_COLOR));
    const doorWire = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(CONFIG.DEBUG.DOOR_WIRE_COLOR));
    staticWire.renderOrder = doorWire.renderOrder = 999;
    staticWire.frustumCulled = doorWire.frustumCulled = false;
    group.add(staticWire, doorWire);

    let staticHelper = null;
    let doorHelper = null;

    function setPositions(mesh, arr) {
        mesh.geometry.dispose();
        const g = new THREE.BufferGeometry();
        if (arr && arr.length) g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
        mesh.geometry = g;
    }

    function refresh() {
        if (!group.visible) return;
        if (staticHelper) { group.remove(staticHelper); staticHelper.geometry.dispose(); }
        if (doorHelper) { group.remove(doorHelper); doorHelper.geometry.dispose(); }
        staticHelper = new OctreeHelper(collision.staticOctree, CONFIG.DEBUG.OCTREE_HELPER_COLOR);
        doorHelper = new OctreeHelper(collision.doorOctree, CONFIG.DEBUG.DOOR_WIRE_COLOR);
        staticHelper.material.transparent = doorHelper.material.transparent = true;
        staticHelper.material.opacity = 0.25;
        doorHelper.material.opacity = 0.5;
        group.add(staticHelper, doorHelper);
        setPositions(staticWire, collision.debugTriangles.static);
        setPositions(doorWire, collision.debugTriangles.doors);
    }

    collision.onRebuild(refresh);

    return {
        group,
        get visible() { return group.visible; },
        toggle(force) {
            group.visible = force === undefined ? !group.visible : !!force;
            refresh();
            return group.visible;
        },
    };
}
