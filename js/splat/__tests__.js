import { CONFIG } from '../config.js';
import {
    ROW, TEX_WIDTH, COV_SCALE, toHalf, fromHalf, packHalf2x16, covariance, readSplat, writeSplat, extractPositions,
    buildSplatTexture, sortBackToFront, splatCount,
} from './splatMath.js';
import { normalizeAlignment, alignmentJSON, identityAlignment, robustBounds } from './fotoMode.js';

// Uji unit Gaussian splat (Step 4, F6). Murni (tanpa renderer). Dijalankan test.html dan grup 'splat' di tools/selftest.mjs.
export function runSplatTests() {
    const out = [];

    // 1. half float: nilai pas, pembulatan ke genap, subnormal, batas
    const exact = [0, 1, -2, 0.5, 65504, 2 ** -14, 2 ** -24, 1 + 2 ** -10];
    const exactOk = exact.every((v) => fromHalf(toHalf(v)) === v);
    const tie = toHalf(1 + 2 ** -11) === toHalf(1) && toHalf(1 + 3 * 2 ** -11) === toHalf(1 + 2 * 2 ** -10);
    let maxRel = 0;
    for (let i = 0; i < 2000; i++) { const v = 1e-3 * 1.007 ** i; maxRel = Math.max(maxRel, Math.abs(fromHalf(toHalf(v)) - v) / v); }
    const big = toHalf(70000) === 0x7c00 && toHalf(-1e9) === 0xfc00 && toHalf(1e-9) === 0;
    const pk = packHalf2x16(1, -2);
    out.push({ name: 'Half float: nilai pas bolak-balik, bulat ke genap, galat relatif ≤ 2⁻¹¹ di rentang normal, inf/nol di luar rentang',
        pass: exactOk && tie && maxRel <= 2 ** -11 + 1e-12 && big && (pk & 0xffff) === 0x3c00 && pk >>> 16 === 0xc000,
        detail: `pas ${exactOk}, genap ${tie}, galat maks ${maxRel.toExponential(2)} (batas ${(2 ** -11).toExponential(2)}), pack(1,−2)=0x${pk.toString(16)}` });

    // 2. kovarians Σ = R S² Rᵀ: dibandingkan dengan perkalian matriks eksplisit untuk 200 kuaternion acak
    let s = 7;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    let maxErr = 0, sym = true, psd = true;
    for (let t = 0; t < 200; t++) {
        const q = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], sc = [0.001 + rnd(), 0.001 + rnd() * 0.1, 0.001 + rnd() * 0.01];
        const c = covariance(sc[0], sc[1], sc[2], q[0], q[1], q[2], q[3]);
        const n = Math.hypot(...q), [w, x, y, z] = q.map((v) => v / n);
        const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
            [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
            [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
        const S = (i, j) => { let v = 0; for (let k = 0; k < 3; k++) v += R[i][k] * sc[k] * sc[k] * R[j][k]; return v; };
        const ref = [S(0, 0), S(0, 1), S(0, 2), S(1, 1), S(1, 2), S(2, 2)];
        for (let k = 0; k < 6; k++) maxErr = Math.max(maxErr, Math.abs(c[k] - ref[k]));
        if (Math.abs(S(0, 1) - S(1, 0)) > 1e-15) sym = false;
        // jejak = Σ s² (invarian rotasi), determinan ≥ 0
        const tr = c[0] + c[3] + c[5], tr0 = sc[0] ** 2 + sc[1] ** 2 + sc[2] ** 2;
        const det = c[0] * (c[3] * c[5] - c[4] * c[4]) - c[1] * (c[1] * c[5] - c[4] * c[2]) + c[2] * (c[1] * c[4] - c[3] * c[2]);
        if (Math.abs(tr - tr0) > 1e-12 || det < -1e-15) psd = false;
    }
    out.push({ name: 'Kovarians 3D Σ = R·S²·Rᵀ cocok dengan perkalian matriks (200 kuaternion acak), simetris, jejak = Σs², semidefinit positif',
        pass: maxErr < 1e-12 && sym && psd, detail: `galat maks ${maxErr.toExponential(2)}, simetris ${sym}, jejak/det ${psd}` });

    // 3. baca/tulis .splat 32 byte (urutan kuaternion w,x,y,z seperti convert.py)
    const buf = new ArrayBuffer(ROW * 3);
    const sp = [
        { pos: [1.5, -2, 3.25], scale: [0.01, 0.02, 0.003], rgba: [255, 128, 0, 200], quat: [1, 0, 0, 0] },
        { pos: [0, 0, 0], scale: [1, 1, 1], rgba: [0, 0, 0, 0], quat: [0, 0, 0, 1] },
        { pos: [-7, 8, -9], scale: [0.5, 0.25, 0.125], rgba: [10, 20, 30, 40], quat: [0.5, 0.5, 0.5, 0.5] },
    ];
    sp.forEach((v, i) => writeSplat(buf, i, v));
    const back = sp.map((_, i) => readSplat(buf, i));
    const bytes = new Uint8Array(buf);
    const qOk = bytes[28] === 255 && bytes[29] === 128 && bytes[ROW + 31] === 255 && bytes[2 * ROW + 28] === 192;
    const rwOk = back.every((b, i) => b.pos.every((v, k) => v === sp[i].pos[k]) && b.scale.every((v, k) => Math.fround(sp[i].scale[k]) === v)
        && b.rgba.join() === sp[i].rgba.join());
    out.push({ name: 'Format .splat: 32 byte (posisi f32×3, skala f32×3, RGBA u8, kuaternion u8 w,x,y,z = q·128+128, dipotong)',
        pass: ROW === 32 && splatCount(ROW * 3 + 5) === 3 && rwOk && qOk,
        detail: `bolak-balik ${rwOk}, byte kuaternion [${Array.from(bytes.subarray(28, 32)).join(',')}] / [${Array.from(bytes.subarray(2 * ROW + 28, 2 * ROW + 32)).join(',')}]` });

    // 4. tekstur splat: texel 2i = posisi + warna, texel 2i+1 = half(4Σ)
    const tex = buildSplatTexture(buf, 3);
    const f = new Float32Array(tex.data.buffer);
    const cov = covariance(0.5, 0.25, 0.125, 0.5, 0.5, 0.5, 0.5);
    const h = (u, hi) => fromHalf(hi ? u >>> 16 : u & 0xffff);
    const t2 = 2 * 8;
    const covOk = [h(tex.data[t2 + 4], 0), h(tex.data[t2 + 4], 1), h(tex.data[t2 + 5], 0), h(tex.data[t2 + 5], 1), h(tex.data[t2 + 6], 0), h(tex.data[t2 + 6], 1)]
        .every((v, k) => Math.abs(v - COV_SCALE * cov[k]) <= Math.abs(COV_SCALE * cov[k]) * 2 ** -10 + 1e-7);
    const colorOk = tex.data[3] === (255 | (128 << 8) | (0 << 16) | (200 << 24)) >>> 0;
    out.push({ name: 'Tekstur splat RGBA32UI: lebar 2048, 2 texel/splat, posisi float, warna RGBA8 terpaket, kovarians half ×4',
        pass: tex.width === TEX_WIDTH && tex.height === 1 && f[0] === 1.5 && f[1] === -2 && f[2] === 3.25 && f[16] === -7 && colorOk && covOk,
        detail: `${tex.width}×${tex.height}, posisi splat 0 = (${f[0]}, ${f[1]}, ${f[2]}), warna ${colorOk}, Σ ${covOk}` });

    // 5. counting sort: urutan belakang → depan, splat di belakang kamera dibuang, kunci 16-bit
    const N = 5000;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[3 * i] = rnd() * 10 - 5; pos[3 * i + 1] = rnd() * 4; pos[3 * i + 2] = rnd() * 20 - 10; }
    // kamera di (0, 1, 0) menghadap −z: view z = z − 0 → row = (0, 0, 1, 0); jarak = −z
    const order = new Uint32Array(N), depth = new Float32Array(N), keys = new Uint16Array(N), counts = new Uint32Array(1 << 16);
    const vis = sortBackToFront(pos, N, [0, 0, 1, 0], 0.02, order, depth, keys, counts);
    let expectVis = 0, mono = true, uniq = new Set();
    for (let i = 0; i < N; i++) if (-pos[3 * i + 2] > 0.02) expectVis++;
    const q = 10 / 65535 + 1e-6;     // satu ember (rentang ≈ 10 m)
    for (let i = 0; i < vis; i++) {
        uniq.add(order[i]);
        if (i && -pos[3 * order[i] + 2] > -pos[3 * order[i - 1] + 2] + q) mono = false;
    }
    const behind = Array.from(order.subarray(0, vis)).some((j) => -pos[3 * j + 2] <= 0.02);
    out.push({ name: 'Counting sort 16-bit: belakang → depan (selisih ≤ 1 ember), splat di belakang kamera dibuang, tiap indeks sekali',
        pass: vis === expectVis && mono && !behind && uniq.size === vis,
        detail: `${vis}/${N} terlihat (harapan ${expectVis}), menurun ${mono}, unik ${uniq.size}` });

    // 6. posisi + kotak batas tahan floater (persentil)
    const big2 = new ArrayBuffer(ROW * 1000);
    for (let i = 0; i < 1000; i++) writeSplat(big2, i, { pos: [i < 5 ? 1000 : (i % 10) / 10, 0, 0], scale: [1, 1, 1], rgba: [0, 0, 0, 255], quat: [1, 0, 0, 0] });
    const ex = extractPositions(big2, 1000);
    const rb = robustBounds(big2, 1000);
    out.push({ name: 'Kotak batas: min/maks mentah + versi persentil 2–98 % yang tidak terseret floater (untuk pose kamera awal)',
        pass: ex.max[0] === 1000 && ex.positions.length === 3000 && rb.max[0] < 1 && rb.min[0] === 0,
        detail: `maks mentah ${ex.max[0]}, persentil [${rb.min[0]}, ${rb.max[0]}]` });

    // 7. alignment.json: normalisasi, nilai rusak → identitas, JSON stabil
    const id = identityAlignment();
    const bad = normalizeAlignment({ position: [1, 'x', 3], rotationDeg: [0, 90], scale: -2 });
    const good = normalizeAlignment(JSON.parse(alignmentJSON({ position: [0.123456, 1, -2], rotationDeg: [0, 12.3456, 0], scale: 1.5 }, 'a.splat')));
    out.push({ name: 'alignment.json: format kos-splat-alignment/1, nilai rusak jatuh ke identitas, bolak-balik ekspor → muat',
        pass: JSON.stringify(bad) === JSON.stringify(id) && good.position[0] === 0.1235 && good.rotationDeg[1] === 12.346 && good.scale === 1.5
            && normalizeAlignment(null).scale === 1,
        detail: `rusak → ${JSON.stringify(bad)}, bolak-balik ${JSON.stringify(good)}` });

    // 8. konfigurasi: batas preset 150/300/600 rb, fitur bisa dimatikan, label sintetis
    const P = CONFIG.QUALITY.PRESETS;
    out.push({ name: 'Batas splat per preset: Rendah 150 rb, Sedang 300 rb, Tinggi 600 rb; FEATURES.splat ada; data sintetis berlabel',
        pass: P.rendah.splatMax === 150000 && P.sedang.splatMax === 300000 && P.tinggi.splatMax === 600000
            && typeof CONFIG.FEATURES.splat === 'boolean' && typeof CONFIG.SPLAT.SYNTHETIC === 'boolean'
            && (!CONFIG.SPLAT.SYNTHETIC || /sintetis/.test(CONFIG.SPLAT.FILE)),
        detail: `${P.rendah.splatMax}/${P.sedang.splatMax}/${P.tinggi.splatMax}, berkas ${CONFIG.SPLAT.FILE}, sintetis ${CONFIG.SPLAT.SYNTHETIC}` });
    return out;
}
