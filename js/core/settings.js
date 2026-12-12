import { CONFIG } from '../config.js';

// Pengaturan pemain (kualitas, kamera, tampilan) di localStorage. Dipakai Fase F (preset kualitas) dan menu
// Pengaturan (Fase I). Semua akses localStorage dibungkus try/catch (mode privat / kuota penuh tidak boleh
// menghentikan game).
const KEY = 'kos.settings.v1';

const DEFAULTS = {
    quality: CONFIG.QUALITY.DEFAULT,
    fov: CONFIG.CAMERA.FOV,
    sensitivity: 1.0,
    headBob: true,
    showFps: false,
    // Step 3 (L7): pencahayaan
    shafts: true,                               // berkas cahaya matahari (preset Rendah selalu mati)
    envMap: true,                               // pantulan langit / env map (preset Rendah selalu mati)
    shadowMap: 0,                               // ukuran peta bayangan: 0 = ikut preset, 1024, 2048
    timeSpeed: CONFIG.LIGHTING.TIME.DEFAULT_SPEED,   // kecepatan waktu saat mulai: 0 / 1 / 10
    // Step 4 (F1)
    ao: true,                                   // ambient occlusion (preset Rendah selalu mati)
    // Step 4 (F7)
    weatherVolume: 60,                          // volume suara hujan & guntur (0–100)
    // Step 4 (F8)
    touchMode: 'auto',                          // kontrol layar sentuh: 'auto' (pointer: coarse) | 'on' | 'off'
    touchQuality: '',                           // preset pilihan pengguna di mode sentuh ('' = CONFIG.TOUCH.PRESET)
};

let _s = null;

export function getSettings() {
    if (_s) return _s;
    _s = { ...DEFAULTS };
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const saved = JSON.parse(raw);
            for (const k of Object.keys(DEFAULTS)) if (k in saved && typeof saved[k] === typeof DEFAULTS[k]) _s[k] = saved[k];
        }
    } catch (e) { /* abaikan: pakai default */ }
    if (!CONFIG.QUALITY.PRESETS[_s.quality]) _s.quality = DEFAULTS.quality;
    if (!['auto', 'on', 'off'].includes(_s.touchMode)) _s.touchMode = DEFAULTS.touchMode;
    if (_s.touchQuality && !CONFIG.QUALITY.PRESETS[_s.touchQuality]) _s.touchQuality = '';
    return _s;
}

// Ubah sebagian pengaturan, simpan, lalu kabari modul lain lewat event 'settings-change'.
export function updateSettings(patch) {
    const s = getSettings();
    const changed = {};
    for (const [k, v] of Object.entries(patch)) {
        if (!(k in DEFAULTS) || s[k] === v) continue;
        s[k] = v;
        changed[k] = v;
    }
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* abaikan */ }
    if (Object.keys(changed).length) window.dispatchEvent(new CustomEvent('settings-change', { detail: { changed, settings: { ...s } } }));
    return s;
}

export const SETTINGS_DEFAULTS = DEFAULTS;
