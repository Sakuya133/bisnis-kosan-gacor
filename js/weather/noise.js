// Step 4 (F7): RNG deterministik & noise nilai (value noise) untuk awan, hujan, dan mode cuaca acak. Murni.

export function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// hash bilangan bulat (seed, i) → [0, 1)
export function hash01(seed, i) {
    let h = (Math.imul(seed | 0, 0x27d4eb2d) ^ Math.imul(i | 0, 0x165667b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const smooth = (t) => t * t * (3 - 2 * t);

// noise nilai 1D yang mulus: interpolasi smoothstep antara nilai hash di titik bulat
export function valueNoise1D(seed, x) {
    const i = Math.floor(x), f = x - i;
    const a = hash01(seed, i), b = hash01(seed, i + 1);
    return a + (b - a) * smooth(f);
}

// noise nilai 2D berperiode p di kedua sumbu (tekstur bisa diulang tanpa sambungan)
export function valueNoise2D(seed, x, y, p) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const wrap = (v) => ((v % p) + p) % p;
    const h = (ix, iy) => hash01(seed, wrap(ix) * 7919 + wrap(iy) * 104729);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    const u = smooth(fx), v = smooth(fy);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

export function fbm2D(seed, x, y, octaves, period) {
    let sum = 0, amp = 0.5, norm = 0, f = 1;
    for (let o = 0; o < octaves; o++) {
        sum += amp * valueNoise2D(seed + o * 131, x * f, y * f, period * f);
        norm += amp; amp *= 0.5; f *= 2;
    }
    return sum / norm;
}
