import * as THREE from 'three';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';

import { CONFIG } from './config.js';
import { setupScene, camera, renderer, stats } from './core/sceneSetup.js';
import {
    playerCollider, playerVelocity, playerDirection, keyStates,
    initPlayerControls, updatePlayer, teleportPlayerIfOob, setPlayerSpawn, setPlayerPose,
    getPlayerState, getHeadPosition, setLook, respawn, setViewMode, applyLookDelta, setModelHidden,
    setAnalogMove, getAnalogMove,
} from './core/player.js';
import { spheres, initSpheres, updateSpheres } from './physics/physics.js';
import { visibilitySettings } from './utils/loader.js';

import { assembleKos, fillAllRooms, planFor, buildRoom } from './world/assembleKos.js';
import { applyMaterials } from './world/materials.js';
import { setMaxAnisotropy } from './world/textures.js';
import { addProps } from './world/props.js';
import { setupLighting } from './world/lighting.js';
import { createCollisionSystem } from './world/collision.js';
import { initInteraction } from './interact/interaction.js';
import { createPerfProbe } from './debug/perfProbe.js';
import { createColliderView } from './debug/colliderView.js';
import { createLayoutOverlay } from './debug/layoutOverlay.js';
import { getSettings } from './core/settings.js';
import { initShadows, requestShadowUpdate, shadowRequestCount } from './render/shadows.js';
import { mergeWorld } from './render/mergeStatic.js';
import { createZones } from './render/zones.js';
import { createQuality } from './render/quality.js';
import { createCameraRig } from './core/cameraRig.js';
import { createRoomCustomizer } from './world/roomCustom.js';
import { createCustomPanel } from './ui/customPanel.js';
import { currentModal, setTouchMode } from './ui/uiState.js';
import { initLoadingScreen } from './ui/loading.js';
import { createMenus } from './ui/menus.js';
import { createTimeOfDay } from './lighting/timeOfDay.js';
import { createLightingSystem } from './lighting/lightingSystem.js';
import { createTimeUI } from './ui/timeUI.js';
import { prepareOpenings } from './lighting/openings.js';
import { createPostFX } from './core/postfx.js';
import { createAO } from './render/ao.js';
import { loadRoomStore, parseDeepLink } from './data/roomStore.js';
import { createRoomCard } from './ui/roomCard.js';
import { createOwnerPanel } from './ui/ownerPanel.js';
import { createSusForm } from './ui/susForm.js';
import { createWeather } from './weather/weather.js';
import { createCinematic } from './tour/cinematic.js';
import { createTouchControls } from './input/touch.js';
import { createFotoMode } from './splat/fotoMode.js';
import { detectTouch, touchPresetName } from './input/touchMath.js';

// Fase I: layar muat dipasang sebelum pemuatan apa pun (Soldier, kit, aset) supaya LoadingManager menghitung semuanya.
const loading = initLoadingScreen();
const TEST_MODE = new URLSearchParams(location.search).has(CONFIG.MENU.TEST_PARAM);
const clock = new THREE.Clock();
const scene = setupScene();
const STEPS_PER_FRAME = CONFIG.PHYSICS.STEPS_PER_FRAME;
const probe = createPerfProbe(renderer, scene);
// Step 3 (L1): jam dunia (WIB, Surabaya). Berjalan di tur, menu utama, dan denah; berhenti di menu jeda.
const time = createTimeOfDay();
// Step 4 (F0): pipeline render layar terpusat (efek AO dipasang di F1)
const postfx = createPostFX({ renderer, scene, camera });
// Step 4 (F2): deep link ?time=16:30 mengatur jam sejak awal (?room=03 diproses setelah gedung dirakit)
const deepLink = parseDeepLink(location.search);
if (deepLink.minutes !== null) time.set({ minutes: deepLink.minutes });
// data kamar (harga, status, kontak) dimuat paralel dengan model
const roomStorePromise = CONFIG.FEATURES.booking
    ? loadRoomStore().catch((e) => { console.error('[kamar] data kamar gagal dimuat:', e); return null; })
    : Promise.resolve(null);
