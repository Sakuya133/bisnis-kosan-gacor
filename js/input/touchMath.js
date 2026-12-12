import { CONFIG } from '../config.js';

// Step 4 (F8): fungsi murni untuk kontrol layar sentuh (diuji test.html, dipakai sceneSetup.js sebelum renderer dibuat).

// Mode sentuh dipakai? flag fitur → ?sentuh di URL → Pengaturan 'on'/'off' → otomatis dari (pointer: coarse).
export function touchWanted({ feature = CONFIG.FEATURES.touch, mode = 'auto', coarse = false, forced = false } = {}) {
    if (!feature) return false;
    if (forced) return true;
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return !!coarse;
}

export function detectTouch(settings, win = globalThis) {
    const search = (win.location && win.location.search) || '';
    const forced = /[?&]sentuh(?:[=&]|$)/.test(search);
    let coarse = false;
    try { coarse = !!(win.matchMedia && win.matchMedia(CONFIG.TOUCH.QUERY).matches); } catch (e) { coarse = false; }
    return touchWanted({ mode: settings.touchMode, coarse, forced });
}

// preset kualitas di mode sentuh: pilihan pengguna di perangkat sentuh, atau CONFIG.TOUCH.PRESET (Rendah)
export function touchPresetName(settings) {
    return settings.touchQuality && CONFIG.QUALITY.PRESETS[settings.touchQuality] ? settings.touchQuality : CONFIG.TOUCH.PRESET;
}

// vektor joystick nipplejs (|v| ≤ 1, y ke atas) → gerak analog: zona mati dibuang lalu diskalakan ulang ke 0..1,
// arah dipertahankan; lari bila ibu jari di dekat tepi lingkaran.
export function analogFromJoystick(vec, { deadzone = CONFIG.TOUCH.DEADZONE, runForce = CONFIG.TOUCH.RUN_FORCE } = {}) {
    const x = (vec && vec.x) || 0, y = (vec && vec.y) || 0;
    const len = Math.hypot(x, y);
    if (!(len >= deadzone) || len === 0) return { x: 0, y: 0, mag: 0, run: false };
    const mag = Math.min(1, (len - deadzone) / (1 - deadzone));
    return { x: (x / len) * mag, y: (y / len) * mag, mag, run: len >= runForce };
}

export function isTap(dtMs, distPx, { tapMs = CONFIG.TOUCH.TAP_MS, tapPx = CONFIG.TOUCH.TAP_PX } = {}) {
    return dtMs <= tapMs && distPx <= tapPx;
}

export function rectsOverlap(a, b) {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
