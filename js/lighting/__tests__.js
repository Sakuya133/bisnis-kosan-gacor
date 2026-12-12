import * as THREE from 'three';
import * as SunCalc from 'suncalc';
import { CONFIG } from '../config.js';
import {
    createSunCalcAdapter, detectConvention, directionFromAltAz, getSunPosition, getSunDirection, localToDate,
    createTimeOfDay, geometricFromApparent, refraction, wrap2Pi,
} from './timeOfDay.js';

// Uji konsistensi sistem waktu (Step 3, Fase L1). Dijalankan oleh test.html (browser) dan grup 'waktu' di
// tools/selftest.mjs (headless). Semua uji murni: tidak menyentuh scene.
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const L = CONFIG.LIGHTING;
const f2 = (x) => (+x).toFixed(2);
const f3 = (x) => (+x).toFixed(3);

// Tiruan antarmuka SunCalc v1 (radian, azimuth dari selatan ke barat, ketinggian matahari geometris), dibangun dari
// v2. Adapter harus mengenalinya sebagai v1 dan menghasilkan posisi yang identik.
const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
function makeV1Shim(lib) {
    return {
        getPosition(date, lat, lng) {
            const p = lib.getPosition(date, lat, lng);
            return { altitude: geometricFromApparent(p.altitude * RAD), azimuth: wrapPi(p.azimuth * RAD - Math.PI) };
        },
        getMoonPosition(date, lat, lng) {
            const p = lib.getMoonPosition(date, lat, lng);
            return { altitude: p.altitude * RAD, azimuth: wrapPi(p.azimuth * RAD - Math.PI), distance: p.distance, parallacticAngle: p.parallacticAngle * RAD };
        },
        getMoonIllumination(date) { const r = lib.getMoonIllumination(date); return { fraction: r.fraction, phase: r.phase, angle: r.angle * RAD }; },
        getTimes: (date, lat, lng) => lib.getTimes(date, lat, lng),
    };
}