let colliderView = null;
let layoutOverlay = null;
let quality = null;
let zones = null;
let rig = null;
let customizer = null;
let customPanel = null;
let menus = null;
let lightingSys = null;
let timeUI = null;
let ao = null;
let roomStore = null;
let roomCard = null;
let ownerPanel = null;
let susForm = null;
let weather = null;
let cinematic = null;
let touch = null;
let foto = null;
const _head = new THREE.Vector3();

// Pegangan debug/uji (dipakai tools/perf.mjs & tools/selftest.mjs lewat Chrome headless).
const kos = {
    ready: false,
    archScale: CONFIG.ARCH.SCALE,
    renderer, scene, camera, probe, time, postfx,
    world: null, collision: null, interaction: null,
    setPose: (p) => setPlayerPose(p),
    player: { collider: playerCollider, velocity: playerVelocity, keyStates, update: updatePlayer, getState: getPlayerState, setLook, teleportIfOob: teleportPlayerIfOob, respawn, setViewMode, applyLookDelta, setAnalogMove, getAnalogMove },
};
window.__kos = kos;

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

function afterFurnitureChange() {
    world.roomGroups.forEach((rg) => applyMaterials(rg.slotContainer));
    if (customizer) customizer.reapply();             // kasur baru → clone seprai per kamar dipasang ulang
    scene.updateMatrixWorld(true);
    collision.rebuildFurniture();
    if (quality) quality.afterFurnitureChange();       // bayangan perabot ikut preset + render ulang peta bayangan
    if (zones) zones.refresh();
    if (layoutOverlay) layoutOverlay.refresh(true);
}

// R: semua kamar direncanakan ulang dengan seed baru (seed kamar + bump·SEED_BUMP), collider perabot dibangun ulang.
async function refillRooms(bump) {
    if (!world || reshuffling) return;
    reshuffling = true;
    try {
        const t0 = performance.now();
        await fillAllRooms(world, bump);
        seedBump = bump;
        afterFurnitureChange();
        const plans = world.roomGroups.map((rg) => rg.plan);
        const ms = plans.reduce((a, p) => a + (p.ms || 0), 0);
        console.log(`[main] Kamar diacak ulang (seedBump=${bump}, mode ${world.layoutMode}): planner ${ms.toFixed(0)} ms total, ` +
            `total ${(performance.now() - t0).toFixed(0)} ms, fallback ${plans.filter((p) => p.fallback).length}.`);
    } catch (e) {
        console.error('[main] Gagal mengacak ulang:', e);
    } finally {
        reshuffling = false;
    }
}
const reshuffle = () => refillRooms(seedBump + 1);

// Satu kamar dengan seed tertentu (untuk alat uji & tangkapan layar).
async function replanRoom(number, seed) {
    const rg = world.roomGroups.find((r) => r.def.number === number);
    if (!rg) throw new Error(`kamar ${number} tidak ada`);
    const plan = planFor(world, rg, world.dims, 0, seed);
    await buildRoom(world, rg, plan);
    afterFurnitureChange();
    return plan;
}

