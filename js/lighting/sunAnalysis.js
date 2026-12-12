import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getOccluders } from './occluders.js';
import { getSunPosition, localToDate, formatClock } from './timeOfDay.js';

// Step 3 (L6): jam sinar matahari langsung per kamar, seperti simulator sinar matahari gedung: tiap 6 menit dari pagi
// sampai sore, sinar dari titik sampel di bidang jendela ke arah matahari diuji terhadap geometri bangunan.
//
// - Titik sampel: grid 3×3 (pusat sel) di bidang kaca tiap jendela kamar, di muka luar kusen (+1 cm) supaya kusen dan
//   kaca jendela itu sendiri tidak menghalangi. Ceruk dinding, teritis atap, pelat balkon, pagar, tangga, dan tetangga
//   tetap menghalangi.
// - Penghalang: BVH geometri visual yang sama dengan bayangan (occluders.js, L4). Collider col_* menutupi jendela, jadi
//   tidak dipakai (Octree statis = collider).
// - Menit dilewati bila matahari ≤ 0° (ketinggian semu) atau sinar datang dari belakang jendela
//   (normal luar · arah matahari ≤ 0).
// - Hasil per kamar: fraksi luas bukaan yang tersinari tiap waktu, interval sinar langsung, total jam, jam per periode
//   Pagi/Siang/Sore, dan label. Dihitung sekali per tanggal untuk semua kamar, lalu di-cache.
export const SUN_KINDS = ['jendela-selatan', 'jendela-barat', 'jendela-koridor', 'bovenlight'];
const PERIOD_NAMES = { pagi: 'Pagi', siang: 'Siang', sore: 'Sore' };
export const NO_SUN_LABEL = 'Tidak kena sinar langsung';

const _pts = new WeakMap();
// 9 titik sampel (pusat sel grid 3×3 kaca) di muka luar kusen
export function samplePoints(op) {
    let pts = _pts.get(op);
    if (pts) return pts;
    const ax = Math.abs(op.normal.x) > 0.5 ? 'x' : 'z';
    const s = Math.sign(op.normal[ax]);
    const face = (s > 0 ? op.frameBox.max[ax] : op.frameBox.min[ax]) + s * 0.01;
    pts = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const p = op.center.clone().addScaledVector(op.u, op.halfU * a * 2 / 3).addScaledVector(op.v, op.halfV * b * 2 / 3);
        p[ax] = face;
        pts.push(p);
    }
    _pts.set(op, pts);
    return pts;
}

// Fraksi titik sampel jendela yang kena sinar langsung (0–1) untuk arah matahari sunDir (vektor satuan ke matahari).
// Dipakai juga oleh berkas cahaya L5.
export function openingSunFraction(op, sunDir, occ, stats) {
    if (op.normal.dot(sunDir) <= 0) return 0;
    let lit = 0;
    for (const p of samplePoints(op)) {
        if (stats) stats.rays++;
        if (occ.intersect(p.x, p.y, p.z, sunDir.x, sunDir.y, sunDir.z, 1e-3, 500, true).t === Infinity) lit++;
    }
    return lit / 9;
}

export const dateKey = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const formatInterval = (iv) => `${formatClock(iv.from)}–${formatClock(iv.to)}`;

function periodOf(min) {
    const P = CONFIG.LIGHTING.SUN_ANALYSIS.PERIODS;
    for (const [k, a, b] of P) if (min >= a && min < b) return k;
    return min < P[0][1] ? P[0][0] : P[P.length - 1][0];     // sebelum 06:00 → pagi, sesudah 18:00 → sore
}

// sampel berurutan (true/false) → interval [{from, to}] menit; celah ≤ mergeGap sampel digabung
function intervalsOf(mins, litFlags, mergeGap) {
    const out = [];
    let cur = null, gap = 0;
    for (let i = 0; i < mins.length; i++) {
        if (litFlags[i]) {
            if (cur && gap <= mergeGap) cur.to = mins[i];
            else { cur = { from: mins[i], to: mins[i] }; out.push(cur); }
            gap = 0;
        } else if (cur) gap++;
    }
    return out;
}

