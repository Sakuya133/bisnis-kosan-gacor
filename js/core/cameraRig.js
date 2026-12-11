import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getSettings } from './settings.js';
import { getCameraInput, setModelHidden, setCameraSnapHook } from './player.js';

// Rig kamera (Fase G), dihitung SEKALI per frame setelah substep fisika.
//
// Third person — spring arm (pola SpringArm3D Godot; tabrakan kamera ala three.js games_fps):
//   pivot = bahu (kaki + 1,5 m) digeser 0,35 m ke kanan. Geseran bahu dicek dulu dengan raycast dari sumbu badan
//   supaya pivot tidak masuk dinding koridor 1,35 m. Dari pivot, lengan ke belakang arah pandang sepanjang zoom
//   (bawaan 2,5 m) di-raycast ke octree statis + pintu (5 sinar: sumbu + 4 sinar ±PROBE). Kamera berhenti HIT_PAD
//   sebelum titik tabrak. Lengan memendek SEKETIKA (tidak pernah menembus) dan memanjang pelan (LERP_OUT).
//   Terakhir kamera didorong keluar dari segitiga yang lebih dekat dari CLEARANCE (near plane tidak memotong dinding).
//   Soldier disembunyikan bila lengan < HIDE_BELOW.
// First person: mata 1,6 m di atas kaki, head-bob mengikuti jarak tempuh (bisa dimatikan di Pengaturan).
// V: transisi 0,3 s (smoothstep) antara pose third dan first person; arah pandang sama di kedua mode.
//
// Raycast & dorongan dibuat sendiri, DUA SISI: Octree.rayIntersect three.js memakai backface culling, padahal
// dinding kit adalah bidang tanpa tebal dengan satu arah normal — dari sisi belakang sinar akan menembus.
export function createCameraRig(camera, getOctrees) {
    const C = CONFIG.CAMERA, T = C.TPS, F = C.FPS;
    const input = {};
    let dist = T.DISTANCE;          // panjang lengan saat ini
    let blend = getCameraInput(input).viewMode === 'first' ? 1 : 0;   // 0 = third, 1 = first person
    let bobPhase = 0, bobAmp = 0;
    let lastHit = null;
    const stats = { armHits: 0, pushes: 0 };

    const _ray = new THREE.Ray();
    const _tris = [];
    const _hit = new THREE.Vector3();
    const _look = new THREE.Vector3(), _back = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
    const _head = new THREE.Vector3(), _pivot = new THREE.Vector3(), _o = new THREE.Vector3();
    const _tps = new THREE.Vector3(), _fps = new THREE.Vector3();
    const _sphere = new THREE.Sphere();
    const _cp = new THREE.Vector3(), _d = new THREE.Vector3();
    const _s1 = new THREE.Vector3(), _s2 = new THREE.Vector3();
    const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

    function trees() {
        const all = getOctrees ? getOctrees() : [];
        // statis + pintu (perabot tidak: kamera boleh melewati lemari kecil, sesuai spesifikasi)
        return all.filter((o, i) => o && o.subTrees && o.subTrees.length && i !== 1);
    }

    // segitiga di node octree yang dilewati RUAS sinar sepanjang maxLen (getRayTriangles three.js memakai sinar tak
    // hingga + dedupe indexOf O(n²): terlalu mahal untuk 10 sinar per frame)
    const _boxHit = new THREE.Vector3();
    function collectSeg(node, ray, maxLen2, out) {
        for (const st of node.subTrees) {
            // Ray.intersectBox mengembalikan titik KELUAR bila origin di dalam kotak → cek containsPoint dulu
            if (!st.box.containsPoint(ray.origin)) {
                if (!ray.intersectBox(st.box, _boxHit)) continue;
                if (_boxHit.distanceToSquared(ray.origin) > maxLen2) continue;
            }
            if (st.triangles.length) { for (const t of st.triangles) out.push(t); } else collectSeg(st, ray, maxLen2, out);
        }
    }

    // jarak tabrak terdekat sepanjang sinar (dua sisi), Infinity bila tidak ada
    function rayDist(list, origin, dir, maxLen) {
        _ray.set(origin, dir);
        let best = Infinity;
        for (const o of list) {
            _tris.length = 0;
            collectSeg(o, _ray, maxLen * maxLen, _tris);
            for (const t of _tris) {
                const p = _ray.intersectTriangle(t.a, t.b, t.c, false, _hit);
                if (!p) continue;
                const dd = p.distanceTo(origin);
                if (dd < best && dd <= maxLen) best = dd;
            }
        }
        return best;
    }

    // sapuan "tebal": sinar sumbu + 4 sinar digeser ±PROBE tegak lurus lengan
    function sweep(list, origin, dir, maxLen) {
        let best = rayDist(list, origin, dir, maxLen);
        if (T.PROBE > 0) {
            _up.set(0, 1, 0);
            if (Math.abs(dir.y) > 0.95) _up.set(1, 0, 0);
            const s1 = _s1.crossVectors(dir, _up).normalize();     // temp sendiri: dir bisa berupa _right/_back
            const s2 = _s2.crossVectors(s1, dir).normalize();
            for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                _o.copy(origin).addScaledVector(s1, a * T.PROBE).addScaledVector(s2, b * T.PROBE);
                best = Math.min(best, rayDist(list, _o, dir, maxLen));
            }
        }
        return best;
    }

    // dorong titik keluar dari segitiga yang lebih dekat dari r (titik terdekat segitiga, tidak bergantung arah normal)
    function pushOut(list, pos, r, toward) {
        for (let iter = 0; iter < 3; iter++) {
            _sphere.set(pos, r);
            let moved = false;
            for (const o of list) {
                _tris.length = 0;
                o.getSphereTriangles(_sphere, _tris);
                for (const t of _tris) {
                    t.closestPointToPoint(pos, _cp);
                    _d.subVectors(pos, _cp);
                    const dd = _d.length();
                    if (dd >= r) continue;
                    if (dd < 1e-5) _d.subVectors(toward, pos);      // tepat di bidang: mundur ke arah pivot
                    pos.addScaledVector(_d.normalize(), r - dd);
                    moved = true;
                    stats.pushes++;
                }
            }
            if (!moved) break;
        }
        return pos;
    }

    function lookDir(yaw, pitch, out) {
        const cp = Math.cos(pitch);
        return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    }

    function tpsPose(dt, list, snap, out) {
        const { yaw, pitch, feet, zoom } = input;
        _head.set(feet.x, feet.y + T.PIVOT_HEIGHT, feet.z);
        // bahu: geser ke kanan, tapi jangan sampai pivot di dalam/terlalu dekat dinding
        _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
        const side = Math.max(0, Math.min(T.RIGHT, sweep(list, _head, _right, T.RIGHT + T.HIT_PAD) - T.HIT_PAD));
        _pivot.copy(_head).addScaledVector(_right, side);
        // lengan
        lookDir(yaw, pitch, _look);
        _back.copy(_look).negate();
        const hit = sweep(list, _pivot, _back, zoom + T.HIT_PAD);
        const target = Math.max(0, Math.min(zoom, hit - T.HIT_PAD));
        lastHit = hit === Infinity ? null : hit;
        if (hit !== Infinity) stats.armHits++;
        if (snap || target < dist) dist = target;                                  // memendek seketika
        else dist += (target - dist) * (1 - Math.exp(-T.LERP_OUT * dt));           // memanjang pelan
        out.copy(_pivot).addScaledVector(_back, dist);
        pushOut(list, out, T.CLEARANCE, _pivot);
        return out;
    }

    function fpsPose(dt, out) {
        const { feet, speed, onFloor } = input;
        out.set(feet.x, feet.y + F.EYE, feet.z);
        const want = getSettings().headBob && onFloor && speed > 0.3 ? Math.min(1, speed / 4) : 0;
        bobAmp += (want - bobAmp) * (1 - Math.exp(-F.BOB_FADE * dt));
        bobPhase += (speed * dt / F.BOB_STEP) * Math.PI;
        if (bobAmp > 1e-3) {
            _right.set(Math.cos(input.yaw), 0, -Math.sin(input.yaw));
            out.y += Math.abs(Math.sin(bobPhase)) * F.BOB_V * bobAmp - F.BOB_V * 0.5 * bobAmp;
            out.addScaledVector(_right, Math.sin(bobPhase) * F.BOB_H * bobAmp * 0.5);
        }
        return out;
    }

    function update(dt, snap = false) {
        getCameraInput(input);
        const list = trees();
        const want = input.viewMode === 'first' ? 1 : 0;
        if (snap) blend = want;
        else if (blend !== want) {
            const step = dt / C.SWITCH_TIME;
            blend = want > blend ? Math.min(want, blend + step) : Math.max(want, blend - step);
        }
        if (snap) { bobAmp = 0; bobPhase = 0; }        // teleport: tanpa sisa head-bob
        const e = blend * blend * (3 - 2 * blend);   // smoothstep
        if (e < 1) tpsPose(dt, list, snap, _tps);
        if (e > 0) fpsPose(dt, _fps);
        if (e <= 0) camera.position.copy(_tps);
        else if (e >= 1) camera.position.copy(_fps);
        else camera.position.lerpVectors(_tps, _fps, e);
        _euler.set(input.pitch, input.yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(_euler);
        camera.updateMatrixWorld();
        // Soldier: tersembunyi di first person (setelah separuh transisi) atau bila lengan terlalu pendek
        setModelHidden(e > 0.5 || (e < 1 && dist < T.HIDE_BELOW));
    }

    // FOV dari pengaturan (menu Pengaturan / localStorage)
    function applyFov() {
        const fov = THREE.MathUtils.clamp(getSettings().fov || C.FOV, C.FOV_MIN, C.FOV_MAX);
        if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    }
    applyFov();
    window.addEventListener('settings-change', applyFov);

    const rig = {
        update,
        snap() { update(0, true); },
        get distance() { return dist; },
        get blend() { return blend; },
        get lastHit() { return lastHit; },
        stats,
        // untuk uji: jarak terdekat titik ke segitiga statis/pintu, dan apakah ruas a→b menembus sesuatu
        clearanceAt(p, r = 1) {
            const list = trees();
            _sphere.set(p, r);
            let best = Infinity;
            for (const o of list) {
                _tris.length = 0;
                o.getSphereTriangles(_sphere, _tris);
                for (const t of _tris) best = Math.min(best, t.closestPointToPoint(p, _cp).distanceTo(p));
            }
            return best;
        },
        segmentBlocked(a, b) {
            const dir = new THREE.Vector3().subVectors(b, a);
            const len = dir.length();
            return rayDist(trees(), a, dir.normalize(), len) < len - 1e-4;
        },
        pivotOf(target = new THREE.Vector3()) { return target.copy(_pivot); },
    };
    setCameraSnapHook(() => rig.snap());
    return rig;
}