export function runTimeTests() {
    const out = [];
    const ad = createSunCalcAdapter(SunCalc);
    const { LAT: lat, LON: lon, TZ_OFFSET_MIN: tz } = L;
    const sunAlt = (date) => ad.sun(date, lat, lon).altitude * DEG;
    const DAYS = [[2026, 3, 20], [2026, 6, 21], [2026, 9, 23], [2026, 12, 21]];

    // 1. ketinggian di solarNoon = maksimum harian (sampel tiap menit selama 24 jam lokal)
    {
        const rows = [];
        let ok = true;
        for (const [y, m, d] of DAYS) {
            const t = ad.times(localToDate(y, m, d, 720, tz), lat, lon, tz);
            const noonAlt = sunAlt(t.solarNoon);
            let best = -1e9, bestMin = 0;
            for (let min = 0; min < 1440; min++) {
                const a = sunAlt(localToDate(y, m, d, min, tz));
                if (a > best) { best = a; bestMin = min; }
            }
            const noonMin = ((t.solarNoon.valueOf() / 60000 + tz) % 1440 + 1440) % 1440;
            const pass = noonAlt >= best - 1e-4 && Math.abs(bestMin - noonMin) <= 1.5;
            ok = ok && pass;
            rows.push(`${d}/${m}: noon ${Math.floor(noonMin / 60)}:${String(Math.floor(noonMin % 60)).padStart(2, '0')} ${f2(noonAlt)}° ≥ maks sampel ${f2(best)}°`);
        }
        out.push({ name: 'Ketinggian matahari pada getTimes().solarNoon adalah maksimum harian (Surabaya, 4 tanggal)', pass: ok, detail: rows.join(' · ') });
    }

    // 2. sunrise / sunset: ketinggian geometris ≈ −0,833° (definisi: tepi atas di cakrawala + refraksi standar)
    {
        const rows = [];
        let ok = true;
        for (const [y, m, d] of DAYS) {
            const t = ad.times(localToDate(y, m, d, 720, tz), lat, lon, tz);
            const r = sunAlt(t.sunrise), s = sunAlt(t.sunset);
            const app = ad.sun(t.sunrise, lat, lon).apparentAltitude * DEG;
            const pass = Math.abs(r + 0.833) < 0.03 && Math.abs(s + 0.833) < 0.03;
            ok = ok && pass;
            rows.push(`${d}/${m}: terbit ${f3(r)}° (apparent ${f2(app)}°), terbenam ${f3(s)}°`);
        }
        out.push({ name: 'Pada sunrise/sunset ketinggian geometris ≈ −0,83°', pass: ok, detail: rows.join(' · ') });
    }

    // 3. Surabaya 12:00 WIB: 21 Des tinggi & sedikit di selatan zenit, 21 Jun sedikit di utara
    {
        const dec = getSunPosition(localToDate(2026, 12, 21, 720, tz));
        const jun = getSunPosition(localToDate(2026, 6, 21, 720, tz));
        const decAlt = dec.altitude * DEG, junAlt = jun.altitude * DEG;
        const south = (p) => Math.cos(p.azimuth) < 0;                 // azimuth 90°–270° = setengah langit selatan
        const pass = decAlt >= 70 && south(dec) && dec.direction.z > 0
            && junAlt >= 50 && junAlt < 70 && !south(jun) && jun.direction.z < 0;
        out.push({
            name: 'Surabaya 12:00 WIB: 21 Des matahari ≥ 70° di selatan zenit (arah +Z scene); 21 Jun di utara (−Z)',
            pass,
            detail: `21 Des: ${f2(decAlt)}° az ${f2(dec.azimuth * DEG)}° dir.z ${f3(dec.direction.z)} · 21 Jun: ${f2(junAlt)}° az ${f2(jun.azimuth * DEG)}° dir.z ${f3(jun.direction.z)}`,
        });
    }

    // 4. adapter: v2 (vendor) dikenali; tiruan v1 dikenali sebagai v1 dan memberi posisi identik
    {
        const v1 = createSunCalcAdapter(makeV1Shim(SunCalc));
        let maxSun = 0, maxMoon = 0, maxIll = 0, maxTimes = 0;
        for (const [y, m, d] of DAYS) {
            for (const min of [300, 420, 720, 990, 1200]) {
                const when = localToDate(y, m, d, min, tz);
                const a = ad.sun(when, lat, lon), b = v1.sun(when, lat, lon);
                maxSun = Math.max(maxSun, Math.abs(a.altitude - b.altitude), Math.abs(a.apparentAltitude - b.apparentAltitude), Math.abs(wrapPi(a.azimuth - b.azimuth)));
                const ma = ad.moon(when, lat, lon), mb = v1.moon(when, lat, lon);
                maxMoon = Math.max(maxMoon, Math.abs(ma.altitude - mb.altitude), Math.abs(wrapPi(ma.azimuth - mb.azimuth)));
                const ia = ad.moonIllumination(when), ib = v1.moonIllumination(when);
                maxIll = Math.max(maxIll, Math.abs(ia.fraction - ib.fraction), Math.abs(wrapPi(ia.angle - ib.angle)));
            }
            const ta = ad.times(localToDate(y, m, d, 720, tz), lat, lon, tz), tb = v1.times(localToDate(y, m, d, 720, tz), lat, lon, tz);
            maxTimes = Math.max(maxTimes, Math.abs(ta.sunrise - tb.sunrise), Math.abs(ta.solarNoon - tb.solarNoon), Math.abs(ta.sunset - tb.sunset));
        }
        const c2 = ad.convention, c1 = v1.convention;
        const pass = c2.version === 2 && c2.degrees && c2.fromNorth && c1.version === 1 && !c1.degrees && !c1.fromNorth
            && maxSun < 1e-9 && maxMoon < 1e-9 && maxIll < 1e-9 && maxTimes === 0;
        out.push({
            name: 'Adapter menormalkan SunCalc v2 (derajat, dari utara, apparent) dan v1 (radian, dari selatan, geometris) ke hasil yang sama',
            pass,
            detail: `vendor → v${c2.version}, tiruan v1 → v${c1.version}; selisih maks matahari ${maxSun.toExponential(1)} rad, bulan ${maxMoon.toExponential(1)} rad, iluminasi ${maxIll.toExponential(1)}, waktu terbit/terbenam ${maxTimes} ms`,
        });
    }

    // 5. refraksi: apparent → geometris → apparent eksak; di bawah cakrawala refraksi konstan R(0)
    {
        let maxErr = 0;
        for (let deg = -10; deg <= 90; deg += 0.25) {
            const h = deg * RAD;
            const a = h + refraction(h);
            maxErr = Math.max(maxErr, Math.abs(geometricFromApparent(a) - h));
        }
        out.push({ name: 'Konversi apparent ↔ geometris eksak (−10°…90°)', pass: maxErr < 1e-9, detail: `galat maks ${maxErr.toExponential(1)} rad, R(0) = ${f3(refraction(0) * DEG)}°` });
    }

    // 6. konvensi arah scene: utara −Z, timur +X, atas +Y; rotasi gedung memutar di sumbu Y
    {
        const v = (alt, az, rot = 0) => directionFromAltAz(alt * RAD, az * RAD, rot);
        const near = (a, b) => a.distanceTo(b) < 1e-9;
        const N = v(0, 0), E = v(0, 90), S = v(0, 180), W = v(0, 270), Z = v(90, 123);
        const rotE = v(0, 90, 90);                                       // −Z menunjuk ke timur → matahari timur di −Z
        const when = localToDate(2026, 6, 21, 990, tz);
        const d0 = getSunDirection(when, { rotationDeg: 0 }), d90 = getSunDirection(when, { rotationDeg: 90 });
        const rotated = d0.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 90 * RAD);
        const pass = near(N, new THREE.Vector3(0, 0, -1)) && near(E, new THREE.Vector3(1, 0, 0)) && near(S, new THREE.Vector3(0, 0, 1))
            && near(W, new THREE.Vector3(-1, 0, 0)) && Math.abs(Z.y - 1) < 1e-9 && near(rotE, new THREE.Vector3(0, 0, -1)) && near(d90, rotated);
        out.push({ name: 'Arah scene: az 0 → −Z, 90 → +X, 180 → +Z, 270 → −X, alt 90 → +Y; BUILDING_ROTATION_DEG memutar di sumbu Y', pass, detail: `rotasi 90°: matahari timur → (${rotE.toArray().map(f3).join(', ')})` });
    }

    // 7. jam lokal WIB → Date
    {
        const a = localToDate(2026, 12, 21, 720, tz).toISOString();
        const b = localToDate(2026, 12, 21, 0, tz).toISOString();
        const c = localToDate(2026, 12, 21, 990, tz).valueOf() === Date.UTC(2026, 11, 21, 16 - 7, 30);
        out.push({ name: 'Jam lokal → Date: Date.UTC(y, m, d, jam − 7, menit)', pass: a === '2026-12-21T05:00:00.000Z' && b === '2026-12-20T17:00:00.000Z' && c, detail: `12:00 WIB = ${a}, 00:00 WIB = ${b}` });
    }

    // 8. bulan: posisi & fase masuk akal
    {
        let ok = true, ex = '';
        for (const [y, m, d] of DAYS) {
            const when = localToDate(y, m, d, 1200, tz);
            const mp = ad.moon(when, lat, lon), il = ad.moonIllumination(when);
            ok = ok && Number.isFinite(mp.altitude) && Number.isFinite(mp.azimuth) && mp.distance > 350000 && mp.distance < 410000
                && il.fraction >= 0 && il.fraction <= 1 && il.phase >= 0 && il.phase < 1;
            if (!ex) ex = `${d}/${m} 20:00: alt ${f2(mp.altitude * DEG)}°, az ${f2(mp.azimuth * DEG)}°, iluminasi ${f2(il.fraction)}, fase ${f2(il.phase)}`;
        }
        out.push({ name: 'Bulan: getMoonPosition + getMoonIllumination (jarak 350–410 rb km, fraksi & fase 0–1)', pass: ok, detail: ex });
    }

    // 9. status waktu: kecepatan, jeda, bungkus 24:00, event 'timechange'
    {
        const t = createTimeOfDay({ now: Date.UTC(2026, 11, 21, 3, 0) });     // 21 Des 10:00 WIB
        let ev = 0;
        t.addEventListener('timechange', () => { ev++; });
        const r = [];
        const d0 = t.date;
        r.push(d0.y === 2026 && d0.m === 12 && d0.d === 21 && t.minutes === L.TIME.DEFAULT_MINUTES && t.label() === '07:00');
        t.set({ speed: 1 }); t.advance(60);                     r.push(Math.abs(t.minutes - 480) < 1e-9);   // 1× : 60 s = 1 jam
        t.set({ speed: 10 }); t.advance(6);                     r.push(Math.abs(t.minutes - 540) < 1e-9);   // 10×: 6 s = 1 jam
        t.set({ speed: 0 }); t.advance(30);                     r.push(Math.abs(t.minutes - 540) < 1e-9);
        t.set({ speed: 10, paused: true }); t.advance(30);      r.push(Math.abs(t.minutes - 540) < 1e-9);
        t.set({ paused: false, minutes: 1430 }); t.advance(6);  r.push(Math.abs(t.minutes - 50) < 1e-6 && t.date.d === 21);
        t.set({ minutes: 990 });                                r.push(t.label() === '16:30');
        t.set({ date: { y: 2026, m: 6, d: 21 } });              r.push(t.date.m === 6 && t.dateLabel() === '21 Juni 2026');
        const before = ev; t.set({ speed: 1 }); t.advance(0.1);  r.push(ev === before + 1);                // 0,1 menit < ambang: tanpa event
        t.advance(0.2);                                          r.push(ev === before + 2);                // total 0,3 menit ≥ 0,25
        const sunOk = Math.abs(t.sun.direction.length() - 1) < 1e-9 && Math.abs(t.moon.direction.length() - 1) < 1e-9;
        r.push(sunOk);
        out.push({ name: 'Status waktu: default 07:00 hari ini, 1× = 1 jam/60 s, 10×, 0×, jeda, bungkus 24:00, ganti tanggal, event timechange', pass: r.every(Boolean), detail: `cek ${r.map((x) => (x ? '✓' : '✗')).join('')}, ${ev} event` });
    }

    return out;
}

