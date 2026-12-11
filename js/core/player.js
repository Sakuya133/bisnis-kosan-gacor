import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { visibilitySettings } from '../utils/loader.js';
import { CONFIG } from '../config.js';
import { throwBall } from '../physics/physics.js';

const P = CONFIG.PLAYER;
const C = CONFIG.CAMERA;
const GRAVITY = CONFIG.PHYSICS.GRAVITY;

const playerCollider = new Capsule(new THREE.Vector3(0, P.RADIUS, 0), new THREE.Vector3(0, P.HEIGHT - P.RADIUS, 0), P.RADIUS);
const playerVelocity = new THREE.Vector3();
const playerDirection = new THREE.Vector3();
const keyStates = {};

let playerOnFloor = false;
let mouseTime = 0;
let isRunning = false;

let _spawnPos = new THREE.Vector3(0, 0, 0);
let _spawnYaw = 0;

let _scene;
let _camera;
let _playerCollider;
let _playerDirection;
let _spheres;

const cameraTarget = new THREE.Vector3();
const cameraOffset = new THREE.Vector3();
const cameraUp = new THREE.Vector3(0, 1, 0);
const desiredForward = new THREE.Vector3();
const horizontalVelocity = new THREE.Vector3();
const tempQuaternion = new THREE.Quaternion();
const tempVector = new THREE.Vector3();

let _cameraYaw = 0;
let _cameraPitch = 0.15;

const playerGroup = new THREE.Group();
let playerModel = null;
let mixer = null;
let actions = {};
let currentAction = null;
let modelReady = false;

let sphereIdx = 0;

const CAMERA_DISTANCE_THIRD = C.THIRD_DISTANCE;
const CAMERA_HEIGHT_THIRD = C.THIRD_HEIGHT;
const CAMERA_DISTANCE_FIRST = C.FIRST_DISTANCE;
const CAMERA_HEIGHT_FIRST = C.FIRST_HEIGHT;
const CAMERA_MIN_PITCH_THIRD = -Math.PI / 3;
const CAMERA_MAX_PITCH_THIRD = Math.PI / 4;
const CAMERA_MIN_PITCH_FIRST = -Math.PI / 2 + 0.1;
const CAMERA_MAX_PITCH_FIRST = Math.PI / 2 - 0.1;
const CAMERA_PITCH_THIRD = 0.18;
const CAMERA_PITCH_FIRST = 1;
const CAMERA_DISTANCE_THIRD_MIN = C.THIRD_DISTANCE_MIN;
const CAMERA_DISTANCE_THIRD_MAX = C.THIRD_DISTANCE_MAX;
const ANIMATION_FADE_DURATION = CONFIG.CHARACTER.ANIM_FADE;

let thirdPersonDistance = CAMERA_DISTANCE_THIRD;

let viewMode = visibilitySettings.viewMode || 'third';

function isMovementInputActive() {
    return !!(
        keyStates['KeyW'] || keyStates['ArrowUp'] ||
        keyStates['KeyS'] || keyStates['ArrowDown'] ||
        keyStates['KeyA'] || keyStates['ArrowLeft'] ||
        keyStates['KeyD'] || keyStates['ArrowRight']
    );
}

function getPitchLimits(mode = viewMode) {
    if (mode === 'first') {
        return { min: CAMERA_MIN_PITCH_FIRST, max: CAMERA_MAX_PITCH_FIRST };
    }
    return { min: CAMERA_MIN_PITCH_THIRD, max: CAMERA_MAX_PITCH_THIRD };
}

function clampCameraPitch() {
    const { min, max } = getPitchLimits();
    _cameraPitch = THREE.MathUtils.clamp(_cameraPitch, min, max);
}

