import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Uji Step 4 (F0–F8). Dimuat oleh selfTest.js dan digabung ke TESTS, jadi ikut tools/selftest.mjs.
const nextFrames = (n = 1) => new Promise((res) => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });

export function countLights(scene) {
    const c = {};
    scene.traverse((o) => { if (o.isLight) c[o.type] = (c[o.type] || 0) + 1; });
    return c;
}

// ---------------------------------------------------------------- F0: pipeline render & flag fitur
async function testPostfx(kos) {
    const out = [];
    const pf = kos.postfx;
    const F = CONFIG.FEATURES || {};
    const keys = ['ao', 'booking', 'admin', 'sus', 'cinematic', 'splat', 'weather', 'touch'];
    out.push({ name: 'CONFIG.FEATURES berisi 8 flag fitur Step 4', pass: keys.every((k) => typeof F[k] === 'boolean'),
        detail: keys.map((k) => `${k}=${F[k]}`).join(', ') });
    await nextFrames(2);
    // draw call satu frame lewat postfx sama dengan yang dibaca alat lama bila tidak ada efek aktif
    const r = kos.renderer;
    pf.render();
    const viaPf = r.info.render.calls;
    const active = pf.active;
    r.render(kos.scene, kos.camera);
    const direct = r.info.render.calls;
    out.push({ name: 'postfx.render() = satu-satunya render layar; autoReset info tetap aktif di luar composer',
        pass: typeof pf.render === 'function' && r.info.autoReset === true && (active || viaPf === direct),
        detail: `efek aktif: ${active}; draw call postfx ${viaPf}, renderer.render ${direct}; autoReset ${r.info.autoReset}` });
    return out;
}

export const TESTS4 = {
    postfx: (kos) => testPostfx(kos),
};

export { nextFrames };
