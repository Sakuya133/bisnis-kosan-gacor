import * as THREE from 'three';
import * as SunCalcLib from 'suncalc';
import { CONFIG } from '../config.js';

// Model waktu & posisi matahari/bulan (Step 3, Fase L1).
//
// Adapter SunCalc. Dua generasi pustaka memakai konvensi berbeda:
//   v2 (vendor/suncalc, v2.1.4): DERAJAT, azimuth searah jarum jam dari UTARA (0 = U, 90 = T, 180 = S),
//                                 ketinggian matahari APPARENT (sudah ditambah refraksi atmosfer).
//   v1 (≤ 1.9):                  RADIAN, azimuth dari SELATAN ke barat (0 = S, π/2 = B),
//                                 ketinggian matahari GEOMETRIS (tanpa refraksi).
// Bulan di kedua versi apparent. Adapter menormalkan semuanya ke radian:
//   altitude         ketinggian geometris (definisi astronomi: saat sunrise ≈ −0,833°, senja sipil −6°)
//   apparentAltitude ketinggian yang terlihat (dipakai untuk arah cahaya & langit)
//   azimuth          searah jarum jam dari utara, [0, 2π)
// Konversi apparent ↔ geometris memakai rumus refraksi yang SAMA dengan SunCalc (Meeus 16.4, dijepit di h < 0),
// jadi bolak-baliknya eksak.

const RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;
export const wrap2Pi = (a) => ((a % TWO_PI) + TWO_PI) % TWO_PI;

export function refraction(h) {
    if (h < 0) h = 0;
    return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
}

// apparent a = h + R(h). Di bawah cakrawala R(h) = R(0) (konstan); di atasnya iterasi titik tetap (konvergen cepat:
// |dR/dh| ≪ 1 kecuali tepat di cakrawala).
export function geometricFromApparent(a) {
    const r0 = refraction(0);
    if (a - r0 < 0) return a - r0;
    let h = a - r0;
    for (let i = 0; i < 12; i++) h = a - refraction(h);
    return h;
}

// Deteksi konvensi dari satu panggilan: 21 Des 2000 12:00 UTC di 50°LU 0°BT, matahari ±16,5° tepat di selatan.
// Radian tidak mungkin > π/2 → nilai ketinggian > π/2 berarti derajat. Azimuth ±180° → dihitung dari utara.
export function detectConvention(lib) {
    const p = lib.getPosition(new Date(Date.UTC(2000, 11, 21, 12, 0)), 50, 0);
    const degrees = Math.abs(p.altitude) > Math.PI / 2 + 1e-9;
    const azDeg = degrees ? p.azimuth : p.azimuth / RAD;
    const fromNorth = Math.abs((((azDeg % 360) + 360) % 360) - 180) < 45;
    const version = degrees && fromNorth ? 2 : 1;
    return { version, degrees, fromNorth, apparentSun: version === 2 };
}

function normalize(raw, conv, apparentInput) {
    const k = conv.degrees ? RAD : 1;
    const alt = raw.altitude * k;
    let az = raw.azimuth * k;
    if (!conv.fromNorth) az += Math.PI;                 // dari selatan-ke-barat → dari utara searah jarum jam
    return {
        altitude: apparentInput ? geometricFromApparent(alt) : alt,
        apparentAltitude: apparentInput ? alt : alt + refraction(alt),
        azimuth: wrap2Pi(az),
    };
}

export function createSunCalcAdapter(lib = SunCalcLib) {
    const conv = detectConvention(lib);
    const k = conv.degrees ? RAD : 1;
    return {
        convention: conv,
        sun: (date, lat, lon) => normalize(lib.getPosition(date, lat, lon), conv, conv.apparentSun),
        moon(date, lat, lon) {
            const r = lib.getMoonPosition(date, lat, lon);
            return { ...normalize(r, conv, true), distance: r.distance, parallacticAngle: (r.parallacticAngle || 0) * k };
        },
        moonIllumination(date) {
            const r = lib.getMoonIllumination(date);
            return { fraction: r.fraction, phase: r.phase, angle: (r.angle || 0) * k, waxing: r.waxing !== undefined ? r.waxing : r.phase < 0.5 };
        },
        // noonDate = 12:00 lokal hari itu. v2 diberi utcOffset (hari kalender lokal persis); v1 memakai hari surya di
        // sekitar instan yang diberikan, jadi siang lokal memilih hari yang sama.
        times: (noonDate, lat, lon, utcOffsetMin) => (conv.version === 2
            ? lib.getTimes(noonDate, lat, lon, 0, utcOffsetMin)
            : lib.getTimes(noonDate, lat, lon)),
    };
}