// ---------------------------------------------------------------- blob shadow (Fase F)
const BS = CONFIG.BLOB_SHADOW;
let _blob = null;
const _blobRay = new THREE.Ray();
const _down = new THREE.Vector3(0, -1, 0);
// Tekstur gradien radial dibuat langsung sebagai DataTexture. Versi CanvasTexture pertama kosong di Chrome:
// kanvas 2D yang dibuat saat modul dimuat sempat dikosongkan (konteks 2D hilang/dipulihkan) sebelum diunggah.
function blobTexture(n = 64) {
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);   // 0 di tengah, 1 di tepi
            // cakram lembut: penuh sampai 35 % jari-jari, lalu smoothstep ke 0 di tepi
            const t = Math.min(1, Math.max(0, (r - 0.35) / 0.65));
            const a = 1 - t * t * (3 - 2 * t);
            data[(y * n + x) * 4 + 3] = Math.round(255 * a);
        }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
}
function createBlobShadow(scene) {
    const tex = blobTexture();
    const mat = new THREE.MeshBasicMaterial({
        map: tex, transparent: true, depthWrite: false, opacity: BS.OPACITY,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    const geo = new THREE.PlaneGeometry(BS.SIZE, BS.SIZE);
    geo.rotateX(-Math.PI / 2);
    _blob = new THREE.Mesh(geo, mat);
    _blob.name = 'player_blob_shadow';
    _blob.renderOrder = 1;
    _blob.userData.noMerge = true;
    scene.add(_blob);
}
// Di lantai: tepat di bawah kaki. Melayang/jatuh: raycast ke bawah ke octree statis, makin tinggi makin pudar.
function updateBlobShadow(octrees) {
    if (!_blob) return;
    const c = _playerCollider;
    const feetY = c.start.y - c.radius;
    let groundY = feetY;
    if (!playerOnFloor) {
        const list = Array.isArray(octrees) ? octrees : [octrees];
        _blobRay.set(c.start, _down);
        let best = Infinity;
        for (const o of list) {
            if (!o || !o.subTrees || !o.subTrees.length) continue;
            const hit = o.rayIntersect(_blobRay);
            if (hit && hit.distance < best) { best = hit.distance; groundY = hit.position.y; }
        }
        if (best === Infinity) { _blob.visible = false; return; }
    }
    const h = Math.max(0, feetY - groundY);
    const k = 1 - Math.min(1, h / BS.MAX_HEIGHT);
    _blob.visible = k > 0.02;
    _blob.position.set(c.start.x, groundY + BS.LIFT, c.start.z);
    _blob.scale.setScalar(0.75 + 0.25 * k);
    _blob.material.opacity = BS.OPACITY * k;
}

function initPlayerControls(scene, camera, collider, direction, spheres) {
    _scene = scene;
    createBlobShadow(scene);
    _camera = camera;
    _playerCollider = collider;
    _playerDirection = direction;
    _spheres = spheres;

    loadCharacter();

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    const container = document.getElementById('container');
    if (container) {
        container.addEventListener('mousedown', () => {
            requestLock();
            mouseTime = performance.now();
        });
    }
    // Lempar bola saat tombol dilepas (pola games_fps); makin lama ditahan, makin kencang.
    document.addEventListener('mouseup', () => {
        if (document.pointerLockElement !== document.body || !_camera) return;
        const dir = _camera.getWorldDirection(new THREE.Vector3());
        throwBall(_camera.position, dir, (performance.now() - mouseTime) / 1000, playerVelocity);
    });

    document.body.addEventListener('mousemove', (event) => {
        if (document.pointerLockElement === document.body) {
            _cameraYaw -= event.movementX * C.MOUSE_SENSITIVITY;
            _cameraPitch -= event.movementY * C.MOUSE_SENSITIVITY;
            clampCameraPitch();
        }
    });

    window.addEventListener('wheel', (event) => {
        if (viewMode !== 'third') return;
        const zoomDelta = event.deltaY * 0.0025;
        if (zoomDelta !== 0) {
            thirdPersonDistance = THREE.MathUtils.clamp(
                thirdPersonDistance + zoomDelta,
                CAMERA_DISTANCE_THIRD_MIN,
                CAMERA_DISTANCE_THIRD_MAX
            );
            event.preventDefault();
        }
    }, { passive: false });

    window.addEventListener('player-view-change', (event) => {
        setViewMode(event.detail, { persist: true });
    });

    setViewMode(viewMode, { immediate: true });
}

// requestPointerLock bisa menolak (mis. di headless / tanpa gesture): jangan biarkan jadi unhandled rejection.
function requestLock() {
    try {
        const p = document.body.requestPointerLock();
        if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { /* abaikan */ }
}

function toggleViewMode() {
    setViewMode(viewMode === 'third' ? 'first' : 'third', { persist: true });
}

function setViewMode(mode, options = {}) {
    viewMode = mode === 'first' ? 'first' : 'third';
    visibilitySettings.viewMode = viewMode;
    _cameraPitch = viewMode === 'third' ? CAMERA_PITCH_THIRD : CAMERA_PITCH_FIRST;
    clampCameraPitch();
    if (viewMode === 'third') {
        thirdPersonDistance = THREE.MathUtils.clamp(
            thirdPersonDistance,
            CAMERA_DISTANCE_THIRD_MIN,
            CAMERA_DISTANCE_THIRD_MAX
        );
    }
    if (modelReady) {
        playerGroup.visible = viewMode === 'third';
    }

    if (options.persist) {
        persistViewMode();
    }
}

function persistViewMode() {
    try {
        localStorage.setItem('visibilitySettings', JSON.stringify(visibilitySettings));
    } catch (error) {
        console.warn('Failed to persist view mode:', error);
    }
}

function onKeyDown(event) {
    keyStates[event.code] = true;

    if (event.code === 'KeyV' && !event.repeat) {
        toggleViewMode();
    }
}

function onKeyUp(event) {
    keyStates[event.code] = false;
}

function loadCharacter() {
    const loader = new GLTFLoader();
    loader.load(
        CONFIG.CHARACTER.URL,
        (gltf) => {
            playerModel = gltf.scene;
            playerModel.traverse((child) => {
                if (child.isMesh) {
                    // Fase F: peta bayangan matahari tidak dirender tiap frame → pemain tidak meng-cast,
                    // diganti blob shadow (updateBlobShadow)
                    child.castShadow = false;
                    child.receiveShadow = true;
                }
            });

            playerModel.rotation.y = Math.PI;

            playerGroup.add(playerModel);
            playerGroup.visible = true;
            _scene.add(playerGroup);

            mixer = new THREE.AnimationMixer(playerModel);
            actions = {
                Idle: mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Idle')),
                Walk: mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Walk')),
                Run: mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Run'))
            };

            Object.values(actions).forEach((action) => {
                if (action) {
                    action.enabled = true;
                    action.setEffectiveTimeScale(1);
                    action.setEffectiveWeight(0);
                }
            });

            setAction('Idle');
            modelReady = true;
            setViewMode(viewMode, { immediate: true });
        },
        undefined,
        (error) => {
            console.error('Failed to load character model:', error);
        }
    );
}

function setAction(name) {
    if (!actions || !actions[name]) return;
    if (currentAction === name) return;

    const previousName = currentAction;
    const previous = previousName ? actions[previousName] : null;
    const nextAction = actions[name];

    currentAction = name;

    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (previous && previous !== nextAction) {
        if (previousName !== 'Idle' && name !== 'Idle') {
            const prevDuration = previous.getClip().duration || 1;
            const nextDuration = nextAction.getClip().duration || prevDuration;
            nextAction.time = (previous.time || 0) * (nextDuration / prevDuration);
        } else {
            nextAction.reset();
        }

        previous.crossFadeTo(nextAction, ANIMATION_FADE_DURATION, true);
    } else {
        nextAction.reset();
        nextAction.fadeIn(ANIMATION_FADE_DURATION);
    }
}

function setPlayerSpawn(pos, lookDir) {
    _spawnPos.copy(pos);
    if (lookDir) _spawnYaw = Math.atan2(-lookDir.x, -lookDir.z);
    respawn();
}

function placeCapsule(x, y, z) {
    _playerCollider.radius = P.RADIUS;
    _playerCollider.start.set(x, y + P.RADIUS, z);
    _playerCollider.end.set(x, y + P.HEIGHT - P.RADIUS, z);
    playerVelocity.set(0, 0, 0);
}

function respawn() {
    placeCapsule(_spawnPos.x, _spawnPos.y, _spawnPos.z);
    _cameraYaw = _spawnYaw;
    _cameraPitch = 0.15;
    if (_camera) {
        updateCameraTarget();
        updateCameraFollow(0, true);
    }
    alignCharacterWithCollider(true);
}

// Debug/uji: taruh kaki pemain di (x, y, z) dan atur arah pandang (radian).
function setPlayerPose(p) {
    placeCapsule(p.x, p.y || 0, p.z);
    if (p.yaw !== undefined) _cameraYaw = p.yaw;
    if (p.pitch !== undefined) _cameraPitch = p.pitch;
    if (_camera) {
        updateCameraTarget();
        updateCameraFollow(0, true);
    }
    alignCharacterWithCollider(true);
}

// ---------------------------------------------------------------- tumbukan (Fase B)
// Kontak diproses per segitiga (bukan normal gabungan octree.capsuleIntersect) supaya kontak lantai dan
// kontak dinding bisa dibedakan: berdiri di lantai sambil menekan dinding/sudut tidak lagi bergetar.
const PH = CONFIG.PHYSICS;
const _tris = [];
const _push = new THREE.Vector3();
const _hn = new THREE.Vector3();
const _tn = new THREE.Vector3();

// Satu lintasan resolusi terhadap satu octree. Mengembalikan jumlah kontak.
function resolveAgainst(octree, applyVelocity) {
    if (!octree || !octree.subTrees || octree.subTrees.length === 0) return 0;
    _tris.length = 0;
    octree.getCapsuleTriangles(_playerCollider, _tris);
    let contacts = 0;
    // Dua lintasan: kontak MUKA (normal = normal bidang segitiga) diselesaikan dulu, baru kontak TEPI/sudut
    // diuji ulang. Segitiga collider dipecah kecil (addTriangleSubdivided), jadi lantai penuh tepi internal;
    // bila kapsul agak tenggelam (ground snap, jatuh), tepi internal tetangga memberi normal menyamping
    // (mis. 0,93/0,37) yang mendorong kapsul ke pagar lalu "memanjat" muka pagar yang juga terpecah.
    for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < _tris.length; i++) {
            const tri = _tris[i];
            const r = octree.triangleCapsuleIntersect(_playerCollider, tri);
            if (!r) continue;
            if (pass === 0 && r.normal.dot(tri.getNormal(_tn)) < 0.9999) continue;
            contacts++;
            const n = r.normal;
            if (n.y >= PH.FLOOR_NORMAL_MIN_Y) {
                playerOnFloor = true;
                if (applyVelocity && playerVelocity.y < 0) playerVelocity.y = 0;
            } else if (applyVelocity) {
                const d = playerVelocity.dot(n);
                if (d < 0) playerVelocity.addScaledVector(n, -d);
            }
            if (r.depth > 1e-10) _playerCollider.translate(_push.copy(n).multiplyScalar(r.depth));
        }
    }
    return contacts;
}

function playerCollisions(octrees) {
    playerOnFloor = false;
    const list = Array.isArray(octrees) ? octrees : [octrees];
    for (let iter = 0; iter < PH.COLLISION_ITERATIONS; iter++) {
        let contacts = 0;
        for (const octree of list) contacts += resolveAgainst(octree, true);
        if (contacts === 0) break;
    }
}

// Turun ramp/anak tangga tanpa melayang: bila frame lalu di lantai dan sekarang tidak (dan tidak sedang naik),
// coba turunkan kapsul ≤ GROUND_SNAP. Kalau menyentuh lantai, posisi hasil dorongan keluar dipertahankan.
function groundSnap(octrees, wasOnFloor) {
    if (playerOnFloor || !wasOnFloor || playerVelocity.y > 0.5) return;
    const list = Array.isArray(octrees) ? octrees : [octrees];
    const sx = _playerCollider.start.x, sy = _playerCollider.start.y, sz = _playerCollider.start.z;
    const ey = _playerCollider.end.y;
    _playerCollider.translate(_hn.set(0, -PH.GROUND_SNAP, 0));
    playerOnFloor = false;
    for (let iter = 0; iter < PH.COLLISION_ITERATIONS; iter++) {
        let contacts = 0;
        for (const octree of list) contacts += resolveAgainst(octree, false);
        if (contacts === 0) break;
    }
    if (!playerOnFloor) {
        // tidak ada lantai dekat di bawah: kembalikan, biarkan gravitasi bekerja
        _playerCollider.start.set(sx, sy, sz);
        _playerCollider.end.set(sx, ey, sz);
    } else if (playerVelocity.y < 0) {
        playerVelocity.y = 0;
    }
}

function updatePlayer(deltaTime, worldOctree) {
    if (!_camera) return;

    updateCameraTarget();

    let damping = Math.exp(-P.DAMPING * deltaTime) - 1;
    const wasOnFloor = playerOnFloor;

    if (!playerOnFloor) {
        playerVelocity.y -= GRAVITY * deltaTime;
        damping *= 0.1;
    }

    playerVelocity.addScaledVector(playerVelocity, damping);

    controls(deltaTime);

    const deltaPosition = tempVector.copy(playerVelocity).multiplyScalar(deltaTime);
    _playerCollider.translate(deltaPosition);

    playerCollisions(worldOctree);
    groundSnap(worldOctree, wasOnFloor);
    updateBlobShadow(worldOctree);

    alignCharacterWithCollider();
    updateCameraFollow(deltaTime);
    updateAnimations(deltaTime);
}

function updateCameraTarget() {
    cameraTarget.copy(_playerCollider.end);
    cameraTarget.y += 0.2;
}

function alignCharacterWithCollider(snap = false) {
    if (!modelReady) return;

    const colliderBase = tempVector.copy(_playerCollider.start);
    colliderBase.y -= playerCollider.radius;

    if (snap) playerGroup.position.copy(colliderBase);
    else playerGroup.position.lerp(colliderBase, 0.25);

    horizontalVelocity.copy(playerVelocity);
    horizontalVelocity.y = 0;

    if (horizontalVelocity.lengthSq() > 0.01) {
        desiredForward.copy(horizontalVelocity).normalize();
        tempQuaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), desiredForward);
        playerGroup.quaternion.slerp(tempQuaternion, 0.2);
    }
}

