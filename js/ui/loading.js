import * as THREE from 'three';

// Layar muat (Fase I): progres THREE.DefaultLoadingManager (dipakai GLTFLoader kit/aset/Soldier; JSON lewat
// kitLoader.loadJSON ikut didaftarkan) + nama berkas yang sedang dimuat + tahap pemrosesan.
// Gambar yang tertanam di GLB dimuat lewat URL blob: → nama berkas GLB terakhir tetap ditampilkan.
export function initLoadingScreen() {
    const el = document.getElementById('loading-screen');
    const $ = (s) => (el ? el.querySelector(s) : null);
    const bar = $('.loading-fill'), count = $('.loading-progress'), file = $('.loading-file'), stage = $('.loading-text');
    const log = [];
    let lastName = '', maxLoaded = 0, maxTotal = 0, shown = 0;

    const nameOf = (url) => {
        if (!url || /^(blob|data):/.test(url)) return '';
        try { return decodeURIComponent(url.split('?')[0].split('/').pop()); } catch (e) { return url; }
    };
    function progress(url, loaded, total) {
        const name = nameOf(url);
        if (name) lastName = name;
        maxLoaded = Math.max(maxLoaded, loaded);
        maxTotal = Math.max(maxTotal, total);
        log.push({ name: name || lastName, blob: !name, loaded, total });
        // total bertambah saat berkas baru ditemukan (GLB → gambar tertanam): bilah tidak boleh mundur
        shown = Math.max(shown, loaded / Math.max(1, total));
        if (bar) bar.style.width = `${(100 * shown).toFixed(1)}%`;
        if (count) count.textContent = `${loaded} / ${total} berkas`;
        if (file) file.textContent = lastName;
    }
    const M = THREE.DefaultLoadingManager;
    M.onStart = progress;
    M.onProgress = progress;
    M.onError = (url) => { log.push({ name: nameOf(url), error: true }); };

    return {
        log,
        get files() { return [...new Set(log.filter((x) => !x.blob && x.name).map((x) => x.name))]; },
        get maxLoaded() { return maxLoaded; },
        get maxTotal() { return maxTotal; },
        stage(text) { if (stage) stage.textContent = text; },
        done() {
            if (bar) bar.style.width = '100%';
            if (!el) return;
            el.classList.add('fade-out');
            setTimeout(() => { el.style.display = 'none'; }, 500);
        },
    };
}
