import * as THREE from 'three';

export function setupLighting(scene, world) {

    const hemi = new THREE.HemisphereLight(0xcfe2f0, 0x5a5248, 0.55);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2de, 2.3);
    sun.position.set(-4, 20, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.near = 1; cam.far = 80;
    cam.left = -16; cam.right = 16; cam.top = 16; cam.bottom = -16;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;

    sun.target.position.set(0, 0, -6);
    scene.add(sun);
    scene.add(sun.target);

    for (const L of world.lights) {
        const warm = L.kind === 'bath' ? 0xfdeccb : 0xfff1d6;
        const intensity = L.kind === 'corr' ? 10 : (L.kind === 'bath' ? 6 : 12);
        const distance = L.kind === 'corr' ? 8 : 7;
        const p = new THREE.PointLight(warm, intensity, distance, 2);
        p.position.copy(L.worldPos);
        p.castShadow = false;
        p.visible = L.on;
        scene.add(p);
        L.pointLight = p;
    }

    return { hemi, sun };
}