function updateCameraFollow(deltaTime, snap = false) {
    const isThirdPerson = viewMode === 'third';
    const targetHeight = isThirdPerson ? CAMERA_HEIGHT_THIRD : CAMERA_HEIGHT_FIRST;
    const targetDistance = isThirdPerson ? thirdPersonDistance : CAMERA_DISTANCE_FIRST;

    clampCameraPitch();

    cameraOffset.set(0, targetHeight, targetDistance);
    const offsetEuler = new THREE.Euler(_cameraPitch, _cameraYaw, 0, 'YXZ');
    cameraOffset.applyEuler(offsetEuler);

    const desiredCameraPos = cameraTarget.clone().add(cameraOffset);
    _camera.position.lerp(desiredCameraPos, snap ? 1 : THREE.MathUtils.clamp(deltaTime * C.FOLLOW_LERP, 0, 1));
    _camera.lookAt(cameraTarget);
    _camera.up.copy(cameraUp);

    if (!isThirdPerson && modelReady) {
        playerGroup.visible = false;
    } else if (modelReady) {
        playerGroup.visible = true;
    }
}

function updateAnimations(deltaTime) {
    if (!modelReady || !mixer) return;

    mixer.update(deltaTime);

    if (!playerOnFloor) {
        return;
    }

    const moving = isMovementInputActive();

    if (!moving) {
        setAction('Idle');
        return;
    }

    setAction(isRunning ? 'Run' : 'Walk');
}

