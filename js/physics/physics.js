import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Bola yang bisa dilempar (klik saat kursor terkunci). Pool tetap CONFIG.BALLS.COUNT; hanya bola aktif
// (sudah dilempar, belum kedaluwarsa) yang disimulasikan. Step 1 menyimulasikan 100 bola terus-menerus.
export const GRAVITY = CONFIG.PHYSICS.GRAVITY;
const B = CONFIG.BALLS;

const spheres = [];
let nextIdx = 0;

const sphereGeometry = new THREE.IcosahedronGeometry(B.RADIUS, 3);
const sphereMaterial = new THREE.MeshLambertMaterial({ color: 0xdede8d });

function initSpheres(scene) {
    for (let i = 0; i < B.COUNT; i++) {
        const mesh = new THREE.Mesh(sphereGeometry, sphereMaterial);
        mesh.castShadow = false;
        mesh.visible = false;
        mesh.name = `ball_${i}`;
        scene.add(mesh);
        spheres.push({
            mesh,
            collider: new THREE.Sphere(new THREE.Vector3(0, -100, 0), B.RADIUS),
            velocity: new THREE.Vector3(),
            active: false,
            age: 0,
        });
    }
}

// Lempar bola dari `origin` ke arah `dir` (ternormalisasi). `holdSeconds` = lama tombol ditahan.
function throwBall(origin, dir, holdSeconds = 0, inheritVelocity = null) {
    const s = spheres[nextIdx];
    nextIdx = (nextIdx + 1) % spheres.length;
    const impulse = THREE.MathUtils.lerp(B.THROW_MIN, B.THROW_MAX, 1 - Math.exp(-holdSeconds * 2));
    s.collider.center.copy(origin).addScaledVector(dir, B.RADIUS * 3);
    s.velocity.copy(dir).multiplyScalar(impulse);
    if (inheritVelocity) s.velocity.addScaledVector(inheritVelocity, 0.5);
    s.active = true;
    s.age = 0;
    s.mesh.visible = true;
    s.mesh.position.copy(s.collider.center);
}

const vector1 = new THREE.Vector3();
const vector2 = new THREE.Vector3();
const vector3 = new THREE.Vector3();

function playerSphereCollision(sphere, playerCollider, playerVelocity) {
    if (!playerCollider) return;
    const center = vector1.addVectors(playerCollider.start, playerCollider.end).multiplyScalar(0.5);
    const sphereCenter = sphere.collider.center;
    const r = playerCollider.radius + sphere.collider.radius;
    const r2 = r * r;
    for (const point of [playerCollider.start, playerCollider.end, center]) {
        const d2 = point.distanceToSquared(sphereCenter);
        if (d2 < r2) {
            const normal = vector1.subVectors(point, sphereCenter).normalize();
            const v1 = vector2.copy(normal).multiplyScalar(normal.dot(playerVelocity));
            const v2 = vector3.copy(normal).multiplyScalar(normal.dot(sphere.velocity));
            playerVelocity.add(v2).sub(v1);
            sphere.velocity.add(v1).sub(v2);
            const d = (r - Math.sqrt(d2)) / 2;
            sphereCenter.addScaledVector(normal, -d);
        }
    }
}

function spheresCollisions(active) {
    for (let i = 0; i < active.length; i++) {
        const s1 = active[i];
        for (let j = i + 1; j < active.length; j++) {
            const s2 = active[j];
            const d2 = s1.collider.center.distanceToSquared(s2.collider.center);
            const r = s1.collider.radius + s2.collider.radius;
            if (d2 < r * r && d2 > 1e-12) {
                const normal = vector1.subVectors(s1.collider.center, s2.collider.center).normalize();
                const v1 = vector2.copy(normal).multiplyScalar(normal.dot(s1.velocity));
                const v2 = vector3.copy(normal).multiplyScalar(normal.dot(s2.velocity));
                s1.velocity.add(v2).sub(v1);
                s2.velocity.add(v1).sub(v2);
                const d = (r - Math.sqrt(d2)) / 2;
                s1.collider.center.addScaledVector(normal, d);
                s2.collider.center.addScaledVector(normal, -d);
            }
        }
    }
}

const _active = [];
function updateSpheres(deltaTime, octrees, spheresArg, playerCollider, playerVelocity) {
    _active.length = 0;
    for (const s of spheres) {
        if (!s.active) continue;
        s.age += deltaTime;
        if (s.age > B.LIFETIME || s.collider.center.y < CONFIG.PLAYER.OOB_Y) {
            s.active = false;
            s.mesh.visible = false;
            continue;
        }
        _active.push(s);
    }
    if (_active.length === 0) return;

    const list = Array.isArray(octrees) ? octrees : [octrees];
    for (const sphere of _active) {
        sphere.collider.center.addScaledVector(sphere.velocity, deltaTime);
        let result = null;
        for (const oc of list) {
            if (!oc || !oc.subTrees || oc.subTrees.length === 0) continue;
            result = oc.sphereIntersect(sphere.collider);
            if (result) break;
        }
        if (result) {
            sphere.velocity.addScaledVector(result.normal, -result.normal.dot(sphere.velocity) * 1.5);
            sphere.collider.center.add(result.normal.multiplyScalar(result.depth));
        } else {
            sphere.velocity.y -= GRAVITY * deltaTime;
        }
        const damping = Math.exp(-1.5 * deltaTime) - 1;
        sphere.velocity.addScaledVector(sphere.velocity, damping);
        playerSphereCollision(sphere, playerCollider, playerVelocity);
    }
    spheresCollisions(_active);
    for (const sphere of _active) sphere.mesh.position.copy(sphere.collider.center);
}

export { spheres, initSpheres, updateSpheres, throwBall };
