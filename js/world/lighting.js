import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Cahaya: hemisphere + matahari (bayangan) + PointLight per empty light_* (posisi dunia, sudah ikut ARCH.SCALE).
export function setupLighting(scene, world) {
    const L = CONFIG.LIGHTING;
    const S = CONFIG.ARCH.SCALE;

    const hemi = new THREE.HemisphereLight(L.HEMI.sky, L.HEMI.ground, L.HEMI.intensity);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(L.SUN.color, L.SUN.intensity);
    sun.position.set(L.SUN.pos[0] * S, L.SUN.pos[1], L.SUN.pos[2] * S);
    sun.castShadow = true;
    sun.shadow.mapSize.set(L.SUN.mapSize, L.SUN.mapSize);
    const cam = sun.shadow.camera;
    const e = L.SUN.extent * S;
    cam.near = L.SUN.near; cam.far = L.SUN.far;
    cam.left = -e; cam.right = e; cam.top = e; cam.bottom = -e;
    sun.shadow.bias = L.SUN.bias;
    sun.shadow.normalBias = L.SUN.normalBias;

    sun.target.position.set(L.SUN.target[0] * S, L.SUN.target[1], L.SUN.target[2] * S);
    scene.add(sun);
    scene.add(sun.target);

    for (const lt of world.lights) {
        const P = L.POINT[lt.kind] || L.POINT.room;
        const p = new THREE.PointLight(P.color, P.intensity, P.distance, 2);
        p.position.copy(lt.worldPos);
        p.castShadow = false;
        p.visible = lt.on;
        scene.add(p);
        lt.pointLight = p;
    }

    return { hemi, sun };
}