function setLayoutMode(mode) {
    if (!world || (mode !== 'procedural' && mode !== 'preset')) return null;
    world.layoutMode = mode;
    return refillRooms(seedBump);     // seed sama, hanya mode yang berganti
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
        if (quality) {
            ctrl.quality = quality.name;
            const opts = Object.fromEntries(quality.presets.map((p) => [p.label, p.key]));
            f.add(ctrl, 'quality', opts).name('Kualitas').onChange((v) => quality.apply(v));
        }
        f.open();
        if (ao && CONFIG.FEATURES.ao) {
            const fa = gui.addFolder('AO (F6)');
            const actl = { on: ao.debugOn, display: 'Combined', intensity: CONFIG.AO.INTENSITY, radius: CONFIG.AO.RADIUS };
            fa.add(actl, 'on').name('Nyala').listen().onChange((v) => ao.setDebug(v));
            fa.add(actl, 'display', ['Combined', 'AO', 'No AO', 'Split']).name('Tampilan').onChange((v) => ao.setDisplayMode(v));
            fa.add(actl, 'intensity', 0, 6, 0.1).name('Intensitas').onChange((v) => { if (ao.n8ao) ao.n8ao.configuration.intensity = v; });
            fa.add(actl, 'radius', 0.1, 2, 0.05).name('Radius (m)').onChange((v) => { if (ao.n8ao) ao.n8ao.configuration.aoRadius = v; });
            window.addEventListener('keydown', (e) => { if (e.code === 'F6') actl.on = ao.debugOn; });
            fa.close();
        }

        const applyVis = (show) => { gui.domElement.style.display = show ? '' : 'none'; };
        applyVis(visibilitySettings.showGUI !== false);
        window.addEventListener('gui-visibility-toggle', (e) => applyVis(!!e.detail?.showGUI));
    } catch (e) {
        console.warn('GUI tidak bisa diinisialisasi:', e);
    }
}

const status = (s) => loading.stage(s);

