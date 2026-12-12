// Pengganti modul "postprocessing" (pmndrs) untuk vendor/n8ao/N8AO.js. Bukan bagian dari N8AO.
// N8AO.js mengimpor kelas Pass dari "postprocessing" hanya untuk N8AOPostPass (varian pmndrs). Proyek ini memakai
// N8AOPass (berbasis EffectComposer three.js), jadi pustaka postprocessing tidak di-vendor: importmap memetakan
// "postprocessing" ke berkas ini supaya N8AO.js tetap bisa dimuat. N8AOPostPass tidak boleh dipakai.
export class Pass {
    constructor() {
        throw new Error('N8AOPostPass butuh pustaka "postprocessing" yang tidak di-vendor; pakai N8AOPass.');
    }
}
