// Step 4 (F6): buat PLY Gaussian splat SINTETIS dari model 3D satu kamar, untuk menguji pipeline Mode Foto Asli
// (PLY → tools/ply_to_splat.py → .splat → renderer) selama capture asli (docs/SPLAT_CAPTURE.md) belum ada.
// INI BUKAN FOTO: warnanya albedo material model × bayangan sederhana, posisinya permukaan mesh model.
//
//   node tools/make_test_ply.mjs out.ply [--room 01] [--tiers 150000,150000,300000] [--seed 1] [--url http://127.0.0.1:8123/?uji]
//   python3 tools/ply_to_splat.py out.ply -o assets/splat/uji_sintetis_kamar01.splat --max 300000
//
// Cara kerja (di halaman, lewat window.__kos):
// - ruang dalam = kotak lantai→plafon tiap ruang kamar (room_floor/room_ceiling, bath_floor/bath_ceiling) ± 3 cm,
//   (tinggi: permukaan lantai −0,5 cm sampai plafon +0,5 cm), supaya sisi luar dinding, tanah di bawah lantai, dan
//   pelat lantai atas (yang tak terlihat dari dalam kamar) tidak memakan anggaran;
// - semua mesh yang benar-benar tergambar oleh kamera (layer kamera, material visible + colorWrite, bukan kaca/
//   transparan/shader) dan memotong ruang dalam; culling zona dimatikan sementara supaya perabot ikut;
//   proksi bayangan (layer lain), karakter, dan mesh instance dilewati;
// - sampel bertingkat per luas: jumlah per segitiga sistematis ∝ luas, titik dari deret R2 lewat peta persegi→segitiga
//   (Heitz 2019) dengan jitter ±½ sel; titik di luar ruang ditolak, lalu dipotong/ditambah acak sampai tepat jumlah lapis;
// - tiap titik = Gaussian pipih di bidang permukaan: σ tangen = 0,7·√(luas / jumlah kumulatif lapis), σ normal 3 mm,
//   opasitas 0,92, rotasi = kuaternion sumbu z lokal → normal segitiga;
// - warna = (warna material × tekstur di UV titik) × (0,6 + 0,4·|n·L|), lalu ke sRGB → f_dc = (c − 0,5)/SH_C0;
// - "tiers": beberapa lapis kepadatan. Lapis pertama paling jarang (splat lebih besar → urutan penting lebih dulu),
//   meniru capture asli: memotong ke batas preset Rendah menyisakan lapis kasar yang tetap menutup permukaan
//   (ply_to_splat.py mengurutkan volume × opasitas menurun, jadi lapis 1 selalu paling depan dalam berkas).
import { writeFileSync } from 'node:fs';
import { launchChrome, sleep } from './cdp.mjs';

const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const OUT = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
if (!OUT) { console.error('pakai: node tools/make_test_ply.mjs out.ply [--room 01] [--tiers 150000,150000,300000] [--seed 1]'); process.exit(2); }
const ROOM = opt('--room', '01');
const TIERS = opt('--tiers', '150000,150000,300000').split(',').map(Number).filter((n) => n > 0);
const SEED = +opt('--seed', '1');
const URL_ = opt('--url', 'http://127.0.0.1:8123/?uji');