(async () => {
    try {
        status('Merakit kamar & memuat model…');
        world = await assembleKos(scene);
        status('Memasang material…');
        setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());
        applyMaterials(world.root);
        addProps(world);
        // Step 3 (L3): lubang jendela di dinding visual, kaca tanpa bayangan, gorden kamar 01 dibuka (sebelum merge)
        const openingsInfo = prepareOpenings(world);
        console.log('[main] Bukaan cahaya:', JSON.stringify(openingsInfo.report));
        status('Menyiapkan pencahayaan & collision…');
        const lighting = setupLighting(scene, world);
        collision = createCollisionSystem(world);
        rig = createCameraRig(camera, () => collision.octrees());
        colliderView = createColliderView(scene, collision, camera);
        layoutOverlay = createLayoutOverlay(world, (out) => { out.x = playerCollider.end.x; out.z = playerCollider.end.z; return out; });
        interaction = initInteraction(scene, camera, world, collision, getHeadPosition);
        // Fase F: gabung mesh statis per material SETELAH collider dibangun, lalu kualitas/bayangan/zona
        status('Mengoptimalkan scene…');
        const merge = mergeWorld(world);
        world.mergeReport = merge;
        console.log(`[main] Mesh statis digabung: ${merge.before} → ${merge.after} mesh.`);
        initShadows(renderer);
        quality = createQuality({ renderer, camera, sun: lighting.sun, world });
        // Step 4 (F8): perangkat sentuh → preset Rendah (atau pilihan sentuh pengguna) + DPR 1, AO & berkas mati
        if (detectTouch(getSettings(), window)) {
            setTouchMode(true);
            quality.setOverride(CONFIG.TOUCH.OVERRIDE, { key: 'touchQuality', name: touchPresetName(getSettings()) });
        } else quality.apply(getSettings().quality, { persist: false });
        zones = createZones(world, {
            getPreset: () => quality.preset,
            onChange: () => { if (quality.preset.furnitureShadows) requestShadowUpdate(); },
        });
        // Step 3: langit, matahari/bulan, env map, exposure (sebelum warmup denah: varian shader ikut dikompilasi)
        status('Menyiapkan langit & siklus waktu…');
        lightingSys = createLightingSystem({
            renderer, scene, camera, time, lighting, world, zones, quality,
            getMode: () => (menus ? menus.mode : 'orbit'),
        });
        // Step 4 (F1): ambient occlusion lewat postfx (Rendah: mati; Sedang: setengah resolusi; Tinggi: penuh)
        ao = createAO({ renderer, scene, camera, postfx, quality,
            getOverlayObjects: () => [lightingSys.shafts.mesh, lightingSys.shafts.dust] });
        // Step 3 (L7): pengaturan pencahayaan & kecepatan waktu bawaan (localStorage) → subsistem
        const applyLightSettings = (s, only) => {
            const has = (k) => !only || k in only;
            if (has('shafts')) lightingSys.shafts.setEnabled(s.shafts);
            if (has('envMap')) lightingSys.sky.setEnvEnabled(s.envMap);
            if (has('shadowMap')) lightingSys.shadows.setMapOverride(s.shadowMap);
            if (has('timeSpeed')) time.set({ speed: s.timeSpeed, silent: !only });
        };
        applyLightSettings(getSettings());
        window.addEventListener('settings-change', (e) => applyLightSettings(e.detail.settings, e.detail.changed));
        // L6: jam sinar langsung 8 kamar untuk tanggal hari ini (±20 ms) di balik layar muat
        lightingSys.analysis.analyze();
        // Fase H: kustomisasi kamar (lapisan cat + seprai per kamar, localStorage) + panel (E pada dinding/kasur)
        customizer = createRoomCustomizer(world);
        customPanel = createCustomPanel(customizer, {
            getRoomNumbers: () => world.roomGroups.map((rg) => rg.def.number),
            onClose: (n, info) => { if (menus) menus.onCustomClosed(info); },      // dibuka dari menu jeda → kembali ke jeda
        });
        interaction.setCustomHooks({ pickWall: customizer.pickWall, open: (n, tab) => customPanel.open(n, tab) });
        zones.refresh();
        setPlayerSpawn(world.spawn, world.spawnLookDir);
        setupGUI();
        // Fase I: menu utama/jeda/pengaturan/kredit + denah 3D; varian shader denah dikompilasi di balik layar muat
        status('Menyiapkan menu & denah 3D…');
        menus = createMenus({
            renderer, camera, world, zones, quality, rig, customPanel, customizer, stats, hemi: lighting.hemi,
            player: { respawn, setPose: setPlayerPose, getState: getPlayerState, getHead: getHeadPosition },
            lightingSys, time,
            testMode: TEST_MODE,
            // Step 4 (F1): render layar lewat postfx; varian shader render-target AO ikut disiapkan denah
            renderFrame: () => postfx.render(0), compileTarget: () => (ao ? ao.compileTarget() : null),
        });
        // Step 3 (L7): HUD jam, panel waktu (T), [ / ], kartu profil cahaya kamar, bilah waktu & profil di denah
        timeUI = createTimeUI({ time, sys: lightingSys, menus, zones, renderer, testMode: TEST_MODE });
        // Step 4 (F2): kartu kamar, Daftar Kamar, booking WhatsApp, plat pintu berstatus (setelah timeUI: profil cahaya)
        roomStore = await roomStorePromise;
        if (roomStore) roomCard = createRoomCard({ store: roomStore, menus, zones, world, time, denah: menus.denah, testMode: TEST_MODE });
        // Step 4 (F3): Mode Pemilik (#admin / Pengaturan), PIN dari CONFIG.ADMIN (bukan pengaman)
        if (roomStore && CONFIG.FEATURES.admin) ownerPanel = createOwnerPanel({ store: roomStore, menus, testMode: TEST_MODE });
        // Step 4 (F4): kuesioner SUS (menu "Beri Penilaian") + tab rekap di Mode Pemilik
        if (CONFIG.FEATURES.sus) susForm = createSusForm({ menus, ownerPanel, testMode: TEST_MODE });
        // Step 4 (F7): cuaca (hook ke sistem cahaya, tombol di panel waktu). Sebelum warmup AO & denah: shader hujan,
        // awan, kilat & material basah ikut disiapkan untuk semua varian render
        if (CONFIG.FEATURES.weather) {
            weather = createWeather({ renderer, scene, camera, time, sys: lightingSys, lighting, world, zones, quality, menus, timeUI, testMode: TEST_MODE });
            console.log(`[main] Cuaca siap: ${weather.wetTargets.length} permukaan bisa basah, shader ${weather.compileMs.toFixed(0)} ms.`);
        }
        // Step 4 (F5): tur sinematik 75 s + rekam video (menu utama: "Tur Sinematik" / "Rekam Tur")
        if (CONFIG.FEATURES.cinematic) {
            cinematic = createCinematic({ renderer, scene, camera, time, sys: lightingSys, world, zones, menus, weather, interaction, roomStore,
                susForm, quality, setModelHidden, denah: menus.denah, collision, testMode: TEST_MODE });
            menus.onCinematic = (o) => cinematic.start(o);
        }
        // Step 4 (F6): Mode Foto Asli (Gaussian splat, renderer sendiri di js/splat/)
        if (CONFIG.FEATURES.splat) {
            foto = createFotoMode({ renderer, scene, camera, postfx, menus, quality, setModelHidden, testMode: TEST_MODE });
            menus.onFoto = () => foto.start();
        }
        // Step 4 (F8): kontrol layar sentuh (joystick nipplejs, swipe, tombol Interaksi/Kamera/Menu/kontekstual)
        if (CONFIG.FEATURES.touch) {
            touch = createTouchControls({ menus, interaction, zones, roomCard, timeUI, quality, cinematic,
                player: { setAnalogMove, applyLookDelta, getState: getPlayerState }, testMode: TEST_MODE });
            const syncTouch = () => (detectTouch(getSettings(), window) ? touch.enable() : touch.disable());
            menus.onTouchMode = syncTouch;
            try { window.matchMedia(CONFIG.TOUCH.QUERY).addEventListener('change', syncTouch); } catch (e) { /* browser lama */ }
            syncTouch();
            if (touch.active) console.log(`[main] Mode layar sentuh: preset ${quality.preset.label}, pixel ratio ${renderer.getPixelRatio()}.`);
        }
        const aw = ao.warmup();
        if (aw) console.log(`[main] Shader AO (render target) disiapkan: ${aw.programs} program, ${aw.ms.toFixed(0)} ms.`);
        const warm = menus.denah.warmup();
        if (warm) console.log(`[main] Shader denah disiapkan: ${warm.programs} program, ${warm.ms.toFixed(0)} ms.`);
        loading.done();
        menus.start({ room: parseDeepLink(location.search, world.roomGroups.map((rg) => rg.def.number)).room });
        if (ownerPanel) ownerPanel.checkHash();
        console.log('[main] Kos dirakit. Pintu:', world.doors.length, '| Lampu:', world.lights.length, '| Saklar:', world.switches.length);
        Object.assign(kos, {
            world, collision, interaction, colliderView, layoutOverlay, quality, zones, rig, customizer, customPanel,
            menus, denah: menus.denah, loading, lighting, lightingSys, timeUI, ao, roomStore, roomCard, ownerPanel, susForm, weather, cinematic, touch, foto, testMode: TEST_MODE,
            shadowRequests: shadowRequestCount, requestShadowUpdate,
            reshuffle, replanRoom, setLayoutMode,
            // fitur kamar + dimensi aset untuk tools/planner_bench.mjs (Node)
            plannerFixture: () => ({
                generated: new Date().toISOString(), archScale: CONFIG.ARCH.SCALE, catalog: world.dims,
                rooms: world.roomGroups.map((rg) => ({ number: rg.def.number, seed: rg.def.seed, features: rg.features })),
            }),
        });
        renderer.setAnimationLoop(animate);
        kos.ready = true;
    } catch (err) {
        console.error('[main] Gagal merakit kos:', err);
        const lp = document.querySelector('.loading-text');
        if (lp) lp.textContent = 'Gagal memuat kos — cek console.';
    }
})();

