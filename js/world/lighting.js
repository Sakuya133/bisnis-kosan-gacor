import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { kelvinColor } from '../lighting/kelvin.js';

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
    sun.shadow.autoUpdate = true;          // peta bayangan dirender ulang hanya bila renderer.shadowMap.needsUpdate (shadows.js)

    sun.target.position.set(L.SUN.target[0] * S, L.SUN.target[1], L.SUN.target[2] * S);
    scene.add(sun);
    scene.add(sun.target);

    const pool = createLightPool(scene, world);
    world.lightPool = pool;
    return { hemi, sun, pool };
}

// Pool PointLight (Fase F). Lampu pool selalu visible (intensitas 0 bila kosong): mengubah jumlah lampu aktif
// memaksa three.js mengompilasi ulang semua shader.
let _activePool = null;
export function requestLightRefresh() { if (_activePool) _activePool.dirty = true; }

function createLightPool(scene, world) {
    const L = CONFIG.LIGHTING;
    const H = CONFIG.FLOORS.HEIGHT;
    const lights = [];
    function setSize(n) {
        while (lights.length > n) { const p = lights.pop(); scene.remove(p); p.dispose(); }
        while (lights.length < n) {
            const p = new THREE.PointLight(0xffffff, 0, 1, 2);
            p.name = `pool_light_${lights.length}`;
            p.castShadow = false;
            scene.add(p);
            lights.push(p);
        }
        pool.dirty = true;
    }
    const floorOf = (y) => Math.max(0, Math.floor((y + 0.5) / H));
    // Step 3 (L4): warna per jenis lampu dari suhu warnanya
    const colors = Object.fromEntries(Object.entries(L.POINT).map(([k, P]) => [k, kelvinColor(P.kelvin, undefined, { desaturate: L.LAMP_WHITE_BALANCE })]));
    const cand = [];
    const pool = {
        lights, dirty: true, timer: 0, assigned: [], setSize,
        assign(camPos) {
            const camFloor = floorOf(camPos.y - 1.0);
            cand.length = 0;
            for (const lt of world.lights) {
                lt.pointLight = null;
                if (!lt.on) continue;
                const d = lt.worldPos.distanceTo(camPos) + (floorOf(lt.worldPos.y - 2.0) !== camFloor ? L.OTHER_FLOOR_PENALTY : 0);
                cand.push([d, lt]);
            }
            cand.sort((a, b) => a[0] - b[0]);
            pool.assigned = [];
            lights.forEach((p, i) => {
                const lt = cand[i] && cand[i][1];
                if (!lt) { p.intensity = 0; return; }
                const P = L.POINT[lt.kind] || L.POINT.room;
                p.position.copy(lt.worldPos);
                p.color.copy(colors[lt.kind] || colors.room);
                p.intensity = P.intensity;
                p.distance = P.distance;
                lt.pointLight = p;
                pool.assigned.push(lt.name + (lt.roomNumber ? ' ' + lt.roomNumber : ''));
            });
            pool.dirty = false;
        },
        update(dt, camera) {
            pool.timer += dt;
            if (pool.dirty || pool.timer >= L.POOL_INTERVAL) { pool.timer = 0; pool.assign(camera.position); }
        },
    };
    setSize(L.MAX_POINT_LIGHTS);
    _activePool = pool;
    return pool;
}