export function createSunAnalysis({ world, time }) {
    const A = CONFIG.LIGHTING.SUN_ANALYSIS;
    const occ = getOccluders(world);
    const byRoom = new Map();
    for (const op of world.openings || []) {
        if (!SUN_KINDS.includes(op.kind)) continue;
        if (!byRoom.has(op.room)) byRoom.set(op.room, []);
        byRoom.get(op.room).push(op);
    }
    const rooms = [...byRoom.keys()].sort();
    const cache = new Map();                 // kunci tanggal → { rooms: Map, ms, rays }
    const opts = () => ({ lat: time.lat, lon: time.lon, rotationDeg: time.rotationDeg, adapter: time.adapter });
    let computes = 0;

    function sunTrack(date) {
        const mins = [], dirs = [], alts = [];
        const o = opts();
        for (let m = A.FROM; m <= A.TO + 1e-9; m += A.STEP) {
            const p = getSunPosition(localToDate(date.y, date.m, date.d, m, time.tz), o);
            mins.push(m);
            alts.push(p.apparentAltitude * 180 / Math.PI);
            dirs.push(p.direction.clone());
        }
        return { mins, dirs, alts };
    }

    function analyzeRoom(n, track, stats) {
        const ops = byRoom.get(n) || [];
        const { mins, dirs, alts } = track;
        const areaOf = (op) => 4 * op.halfU * op.halfV;
        const totalArea = ops.reduce((s, op) => s + areaOf(op), 0) || 1;
        const perOp = ops.map(() => new Float32Array(mins.length));
        const frac = new Float32Array(mins.length);
        for (let i = 0; i < mins.length; i++) {
            if (!(alts[i] > 0)) continue;                     // matahari di bawah cakrawala
            let f = 0;
            ops.forEach((op, k) => {
                const v = openingSunFraction(op, dirs[i], occ, stats);
                perOp[k][i] = v;
                f += v * areaOf(op);
            });
            frac[i] = f / totalArea;
        }
        // Jendela dihitung "kena sinar" pada satu waktu bila ≥ MIN_POINTS dari 9 titiknya tersinari, dan itu berlangsung
        // ≥ MIN_RUN sampel berturut-turut. Sinar yang hanya lolos sesaat adalah celah sambungan model yang kebetulan
        // segaris dengan matahari (BLENDER_ISSUES #13), bukan bukaan: dibuang per jendela. Kamar kena sinar bila ada
        // jendelanya yang kena sinar (interval kamar = gabungan interval jendela).
        const minF = A.MIN_POINTS / 9 - 1e-6;
        const winLit = perOp.map((ser) => {
            const lit = Array.from(ser, (v) => v >= minF);
            let i = 0;
            while (i < lit.length) {
                if (!lit[i]) { i++; continue; }
                let j = i;
                while (j < lit.length && lit[j]) j++;
                if (j - i < A.MIN_RUN) for (let q = i; q < j; q++) lit[q] = false;
                i = j;
            }
            ser.forEach((v, q) => { if (!lit[q]) ser[q] = 0; });     // fraksi luas hanya dari sinar yang dihitung
            return lit;
        });
        for (let i = 0; i < mins.length; i++) {
            let f = 0;
            ops.forEach((op, k) => { f += perOp[k][i] * areaOf(op); });
            frac[i] = f / totalArea;
        }
        const stepH = A.STEP / 60;
        const lit = mins.map((_, i) => winLit.some((w) => w[i]));
        const intervals = intervalsOf(mins, lit, A.MERGE_GAP);
        const periods = { pagi: 0, siang: 0, sore: 0 };
        let hours = 0, effHours = 0, peak = 0;
        for (let i = 0; i < mins.length; i++) {
            if (!lit[i]) continue;
            hours += stepH;
            effHours += frac[i] * stepH;
            periods[periodOf(mins[i])] += frac[i] * stepH;
            peak = Math.max(peak, frac[i]);
        }
        // label: periode dengan jam-bukaan terbanyak; periode lain ikut disebut bila ≥ SECOND_SHARE dari yang terbanyak
        const ranked = Object.entries(periods).filter(([, h]) => h > 0).sort((a, b) => b[1] - a[1]);
        const main = ranked.length ? ranked[0][0] : null;
        const order = ['pagi', 'siang', 'sore'];
        const keys = ranked.filter(([, h]) => h >= ranked[0][1] * A.SECOND_SHARE).map(([k]) => k).sort((a, b) => order.indexOf(a) - order.indexOf(b));
        const windows = ops.map((op, k) => {
            const wl = winLit[k];
            const iv = intervalsOf(mins, wl, A.MERGE_GAP);
            return {
                id: op.id, kind: op.kind, label: op.label, area: +areaOf(op).toFixed(3),
                intervals: iv, text: iv.map(formatInterval).join(', '),
                hours: +(wl.filter(Boolean).length * stepH).toFixed(2),
            };
        });
        return {
            room: n,
            intervals, text: intervals.map(formatInterval).join(', '),
            hours: +hours.toFixed(2), effHours: +effHours.toFixed(2), peak: +peak.toFixed(3),
            periods: Object.fromEntries(Object.entries(periods).map(([k, h]) => [k, +h.toFixed(2)])),
            main, keys,
            label: main ? keys.map((k) => PERIOD_NAMES[k]).join(' & ') : NO_SUN_LABEL,
            samples: mins.map((m, i) => ({ min: m, alt: +alts[i].toFixed(2), frac: +frac[i].toFixed(3) })),
            windows,
        };
    }

    function analyze(date = time.date) {
        const key = dateKey(date);
        let c = cache.get(key);
        if (c) return c;
        const t0 = performance.now();
        const stats = { rays: 0 };
        const track = sunTrack(date);
        const res = new Map();
        for (const n of rooms) res.set(n, analyzeRoom(n, track, stats));
        c = { key, date: { ...date }, rooms: res, ms: performance.now() - t0, rays: stats.rays, samples: track.mins.length };
        cache.set(key, c);
        computes++;
        return c;
    }

    return {
        rooms, byRoom, occ,
        get computes() { return computes; },
        analyze,
        // hasil satu kamar untuk tanggal tertentu (default: tanggal jam game)
        get(n, date = time.date) { return analyze(date).rooms.get(n) || null; },
        clear() { cache.clear(); },
        cacheKeys() { return [...cache.keys()]; },
    };
}
