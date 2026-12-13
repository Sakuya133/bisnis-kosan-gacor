import { CONFIG } from '../config.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { requestShadowUpdate } from './shadows.js';

// Preset kualitas (Rendah/Sedang/Tinggi) + resolusi dinamis (Fase F).
//   pixel ratio = min(devicePixelRatio, preset.dprCap) × skala; skala turun STEP bila fps < LOW_FPS selama LOW_TIME s
//   (tidak di bawah preset.dynMin) dan naik STEP bila fps > HIGH_FPS selama HIGH_TIME s (maks. MAX).
// Antialias hanya bisa ditentukan saat WebGLRenderer dibuat: perubahan preset → berlaku setelah muat ulang.
export function createQuality({ renderer, camera, sun, world }) {
    const R = CONFIG.RENDER;
    const DR = R.DYNAMIC_RES;
    let name = getSettings().quality;
    let preset = CONFIG.QUALITY.PRESETS[name];      // = merged(name) setelah override dipasang
    let scale = 1;
    let dynamic = true;
    let locked = null;          // Step 4 (F5): pixel ratio dikunci selama merekam video (null = bebas)
    let override = null;        // Step 4 (F8): nilai yang dipaksa di atas preset (mode sentuh: DPR 1, AO & berkas mati)
    let persistKey = 'quality'; // Step 4 (F8): mode sentuh menyimpan pilihannya di 'touchQuality'
    const merged = (n) => (override ? { ...CONFIG.QUALITY.PRESETS[n], ...override } : CONFIG.QUALITY.PRESETS[n]);
    let lowT = 0, highT = 0, acc = 0, frames = 0, fps = 60;
    const listeners = [];

    function basePR() { return Math.min(window.devicePixelRatio || 1, preset.dprCap); }
    function applyPixelRatio() {
        const pr = locked ?? basePR() * scale;
        if (Math.abs(renderer.getPixelRatio() - pr) > 1e-3) renderer.setPixelRatio(pr);
    }

    function setFurnitureShadows() {
        for (const rg of world.roomGroups) {
            rg.slotContainer.traverse((o) => { if (o.isMesh) o.castShadow = preset.furnitureShadows; });
        }
    }

    function apply(newName, { persist = true } = {}) {
        if (!CONFIG.QUALITY.PRESETS[newName]) return;
        name = newName;
        preset = merged(name);
        scale = Math.max(preset.dynMin, Math.min(DR.MAX, scale));
        applyPixelRatio();
        // bayangan matahari
        renderer.shadowMap.enabled = preset.shadows;
        sun.castShadow = preset.shadows;
        if (sun.shadow.mapSize.x !== preset.shadowMapSize) {
            sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
            if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        }
        setFurnitureShadows();
        // jumlah PointLight di pool (mengubahnya = kompilasi ulang shader, hanya saat ganti preset)
        if (world.lightPool) world.lightPool.setSize(preset.pointLights);
        camera.far = preset.cameraFar;
        camera.updateProjectionMatrix();
        // material perlu dikompilasi ulang bila status bayangan berubah
        world.root.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) o.material.needsUpdate = true; });
        requestShadowUpdate();
        if (persist) updateSettings({ [persistKey]: name });
        for (const fn of listeners) fn(name, preset);
    }

    function update(dt) {
        acc += dt; frames++;
        if (acc < DR.SAMPLE) return;
        fps = frames / acc;
        const span = acc;
        acc = 0; frames = 0;
        if (!dynamic || locked !== null) { lowT = highT = 0; return; }
        if (fps < DR.LOW_FPS) { lowT += span; highT = 0; } else if (fps > DR.HIGH_FPS) { highT += span; lowT = 0; } else { lowT = highT = 0; }
        if (lowT >= DR.LOW_TIME && scale > preset.dynMin + 1e-6) {
            scale = Math.max(preset.dynMin, +(scale - DR.STEP).toFixed(3));
            lowT = 0;
            applyPixelRatio();
        } else if (highT >= DR.HIGH_TIME && scale < DR.MAX - 1e-6) {
            scale = Math.min(DR.MAX, +(scale + DR.STEP).toFixed(3));
            highT = 0;
            applyPixelRatio();
        }
    }

    window.addEventListener('resize', () => applyPixelRatio());

    const q = {
        // Step 4 (F5): kunci pixel ratio (mis. 1 untuk video 1920×1080); null = kembali ke preset × skala dinamis
        lockPixelRatio(pr) { locked = pr === null || pr === undefined ? null : +pr; applyPixelRatio(); },
        // Step 4 (F8): override di atas preset (null = lepas); key = setting tempat pilihan preset disimpan
        setOverride(o, { key = 'quality', name: n = name } = {}) {
            override = o ? { ...o } : null;
            persistKey = key;
            apply(n, { persist: false });
        },
        get override() { return override; },
        get lockedPixelRatio() { return locked; },
        get name() { return name; },
        get preset() { return preset; },
        get scale() { return scale; },
        get fps() { return fps; },
        get pixelRatio() { return renderer.getPixelRatio(); },
        get dynamic() { return dynamic; },
        apply, update,
        // furnitur baru (R / replan) → bayangan perabot ikut preset
        afterFurnitureChange() { setFurnitureShadows(); requestShadowUpdate(); },
        // F9: jendela ukur fps dikosongkan saat diubah (sisa frame lambat sebelumnya tidak ikut menurunkan skala)
        setDynamic(on) { dynamic = !!on; lowT = highT = acc = 0; frames = 0; if (!dynamic) { scale = 1; applyPixelRatio(); } },
        onChange(fn) { listeners.push(fn); },
        presets: Object.entries(CONFIG.QUALITY.PRESETS).map(([k, v]) => ({ key: k, label: v.label })),
    };
    return q;
}
