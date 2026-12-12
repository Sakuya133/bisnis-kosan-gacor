import { CONFIG } from '../config.js';
import { touchWanted, detectTouch, touchPresetName, analogFromJoystick, isTap, rectsOverlap } from './touchMath.js';

// Uji unit kontrol layar sentuh (Step 4, F8). Murni (tanpa renderer). Dijalankan test.html dan grup 'hp' di tools/selftest.mjs.
export function runTouchTests() {
    const out = [];
    const T = CONFIG.TOUCH;

    // 1. kapan mode sentuh aktif
    const cases = [
        [{ mode: 'auto', coarse: true }, true], [{ mode: 'auto', coarse: false }, false],
        [{ mode: 'on', coarse: false }, true], [{ mode: 'off', coarse: true }, false],
        [{ mode: 'off', coarse: true, forced: true }, true], [{ mode: 'on', coarse: true, feature: false }, false],
    ];
    const bad = cases.filter(([a, want]) => touchWanted(a) !== want);
    const fakeWin = (coarse, search = '') => ({ location: { search }, matchMedia: (q) => ({ matches: q === T.QUERY && coarse }) });
    const det = [detectTouch({ touchMode: 'auto' }, fakeWin(true)), detectTouch({ touchMode: 'auto' }, fakeWin(false)),
        detectTouch({ touchMode: 'auto' }, fakeWin(false, '?uji&sentuh')), detectTouch({ touchMode: 'auto' }, fakeWin(false, '?sentuhan=1')),
        detectTouch({ touchMode: 'auto' }, { location: { search: '' } })];
    out.push({ name: 'Mode sentuh: (pointer: coarse) otomatis, Pengaturan Nyala/Mati menang, ?sentuh memaksa, FEATURES.touch mematikan',
        pass: bad.length === 0 && det.join() === 'true,false,true,false,false' && T.QUERY === '(pointer: coarse)',
        detail: `${cases.length - bad.length}/${cases.length} kasus · deteksi [coarse, halus, ?sentuh, ?sentuhan, tanpa matchMedia] = ${det.join(', ')}` });

    // 2. preset di HP: Rendah bawaan, pilihan sentuh pengguna dihormati, override DPR 1 + AO & berkas mati
    const P = CONFIG.QUALITY.PRESETS;
    out.push({ name: 'Preset HP: bawaan Rendah, pilihan sentuh tersimpan terpisah, override DPR ≤ 1 + AO & berkas cahaya mati',
        pass: touchPresetName({ touchQuality: '' }) === 'rendah' && T.PRESET === 'rendah' && touchPresetName({ touchQuality: 'sedang' }) === 'sedang'
            && touchPresetName({ touchQuality: 'ultra' }) === 'rendah' && T.OVERRIDE.dprCap === 1 && T.OVERRIDE.ao === 'off' && T.OVERRIDE.shafts === false
            && !!P[T.PRESET],
        detail: `bawaan ${touchPresetName({})}, override ${JSON.stringify(T.OVERRIDE)}` });

    // 3. joystick → gerak analog
    const a0 = analogFromJoystick({ x: 0.05, y: 0.08 });
    const a1 = analogFromJoystick({ x: 0, y: 1 });
    const a2 = analogFromJoystick({ x: Math.SQRT1_2 * 0.5, y: Math.SQRT1_2 * 0.5 });
    const a3 = analogFromJoystick({ x: -0.6, y: 0 });
    const a4 = analogFromJoystick(null);
    const mid = (0.5 - T.DEADZONE) / (1 - T.DEADZONE);
    out.push({ name: 'Joystick → gerak: zona mati diam, besar diskalakan ulang 0..1, arah tetap, lari hanya di tepi',
        pass: a0.mag === 0 && !a0.run && a1.mag === 1 && a1.y === 1 && a1.run && Math.abs(a2.mag - mid) < 1e-9 && Math.abs(a2.x - a2.y) < 1e-12
            && !a2.run && a3.x < 0 && a3.y === 0 && !a3.run && a4.mag === 0,
        detail: `|0.09| → ${a0.mag}, |1| → ${a1.mag} lari ${a1.run}, |0.5| diagonal → ${a2.mag.toFixed(3)}, kiri 0.6 → x ${a3.x.toFixed(3)}` });

    // 4. ketuk vs geser, tumpang tindih kotak
    const A = { left: 0, top: 100, right: 100, bottom: 200 };
    out.push({ name: 'Ketuk vs swipe; uji tumpang tindih kotak UI',
        pass: isTap(100, 3) && !isTap(T.TAP_MS + 50, 3) && !isTap(100, T.TAP_PX + 5)
            && rectsOverlap(A, { left: 50, top: 150, right: 150, bottom: 250 }) && !rectsOverlap(A, { left: 100, top: 100, right: 200, bottom: 200 })
            && !rectsOverlap(A, { left: 0, top: 0, right: 100, bottom: 100 }),
        detail: `ketuk ≤ ${T.TAP_MS} ms & ≤ ${T.TAP_PX} px` });
    return out;
}
