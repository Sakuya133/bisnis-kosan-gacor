import * as THREE from 'three';

// Suhu warna (Kelvin) → RGB, porting algoritma Tanner Helland (2012), "How to Convert Temperature (K) to RGB:
// Algorithm and Sample Code" (tannerhelland.com). Kurva hasil regresi data blackbody Mitchell Charity; berlaku
// 1000–40000 K, keluaran sRGB 0–255 per kanal. Di sini dikembalikan sebagai sRGB 0–1, lalu kelvinColor()
// mengubahnya ke ruang kerja linear three.js (ColorManagement aktif).
const clamp255 = (x) => Math.max(0, Math.min(255, x));

export function kelvinToRGB(kelvin) {
    const t = Math.max(1000, Math.min(40000, kelvin)) / 100;
    let r, g, b;
    if (t <= 66) r = 255;
    else r = clamp255(329.698727446 * Math.pow(t - 60, -0.1332047592));
    if (t <= 66) g = clamp255(99.4708025861 * Math.log(t) - 161.1195681661);
    else g = clamp255(288.1221695283 * Math.pow(t - 60, -0.0755148492));
    if (t >= 66) b = 255;
    else if (t <= 19) b = 0;
    else b = clamp255(138.5177312231 * Math.log(t - 10) - 305.0447927307);
    return { r: r / 255, g: g / 255, b: b / 255 };
}

// Warna three.js (linear) dari suhu Kelvin. desaturate 0–1 mencampur ke abu-abu dengan luminans yang sama.
export function kelvinColor(kelvin, target = new THREE.Color(), { desaturate = 0, tint = null } = {}) {
    const { r, g, b } = kelvinToRGB(kelvin);
    target.setRGB(r, g, b, THREE.SRGBColorSpace);
    if (desaturate > 0) {
        const y = 0.2126 * target.r + 0.7152 * target.g + 0.0722 * target.b;
        target.r += (y - target.r) * desaturate;
        target.g += (y - target.g) * desaturate;
        target.b += (y - target.b) * desaturate;
    }
    if (tint) { target.r *= tint[0]; target.g *= tint[1]; target.b *= tint[2]; }
    return target;
}

// Kurva sepotong-sepotong linear: table = [[x0, y0], [x1, y1], ...] (x naik), dijepit di ujung.
// Bila y berupa array, tiap komponen diinterpolasi (out diisi ulang).
export function curve(table, x, out) {
    const n = table.length;
    if (x <= table[0][0]) return pick(table[0], out);
    if (x >= table[n - 1][0]) return pick(table[n - 1], out);
    let i = 1;
    while (table[i][0] < x) i++;
    const a = table[i - 1], b = table[i];
    const t = (x - a[0]) / (b[0] - a[0]);
    if (a.length === 2 && !Array.isArray(a[1])) return a[1] + (b[1] - a[1]) * t;
    const ya = a.length === 2 ? a[1] : a.slice(1), yb = b.length === 2 ? b[1] : b.slice(1);
    const o = out || [];
    o.length = ya.length;
    for (let k = 0; k < ya.length; k++) o[k] = ya[k] + (yb[k] - ya[k]) * t;
    return o;
}
function pick(row, out) {
    if (row.length === 2 && !Array.isArray(row[1])) return row[1];
    const y = row.length === 2 ? row[1] : row.slice(1);
    if (!out) return y.slice();
    out.length = y.length;
    for (let k = 0; k < y.length; k++) out[k] = y[k];
    return out;
}

export const smoothstep = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
};