// Arah gerak dari yaw kamera (bukan dari posisi kamera): konsisten di first/third person dan bisa diuji headless.
function getForwardVector() {
    return _playerDirection.set(-Math.sin(_cameraYaw), 0, -Math.cos(_cameraYaw));
}

function getSideVector() {
    return _playerDirection.set(Math.cos(_cameraYaw), 0, -Math.sin(_cameraYaw));
}

const _move = new THREE.Vector3();
function controls(deltaTime) {
    const runKey = keyStates['ShiftLeft'] || keyStates['ShiftRight'];
    const walkSpeed = playerOnFloor ? P.WALK_ACCEL_FLOOR : P.WALK_ACCEL_AIR;
    const runSpeed = playerOnFloor ? P.RUN_ACCEL_FLOOR : P.RUN_ACCEL_AIR;
    const movementActive = isMovementInputActive();
    isRunning = !!(runKey && movementActive);
    if (!movementActive) return;

    _move.set(0, 0, 0);
    if (keyStates['KeyW'] || keyStates['ArrowUp']) _move.add(getForwardVector());
    if (keyStates['KeyS'] || keyStates['ArrowDown']) _move.sub(getForwardVector());
    if (keyStates['KeyA'] || keyStates['ArrowLeft']) _move.sub(getSideVector());
    if (keyStates['KeyD'] || keyStates['ArrowRight']) _move.add(getSideVector());
    if (_move.lengthSq() < 1e-6) return;
    _move.normalize(); // diagonal tidak lebih cepat
    playerVelocity.addScaledVector(_move, deltaTime * (isRunning ? runSpeed : walkSpeed));
}