const SAMPLER = `(async (ROOM, TIERS, SEED) => {
  const THREE = await import('three');
  const k = window.__kos;
  const z = k.zones.rooms.find((r) => r.rg.def.number === ROOM);
  if (!z) throw new Error('kamar ' + ROOM + ' tidak ada');
  const byName = (n) => { let r = null; z.rg.group.traverse((o) => { if (!r && o.isMesh && o.name === n) r = o; }); return r; };
  const wb = (m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); };
  const EPS = 0.03, EPS_Y = 0.005, regions = [];
  for (const pre of ['room', 'bath']) {
    const fl = byName(pre + '_floor'), ce = byName(pre + '_ceiling');
    if (!fl) continue;
    const b = wb(fl), top = ce ? wb(ce).min.y : z.box.max.y;
    b.min.y = b.max.y - EPS_Y; b.max.y = top + EPS_Y;
    b.min.x -= EPS; b.min.z -= EPS; b.max.x += EPS; b.max.z += EPS;
    regions.push(b);
  }
  if (!regions.length) regions.push(z.box.clone());
  const box = regions.reduce((a, b) => a.union(b), new THREE.Box3());
  const inside = (v) => regions.some((r) => r.containsPoint(v));
  const wasZones = k.zones.enabled;
  k.zones.setEnabled(false);
  k.scene.updateMatrixWorld(true);
  let s = SEED >>> 0;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const visible = (o) => { if (!o.layers.test(k.camera.layers)) return false; for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const drawn = (m) => m && m.visible && m.colorWrite && !(m.transparent && m.opacity < 0.6) && !m.isShaderMaterial;
  const meshes = [];
  k.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !visible(o) || !o.geometry || !o.geometry.attributes.position) return;
    if (o.name === 'gaussian_splat') return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.some(drawn)) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    if (bb.intersectsBox(box)) meshes.push(o);
  });
  // segitiga kandidat (dunia) + luas
  const tris = []; let area = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), tb = new THREE.Box3();
  for (const m of meshes) {
    const g = m.geometry, P = g.attributes.position, I = g.index;
    const nt = (I ? I.count : P.count) / 3;
    const groups = g.groups.length ? g.groups : [{ start: 0, count: nt * 3, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = Array.isArray(m.material) ? m.material[gr.materialIndex] : m.material;
      if (!drawn(mat)) continue;
      for (let t = gr.start / 3; t < (gr.start + gr.count) / 3 && t < nt; t++) {
        const ia = I ? I.getX(3 * t) : 3 * t, ib = I ? I.getX(3 * t + 1) : 3 * t + 1, ic = I ? I.getX(3 * t + 2) : 3 * t + 2;
        A.fromBufferAttribute(P, ia).applyMatrix4(m.matrixWorld);
        B.fromBufferAttribute(P, ib).applyMatrix4(m.matrixWorld);
        C.fromBufferAttribute(P, ic).applyMatrix4(m.matrixWorld);
        tb.makeEmpty().expandByPoint(A).expandByPoint(B).expandByPoint(C);
        if (!tb.intersectsBox(box)) continue;
        const ar = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).length() / 2;
        if (ar < 1e-8) continue;
        area += ar;
        tris.push({ m, mat, ia, ib, ic, cum: area });
      }
    }
  }
  // tekstur → piramida mip RGBA (level 0 ≤ 1024 px; tiap level rata-rata 2×2, dalam ruang linear)
  const texCache = new Map();
  function texData(tex) {
    if (!tex || !tex.image) return null;
    if (texCache.has(tex)) return texCache.get(tex);
    let d = null;
    try {
      const im = tex.image;
      let w, h, px;
      if (im.data && im.width) {
        w = im.width; h = im.height; const ch = im.data.length / (w * h);
        px = new Float32Array(w * h * 3);
        for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) px[3 * i + c] = s2l(im.data[i * ch + Math.min(c, ch - 1)] / 255);
      } else {
        const w0 = im.width || im.videoWidth, h0 = im.height || im.videoHeight;
        const sc = Math.min(1, 1024 / Math.max(w0, h0));
        const cv = document.createElement('canvas'); cv.width = w = Math.max(1, Math.round(w0 * sc)); cv.height = h = Math.max(1, Math.round(h0 * sc));
        const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0, w, h);
        const raw = cx.getImageData(0, 0, w, h).data;
        px = new Float32Array(w * h * 3);
        for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) px[3 * i + c] = s2l(raw[4 * i + c] / 255);
      }
      const levels = [{ w, h, px }];
      while (w > 1 || h > 1) {
        const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), np = new Float32Array(nw * nh * 3), prev = levels[levels.length - 1].px;
        for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 3; c++) {
          let acc = 0, n = 0;
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const sx = Math.min(w - 1, 2 * x + dx), sy = Math.min(h - 1, 2 * y + dy); acc += prev[3 * (sy * w + sx) + c]; n++; }
          np[3 * (y * nw + x) + c] = acc / n;
        }
        levels.push({ w: nw, h: nh, px: np }); w = nw; h = nh;
      }
      if (tex.matrixAutoUpdate) tex.updateMatrix();
      d = { levels, w: levels[0].w, h: levels[0].h };
    } catch (e) { d = null; }
    texCache.set(tex, d);
    return d;
  }
  const _u0 = new THREE.Vector2(), _u1 = new THREE.Vector2(), _u2 = new THREE.Vector2();
  // texel level 0 per meter pada segitiga ini (luas UV setelah matriks tekstur ÷ luas dunia)
  function texelsPerMeter(tr, td, worldArea) {
    const UV = tr.m.geometry.attributes.uv, M = tr.mat.map.matrix;
    _u0.fromBufferAttribute(UV, tr.ia).applyMatrix3(M); _u1.fromBufferAttribute(UV, tr.ib).applyMatrix3(M); _u2.fromBufferAttribute(UV, tr.ic).applyMatrix3(M);
    const ua = Math.abs((_u1.x - _u0.x) * (_u2.y - _u0.y) - (_u2.x - _u0.x) * (_u1.y - _u0.y)) / 2;
    return Math.sqrt((ua * td.w * td.h) / Math.max(worldArea, 1e-9));
  }
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const l2s = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const L = new THREE.Vector3(0.3, 1, 0.2).normalize();
  const uv = new THREE.Vector2(), ua = new THREE.Vector2(), ub = new THREE.Vector2(), uc = new THREE.Vector2();
  const nrm = new THREE.Vector3(), q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), p = new THREE.Vector3();
  const total = TIERS.reduce((a, b) => a + b, 0);
  const FL = 17;   // x y z nx ny nz f_dc×3 opacity scale×3 rot×4
  const buf = new Float32Array(total * FL);
  const SH_C0 = 0.28209479177387814, OPA = Math.log(0.92 / 0.08), SN = Math.log(0.003);
  let n = 0, tries = 0;
  const pick = () => { const r = rnd() * area; let lo = 0, hi = tris.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid].cum < r) lo = mid + 1; else hi = mid; } return tris[lo]; };
  // titik di segitiga dari (u, v) ∈ [0,1)²: peta rendah-distorsi persegi → segitiga (Heitz 2019), menjaga stratifikasi
  const samplePoint = (tr, u, v) => {
    let a = u, b = v;
    if (b > a) { a *= 0.5; b -= a; } else { b *= 0.5; a -= b; }
    const P = tr.m.geometry.attributes.position;
    A.fromBufferAttribute(P, tr.ia).applyMatrix4(tr.m.matrixWorld);
    B.fromBufferAttribute(P, tr.ib).applyMatrix4(tr.m.matrixWorld);
    C.fromBufferAttribute(P, tr.ic).applyMatrix4(tr.m.matrixWorld);
    p.copy(A).multiplyScalar(1 - a - b).addScaledVector(B, a).addScaledVector(C, b);
    return [a, b];
  };
  // perkiraan luas di dalam ruang dari laju terima 40 rb titik acak
  let hits = 0; for (let i = 0; i < 40000; i++) { samplePoint(pick(), rnd(), rnd()); if (inside(p)) hits++; }
  const areaIn = area * hits / 40000;
  // Sampel bertingkat: jumlah per segitiga dialokasikan sistematis ∝ luas (sisa pecahan dibawa ke segitiga berikut),
  // titik di dalam segitiga dari deret R2 (offset acak per segitiga). Jaraknya hampir rata → tanpa lubang cakupan
  // seperti sampel acak murni (lubang itu terlihat sebagai urat gelap di dinding).
  const R2a = 0.7548776662466927, R2b = 0.5698402909980532;
  function stratified(want) {
    const N = Math.ceil(want * (area / Math.max(areaIn, 1e-6)) * 1.04);
    const picks = []; let acc = 0, prev = 0;
    for (let t = 0; t < tris.length; t++) {
      const tr = tris[t], ar = tr.cum - (t ? tris[t - 1].cum : 0);
      acc += (N * ar) / area;
      const cnt = Math.floor(acc) - prev; prev += cnt;
      if (!cnt) continue;
      const o1 = rnd(), o2 = rnd(), jit = 0.9 / Math.sqrt(cnt);
      for (let i = 0; i < cnt; i++) {
        tries++;
        // jitter ±½ sel: memecah kisi R2 (tanpa jitter, kisi tampak sebagai garis-garis di dinding besar)
        const u = (((o1 + R2a * (i + 1) + (rnd() - 0.5) * jit) % 1) + 1) % 1, v = (((o2 + R2b * (i + 1) + (rnd() - 0.5) * jit) % 1) + 1) % 1;
        samplePoint(tr, u, v);
        if (inside(p)) picks.push(t, u, v);
      }
    }
    let m = picks.length / 3;
    // potong acak (Fisher–Yates sebagian) atau tambah sampel acak sampai tepat want
    if (m > want) {
      for (let i = 0; i < want; i++) { const j = i + Math.floor(rnd() * (m - i)); for (let c = 0; c < 3; c++) { const x = picks[3 * i + c]; picks[3 * i + c] = picks[3 * j + c]; picks[3 * j + c] = x; } }
      picks.length = 3 * want; m = want;
    }
    let extra = 0;
    while (m < want && extra < want * 50) {
      extra++; tries++;
      let r = rnd() * area, lo = 0, hi = tris.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid].cum < r) lo = mid + 1; else hi = mid; }
      const u = rnd(), v = rnd(); samplePoint(tris[lo], u, v);
      if (inside(p)) { picks.push(lo, u, v); m++; }
    }
    return picks;
  }
  const tierInfo = []; let cum = 0;
  for (const tierN of TIERS) {
    cum += tierN;
    const st = 0.7 * Math.sqrt(areaIn / cum), lst = Math.log(st);
    const picks = stratified(tierN);
    tierInfo.push({ n: tierN, sigma: +st.toFixed(4), got: picks.length / 3 });
    for (let pi = 0; pi < picks.length; pi += 3) {
      const tr = tris[picks[pi]];
      const [a, b] = samplePoint(tr, picks[pi + 1], picks[pi + 2]);
      nrm.subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize();
      // warna: material × tekstur (linear) × bayangan sederhana → sRGB
      const mat = tr.mat;
      let r = 1, g = 1, bl = 1;
      if (mat.color) { r = mat.color.r; g = mat.color.g; bl = mat.color.b; }
      const td = texData(mat.map);
      const UV = tr.m.geometry.attributes.uv;
      if (td && UV) {
        ua.fromBufferAttribute(UV, tr.ia); ub.fromBufferAttribute(UV, tr.ib); uc.fromBufferAttribute(UV, tr.ic);
        uv.copy(ua).multiplyScalar(1 - a - b).addScaledVector(ub, a).addScaledVector(uc, b);
        mat.map.transformUv(uv);
        // level mip ≈ jejak splat (diameter 2σ) dalam texel → tanpa bintik aliasing dari tekstur berfrekuensi tinggi
        const triArea = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).length() / 2;
        const foot = 2 * st * texelsPerMeter(tr, td, triArea);
        const lv = td.levels[Math.max(0, Math.min(td.levels.length - 1, Math.floor(Math.log2(Math.max(1, foot)))))];
        const x = Math.min(lv.w - 1, Math.max(0, Math.floor(uv.x * lv.w))), y = Math.min(lv.h - 1, Math.max(0, Math.floor(uv.y * lv.h)));
        const o = 3 * (y * lv.w + x);
        r *= lv.px[o]; g *= lv.px[o + 1]; bl *= lv.px[o + 2];
      }
      const sh = 0.6 + 0.4 * Math.abs(nrm.dot(L));
      const e = mat.emissive ? mat.emissive : { r: 0, g: 0, b: 0 }, ei = mat.emissiveIntensity || 0;
      const col = [l2s(Math.min(1, r * sh + e.r * ei)), l2s(Math.min(1, g * sh + e.g * ei)), l2s(Math.min(1, bl * sh + e.b * ei))];
      q.setFromUnitVectors(Z, nrm);
      const o = n * FL;
      buf[o] = p.x; buf[o + 1] = p.y; buf[o + 2] = p.z;
      buf[o + 3] = nrm.x; buf[o + 4] = nrm.y; buf[o + 5] = nrm.z;
      buf[o + 6] = (col[0] - 0.5) / SH_C0; buf[o + 7] = (col[1] - 0.5) / SH_C0; buf[o + 8] = (col[2] - 0.5) / SH_C0;
      buf[o + 9] = OPA;
      buf[o + 10] = lst; buf[o + 11] = lst; buf[o + 12] = SN;
      buf[o + 13] = q.w; buf[o + 14] = q.x; buf[o + 15] = q.y; buf[o + 16] = q.z;
      n++;
    }
  }
  k.zones.setEnabled(wasZones);
  const names = ['x','y','z','nx','ny','nz','f_dc_0','f_dc_1','f_dc_2','opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'];
  const header = 'ply\\nformat binary_little_endian 1.0\\n'
    + 'comment DATA UJI SINTETIS dari model 3D kamar ' + ROOM + ' (tools/make_test_ply.mjs, seed ' + SEED + '), BUKAN foto/capture asli\\n'
    + 'element vertex ' + n + '\\n' + names.map((x) => 'property float ' + x + '\\n').join('') + 'end_header\\n';
  const hb = new TextEncoder().encode(header);
  const out = new Uint8Array(hb.length + n * FL * 4);
  out.set(hb, 0); out.set(new Uint8Array(buf.buffer, 0, n * FL * 4), hb.length);
  window.__ply = out;
  return { n, bytes: out.length, meshes: meshes.length, tris: tris.length, area: +area.toFixed(2), areaIn: +areaIn.toFixed(2), tries, tiers: tierInfo,
    regions: regions.map((b) => [b.min.toArray().map((v) => +v.toFixed(3)), b.max.toArray().map((v) => +v.toFixed(3))]) };
})`;