// ---------------------------------------------------------------- Fase L2 (murni)
// Koordinat ekuatorial matahari, Meeus bab 25 (teori yang sama dengan sunCoords di SunCalc v2; ΔT diabaikan,
// pengaruhnya < 0,001° untuk matahari)
function sunEquatorial(date) {
    const d = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
    const t = d / 36525;
    const L0 = RAD * (280.46646 + t * (36000.76983 + t * 0.0003032));
    const M = RAD * (357.52911 + t * (35999.05029 - t * 0.0001537));
    const sM = Math.sin(M), cM = Math.cos(M);
    const C = RAD * ((1.914602 - t * (0.004817 + t * 0.000014)) * sM + (0.019993 - 0.000101 * t) * 2 * sM * cM + 0.000289 * sM * (3 - 4 * sM * sM));
    const Om = RAD * (125.04 - 1934.136 * t);
    const Ls = L0 + C - RAD * (0.00569 + 0.00478 * Math.sin(Om));
    const e = RAD * (23.439291 - t * (0.0130042 + t * (0.00000016 - t * 0.000000504))) + RAD * 0.00256 * Math.cos(Om);
    return { dec: Math.asin(Math.sin(e) * Math.sin(Ls)), ra: Math.atan2(Math.cos(e) * Math.sin(Ls), Math.cos(Ls)) };
}