// Respawn ke spawn_player bila kaki di bawah PLAYER.OOB_Y (jatuh keluar peta).
function teleportPlayerIfOob() {
    if (!_playerCollider || !_camera) return false;
    if (_playerCollider.start.y - _playerCollider.radius < P.OOB_Y) {
        console.warn('[player] jatuh keluar batas, respawn ke spawn_player');
        respawn();
        return true;
    }
    return false;
}

function getPlayerState() {
    return {
        onFloor: playerOnFloor,
        feet: new THREE.Vector3(_playerCollider.start.x, _playerCollider.start.y - _playerCollider.radius, _playerCollider.start.z),
        yaw: _cameraYaw, pitch: _cameraPitch, viewMode,
    };
}

// Posisi kepala/mata pemain (dipakai interaksi & kamera).
function getHeadPosition(target = new THREE.Vector3()) {
    return target.copy(_playerCollider.end).setY(_playerCollider.end.y + _playerCollider.radius * 0.5);
}

function setLook(yaw, pitch) {
    if (yaw !== undefined) _cameraYaw = yaw;
    if (pitch !== undefined) _cameraPitch = pitch;
    clampCameraPitch();
}

export {
    playerCollider,
    playerVelocity,
    playerDirection,
    keyStates,
    initPlayerControls,
    updatePlayer,
    teleportPlayerIfOob,
    setPlayerSpawn,
    setPlayerPose,
    getPlayerState,
    getHeadPosition,
    setLook,
    respawn,
};
