import * as THREE from 'three';
import { Capsule } from 'three/addons/math/Capsule.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { visibilitySettings } from '../utils/loader.js';
import { CONFIG } from '../config.js';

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

function initPlayerControls(scene, camera, collider, direction, spheres) {
    _scene = scene;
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
            document.body.requestPointerLock();
            mouseTime = performance.now();
        });
    }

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
                    child.castShadow = true;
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

function playerCollisions(octrees) {
    playerOnFloor = false;
    const list = Array.isArray(octrees) ? octrees : [octrees];
    for (const octree of list) {
        if (!octree) continue;
        const result = octree.capsuleIntersect(_playerCollider);
        if (result) {
            if (result.normal.y > 0) playerOnFloor = true;
            else playerVelocity.addScaledVector(result.normal, -result.normal.dot(playerVelocity));
            if (result.depth >= 1e-10) {
                _playerCollider.translate(result.normal.multiplyScalar(result.depth));
            }
        }
    }
}

function updatePlayer(deltaTime, worldOctree) {
    if (!_camera) return;

    updateCameraTarget();

    let damping = Math.exp(-P.DAMPING * deltaTime) - 1;

    if (!playerOnFloor) {
        playerVelocity.y -= GRAVITY * deltaTime;
        damping *= 0.1;
    }

    playerVelocity.addScaledVector(playerVelocity, damping);

    controls(deltaTime);

    const deltaPosition = tempVector.copy(playerVelocity).multiplyScalar(deltaTime);
    _playerCollider.translate(deltaPosition);

    playerCollisions(worldOctree);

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

function getForwardVector() {
    _camera.getWorldDirection(_playerDirection);
    _playerDirection.y = 0;
    _playerDirection.normalize();
    return _playerDirection;
}

function getSideVector() {
    _camera.getWorldDirection(_playerDirection);
    _playerDirection.y = 0;
    _playerDirection.normalize();
    _playerDirection.cross(_camera.up);
    return _playerDirection;
}

function controls(deltaTime) {
    const runKey = keyStates['ShiftLeft'] || keyStates['ShiftRight'];
    const walkSpeed = playerOnFloor ? P.WALK_ACCEL_FLOOR : P.WALK_ACCEL_AIR;
    const runSpeed = playerOnFloor ? P.RUN_ACCEL_FLOOR : P.RUN_ACCEL_AIR;
    const movementActive = isMovementInputActive();
    isRunning = !!(runKey && movementActive);

    const speedDelta = deltaTime * (isRunning ? runSpeed : walkSpeed);

    if (keyStates['KeyW'] || keyStates['ArrowUp']) {
        playerVelocity.add(getForwardVector().multiplyScalar(speedDelta));
    }
    if (keyStates['KeyS'] || keyStates['ArrowDown']) {
        playerVelocity.add(getForwardVector().multiplyScalar(-speedDelta));
    }
    if (keyStates['KeyA'] || keyStates['ArrowLeft']) {
        playerVelocity.add(getSideVector().multiplyScalar(-speedDelta));
    }
    if (keyStates['KeyD'] || keyStates['ArrowRight']) {
        playerVelocity.add(getSideVector().multiplyScalar(speedDelta));
    }
}

function teleportPlayerIfOob() {
    if (!_playerCollider || !_camera) return;

    if (_playerCollider.end.y <= P.OOB_Y) {
        console.log('Player fell out of bounds, respawning...');
        respawn();
    }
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
    setPlayerPose
};
