import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getSettings } from '../core/settings.js';
import { createRain } from './rain.js';
import { createClouds } from './clouds.js';
import { createLightning } from './lightning.js';
import { createWeatherAudio } from './audio.js';
import { valueNoise1D, mulberry32 } from './noise.js';

// Step 4 (F7): cuaca Cerah / Berawan / Hujan / Badai.
//
// Cara kerja: sistem cahaya Step 3 tetap menghitung langit CERAH tiap frame (sky.update), lalu hook `afterSky`
// mengalikan hasilnya dengan parameter cuaca (CONFIG.WEATHER.STATES): matahari & hemisphere turun, turbiditas naik,
// kabut memendek & mengabu, kompensasi exposure (adaptasi mata), env map lebih redup. Hook `afterLights` meredupkan
// isi cahaya jendela (L4). Berkas cahaya (L5) ikut redup karena membaca sky.state.intensity yang sudah dikalikan.
// Semua nilai yang disentuh dihitung ulang oleh Step 3 tiap frame (atau diset absolut dari nilai dasar), jadi tidak
// ada efek menumpuk.
//
// Selama pengukur terang L6 bekerja (sys.measuring), cuaca DINETRALKAN dan objek cuaca disembunyikan: jam sinar &
// indeks terang kamar tetap mengasumsikan langit cerah (dicatat di laporan & kartu profil).
//
// Transisi: semua parameter diinterpolasi smoothstep selama TRANSITION_S (5–10 s). Permukaan basah punya dinamika
// sendiri: basah cepat (UP_S), kering lambat (DRY_S).
// Jumlah lampu tetap; kilat hanya menaikkan intensitas hemisphere yang sudah ada dan tidak meminta update bayangan.

export const WEATHER_KEYS = ['cerah', 'berawan', 'hujan', 'badai'];

const CLOUD = '<path class="wc" d="M7.2 19.5h10.6a4.1 4.1 0 0 0 .5-8.2 5.6 5.6 0 0 0-10.8 1.4 3.4 3.4 0 0 0-.3 6.8z"/>';
export const ICONS = {
    cerah: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ws" cx="12" cy="12" r="4.6"/><path class="wsr" d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1"/></svg>',
    berawan: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ws" cx="8.5" cy="8.5" r="3.6"/><path class="wsr" d="M8.5 1.6v2M1.6 8.5h2M3.6 3.6l1.4 1.4M13.4 3.6 12 5"/>${CLOUD}</svg>`,
    hujan: `<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(0 -3)">${CLOUD}</g><path class="wr" d="M8.5 19l-1 3M12.5 19l-1 3M16.5 19l-1 3"/></svg>`,
    badai: `<svg viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(0 -3)">${CLOUD}</g><path class="wb" d="M12.6 15.2 9.8 19.6h2.6l-1.3 3.6 3.9-5.3h-2.6l1.4-2.7z"/></svg>`,
};
export const PARAMS = ['sun', 'hemi', 'fill', 'env', 'turbidity', 'grey', 'fog', 'exposure', 'cloud', 'cloudLight', 'rain', 'wet', 'lightning'];
export const ease = (t) => t * t * (3 - 2 * t);

export function lerpParams(from, to, k, out = {}) {
    for (const p of PARAMS) out[p] = from[p] + (to[p] - from[p]) * k;
    return out;
}

// waktu permainan absolut (menit) → cuaca mode acak. Deterministik untuk seed yang sama.
export function totalMinutes(date, minutes) {
    return Math.floor(Date.UTC(date.y, date.m - 1, date.d) / 86400000) * 1440 + minutes;
}
export function cloudinessAt(total, R = CONFIG.WEATHER.RANDOM) {
    let c = valueNoise1D(R.SEED, total / R.PERIOD_MIN);
    const hour = ((((total % 1440) + 1440) % 1440) / 60);
    c += R.AFTERNOON_BIAS * Math.max(0, 1 - Math.abs(hour - 16) / 2.5);
    return Math.min(1, c);
}
export function weatherAt(total, R = CONFIG.WEATHER.RANDOM) {
    const c = cloudinessAt(total, R);
    const [a, b, d] = R.THRESHOLDS;
    return c < a ? 'cerah' : c < b ? 'berawan' : c < d ? 'hujan' : 'badai';
}