window.addEventListener('resize', onWindowResize);
window.addEventListener('keydown', (event) => {
    if (currentModal() && !/^F\d+$/.test(event.code)) return;     // panel/menu terbuka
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
    if (event.code === 'F3') { event.preventDefault(); probe.toggle(); }
    if (event.code === 'F4') { event.preventDefault(); if (colliderView) colliderView.toggle(); }
    // Step 4 (F1): bandingkan AO nyala/mati (debug, tidak disimpan)
    if (event.code === 'F6') { event.preventDefault(); if (ao) console.log(`[ao] ${ao.toggle() ? 'nyala' : 'mati'} (F6)`); }
    if (event.code === 'KeyL' && !event.repeat && layoutOverlay) layoutOverlay.toggle();
});

function onWindowResize() {
    if (cinematic && cinematic.sizeLocked) return;     // merekam video: kanvas dikunci 1920×1080
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    const frameDelta = clock.getDelta();
    const rawDelta = Math.min(CONFIG.PHYSICS.MAX_FRAME_DELTA, frameDelta);
    const deltaTime = rawDelta / STEPS_PER_FRAME;
    const octrees = collision ? collision.octrees() : [];
    const simulate = !menus || menus.simulate;       // berhenti saat menu jeda/pengaturan/kredit, menu utama, denah

    // jam dunia: dt nyata (dibatasi 0,25 s supaya tab yang lama tidak aktif tidak melompat berjam-jam)
    if (!menus || menus.mode !== 'play' || menus.simulate) time.advance(Math.min(frameDelta, 0.25));

    let t = performance.now();
    if (simulate) {
        for (let i = 0; i < STEPS_PER_FRAME; i++) {
            updatePlayer(deltaTime, octrees);
            teleportPlayerIfOob(camera, playerCollider);
        }
    }
    let t2 = performance.now();
    probe.mark('pemain', t2 - t);
    t = t2;
    if (simulate) {
        for (let i = 0; i < STEPS_PER_FRAME; i++) {
            updateSpheres(deltaTime, octrees, spheres, playerCollider, playerVelocity);
        }
    }
    t2 = performance.now();
    probe.mark('bola', t2 - t);
    t = t2;

    if (menus) menus.frame(rawDelta);           // kamera orbit menu utama / OrbitControls denah, penghalang pointer lock
    if (timeUI) timeUI.frame();                 // HUD jam, kartu profil cahaya kamar (Step 3 L7)
    if (roomCard) roomCard.frame();             // kartu kamar sekali per kamar per tur (Step 4 F2)
    if (touch) touch.frame();                   // tombol layar sentuh: label Interaksi/kontekstual (Step 4 F8)
    const fotoOn = !!(foto && foto.active);
    const touring = !!(cinematic && cinematic.active) || fotoOn;     // kamera dikendalikan tur / Mode Foto Asli
    if (rig && !touring && (!menus || menus.mode === 'play')) rig.update(rawDelta);   // kamera setelah fisika, sebelum raycast interaksi
    if (cinematic && cinematic.active) cinematic.update(rawDelta);    // tur sinematik: kamera, jam, cuaca, pintu, caption (Step 4 F5)
    if (fotoOn) foto.update(rawDelta);          // Mode Foto Asli: orbit/terbang, urut splat (Step 4 F6)
    t2 = performance.now();
    probe.mark('kamera', t2 - t);
    t = t2;
    if (interaction) interaction.update(rawDelta);
    if (colliderView) colliderView.update(rawDelta);
    if (zones) { if (touring) _head.copy(camera.position); else getHeadPosition(_head); zones.update(camera.position, _head); }
    if (world && world.lightPool) world.lightPool.update(rawDelta, menus ? menus.lightProbe : camera);
    if (weather) weather.update(rawDelta);       // cuaca: transisi, hujan, kilat (sebelum hook sistem cahaya)
    if (lightingSys) lightingSys.update(rawDelta);
    if (quality) quality.update(frameDelta);
    if (layoutOverlay) layoutOverlay.update(rawDelta);
    t2 = performance.now();
    probe.mark('interaksi', t2 - t);
    t = t2;

    if (fotoOn) foto.render(rawDelta);          // splat saja, atau model + splat (Bandingkan)
    else postfx.render(rawDelta);
    if (cinematic && cinematic.recording) cinematic.afterRender();     // komposit video (buffer kanvas masih utuh)
    t2 = performance.now();
    probe.mark('render', t2 - t);
    stats.update();
    probe.frame(frameDelta);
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