export async function runSkyMathTests() {
    const { kelvinToRGB, curve, smoothstep } = await import('./kelvin.js');
    const { equatorialToScene, localSiderealTime } = await import('./skySystem.js');
    const out = [];

    // 1. Tanner Helland: 2000 K hangat, 6600 K ≈ putih, kanal biru naik monoton terhadap suhu
    {
        const k2 = kelvinToRGB(2000), k35 = kelvinToRGB(3500), k66 = kelvinToRGB(6600), k10 = kelvinToRGB(10000);
        let mono = true, prev = -1;
        for (let K = 1500; K <= 6500; K += 100) { const c = kelvinToRGB(K); const ratio = c.b / c.r; if (ratio < prev - 1e-9) mono = false; prev = ratio; }
        const pass = k2.r === 1 && k2.b < 0.25 && k2.g < 0.6 && k66.r > 0.98 && k66.g > 0.95 && k66.b > 0.95 && k10.b === 1 && k10.r < 0.85 && k35.g < k66.g && mono;
        out.push({ name: 'Kelvin (Tanner Helland): 2000 K jingga, 3500 K hangat, 6600 K ≈ putih, 10000 K kebiruan; biru/merah naik monoton', pass,
            detail: `2000 K (${[k2.r, k2.g, k2.b].map(f2).join(', ')}), 3500 K (${[k35.r, k35.g, k35.b].map(f2).join(', ')}), 6600 K (${[k66.r, k66.g, k66.b].map(f2).join(', ')}), 10000 K (${[k10.r, k10.g, k10.b].map(f2).join(', ')})` });
    }

    // 2. kurva tabel: dijepit di ujung, linear di antaranya, komponen ganda
    {
        const T = [[0, 1], [10, 3]], T3 = [[0, 0, 10], [10, 10, 20]];
        const a = curve(T, -5), b = curve(T, 5), c = curve(T, 50), v = curve(T3, 2.5);
        const pass = a === 1 && b === 2 && c === 3 && v[0] === 2.5 && v[1] === 12.5 && smoothstep(0, 1, 0.5) === 0.5 && smoothstep(1, 0, 0.25) > 0.8;
        out.push({ name: 'Kurva tabel (dijepit, linear, multi-komponen) + smoothstep', pass, detail: `${a}, ${b}, ${c}, [${v.join(', ')}]` });
    }

    // 3. bintang: matriks ekuatorial → scene menaruh matahari (RA/Dec) di arah matahari SunCalc (geometris)
    {
        let maxErr = 0, n = 0;
        const ad = createSunCalcAdapter(SunCalc);
        for (const [y, m, d] of [[2026, 3, 20], [2026, 6, 21], [2026, 12, 21]]) {
            for (const min of [420, 600, 720, 900, 990]) {
                const when = localToDate(y, m, d, min, L.TZ_OFFSET_MIN);
                const { ra, dec } = sunEquatorial(when);
                const e = new THREE.Vector3(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec));
                for (const rot of [0, 37]) {
                    const M = equatorialToScene(L.LAT * RAD, localSiderealTime(when, L.LON), rot);
                    const v = e.clone().applyMatrix4(M);
                    const p = ad.sun(when, L.LAT, L.LON);
                    const ref = directionFromAltAz(p.altitude, p.azimuth, rot);
                    maxErr = Math.max(maxErr, v.angleTo(ref) * DEG);
                    n++;
                }
            }
        }
        out.push({ name: 'Rotasi bintang (ekuatorial → scene, waktu sideris) konsisten dengan posisi matahari SunCalc', pass: maxErr < 0.05, detail: `${n} sampel, selisih maks ${maxErr.toFixed(4)}°` });
    }
    return out;
}

export { makeV1Shim, detectConvention, wrap2Pi };
