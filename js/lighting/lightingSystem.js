import { createSkySystem } from './skySystem.js';

// Perangkai pencahayaan Step 3: satu update() per frame dari main.js. Tiap fase menambah subsistem di sini
// (L2 langit & cahaya luar, L3 bayangan, L4 cahaya interior, L5 berkas cahaya, L6 analisis).
// Jumlah lampu di scene tetap sejak muat (aturan tetap #4): subsistem hanya mengubah intensitas/warna/posisi.
export function createLightingSystem({ renderer, scene, camera, time, lighting, zones, quality, getMode }) {
    const sky = createSkySystem({
        renderer, scene, camera, time,
        hemi: lighting.hemi, sun: lighting.sun,
        getZoneKind: () => zones.here.kind,
        getMode,
    });

    // preset Rendah: tanpa env map (scene.environment = null; ganti preset memang mengompilasi ulang material)
    const applyPreset = (preset) => sky.setEnvAllowed(preset.envMap !== false);
    applyPreset(quality.preset);
    quality.onChange((name, preset) => applyPreset(preset));

    // Kompilasi semua material sekarang (di balik layar muat). compile() mencakup objek tak terlihat, jadi shader
    // yang baru tampil malam hari (bintang, bulan) tidak dikompilasi mendadak saat senja pertama.
    renderer.compile(scene, camera);

    const sys = {
        sky,
        update(dt) {
            sky.update(dt);
        },
        // lompat waktu: perbarui semuanya sekarang (dipakai alat ukur & screenshot)
        settle() {
            sky.settle();
        },
    };
    return sys;
}