const browser = await launchChrome({ port: 9361, gpu: true, width: 1280, height: 720 });
try {
    const page = await browser.newPage();
    await page.init();
    await page.goto(URL_);
    await page.waitFor('window.__kos && window.__kos.ready', 180000);
    await sleep(1500);
    const info = await page.eval(`${SAMPLER}(${JSON.stringify(ROOM)}, ${JSON.stringify(TIERS)}, ${SEED})`);
    console.log(JSON.stringify(info));
    const parts = [];
    const CH = 6 * 1024 * 1024;
    for (let o = 0; o < info.bytes; o += CH) {
        const b64 = await page.eval(`(() => { const u = window.__ply.subarray(${o}, ${Math.min(info.bytes, o + CH)}); let s = '';
            for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); })()`);
        parts.push(Buffer.from(b64, 'base64'));
    }
    const data = Buffer.concat(parts);
    if (data.length !== info.bytes) throw new Error(`ukuran tidak cocok ${data.length} ≠ ${info.bytes}`);
    writeFileSync(OUT, data);
    const errs = page.errors();
    console.log(`→ ${OUT}: ${info.n} splat, ${(data.length / 1e6).toFixed(1)} MB · error console: ${errs.length}`);
    for (const e of errs.slice(0, 5)) console.log('  ', e.type, e.text.slice(0, 200));
} finally {
    await browser.close();
}
