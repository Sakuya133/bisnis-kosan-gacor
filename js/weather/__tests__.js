import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { mulberry32, valueNoise2D, fbm2D } from './noise.js';
import { midpointDisplace, flashCurve } from './lightning.js';
import { thunderDelay } from './audio.js';
import { WEATHER_KEYS, PARAMS, ease, lerpParams, totalMinutes, weatherAt, cloudinessAt } from './weather.js';

// Uji unit cuaca (Step 4, F7). Murni (tanpa renderer). Dijalankan test.html dan grup 'cuaca' di tools/selftest.mjs.
export function runWeatherTests() {
    const out = [];
    const W = CONFIG.WEATHER;

    // 1. konfigurasi
    const missing = WEATHER_KEYS.flatMap((k) => PARAMS.filter((p) => typeof (W.STATES[k] || {})[p] !== 'number').map((p) => `${k}.${p}`));
    const th = W.RANDOM.THRESHOLDS;
    out.push({ name: 'Konfigurasi: 4 cuaca lengkap, transisi 5–10 s, ambang acak naik, cerah = netral (semua pengali 1, tanpa hujan/awan)',
        pass: !missing.length && W.TRANSITION_S >= 5 && W.TRANSITION_S <= 10 && th[0] < th[1] && th[1] < th[2]
            && ['sun', 'hemi', 'fill', 'env', 'fog', 'exposure'].every((p) => W.STATES.cerah[p] === 1)
            && ['turbidity', 'grey', 'cloud', 'rain', 'wet', 'lightning'].every((p) => W.STATES.cerah[p] === 0) && W.STATES.cerah.cloudLight === 1,
        detail: missing.length ? `kurang: ${missing.join(', ')}` : `transisi ${W.TRANSITION_S} s · ambang ${th.join(' / ')}` });

    // 2. transisi: smoothstep, lerp parameter
    const a = W.STATES.cerah, b = W.STATES.badai;
    const half = lerpParams(a, b, ease(0.5));
    out.push({ name: 'Transisi: ease(0)=0, ease(0,5)=0,5, ease(1)=1, monoton; parameter di tengah = rata-rata kedua cuaca',
        pass: ease(0) === 0 && ease(1) === 1 && ease(0.5) === 0.5 && [0.1, 0.3, 0.7, 0.9].every((t, i, arr) => i === 0 || ease(t) > ease(arr[i - 1]))
            && PARAMS.every((p) => Math.abs(half[p] - (a[p] + b[p]) / 2) < 1e-12),
        detail: `tengah cerah→badai: matahari ${half.sun.toFixed(2)}, hujan ${half.rain.toFixed(2)}` });

    // 3. mode acak: deterministik, semua cuaca muncul, tidak berganti terlalu sering
    const day = { y: 2026, m: 12, d: 12 };
    const t0 = totalMinutes(day, 0);
    const seq = (R) => Array.from({ length: 14 * 24 * 6 }, (_, i) => weatherAt(t0 + i * 10, R));
    const s1 = seq(W.RANDOM), s2 = seq(W.RANDOM), s3 = seq({ ...W.RANDOM, SEED: W.RANDOM.SEED + 1 });
    const same = s1.every((w, i) => w === s2[i]);
    const differs = s1.some((w, i) => w !== s3[i]);
    const count = Object.fromEntries(WEATHER_KEYS.map((k) => [k, s1.filter((w) => w === k).length]));
    let changes = 0;
    for (let i = 1; i < s1.length; i++) if (s1[i] !== s1[i - 1]) changes++;
    const perDay = changes / 14;
    out.push({ name: 'Mode acak seeded: seed sama → urutan sama, seed lain → berbeda; 14 hari memuat keempat cuaca; rata-rata ≤ 12 pergantian/hari',
        pass: same && differs && WEATHER_KEYS.every((k) => count[k] > 0) && perDay <= 12,
        detail: `${WEATHER_KEYS.map((k) => `${k} ${(100 * count[k] / s1.length).toFixed(0)}%`).join(' · ')} · ${perDay.toFixed(1)} pergantian/hari` });
    out.push({ name: 'Mode acak: waktu permainan absolut (hari berikutnya = +1440 menit), kemendungan 0–1 dan mulus antar-menit',
        pass: totalMinutes({ y: 2026, m: 12, d: 13 }, 0) - t0 === 1440 && totalMinutes({ y: 2027, m: 1, d: 1 }, 0) - totalMinutes({ y: 2026, m: 12, d: 31 }, 0) === 1440
            && s1.length > 0 && Array.from({ length: 500 }, (_, i) => cloudinessAt(t0 + i)).every((c, i, arr) => c >= 0 && c <= 1 && (i === 0 || Math.abs(c - arr[i - 1]) < 0.05)),
        detail: `kemendungan 12 Des 16:00 = ${cloudinessAt(t0 + 960).toFixed(3)}` });

    // 4. noise awan: bisa diulang di kedua sumbu, fbm 0–1
    const p = 8;
    const tile = [[0.3, 0.7], [2.5, 5.1], [7.9, 0.2]].every(([x, y]) => Math.abs(valueNoise2D(3, x, y, p) - valueNoise2D(3, x + p, y, p)) < 1e-12
        && Math.abs(valueNoise2D(3, x, y, p) - valueNoise2D(3, x, y + p, p)) < 1e-12);
    const fb = Array.from({ length: 400 }, (_, i) => fbm2D(9, (i % 20) * 0.41, Math.floor(i / 20) * 0.37, 5, p));
    out.push({ name: 'Noise awan: berperiode di sumbu x dan y (tekstur tanpa sambungan), fbm dalam 0–1',
        pass: tile && fb.every((v) => v >= 0 && v <= 1) && Math.max(...fb) - Math.min(...fb) > 0.3,
        detail: `fbm min ${Math.min(...fb).toFixed(2)} max ${Math.max(...fb).toFixed(2)}` });

    // 5. kilat: midpoint displacement
    const A = new THREE.Vector3(0, 140, 0), B = new THREE.Vector3(30, 0, 10);   // ukuran gambar khas (R 170 m, preset Sedang)
    const L = W.LIGHTNING;
    const pts = midpointDisplace(A, B, { depth: L.DEPTH, rough: L.ROUGH, rng: mulberry32(5) });
    const pts2 = midpointDisplace(A, B, { depth: L.DEPTH, rough: L.ROUGH, rng: mulberry32(5) });
    const pts3 = midpointDisplace(A, B, { depth: L.DEPTH, rough: L.ROUGH, rng: mulberry32(6) });
    // jarak maksimum dari garis lurus A→B: deret amplitudo rough × |AB| × (1 + ½ + ¼ …) × √(1 + ½²) < 2,3 × rough × |AB|
    const line = new THREE.Line3(A, B), tmp = new THREE.Vector3();
    let maxDev = 0;
    for (const q of pts) maxDev = Math.max(maxDev, line.closestPointToPoint(q, false, tmp).distanceTo(q));
    const len = A.distanceTo(B);
    out.push({ name: `Kilat midpoint displacement: 2^${L.DEPTH}+1 titik, ujung tetap, deterministik per seed, simpangan terbatas & tidak nol`,
        pass: pts.length === 2 ** L.DEPTH + 1 && pts[0].equals(A) && pts[pts.length - 1].equals(B)
            && pts.every((q, i) => q.equals(pts2[i])) && pts.some((q, i) => !q.equals(pts3[i]))
            && maxDev > 0.02 * len && maxDev < 2.3 * L.ROUGH * len,
        detail: `${pts.length} titik · simpangan maks ${maxDev.toFixed(1)} m dari ${len.toFixed(0)} m` });

    // 6. kilatan & guntur
    const D = L.DURATION_S;
    const samples = Array.from({ length: 50 }, (_, i) => flashCurve(i * D / 49, D));
    out.push({ name: 'Kilatan: 0 sebelum & sesudah, langsung 1, berkedip (naik-turun ≥ 2 kali), selalu 0–1',
        pass: flashCurve(-0.01, D) === 0 && flashCurve(D + 0.01, D) === 0 && flashCurve(0, D) === 1 && samples.every((v) => v >= 0 && v <= 1)
            && samples.filter((v, i) => i > 0 && v > samples[i - 1] + 0.2).length >= 2,
        detail: samples.filter((_, i) => i % 7 === 0).map((v) => v.toFixed(2)).join(' ') });
    out.push({ name: 'Guntur tertunda jarak / 343 s (343 m → 1 s, 1 km → 2,9 s; jarak negatif → 0)',
        pass: thunderDelay(343) === 1 && Math.abs(thunderDelay(1000) - 1000 / 343) < 1e-12 && thunderDelay(-5) === 0 && W.AUDIO.SPEED_OF_SOUND === 343,
        detail: `${L.DIST[0]} m → ${thunderDelay(L.DIST[0]).toFixed(2)} s · ${L.DIST[1]} m → ${thunderDelay(L.DIST[1]).toFixed(2)} s` });
    return out;
}