// Arah ke benda langit dalam koordinat scene (utara = −Z, timur = +X, atas = +Y), diputar orientasi gedung:
//   dir = (cos(alt)·sin(az'), sin(alt), −cos(alt)·cos(az')),  az' = az − BUILDING_ROTATION
export function directionFromAltAz(alt, az, rotationDeg = 0, out = new THREE.Vector3()) {
    const a = az - rotationDeg * RAD;
    const c = Math.cos(alt);
    return out.set(c * Math.sin(a), Math.sin(alt), -c * Math.cos(a));
}

// Jam lokal (menit sejak 00:00) → Date absolut. Sama dengan Date.UTC(y, m − 1, d, jam − 7, menit) untuk WIB.
export function localToDate(y, m, d, minutes, tzOffsetMin = CONFIG.LIGHTING.TZ_OFFSET_MIN) {
    return new Date(Date.UTC(y, m - 1, d) + (minutes - tzOffsetMin) * 60000);
}

export function todayInZone(nowMs = Date.now(), tzOffsetMin = CONFIG.LIGHTING.TZ_OFFSET_MIN) {
    const t = new Date(nowMs + tzOffsetMin * 60000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const _defaultAdapter = createSunCalcAdapter();

// Posisi matahari ternormalisasi + arah scene untuk sebuah Date.
export function getSunPosition(date, { lat = CONFIG.LIGHTING.LAT, lon = CONFIG.LIGHTING.LON, rotationDeg = CONFIG.LIGHTING.BUILDING_ROTATION_DEG, adapter = _defaultAdapter } = {}) {
    const p = adapter.sun(date, lat, lon);
    p.direction = directionFromAltAz(p.apparentAltitude, p.azimuth, rotationDeg);
    return p;
}

// Arah matahari (vektor satuan, koordinat scene) untuk sebuah Date.
export function getSunDirection(date, opts) { return getSunPosition(date, opts).direction; }

export const pad2 = (n) => String(n).padStart(2, '0');
export function formatClock(minutes) {
    const m = ((Math.floor(minutes) % 1440) + 1440) % 1440;
    return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export function formatDate({ y, m, d }) { return `${d} ${BULAN[m - 1]} ${y}`; }

// ---------------------------------------------------------------- status waktu
// state: { date {y,m,d} (tanggal lokal), minutes (0–1440), speed (0 | 1 | 10), paused }
// Jam berputar dalam satu tanggal: lewat 24:00 kembali ke 00:00 di tanggal yang sama, supaya perbandingan musim
// (21 Juni vs 21 Desember) tidak bergeser sendiri.
// Event 'timechange' (detail = snapshot()) dikirim saat set/ganti tanggal/kecepatan, dan saat jam berjalan bila
// bergeser ≥ TIME.EVENT_MIN_DELTA menit sejak event terakhir.
export class TimeOfDay extends EventTarget {
    constructor({ lat, lon, tzOffsetMin, rotationDeg, lib, now, minutes, speed } = {}) {
        super();
        const L = CONFIG.LIGHTING, T = L.TIME;
        this.lat = lat ?? L.LAT;
        this.lon = lon ?? L.LON;
        this.tz = tzOffsetMin ?? L.TZ_OFFSET_MIN;
        this.rotationDeg = rotationDeg ?? L.BUILDING_ROTATION_DEG;
        this.adapter = lib ? createSunCalcAdapter(lib) : _defaultAdapter;
        this.state = {
            date: todayInZone(now ?? Date.now(), this.tz),
            minutes: minutes ?? T.DEFAULT_MINUTES,
            speed: speed ?? T.DEFAULT_SPEED,
            paused: false,
        };
        this.sun = { altitude: 0, apparentAltitude: 0, azimuth: 0, direction: new THREE.Vector3(0, 1, 0) };
        this.moon = { altitude: 0, apparentAltitude: 0, azimuth: 0, direction: new THREE.Vector3(0, 1, 0), fraction: 0, phase: 0, angle: 0, waxing: true };
        this._timesKey = '';
        this._times = null;
        this._illumKey = '';
        this._lastEvent = -1e9;
        this.events = 0;
        this._recompute();
    }

    get minutes() { return this.state.minutes; }
    get date() { return { ...this.state.date }; }
    get speed() { return this.state.speed; }
    get paused() { return this.state.paused; }
    get running() { return !this.state.paused && this.state.speed > 0; }
    get dateValue() { const { y, m, d } = this.state.date; return localToDate(y, m, d, this.state.minutes, this.tz); }
    get isToday() { const t = todayInZone(Date.now(), this.tz), d = this.state.date; return t.y === d.y && t.m === d.m && t.d === d.d; }
    label(minutes = this.state.minutes) { return formatClock(minutes); }
    dateLabel() { return formatDate(this.state.date); }

    // sunrise/sunset/solarNoon/... (Date) untuk tanggal saat ini, di-cache per tanggal
    times() {
        const { y, m, d } = this.state.date;
        const key = `${y}-${m}-${d}`;
        if (key !== this._timesKey) {
            this._times = this.adapter.times(localToDate(y, m, d, 720, this.tz), this.lat, this.lon, this.tz);
            this._timesKey = key;
        }
        return this._times;
    }
    // Date → menit lokal (untuk menaruh sunrise/sunset di slider)
    minutesOf(date) { return date ? (((date.valueOf() / 60000 + this.tz) % 1440) + 1440) % 1440 : null; }

    _recompute() {
        const when = this.dateValue;
        const s = this.adapter.sun(when, this.lat, this.lon);
        Object.assign(this.sun, s);
        directionFromAltAz(s.apparentAltitude, s.azimuth, this.rotationDeg, this.sun.direction);
        const mp = this.adapter.moon(when, this.lat, this.lon);
        Object.assign(this.moon, mp);
        directionFromAltAz(mp.apparentAltitude, mp.azimuth, this.rotationDeg, this.moon.direction);
        // fase bulan berubah lambat: dihitung ulang tiap ±10 menit game
        const ik = `${this.state.date.y}-${this.state.date.m}-${this.state.date.d}-${Math.floor(this.state.minutes / 10)}`;
        if (ik !== this._illumKey) { Object.assign(this.moon, this.adapter.moonIllumination(when)); this._illumKey = ik; }
    }

    snapshot() {
        return {
            minutes: this.state.minutes, clock: this.label(), date: this.date, dateLabel: this.dateLabel(),
            speed: this.state.speed, paused: this.state.paused,
            sun: { altitudeDeg: this.sun.altitude / RAD, apparentDeg: this.sun.apparentAltitude / RAD, azimuthDeg: this.sun.azimuth / RAD, direction: this.sun.direction.toArray() },
            moon: { altitudeDeg: this.moon.altitude / RAD, azimuthDeg: this.moon.azimuth / RAD, fraction: this.moon.fraction, phase: this.moon.phase },
        };
    }

    _emit(reason) {
        this._lastEvent = this.state.minutes;
        this.events++;
        this.dispatchEvent(new CustomEvent('timechange', { detail: { reason, ...this.snapshot() } }));
    }

    // Ubah sebagian status. date: {y,m,d} atau 'hari-ini'. minutes dibungkus ke [0, 1440).
    // silent: tanpa event 'timechange' (alat ukur L6 memindah jam sesaat lalu mengembalikannya dalam satu tugas JS)
    set({ minutes, date, speed, paused, silent = false } = {}) {
        const s = this.state;
        let reason = 'set';
        if (date !== undefined) { s.date = date === 'hari-ini' ? todayInZone(Date.now(), this.tz) : { y: date.y, m: date.m, d: date.d }; reason = 'date'; }
        if (minutes !== undefined && Number.isFinite(minutes)) s.minutes = ((minutes % 1440) + 1440) % 1440;
        if (speed !== undefined && CONFIG.LIGHTING.TIME.SPEEDS.includes(speed)) { s.speed = speed; if (minutes === undefined && date === undefined) reason = 'speed'; }
        if (paused !== undefined) { s.paused = !!paused; if (minutes === undefined && date === undefined && speed === undefined) reason = 'pause'; }
        this._recompute();
        if (!silent) this._emit(reason);
        return this;
    }

    step(deltaMinutes) { return this.set({ minutes: this.state.minutes + deltaMinutes }); }

    // dt dalam detik nyata. 1× = 1 jam game per REAL_SECONDS_PER_GAME_HOUR detik.
    advance(dt) {
        if (!this.running || !(dt > 0)) return false;
        const T = CONFIG.LIGHTING.TIME;
        const before = this.state.minutes;
        this.state.minutes = (before + dt * this.state.speed * (60 / T.REAL_SECONDS_PER_GAME_HOUR)) % 1440;
        this._recompute();
        let moved = Math.abs(this.state.minutes - this._lastEvent);
        if (moved > 720) moved = 1440 - moved;                 // lewat tengah malam
        if (moved >= T.EVENT_MIN_DELTA) this._emit('tick');
        return true;
    }
}

export function createTimeOfDay(opts) { return new TimeOfDay(opts); }
