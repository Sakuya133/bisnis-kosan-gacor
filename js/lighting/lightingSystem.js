import { createSkySystem } from './skySystem.js';
import { createShadowSystem } from './shadows.js';
import { createInteriorLight } from './interiorLight.js';
import { createLightShafts } from './lightShafts.js';
import { createSunAnalysis } from './sunAnalysis.js';
import { createLightMeter } from './lightMeter.js';
import { requestShadowUpdate } from '../render/shadows.js';
import { CONFIG } from '../config.js';
import { buildLightCopy } from '../data/lightCopy.js';

// Perangkai pencahayaan Step 3: satu update() per frame dari main.js. Tiap fase menambah subsistem di sini
// (L2 langit & cahaya luar, L3 bayangan, L4 cahaya interior, L5 berkas cahaya, L6 analisis).
// Jumlah lampu di scene tetap sejak muat (aturan tetap #4): subsistem hanya mengubah intensitas/warna/posisi.
export function createLightingSystem({ renderer, scene, camera, time, lighting, world, zones: realZones, quality, getMode: realMode }) {
    // L6 pengukur terang: selama pengukuran, subsistem melihat "pemain di kamar n, mode main" tanpa memindah pemain.
    // zones = tampilan zona dengan `here` yang bisa ditimpa (properti lain diwarisi dari objek zona asli).
    let override = null;
    const zones = Object.create(realZones, { here: { get: () => (override ? override.here : realZones.here) } });
    const getMode = () => (override ? 'play' : (realMode ? realMode() : 'play'));

    const sky = createSkySystem({
        renderer, scene, camera, time,
        hemi: lighting.hemi, sun: lighting.sun,
        // koridor dibedakan per lantai: lantai 1 tertutup (mata beradaptasi seperti di dalam), lantai 2 balkon terbuka
        getZoneKind: () => (zones.here.kind === 'koridor' ? `koridor${zones.here.floor}` : zones.here.kind),
        getMode,
    });

    // L3: penghalang tebal (layer 1) + frustum bayangan per zona + kebijakan render ulang peta bayangan
    const shadows = createShadowSystem({
        renderer, scene, sun: lighting.sun, world, zones, sky, quality, getMode, getMapMode: realMode,
    });

    // L4: isi cahaya jendela (RectAreaLight ×2, kamar aktif), lampu malam otomatis, kaca menyala. Dibuat sebelum
    // renderer.compile: jumlah lampu final sudah ada dan kembaran Standard ikut dikompilasi.
    const interior = createInteriorLight({
        scene, world, zones, sky, time, hemi: lighting.hemi, quality, getMode,
    });

    // L5: berkas cahaya geometri dari jendela kamar aktif yang tersinari (mati di preset Rendah / Pengaturan)
    const shafts = createLightShafts({
        scene, world, zones, sky, time, sun: lighting.sun, quality, getMode,
    });

    // preset Rendah: tanpa env map (scene.environment = null; ganti preset memang mengompilasi ulang material)
    const applyPreset = (preset) => sky.setEnvAllowed(preset.envMap !== false);
    applyPreset(quality.preset);
    quality.onChange((name, preset) => applyPreset(preset));

    // Kompilasi semua material sekarang (di balik layar muat). compile() mencakup objek tak terlihat, jadi shader
    // yang baru tampil malam hari (bintang, bulan) tidak dikompilasi mendadak saat senja pertama.
    renderer.compile(scene, camera);

    // L6: jam sinar langsung per kamar (raycast, cache per tanggal)
    const analysis = createSunAnalysis({ world, time });

    const sys = {
        sky, shadows, interior, shafts, analysis, meter: null,
        get measuring() { return !!override; },
        // dipakai lightMeter: anggap pemain di kamar n (zona, bayangan, isi cahaya jendela), lampu murni otomatis
        beginMeasure(n) {
            const r = realZones.rooms.find((x) => x.rg.def.number === n);
            override = { here: { kind: 'kamar', room: r.rg, number: n, floor: r.floor } };
            interior.beginMeasure();
        },
        endMeasure() { override = null; interior.endMeasure(); },
        // Step 4 (F7): cuaca mengalikan hasil langit cerah (afterSky) & isi cahaya jendela (afterLights) tiap frame;
        // semua nilai itu diset ulang absolut oleh subsistem di atas, jadi pengali tidak menumpuk
        hooks: { afterSky: null, afterLights: null },
        update(dt) {
            sky.update(dt);
            if (sys.hooks.afterSky) sys.hooks.afterSky(dt);
            shadows.update();
            interior.update();
            shafts.update(dt);
            if (sys.hooks.afterLights) sys.hooks.afterLights(dt);
        },
        // lompat waktu: perbarui semuanya sekarang (dipakai alat ukur & screenshot)
        settle() {
            sky.settle();
            if (sys.hooks.afterSky) sys.hooks.afterSky(0);
            interior.settle();
            shafts.settle();
            if (sys.hooks.afterLights) sys.hooks.afterLights(0);
            shadows.refit();
            shadows.update();
            requestShadowUpdate();
        },
    };
    // L6: pengukur terang (indeks relatif hasil render, bukan lux), on-demand per kamar
    sys.meter = createLightMeter({ renderer, scene, camera, sys, time, world, zones: realZones, lighting, quality });
    // Profil cahaya satu kamar: jam sinar langsung (selalu tersedia, cache per tanggal) + indeks terang (null bila
    // belum diukur; panggil sys.meter.measure(n) lalu minta profil lagi) + teks rekomendasi (js/data/lightCopy.js)
    sys.profile = (n, date = time.date) => {
        const sun = analysis.get(n, date);
        const meter = sys.meter.get(n, date);
        const L = CONFIG.LIGHTING;
        return { room: n, date: { ...date }, sun, meter, copy: buildLightCopy(sun, meter, { periods: L.SUN_ANALYSIS.PERIODS, meterLabels: L.METER.LABELS }) };
    };
    return sys;
}
