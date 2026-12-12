// Bayangan matahari sesuai permintaan (Fase F): shadowMap.autoUpdate = false, peta bayangan hanya dirender ulang
// saat ada yang berubah (pintu bergerak, kamar diacak ulang, preset/zona berubah). Bayangan dinamis pemain diganti
// blob shadow (player.js), jadi tidak ada caster yang bergerak tiap frame.
let _renderer = null;
let _requests = 0;

export function initShadows(renderer) {
    _renderer = renderer;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
}

export function requestShadowUpdate() {
    if (!_renderer) return;
    _renderer.shadowMap.needsUpdate = true;
    _requests++;
}

// Untuk alat ukur: berapa kali peta bayangan diminta dirender ulang sejak muat.
export function shadowRequestCount() { return _requests; }