export function createWeather({ renderer, scene, camera, time, sys, lighting, world, zones, quality, menus, timeUI = null, testMode = false }) {
    const W = CONFIG.WEATHER;
    const S = W.STATES;
    const sky = sys.sky;
    const hemi = lighting.hemi, sun = lighting.sun;
    // langit layar saja (uniform per material): env map tetap dirender dari langit cerah
    const skyScale = sky.sky.material.uniforms.skyScale;
    const skyScaleBase = skyScale.value;
    const sunDisc = sky.sky.material.uniforms.sunDisc;
    const sunDiscBase = sunDisc.value;
    const fogBase = scene.fog ? { near: scene.fog.near, far: scene.fog.far } : null;

    let target = W.DEFAULT, mode = 'manual';
    const cur = { ...S[target] }, from = { ...S[target] }, to = { ...S[target] };
    let k = 1, wet = cur.wet, paused = false;
    let nextStrike = 4;
    const listeners = new Set();
    const st = { strikes: 0, lastStrike: null, flash: 0, rainVisible: false, wetApplied: 0, hooks: 0 };
    const rng = mulberry32(W.RANDOM.SEED * 7 + 3);

    // ---------------------------------------------------------------- objek
    const group = new THREE.Group();
    group.name = 'cuaca';
    const R = W.RAIN;
    const maxDrops = Math.max(...Object.values(CONFIG.QUALITY.PRESETS).map((p) => p.rainDrops || 0));
    const rain = createRain({ maxDrops });
    const clouds = createClouds({ seed: W.RANDOM.SEED + 11, C: W.CLOUDS });
    const L = W.LIGHTNING;
    const bolt = createLightning({ depth: L.DEPTH, branches: L.BRANCHES });
    group.add(rain.mesh, clouds.mesh, bolt.mesh);
    scene.add(group);
    const applyPreset = (p) => rain.setDrawCount(p.rainDrops || 0);
    applyPreset(quality.preset);
    quality.onChange((name, p) => applyPreset(p));

    // masker atap: jejak kamar + koridor (satu persegi) dan menara tangga
    const roofed = new THREE.Box3();
    for (const r of zones.rooms) roofed.union(r.box);
    for (const c of zones.corridors || []) roofed.union(c.box);
    const pad = R.ROOF_PAD;
    rain.uniforms.uMask.value[0].set(roofed.min.x - pad, roofed.min.z - pad, roofed.max.x + pad, roofed.max.z + pad);
    rain.uniforms.uMaskTop.value[0] = roofed.max.y + 0.6;
    if (world.stairs && world.stairs.box) {
        const sb = world.stairs.box;
        rain.uniforms.uMask.value[1].set(sb.min.x - pad, sb.min.z - pad, sb.max.x + pad, sb.max.z + pad);
        rain.uniforms.uMaskTop.value[1] = sb.max.y + 0.3;
    }
    const buildingCenter = roofed.getCenter(new THREE.Vector3());
    rain.uniforms.uSpeed.value = R.SPEED;
    rain.uniforms.uLen.value = R.LENGTH;
    rain.uniforms.uWind.value.set(R.WIND[0], R.WIND[1]);
    rain.uniforms.uOpacity.value = R.OPACITY;

    // ---------------------------------------------------------------- permukaan basah (clone material)
    // Material asli dipakai saat kering (tampilan Step 3 tidak berubah) dan tidak pernah diubah / di-dispose.
    // Basah (Sedang/Tinggi): MeshStandardMaterial milik cuaca — lebih gelap, roughness turun, pantulan langit naik.
    // Basah (Rendah, preset wetPbr:false): clone material asli yang hanya digelapkan (tanpa biaya PBR di GPU lemah).
    // Dummy tak terlihat memegang kedua material basah supaya ikut dikompilasi di warmup (renderer.compile menelusuri
    // objek tak terlihat juga), jadi berganti cuaca tidak memicu kompilasi shader mendadak.
    const WT = W.WET;
    const wetTargets = [];
    const warm = new THREE.Group();
    warm.name = 'cuaca_warmup';
    const addDummy = (mesh, mat) => {
        const d = new THREE.Mesh(mesh.geometry, mat);
        d.visible = false;
        d.receiveShadow = mesh.receiveShadow; d.castShadow = false;
        d.raycast = () => {};
        d.userData.noCollide = true;
        warm.add(d);
    };
    for (const name of WT.TARGETS) {
        let mesh = null;
        world.root.traverse((o) => { if (!mesh && o.isMesh && !o.isInstancedMesh && o.name === name && !Array.isArray(o.material)) mesh = o; });
        if (!mesh) { console.warn(`[cuaca] permukaan basah "${name}" tidak ditemukan`); continue; }
        const dry = mesh.material;
        let pbr;
        if (dry.isMeshStandardMaterial) pbr = dry.clone();
        else {
            pbr = new THREE.MeshStandardMaterial({
                color: dry.color.clone(), map: dry.map || null, side: dry.side, transparent: dry.transparent, opacity: dry.opacity,
                alphaTest: dry.alphaTest, vertexColors: dry.vertexColors, flatShading: !!dry.flatShading, fog: dry.fog,
                roughness: WT.DRY_ROUGHNESS, metalness: 0,
            });
        }
        pbr.name = `${dry.name || name}_basah`;
        const lite = dry.clone();
        lite.name = `${dry.name || name}_basah_rendah`;
        // Lambert tidak menerima env map (three: scene.environment hanya untuk Standard): mulai dari 0 supaya saat
        // berganti ke material basah tampilannya sama, lalu naik ke WET.ENV
        const base = { color: pbr.color.clone(), roughness: pbr.roughness, envMapIntensity: dry.isMeshStandardMaterial ? pbr.envMapIntensity : 0, lite: lite.color.clone() };
        addDummy(mesh, pbr);
        addDummy(mesh, lite);
        wetTargets.push({ name, mesh, dry, pbr, lite, base });
    }
    scene.add(warm);
    function applyWet(w) {
        const on = w > 0.002;
        const usePbr = quality.preset.wetPbr !== false;
        for (const t of wetTargets) {
            let m = t.dry;
            if (on && usePbr) {
                t.pbr.color.copy(t.base.color).multiplyScalar(1 - WT.DARKEN * w);
                t.pbr.roughness = t.base.roughness + (WT.ROUGHNESS - t.base.roughness) * w;
                t.pbr.envMapIntensity = t.base.envMapIntensity + (WT.ENV - t.base.envMapIntensity) * w;
                m = t.pbr;
            } else if (on) {
                t.lite.color.copy(t.base.lite).multiplyScalar(1 - WT.DARKEN * w);
                m = t.lite;
            }
            if (t.mesh.material !== m) t.mesh.material = m;
        }
        st.wetApplied = on ? w : 0;
    }

    // ---------------------------------------------------------------- suara
    const audio = createWeatherAudio({ A: W.AUDIO });

    // ---------------------------------------------------------------- status & transisi
    function emit() { for (const fn of listeners) { try { fn(target, mode); } catch (e) { console.error('[cuaca] listener gagal:', e); } } }
    function set(name, { instant = false, keepMode = false } = {}) {
        if (!S[name]) return false;
        if (!keepMode) mode = 'manual';
        if (name !== target || instant) {
            Object.assign(from, cur);
            Object.assign(to, S[name]);
            target = name;
            k = instant ? 1 : 0;
            if (instant) { Object.assign(cur, to); wet = cur.wet; }
            nextStrike = 2 + rng() * 3;
        }
        syncUI();
        emit();
        return true;
    }
    function setMode(m) {
        mode = m === 'acak' ? 'acak' : 'manual';
        if (mode === 'acak') set(weatherAt(totalMinutes(time.date, time.minutes)), { keepMode: true });
        syncUI();
        emit();
    }
    function advance(dt) {
        if (mode === 'acak') {
            const w = weatherAt(totalMinutes(time.date, time.minutes));
            if (w !== target) set(w, { keepMode: true });
        }
        if (k < 1) {
            k = Math.min(1, k + dt / W.TRANSITION_S);
            lerpParams(from, to, ease(k), cur);
        }
        // basah: naik cepat saat hujan, kering lambat
        const wt = cur.wet;
        const tau = wt > wet ? WT.UP_S : WT.DRY_S;
        wet = dt > 0 ? wet + (wt - wet) * (1 - Math.exp(-dt / tau)) : wet;
        if (Math.abs(wet - wt) < 0.002) wet = wt;
        rain.uniforms.uTime.value += dt;
        const dr = clouds.uniforms.uDrift.value;
        dr.set((dr.x + dt * W.CLOUDS.DRIFT[0]) % 1, (dr.y + dt * W.CLOUDS.DRIFT[1]) % 1);
        // kilat (tidak di denah: denah untuk membaca kamar)
        if (cur.lightning > 0.5 && !sys.measuring && menus.mode !== 'denah') {
            nextStrike -= dt;
            if (nextStrike <= 0) { strike(); nextStrike = L.MIN_GAP_S + rng() * (L.MAX_GAP_S - L.MIN_GAP_S); }
        }
        st.flash = bolt.update(dt);
    }

    // sambaran sejauh d (m) pada azimut az. Digambar di jarak R ≤ FAR_FRACTION × camera.far × cos θ (preset 90–400 m)
    // dengan sudut θ yang sama seperti sambaran sungguhan sejauh d; guntur memakai d asli (tertunda d / 343 s).
    function strike({ distance = null, azimuth = null } = {}) {
        const d = distance ?? L.DIST[0] + rng() * (L.DIST[1] - L.DIST[0]);
        const az = azimuth ?? rng() * Math.PI * 2;
        const camPos = camera.getWorldPosition(new THREE.Vector3());
        // seluruh kilat (pangkal sampai puncak di sudut θ) harus di dalam far plane walau kamera mendongak/menunduk
        const theta = Math.atan(L.CLOUD_BASE / d);
        const R = Math.min(d, camera.far * L.FAR_FRACTION * Math.cos(theta));
        const ground = new THREE.Vector3(camPos.x + Math.cos(az) * R, 0, camPos.z + Math.sin(az) * R);
        const info = bolt.strike({ ground, top: R * Math.tan(theta), rough: L.ROUGH, width: R * L.WIDTH_RAD, camPos, rng, duration: L.DURATION_S });
        const indoor = menus.mode === 'play' && zones.here.kind === 'kamar';
        const th = audio.thunder(d, { indoor });
        st.strikes++;
        st.lastStrike = {
            distance: d, renderDistance: +R.toFixed(2), angleDeg: +(theta * 180 / Math.PI).toFixed(1),
            points: info.points.length, thunderDelay: th.delay, thunderAt: th.at,
        };
        return st.lastStrike;
    }

    // ---------------------------------------------------------------- hook sistem cahaya
    const _g = new THREE.Color();
    function greyOf(c, out) { const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; return out.setRGB(y, y, y); }
    function afterSky() {
        st.hooks++;
        const measuring = sys.measuring;
        if (measuring) {
            rain.mesh.visible = false; clouds.mesh.visible = false; bolt.mesh.visible = false;
            skyScale.value = skyScaleBase;
            sunDisc.value = sunDiscBase;
            if (fogBase) { scene.fog.near = fogBase.near; scene.fog.far = fogBase.far; }
            applyWet(0);
            return;
        }
        // kilatan lebih lemah di siang hari (langit sudah terang)
        const dayK = THREE.MathUtils.smoothstep(sky.state.sunAlt, -4, 12);
        const f = st.flash * (1 - L.DAY_DAMP * dayK);
        sun.intensity *= cur.sun;
        sky.state.intensity *= cur.sun;
        hemi.intensity *= cur.hemi * (1 + f * L.FLASH_HEMI);
        if (cur.grey > 0) {
            hemi.color.lerp(greyOf(hemi.color, _g), cur.grey * 0.6);
            hemi.groundColor.lerp(greyOf(hemi.groundColor, _g), cur.grey * 0.6);
        }
        sky.uniforms.turbidity.value += cur.turbidity;
        skyScale.value = skyScaleBase * (1 - 0.45 * cur.grey) * (1 + f * L.FLASH_SKY);
        scene.environmentIntensity *= cur.env;
        renderer.toneMappingExposure *= cur.exposure;
        // awan: warna kabut/cakrawala Step 3 SEBELUM diabukan (ikut jam), lebih gelap saat badai
        const fogCol = scene.fog ? scene.fog.color : null;
        if (fogCol) clouds.uniforms.uLight.value.copy(fogCol).multiplyScalar(W.CLOUDS.BRIGHT * cur.cloudLight * (1 + f * L.FLASH_CLOUD));
        clouds.uniforms.uCover.value = cur.cloud;
        clouds.uniforms.uDark.value = W.CLOUDS.STORM_DARK * cur.grey;
        clouds.mesh.visible = cur.cloud > 0.01;
        // awan menutup cakram matahari, bintang, dan bulan (diset absolut oleh sky.update tiap frame)
        sunDisc.value = sunDiscBase * (1 - 0.97 * Math.min(1, cur.cloud * 1.15));
        if (cur.cloud > 0) {
            const clear = 1 - Math.min(1, cur.cloud * 1.2);
            const su = sky.stars.material.uniforms.uOpacity, mu = sky.moon.material.uniforms.uOpacity;
            su.value *= clear; mu.value *= clear;
            if (su.value < 0.002) sky.stars.visible = false;
            if (mu.value < 0.002) sky.moon.visible = false;
        }
        if (fogCol && cur.grey > 0) {
            fogCol.lerp(greyOf(fogCol, _g).multiplyScalar(0.85), cur.grey);
            if (scene.background && scene.background.isColor) scene.background.copy(fogCol);
            sky.uniforms.belowColor.value.copy(fogCol);
        }
        if (fogBase) { scene.fog.near = fogBase.near * cur.fog; scene.fog.far = fogBase.far * cur.fog; }
        // tanah jauh di bawah cakrawala (shader langit) ikut basah
        if (wet > 0.002) sky.uniforms.groundColor.value.multiplyScalar(1 - WT.SKY_GROUND_DARKEN * wet);
        // hujan
        const play = menus.mode === 'play';
        const kind = zones.here.kind;
        // hujan hanya di luar & koridor (spesifikasi); menu utama: di sekitar gedung; denah: tidak ada
        const show = cur.rain > 0.01 && menus.mode !== 'denah' && (!play || kind === 'luar' || kind === 'koridor');
        rain.mesh.visible = show;
        st.rainVisible = show;
        if (show) {
            const box = play ? R.BOX_PLAY : R.BOX_VIEW;
            rain.uniforms.uBox.value.set(box[0], box[1], box[2]);
            if (play) camera.getWorldPosition(rain.uniforms.uCenter.value);
            else rain.uniforms.uCenter.value.set(buildingCenter.x, box[1] / 2, buildingCenter.z);
            rain.uniforms.uAmount.value = cur.rain;
            rain.uniforms.uFade.value = play ? R.FADE_DIST : R.FADE_DIST * 2.5;
            // warna tetes ≈ cahaya langit (hemisphere) agar tidak menyala di malam hari
            rain.uniforms.uColor.value.copy(hemi.color).multiplyScalar(Math.min(1.2, 0.35 + hemi.intensity * 0.6));
        }
        applyWet(wet);
        audio.update({ rain: cur.rain, indoor: play && kind === 'kamar', volume: (getSettings().weatherVolume ?? 60) / 100 });
    }
    function afterLights() {
        if (sys.measuring || cur.fill === 1) return;
        for (const l of sys.interior.fills) l.intensity *= cur.fill;
    }
    sys.hooks.afterSky = afterSky;
    sys.hooks.afterLights = afterLights;

    // ---------------------------------------------------------------- UI: panel waktu + ikon HUD
    let row = null, icon = null, cardNote = null;
    if (timeUI) {
        row = document.createElement('div');
        row.className = 'tp-row tp-weather';
        row.innerHTML = `<span class="tp-lbl">Cuaca</span>${WEATHER_KEYS.map((key) => `<button type="button" data-weather="${key}">${ICONS[key]}${S[key].label}</button>`).join('')}
            <button type="button" data-weather="acak" title="Cuaca berganti sendiri mengikuti jam (acak dengan seed tetap)">Acak</button>`;
        const foot = timeUI.panel.querySelector('.tp-foot');
        foot.parentNode.insertBefore(row, foot);
        row.addEventListener('click', (e) => {
            const b = e.target.closest('[data-weather]');
            if (!b) return;
            if (b.dataset.weather === 'acak') setMode(mode === 'acak' ? 'manual' : 'acak');
            else set(b.dataset.weather);
        });
        icon = document.createElement('span');
        icon.className = 'th-weather';
        timeUI.hud.insertBefore(icon, timeUI.hud.querySelector('.th-zone'));
        // kartu profil cahaya kamar: analisis L6 selalu untuk langit cerah
        cardNote = document.createElement('div');
        cardNote.className = 'lc-weather';
        cardNote.textContent = 'Jam sinar & indeks terang dihitung untuk langit cerah; cuaca saat ini tidak ikut dihitung.';
        timeUI.card.insertBefore(cardNote, timeUI.card.querySelector('.lc-jumps'));
    }
    function syncUI() {
        if (!row) return;
        for (const b of row.querySelectorAll('[data-weather]')) {
            b.classList.toggle('active', b.dataset.weather === 'acak' ? mode === 'acak' : b.dataset.weather === target);
        }
        icon.innerHTML = target === 'cerah' ? '' : ICONS[target];
        icon.hidden = target === 'cerah';
        icon.title = `Cuaca: ${S[target].label}${mode === 'acak' ? ' (acak)' : ''}`;
        cardNote.hidden = target === 'cerah';
    }
    syncUI();
    applyWet(0);

    // varian shader layar (tanpa AO) untuk objek cuaca & material basah; varian render target AO & denah ikut
    // warmup masing-masing (dipanggil setelah ini di main.js, renderer.compile menelusuri objek tak terlihat juga)
    const t0 = performance.now();
    renderer.compile(group, camera, scene);
    renderer.compile(warm, camera, scene);
    const compileMs = performance.now() - t0;

    return {
        compileMs,
        group, rain, clouds, bolt, audio, wetTargets, roofed,
        set, setMode, strike,
        update(dt) { if (!paused) advance(dt); },
        step(dt) { advance(dt); },             // uji: maju deterministik
        setPaused(v) { paused = !!v; },
        onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        get target() { return target; },
        get mode() { return mode; },
        get params() { return { ...cur }; },
        get progress() { return k; },
        get wetness() { return wet; },
        get state() { return st; },
        weatherAt: (date, minutes) => weatherAt(totalMinutes(date, minutes)),
    };
}
