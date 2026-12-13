// Step 4 (F6c): matematika Gaussian splat, murni (tanpa three.js) supaya bisa diimpor Web Worker (worker tidak
// mewarisi importmap halaman) dan diuji di test.html.
//
// Format .splat (antimatter15/splat, diverifikasi di tools/ply_to_splat.py): 32 byte per splat, little-endian
//   0–11 posisi f32×3 · 12–23 skala f32×3 (linear) · 24–27 RGBA u8 · 28–31 kuaternion u8×4 (w, x, y, z; (q+1)·128)
//
// Tekstur splat (RGBA32UI, lebar 2048 texel = 1024 splat per baris, 2 texel per splat):
//   texel 2i   : bit float x, y, z, warna RGBA8 terpaket
//   texel 2i+1 : packHalf2x16(4Σxx, 4Σxy), (4Σxz, 4Σyy), (4Σyz, 4Σzz), 0
// Σ disimpan × 4 (seperti antimatter15) supaya kovarians splat kecil (σ ≈ 3 mm) tidak jatuh ke subnormal half float.

export const ROW = 32;
export const TEX_WIDTH = 2048;
export const COV_SCALE = 4;
export const SORT_BITS = 16;

export function splatCount(byteLength) { return Math.floor(byteLength / ROW); }

// ---------------------------------------------------------------- half float (IEEE 754 binary16, bulat ke genap)
const _f32 = new Float32Array(1);
const _u32 = new Uint32Array(_f32.buffer);
export function toHalf(val) {
    _f32[0] = val;
    const x = _u32[0];
    const sign = (x >>> 16) & 0x8000;
    const exp = (x >>> 23) & 0xff;
    let mant = x & 0x7fffff;
    if (exp === 0xff) return sign | 0x7c00 | (mant ? 0x200 : 0);    // inf / NaN
    const e = exp - 112;                                            // bias 127 → 15
    if (e >= 0x1f) return sign | 0x7c00;                            // terlalu besar → inf
    if (e <= 0) {                                                   // subnormal half
        if (e < -10) return sign;
        mant |= 0x800000;
        const shift = 14 - e;
        let h = mant >>> shift;
        const rem = mant & ((1 << shift) - 1), half = 1 << (shift - 1);
        if (rem > half || (rem === half && (h & 1))) h++;
        return sign | h;
    }
    let h = (e << 10) | (mant >>> 13);
    const rem = mant & 0x1fff;
    if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;          // carry boleh menaikkan eksponen
    return sign | h;
}
export function fromHalf(h) {
    const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 0x1f, m = h & 0x3ff;
    if (e === 0) return s * m * 2 ** -24;
    if (e === 0x1f) return m ? NaN : s * Infinity;
    return s * (1 + m / 1024) * 2 ** (e - 15);
}
export const packHalf2x16 = (a, b) => (toHalf(a) | (toHalf(b) << 16)) >>> 0;

// ---------------------------------------------------------------- kovarians 3D: Σ = R S Sᵀ Rᵀ
// q = (w, x, y, z) dinormalisasi; s = skala linear per sumbu lokal. Hasil 6 nilai (xx, xy, xz, yy, yz, zz).
export function covariance(sx, sy, sz, qw, qx, qy, qz, out = new Float64Array(6), o = 0) {
    const n = Math.hypot(qw, qx, qy, qz) || 1;
    const w = qw / n, x = qx / n, y = qy / n, z = qz / n;
    const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - w * z), r02 = 2 * (x * z + w * y);
    const r10 = 2 * (x * y + w * z), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - w * x);
    const r20 = 2 * (x * z - w * y), r21 = 2 * (y * z + w * x), r22 = 1 - 2 * (x * x + y * y);
    // M = R·S (kolom R dikali skala sumbunya); Σ = M·Mᵀ
    const m00 = r00 * sx, m01 = r01 * sy, m02 = r02 * sz;
    const m10 = r10 * sx, m11 = r11 * sy, m12 = r12 * sz;
    const m20 = r20 * sx, m21 = r21 * sy, m22 = r22 * sz;
    out[o] = m00 * m00 + m01 * m01 + m02 * m02;
    out[o + 1] = m00 * m10 + m01 * m11 + m02 * m12;
    out[o + 2] = m00 * m20 + m01 * m21 + m02 * m22;
    out[o + 3] = m10 * m10 + m11 * m11 + m12 * m12;
    out[o + 4] = m10 * m20 + m11 * m21 + m12 * m22;
    out[o + 5] = m20 * m20 + m21 * m21 + m22 * m22;
    return out;
}

// ---------------------------------------------------------------- baca .splat
// Satu splat sebagai objek (untuk uji & alat). quat dalam urutan (w, x, y, z), sudah dibagi 128.
export function readSplat(buffer, i) {
    const f = new Float32Array(buffer, i * ROW, 6), u = new Uint8Array(buffer, i * ROW + 24, 8);
    return {
        pos: [f[0], f[1], f[2]], scale: [f[3], f[4], f[5]], rgba: [u[0], u[1], u[2], u[3]],
        quat: [(u[4] - 128) / 128, (u[5] - 128) / 128, (u[6] - 128) / 128, (u[7] - 128) / 128],
    };
}

