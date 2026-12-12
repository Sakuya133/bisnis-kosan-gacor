import * as THREE from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import { CONFIG } from '../config.js';
import { getSettings } from './settings.js';
import { detectTouch, touchPresetName } from '../input/touchMath.js';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb8cc);
scene.fog = new THREE.Fog(0x9fb8cc, 40, 220);

const camera = new THREE.PerspectiveCamera(CONFIG.CAMERA.FOV, window.innerWidth / window.innerHeight, CONFIG.CAMERA.NEAR, CONFIG.CAMERA.FAR);
camera.rotation.order = 'YXZ';

// Preset kualitas tersimpan menentukan antialias (hanya bisa diatur saat renderer dibuat) dan pixel ratio awal.
// Step 4 (F8): di perangkat sentuh preset awalnya CONFIG.TOUCH.PRESET (atau pilihan pengguna di mode sentuh) + override.
const _touch = detectTouch(getSettings(), window);
const _name = _touch ? touchPresetName(getSettings()) : getSettings().quality;
const _preset = { ...(CONFIG.QUALITY.PRESETS[_name] || CONFIG.QUALITY.PRESETS[CONFIG.QUALITY.DEFAULT]), ...(_touch ? CONFIG.TOUCH.OVERRIDE : {}) };
const renderer = new THREE.WebGLRenderer({ antialias: _preset.antialias, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, _preset.dprCap));
renderer.setSize(window.innerWidth, window.innerHeight);

// Fase F: PCFSoft, bukan VSM. VSM ikut menggambar semua mesh PENERIMA bayangan (termasuk perabot ±5 jt segitiga)
// ke peta bayangan; PCF hanya menggambar caster. Peta bayangan dirender sesuai permintaan (render/shadows.js).
renderer.shadowMap.enabled = _preset.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const stats = new Stats();
stats.domElement.style.position = 'absolute';
stats.domElement.style.top = '0px';
stats.domElement.classList.add('stats');

export function setupScene() {

    return scene;
}

export { scene, camera, renderer, stats };
