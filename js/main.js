import * as THREE from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

import { setupScene, camera, renderer, stats } from './core/sceneSetup.js';
import {
    playerCollider, playerVelocity, playerDirection, keyStates,
    initPlayerControls, updatePlayer, teleportPlayerIfOob, setPlayerSpawn,
} from './core/player.js';
import { spheres, initSpheres, updateSpheres } from './physics/physics.js';
import { visibilitySettings } from './utils/loader.js';

import { assembleKos, fillAllRooms } from './world/assembleKos.js';
import { applyMaterials } from './world/materials.js';
import { addProps } from './world/props.js';
import { setupLighting } from './world/lighting.js';
import { createCollisionSystem } from './world/collision.js';
import { initInteraction } from './interact/interaction.js';

const clock = new THREE.Clock();
const scene = setupScene();
const STEPS_PER_FRAME = 5;

initSpheres(scene);
initPlayerControls(scene, camera, playerCollider, playerDirection, spheres);

function saveSettings() {
    try { localStorage.setItem('visibilitySettings', JSON.stringify(visibilitySettings)); } catch (e) {  }
}
try {
    const saved = localStorage.getItem('visibilitySettings');
    if (saved) {
        const parsed = JSON.parse(saved);
        Object.keys(parsed).forEach((k) => { if (k in visibilitySettings) visibilitySettings[k] = parsed[k]; });
    }
} catch (e) {  }
camera.far = visibilitySettings.cameraFar;
camera.updateProjectionMatrix();

let collision = null;
let interaction = null;
let world = null;
let seedBump = 0;
let reshuffling = false;

async function reshuffle() {
    if (!world || reshuffling) return;
    reshuffling = true;
    try {
        seedBump += 1;
        await fillAllRooms(world, seedBump);

        world.roomGroups.forEach((rg) => applyMaterials(rg.slotContainer));
        scene.updateMatrixWorld(true);
        collision.rebuildStatic();
        console.log(`[main] Kamar diacak ulang (seedBump=${seedBump}).`);
    } catch (e) {
        console.error('[main] Gagal mengacak ulang:', e);
    } finally {
        reshuffling = false;
    }
}

function setupGUI() {
    try {
        const gui = new GUI({ width: 240 });
        const ctrl = {
            view: visibilitySettings.viewMode || 'third',
            reshuffle: () => reshuffle(),
            viewDistance: visibilitySettings.cameraFar,
        };
        const f = gui.addFolder('Kontrol');
        f.add(ctrl, 'view', { 'Third Person': 'third', 'First Person': 'first' })
            .name('Kamera')
            .onChange((v) => { window.dispatchEvent(new CustomEvent('player-view-change', { detail: v })); saveSettings(); });
        f.add(ctrl, 'viewDistance', 100, 2000).name('Jarak Pandang')
            .onChange((v) => { camera.far = v; camera.updateProjectionMatrix(); visibilitySettings.cameraFar = v; saveSettings(); });
        f.add(ctrl, 'reshuffle').name('Acak ulang kamar (R)');
        f.open();

        const applyVis = (show) => { gui.domElement.style.display = show ? '' : 'none'; };
        applyVis(visibilitySettings.showGUI !== false);
        window.addEventListener('gui-visibility-toggle', (e) => applyVis(!!e.detail?.showGUI));
    } catch (e) {
        console.warn('GUI tidak bisa diinisialisasi:', e);
    }
}

function hideLoadingScreen() {
    const ls = document.getElementById('loading-screen');
    if (!ls) return;
    ls.classList.add('fade-out');
    setTimeout(() => { ls.style.display = 'none'; }, 500);
}

const status = (s) => { try { window.__setStatus && window.__setStatus(s); } catch (e) {  } };

(async () => {
    try {
        status('Merakit kamar & memuat model…');
        world = await assembleKos(scene);
        status('Memasang material…');
        applyMaterials(world.root);
        addProps(world);
        status('Menyiapkan pencahayaan & collision…');
        setupLighting(scene, world);
        collision = createCollisionSystem(world);
        interaction = initInteraction(scene, camera, world, collision);
        setPlayerSpawn(world.spawn, world.spawnLookDir);
        setupGUI();
        hideLoadingScreen();
        console.log('[main] Kos dirakit. Pintu:', world.doors.length, '| Lampu:', world.lights.length, '| Saklar:', world.switches.length);
        renderer.setAnimationLoop(animate);
    } catch (err) {
        console.error('[main] Gagal merakit kos:', err);
        const lp = document.querySelector('.loading-text');
        if (lp) lp.textContent = 'Gagal memuat kos — cek console.';
    }
})();

window.addEventListener('resize', onWindowResize);
window.addEventListener('keydown', (event) => {
    if (event.key === 'g' || event.key === 'G') {
        visibilitySettings.showGUI = !visibilitySettings.showGUI;
        visibilitySettings.showUI = visibilitySettings.showGUI;
        const uiWrapper = document.getElementById('ui-wrapper');
        if (uiWrapper) {
            uiWrapper.style.opacity = visibilitySettings.showUI ? '1' : '0';
            uiWrapper.style.pointerEvents = visibilitySettings.showUI ? 'auto' : 'none';
        }
        saveSettings();
        window.dispatchEvent(new CustomEvent('gui-visibility-toggle', { detail: { showGUI: visibilitySettings.showGUI } }));
    }
    if ((event.key === 'r' || event.key === 'R') && !event.repeat) reshuffle();
});

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    const rawDelta = Math.min(0.05, clock.getDelta());
    const deltaTime = rawDelta / STEPS_PER_FRAME;
    const octrees = collision ? collision.octrees() : [];

    for (let i = 0; i < STEPS_PER_FRAME; i++) {
        updatePlayer(deltaTime, octrees);
        updateSpheres(deltaTime, octrees, spheres, playerCollider, playerVelocity);
        teleportPlayerIfOob(camera, playerCollider);
    }

    if (interaction) interaction.update(rawDelta);

    renderer.render(scene, camera);
    stats.update();
}

const container = document.getElementById('container');
if (container) container.appendChild(renderer.domElement);
const statsContainer = document.getElementById('stats-container');
if (statsContainer) statsContainer.appendChild(stats.domElement);

const uiWrapper = document.getElementById('ui-wrapper');
if (uiWrapper) {
    if (typeof visibilitySettings.showUI === 'undefined') visibilitySettings.showUI = true;
    uiWrapper.style.opacity = visibilitySettings.showUI ? '1' : '0';
    uiWrapper.style.pointerEvents = visibilitySettings.showUI ? 'auto' : 'none';
}