// Tulis satu splat (alat uji: membuat data sintetis di browser). quat (w, x, y, z) dinormalisasi lalu dikodekan
// seperti convert.py: (q/|q|)·128 + 128, dipotong ke 0..255.
export function writeSplat(buffer, i, { pos, scale, rgba, quat }) {
    const f = new Float32Array(buffer, i * ROW, 6), u = new Uint8Array(buffer, i * ROW + 24, 8);
    f.set(pos, 0); f.set(scale, 3);
    for (let k = 0; k < 4; k++) u[k] = Math.max(0, Math.min(255, rgba[k] | 0));
    const n = Math.hypot(...quat) || 1;
    for (let k = 0; k < 4; k++) u[4 + k] = Math.max(0, Math.min(255, Math.floor((quat[k] / n) * 128 + 128)));
}

// Posisi n splat pertama → Float32Array(3n) (untuk worker pengurut) + kotak batas.
export function extractPositions(buffer, n) {
    const f = new Float32Array(buffer, 0, n * 8);
    const pos = new Float32Array(n * 3);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], sum = [0, 0, 0];
    for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) {
            const v = f[i * 8 + k];
            pos[i * 3 + k] = v;
            if (v < min[k]) min[k] = v;
            if (v > max[k]) max[k] = v;
            sum[k] += v;
        }
    }
    const center = n ? sum.map((s) => s / n) : [0, 0, 0];
    return { positions: pos, min, max, center };
}

// .splat → data tekstur RGBA32UI (lihat komentar di atas). Mengembalikan { data, width, height }.
export function buildSplatTexture(buffer, n) {
    const width = TEX_WIDTH;
    const height = Math.max(1, Math.ceil((2 * n) / width));
    const data = new Uint32Array(width * height * 4);
    const dataF = new Float32Array(data.buffer);
    const f = new Float32Array(buffer, 0, n * 8);
    const u8 = new Uint8Array(buffer, 0, n * ROW);
    const u32 = new Uint32Array(buffer, 0, n * 8);
    const cov = new Float64Array(6);
    for (let i = 0; i < n; i++) {
        const t = i * 8;                                  // 2 texel × 4 komponen
        dataF[t] = f[i * 8]; dataF[t + 1] = f[i * 8 + 1]; dataF[t + 2] = f[i * 8 + 2];
        data[t + 3] = u32[i * 8 + 6];                     // RGBA8 apa adanya (byte 24–27)
        const b = i * ROW + 28;
        covariance(f[i * 8 + 3], f[i * 8 + 4], f[i * 8 + 5],
            (u8[b] - 128) / 128, (u8[b + 1] - 128) / 128, (u8[b + 2] - 128) / 128, (u8[b + 3] - 128) / 128, cov);
        data[t + 4] = packHalf2x16(COV_SCALE * cov[0], COV_SCALE * cov[1]);
        data[t + 5] = packHalf2x16(COV_SCALE * cov[2], COV_SCALE * cov[3]);
        data[t + 6] = packHalf2x16(COV_SCALE * cov[4], COV_SCALE * cov[5]);
        data[t + 7] = 0;
    }
    return { data, width, height };
}

// ---------------------------------------------------------------- urut belakang → depan (counting sort 16-bit)
// row = baris ke-3 matriks model-view (elemen 2, 6, 10, 14 dalam urutan kolom three.js): z kamera = row·(x, y, z, 1).
// Jarak d = −z. Splat dengan d ≤ near (di belakang kamera) dibuang. Kunci 16-bit = kuantisasi linear d di antara
// jarak terdekat & terjauh; 65.536 ember → satu lintasan hitung + satu lintasan tempat, O(n).
// Urutan keluaran: terjauh dulu (alpha blending "over" berurutan belakang → depan). Mengembalikan jumlah splat.
export function sortBackToFront(pos, n, row, near, out, depth, keys, counts) {
    const [a, b, c, d0] = row;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i++) {
        const dist = -(a * pos[3 * i] + b * pos[3 * i + 1] + c * pos[3 * i + 2] + d0);
        depth[i] = dist;
        if (dist > near) { if (dist < lo) lo = dist; if (dist > hi) hi = dist; }
    }
    if (!(hi >= lo)) return 0;
    const buckets = 1 << SORT_BITS;
    const scale = hi > lo ? (buckets - 1) / (hi - lo) : 0;
    counts.fill(0);
    let visible = 0;
    for (let i = 0; i < n; i++) {
        const dist = depth[i];
        if (dist <= near) continue;
        const k = ((dist - lo) * scale) | 0;
        keys[i] = k;
        counts[k]++;
        visible++;
    }
    // awalan menurun: ember terjauh (kunci terbesar) mendapat posisi 0
    let acc = 0;
    for (let k = buckets - 1; k >= 0; k--) { const cnt = counts[k]; counts[k] = acc; acc += cnt; }
    for (let i = 0; i < n; i++) {
        if (depth[i] <= near) continue;
        out[counts[keys[i]]++] = i;
    }
    return visible;
}
