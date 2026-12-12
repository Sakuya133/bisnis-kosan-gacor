import { createSkySystem } from './skySystem.js';
import { createShadowSystem } from './shadows.js';
import { createInteriorLight } from './interiorLight.js';
import { createLightShafts } from './lightShafts.js';
import { requestShadowUpdate } from '../render/shadows.js';

// Perangkai pencahayaan Step 3: satu update() per frame dari main.js. Tiap fase menambah subsistem di sini
// (L2 langit & cahaya luar, L3 bayangan, L4 cahaya interior, L5 berkas cahaya, L6 analisis).
// Jumlah lampu di scene tetap sejak muat (aturan tetap #4): subsistem hanya mengubah intensitas/warna/posisi.
export function createLightingSystem({ renderer, scene, camera, time, lighting, world, zones, quality, getMode }) {
    const sky = createSkySystem({
        renderer, scene, camera, time,
        hemi: lighting.hemi, sun: lighting.sun,
        // koridor dibedakan per lantai: lantai 1 tertutup (mata beradaptasi seperti di dalam), lantai 2 balkon terbuka
        getZoneKind: () => (zones.here.kind === 'koridor' ? `koridor${zones.here.floor}` : zones.here.kind),
        getMode,
    });

    // L3: penghalang tebal (layer 1) + frustum bayangan per zona + kebijakan render ulang peta bayangan
    const shadows = createShadowSystem({
        renderer, scene, sun: lighting.sun, world, zones, sky, quality, getMode,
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

    const sys = {
        sky, shadows, interior, shafts,
        update(dt) {
            sky.update(dt);
            shadows.update();
            interior.update();
            shafts.update(dt);
        },
        // lompat waktu: perbarui semuanya sekarang (dipakai alat ukur & screenshot)
        settle() {
            sky.settle();
            interior.settle();
            shafts.settle();
            shadows.refit();
            shadows.update();
            requestShadowUpdate();
        },
    };
    return sys;
}
