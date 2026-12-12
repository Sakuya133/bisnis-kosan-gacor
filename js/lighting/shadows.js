import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { requestShadowUpdate } from '../render/shadows.js';

// Bayangan matahari/bulan (Step 3, Fase L3).
//   Penghalang tebal tak terlihat (layer 1, hanya dilihat kamera bayangan) per zona — lihat buildZoneCasters.
//   Dinding visual tetap memberi & menerima bayangan (material DoubleSide → shadowSide DoubleSide).
//   Frustum ortho dipas ke zona pemain (+1 m): kamar → kotak kamar, koridor/tangga → kotaknya, luar → gedung +
//   halaman; menu utama & denah → seluruh gedung (denah memakai peta 2048).
//   Peta bayangan dirender ulang HANYA saat: arah cahaya bergeser > 0,25° (atau matahari ↔ bulan), zona berganti,
//   pintu bergerak (interaction.js), tata letak diacak ulang (quality.afterFurnitureChange), mode berganti.
const S = CONFIG.LIGHTING.SHADOW;
const RAD = Math.PI / 180;

// normalBias three.js digeser sepanjang normal GEOMETRI di vertex shader (sebelum normal dibalik untuk sisi belakang
// material DoubleSide). Dinding kit berupa bidang DoubleSide yang dilihat dari dua sisi (kamar ↔ koridor, kamar ↔ luar):
// dari sisi belakang, geseran 3 cm justru menjauhi cahaya → bayangan-diri (acne) di dinding yang terkena matahari.
// Tambalan: arah geseran selalu ke sisi cahaya. Arah "menjauhi cahaya" = baris kedalaman (z) dari matriks bayangan.
// Permukaan yang membelakangi cahaya tidak terpengaruh (N·L ≤ 0 → tanpa cahaya langsung). Hanya cahaya terarah.
export const NORMAL_BIAS_PATCH = {
    parsFrom: '\t\tuniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];\n',
    parsTo: '\t\tuniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];\n'
        + '\t\tvec3 shadowNormalTowardLight( vec3 n, mat4 m ) {\n'
        + '\t\t\tvec3 depthAxis = vec3( m[ 0 ][ 2 ], m[ 1 ][ 2 ], m[ 2 ][ 2 ] );\n'
        + '\t\t\treturn dot( n, depthAxis ) > 0.0 ? - n : n;\n'
        + '\t\t}\n',
    vertFrom: 'vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 )',
    vertTo: 'vec4( shadowNormalTowardLight( shadowWorldNormal, directionalShadowMatrix[ i ] ) * directionalLightShadows[ i ].shadowNormalBias, 0 )',
};
function patchNormalBias() {
    const P = NORMAL_BIAS_PATCH;
    const SC = THREE.ShaderChunk;
    if (SC.shadowmap_pars_vertex.includes('shadowNormalTowardLight')) return;
    if (!SC.shadowmap_pars_vertex.includes(P.parsFrom) || !SC.shadowmap_vertex.includes(P.vertFrom)) {
        throw new Error('[shadows] tambalan normalBias: teks ShaderChunk three.js tidak cocok (versi berubah?)');
    }
    SC.shadowmap_pars_vertex = SC.shadowmap_pars_vertex.replace(P.parsFrom, P.parsTo);
    SC.shadowmap_vertex = SC.shadowmap_vertex.replace(P.vertFrom, P.vertTo);
}
patchNormalBias();

// ---------------------------------------------------------------- penghalang per zona
// Dinding kit = bidang tanpa tebal. Dengan bias negatif (soal: −0,0002 ≈ 1,4 cm pada rentang kedalaman ±70 m), titik
// penerima yang berjarak < 1,4 cm dari dinding penghalang (sepanjang sinar) ikut terang → garis terang di sudut kamar.
// Kotak tebal yang dirender dari sisi BELAKANG (bawaan three.js untuk FrontSide) tidak menolong: muka belakangnya
// berimpit dengan bidang dinding. Penghalang di sini dirender dari sisi DEPAN (shadowSide = FrontSide): kedalaman yang
// tercatat adalah muka luar, 13,5 cm di depan dinding → sudut tertutup rapat, tanpa bergantung pada bias.
// Akibatnya penghalang tidak boleh berada di ruang yang permukaannya ingin diterangi. Karena dinding kit dipakai dua
// sisi (kamar ↔ koridor), penghalang dibuat PER ZONA dan hanya zona tempat pemain berada yang aktif:
//   - interior zona = kotak dari lantai & plafon visual (kamar + KM, koridor per lantai, menara tangga);
//   - tiap muka interior (4 dinding + plafon) → lempeng setebal T di LUAR interior, hanya di bagian muka yang benar-
//     benar tertutup bidang visual (segitiga sebidang dirasterisasi ke grid 2,5 cm): lubang jendela, pintu, sisi koridor
//     yang terbuka (railing) otomatis tetap terbuka; daun pintu (bergerak) dan kaca tidak dihitung;
//   - fitur tipis < 10 cm (jeruji railing, kusen) dibuang (opening morfologi), tepi muka diperpanjang T + 5 cm supaya
//     lempeng dua muka bertemu di sudut luar; bagian lempeng yang masuk interior lain di zona yang sama (dinding kamar ↔
//     KM) dibuang.
// Di luar gedung, menu, dan denah: tanpa penghalang (geometri visual saja).
const AB = { 0: [1, 2], 1: [2, 0], 2: [0, 1] };
const comp = (v, i) => (i === 0 ? v.x : i === 1 ? v.y : v.z);

// Hanya geometri STATIS bangunan: perabot (slot kamar, bisa diacak ulang) dan daun pintu (bergerak) tidak dihitung —
// penghalang dihitung sekali saat muat. Aset ber-poligon tinggi juga dilewati (dinding selalu sederhana).
function collectSurfaces(world) {
    const prune = new Set([...(world.doors || []).map((d) => d.node), ...world.roomGroups.map((rg) => rg.slotContainer)].filter(Boolean));
    const list = [];
    world.root.updateMatrixWorld(true);
    const walk = (o) => {
        if (prune.has(o) || o.userData.isDoor) return;
        if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.userData.merged
            && !(o.name && o.name.startsWith('col_')) && !o.userData.isCollider && !o.userData.isGlass && o.geometry && o.geometry.attributes.position) {
            const disp = o.userData.mergedInto || o;
            const mat = o.userData.origMaterial || o.material;
            const g = o.geometry;
            const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
            if (disp.castShadow && mat && !Array.isArray(mat) && !(mat.transparent && mat.opacity < 0.99) && tris <= S.CASTER_MAX_TRIS) {
                list.push({ mesh: o, box: new THREE.Box3().setFromObject(o, false) });
            }
        }
        for (const c of o.children) walk(c);
    };
    walk(world.root);
    return list;
}

function zoneInteriors(world, zones) {
    const out = [];
    const find = (root, name) => { let r = null; root.traverse((o) => { if (!r && o.isMesh && o.name === name) r = o; }); return r; };
    const boxOf = (o) => new THREE.Box3().setFromObject(o, true);
    const interior = (floor, ceil) => {
        const fb = boxOf(floor), cb = boxOf(ceil);
        return new THREE.Box3(new THREE.Vector3(fb.min.x, fb.max.y, fb.min.z), new THREE.Vector3(fb.max.x, cb.min.y, fb.max.z));
    };
    for (const rg of world.roomGroups) {
        const g = rg.group;
        const F = [];
        const rf = find(g, 'room_floor'), rc = find(g, 'room_ceiling'), bf = find(g, 'bath_floor'), bc = find(g, 'bath_ceiling');
        if (rf && rc) F.push(interior(rf, rc));
        if (bf && bc) F.push(interior(bf, bc));
        if (F.length) out.push({ key: `kamar:${rg.def.number}`, F });
    }
    for (const top of world.root.children) {
        if (!/^corridor(_\d+)?$/.test(top.name)) continue;
        const f = find(top, 'corr_floor'), c = find(top, 'corr_ceiling');
        if (!f || !c) continue;
        const F = interior(f, c);
        const cz = zones.corridors.find((z) => z.box.intersectsBox(F)) || null;
        out.push({ key: `koridor:${cz ? cz.floor : top.name}`, F: [F] });
    }
    const tower = find(world.root, 'stair_tower_walls');
    if (tower) out.push({ key: 'tangga', F: [boxOf(tower)] });
    return out;
}

// grid sel kosong/tertutup untuk satu muka interior; kembalikan persegi-persegi lempeng (koordinat a, b)
function faceRects(face, surfaces, others) {
    const { k, c, s, a0, a1, b0, b1 } = face;
    const [ia, ib] = AB[k];
    const T = S.CASTER_THICK, h = S.CASTER_CELL, E = T + S.CASTER_MARGIN, TOL = S.CASTER_COPLANAR;
    const pad = Math.round(E / h);
    const fa = Math.max(1, Math.round((a1 - a0) / h)), fb = Math.max(1, Math.round((b1 - b0) / h));
    const na = fa + 2 * pad, nb = fb + 2 * pad;
    const ga = a0 - pad * h, gb = b0 - pad * h;
    const cell = new Uint8Array(na * nb);
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const P = [[0, 0], [0, 0], [0, 0]];
    let tris = 0;
    for (const sf of surfaces) {
        const bx = sf.box;
        if (comp(bx.min, k) > c + TOL || comp(bx.max, k) < c - TOL) continue;
        if (comp(bx.max, ia) < a0 || comp(bx.min, ia) > a1 || comp(bx.max, ib) < b0 || comp(bx.min, ib) > b1) continue;
        const g = sf.mesh.geometry, pos = g.attributes.position, idx = g.index;
        const n = idx ? idx.count : pos.count;
        const mw = sf.mesh.matrixWorld;
        for (let t = 0; t + 2 < n; t += 3) {
            let ok = true;
            for (let j = 0; j < 3; j++) {
                v[j].fromBufferAttribute(pos, idx ? idx.getX(t + j) : t + j).applyMatrix4(mw);
                if (Math.abs(comp(v[j], k) - c) > TOL) { ok = false; break; }
                P[j][0] = comp(v[j], ia); P[j][1] = comp(v[j], ib);
            }
            if (!ok) continue;
            const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
            if (Math.abs(area) < 1e-8) continue;
            tris++;
            // scanline: tiap baris sel (pusat b), potong ketiga sisi segitiga → rentang a yang tertutup
            const bmin = Math.min(P[0][1], P[1][1], P[2][1]), bmax = Math.max(P[0][1], P[1][1], P[2][1]);
            const j0 = Math.max(pad, Math.ceil((bmin - gb) / h - 0.5)), j1 = Math.min(pad + fb - 1, Math.floor((bmax - gb) / h - 0.5));
            for (let j = j0; j <= j1; j++) {
                const y = gb + (j + 0.5) * h;
                let xa = Infinity, xb = -Infinity;
                for (let e = 0; e < 3; e++) {
                    const A = P[e], B = P[(e + 1) % 3];
                    if ((y < A[1] && y < B[1]) || (y > A[1] && y > B[1])) continue;
                    if (A[1] === B[1]) { xa = Math.min(xa, A[0], B[0]); xb = Math.max(xb, A[0], B[0]); continue; }
                    const x = A[0] + (B[0] - A[0]) * (y - A[1]) / (B[1] - A[1]);
                    if (x < xa) xa = x;
                    if (x > xb) xb = x;
                }
                if (xa > xb) continue;
                const i0 = Math.max(pad, Math.ceil((xa - ga) / h - 0.5 - 1e-6)), i1 = Math.min(pad + fa - 1, Math.floor((xb - ga) / h - 0.5 + 1e-6));
                for (let i = i0; i <= i1; i++) cell[i * nb + j] = 1;
            }
        }
    }
    // tepi muka diperpanjang lurus ke luar (pita pad sel) dari sel tepi terdekat
    for (let i = 0; i < na; i++) {
        for (let j = 0; j < nb; j++) {
            if (i >= pad && i < pad + fa && j >= pad && j < pad + fb) continue;
            const ci = Math.min(pad + fa - 1, Math.max(pad, i)), cj = Math.min(pad + fb - 1, Math.max(pad, j));
            cell[i * nb + j] = cell[ci * nb + cj];
        }
    }
    // opening morfologi: buang fitur lebih tipis dari 2r sel (jeruji, kusen); lubang besar tetap.
    // Erosi/dilatasi kotak (2r+1)² dipisah per sumbu (baris lalu kolom) — hasil sama, jauh lebih murah.
    const r = Math.max(0, Math.round(S.CASTER_MIN_FEATURE / h));
    let any = false;
    for (let i = 0; i < cell.length; i++) if (cell[i]) { any = true; break; }
    if (!any) return { rects: [], tris };
    if (r > 0) {
        const tmp = new Uint8Array(na * nb);
        const n1 = Math.max(na, nb);
        const line = new Uint8Array(n1), pre = new Int32Array(n1 + 1);
        // satu sumbu: jumlah jendela [x−r, x+r] lewat prefix sum; erosi menyalin nilai tepi (clamp), dilatasi tidak
        const pass = (src, dst, alongA, erode) => {
            const len = alongA ? na : nb, other = alongA ? nb : na;
            for (let o = 0; o < other; o++) {
                for (let x = 0; x < len; x++) line[x] = alongA ? src[x * nb + o] : src[o * nb + x];
                pre[0] = 0;
                for (let x = 0; x < len; x++) pre[x + 1] = pre[x] + line[x];
                for (let x = 0; x < len; x++) {
                    const lo = x - r, hi = x + r;
                    let sum = pre[Math.min(len, hi + 1)] - pre[Math.max(0, lo)];
                    if (erode) { if (lo < 0) sum += -lo * line[0]; if (hi >= len) sum += (hi - len + 1) * line[len - 1]; }
                    const v = erode ? (sum === 2 * r + 1 ? 1 : 0) : (sum > 0 ? 1 : 0);
                    if (alongA) dst[x * nb + o] = v; else dst[o * nb + x] = v;
                }
            }
        };
        pass(cell, tmp, true, true); pass(tmp, cell, false, true);      // erosi
        pass(cell, tmp, true, false); pass(tmp, cell, false, false);    // dilatasi
    }
    // bagian lempeng yang masuk interior lain dari zona yang sama dibuang
    const mid = c + s * T / 2;
    for (const o of others) {
        if (mid < comp(o.min, k) || mid > comp(o.max, k)) continue;
        const i0 = Math.max(0, Math.ceil((comp(o.min, ia) - ga) / h - 0.5)), i1 = Math.min(na - 1, Math.floor((comp(o.max, ia) - ga) / h - 0.5));
        const j0 = Math.max(0, Math.ceil((comp(o.min, ib) - gb) / h - 0.5)), j1 = Math.min(nb - 1, Math.floor((comp(o.max, ib) - gb) / h - 0.5));
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cell[i * nb + j] = 0;
    }
    // persegi maksimal (rakus): baris j lalu kolom i
    const rects = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
        if (!cell[i * nb + j]) continue;
        let i1 = i;
        while (i1 + 1 < na && cell[(i1 + 1) * nb + j]) i1++;
        let j1 = j;
        const rowOk = (jj) => { for (let ii = i; ii <= i1; ii++) if (!cell[ii * nb + jj]) return false; return true; };
        while (j1 + 1 < nb && rowOk(j1 + 1)) j1++;
        for (let ii = i; ii <= i1; ii++) for (let jj = j; jj <= j1; jj++) cell[ii * nb + jj] = 0;
        rects.push({ a0: ga + i * h, a1: ga + (i1 + 1) * h, b0: gb + j * h, b1: gb + (j1 + 1) * h });
    }
    return { rects, tris };
}

const BOX_IDX = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2];
function pushBox(pos, idx, x0, x1, y0, y1, z0, z1) {
    const base = pos.length / 3;
    pos.push(x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
    for (const i of BOX_IDX) idx.push(base + i);
}

// Pembangun penghalang per zona. Permukaan statis dikumpulkan sekali; tiap zona dibangun saat dibutuhkan (≈10 ms).
export function createZoneCasterBuilder(world, zones) {
    const surfaces = collectSurfaces(world);
    const interiors = new Map(zoneInteriors(world, zones).map((z) => [z.key, z.F]));
    const T = S.CASTER_THICK;
    const material = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.FrontSide });
    material.shadowSide = THREE.FrontSide;      // muka yang menghadap cahaya (muka luar) yang dicatat
    material.name = 'bayangan_penghalang';
    function build(key) {
        const F = interiors.get(key);
        if (!F) return null;
        const t0 = performance.now();
        const pos = [], idx = [];
        let boxes = 0, faces = 0, srcTris = 0;
        F.forEach((box, fi) => {
            const others = F.filter((_, j) => j !== fi);
            // muka: [sumbu k, tanda s] — 4 dinding + plafon (lantai tidak: cahaya tidak datang dari bawah)
            for (const [k, sgn] of [[0, -1], [0, 1], [2, -1], [2, 1], [1, 1]]) {
                const [ia, ib] = AB[k];
                const c = comp(sgn > 0 ? box.max : box.min, k);
                const face = { k, c, s: sgn, a0: comp(box.min, ia), a1: comp(box.max, ia), b0: comp(box.min, ib), b1: comp(box.max, ib) };
                const { rects, tris } = faceRects(face, surfaces, others);
                srcTris += tris;
                if (rects.length) faces++;
                const t0b = Math.min(c, c + sgn * T), t1b = Math.max(c, c + sgn * T);
                for (const r of rects) {
                    const lo = [0, 0, 0], hi = [0, 0, 0];
                    lo[k] = t0b; hi[k] = t1b; lo[ia] = r.a0; hi[ia] = r.a1; lo[ib] = r.b0; hi[ib] = r.b1;
                    pushBox(pos, idx, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]);
                    boxes++;
                }
            }
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, material);
        mesh.name = `bayangan_penghalang_${key}`;
        mesh.layers.set(S.CASTER_LAYER);
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        mesh.visible = false;
        mesh.matrixAutoUpdate = false;
        Object.assign(mesh.userData, { noCollide: true, noMerge: true, zoneKey: key,
            report: { boxes, faces, srcTris, triangles: idx.length / 3, ms: +(performance.now() - t0).toFixed(1) } });
        mesh.raycast = () => {};
        return mesh;
    }
    return { keys: [...interiors.keys()], interiors, build, material, surfaces: surfaces.length };
}

// three r163: WebGLShadowMap.renderObject menguji object.layers terhadap layer KAMERA UTAMA, bukan kamera bayangan,
// jadi sun.shadow.camera.layers diabaikan dan objek yang hanya di layer 1 tidak pernah masuk peta bayangan. Daftar
// render utama sudah dibangun (dengan layer 0) sebelum lintasan bayangan, maka layer penghalang cukup diaktifkan pada
// kamera utama SELAMA shadowMap.render: penghalang masuk peta bayangan, tidak digambar di layar, tanpa draw call ekstra.
// WebGLRenderer membuat WebGLShadowMap BARU saat konteks WebGL dipulihkan (initGLContext), jadi pemasangan dicek ulang
// tiap frame (murah) — lihat createShadowSystem().update.
export function installShadowLayerPass(renderer, layer) {
    const sm = renderer.shadowMap;
    if (sm.userData && sm.userData.layerPass) return false;
    const original = sm.render;
    sm.render = function (lights, scene, camera) {
        const saved = camera.layers.mask;
        camera.layers.enable(layer);
        try { return original.call(this, lights, scene, camera); } finally { camera.layers.mask = saved; }
    };
    sm.userData = Object.assign(sm.userData || {}, { layerPass: layer });
    return true;
}

export function createShadowSystem({ renderer, scene, sun, world, zones, sky, quality, getMode, getMapMode }) {
    const L = CONFIG.LIGHTING;
    const builder = createZoneCasterBuilder(world, zones);
    const sets = new Map();
    const casterRoot = new THREE.Group();
    casterRoot.name = 'bayangan_penghalang';
    scene.add(casterRoot);
    let buildMs = 0;
    const ensure = (key) => {
        if (sets.has(key) || !builder.interiors.has(key)) return sets.get(key) || null;
        const t0 = performance.now();
        const m = builder.build(key);
        buildMs += performance.now() - t0;
        sets.set(key, m);
        casterRoot.add(m);
        m.updateMatrixWorld(true);
        return m;
    };
    let activeKey = null;
    const setActive = (key) => {
        if (key === activeKey) return;
        ensure(key);
        for (const [k, m] of sets) m.visible = k === key;
        activeKey = sets.has(key) ? key : null;
    };
    // zona lain dibangun di waktu senggang, satu per panggilan (tanpa tersendat saat pertama masuk)
    const queue = builder.keys.slice();
    const idle = typeof window.requestIdleCallback === 'function'
        ? (cb) => window.requestIdleCallback(cb, { timeout: 400 })
        : (cb) => setTimeout(cb, 60);
    const pump = () => {
        while (queue.length && sets.has(queue[0])) queue.shift();
        if (!queue.length) return;
        idle(() => { ensure(queue.shift()); pump(); });
    };
    setTimeout(pump, 1500);
    sun.shadow.camera.layers.enable(S.CASTER_LAYER);
    installShadowLayerPass(renderer, S.CASTER_LAYER);
    sun.shadow.bias = S.BIAS;
    sun.shadow.normalBias = S.NORMAL_BIAS;
    sun.shadow.autoUpdate = true;      // peta dirender hanya bila renderer.shadowMap.needsUpdate (render/shadows.js)

    // seluruh gedung: kamar + koridor + tangga, sampai atap
    const building = new THREE.Box3();
    for (const r of zones.rooms) building.union(r.box);
    for (const c of zones.corridors) building.union(c.box);
    if (zones.stairsBox) building.union(zones.stairsBox);
    world.root.traverse((o) => { if (o.isMesh && /^(ext_roof_|stair_roof)/.test(o.name)) building.union(new THREE.Box3().setFromObject(o, true)); });

    const region = new THREE.Box3();
    const lastDir = new THREE.Vector3(0, -1, 0);
    let lastIsSun = null, lastKey = '', fits = 0, mapMode = '';
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _w = new THREE.Matrix4(), _c = new THREE.Vector3(), _v = new THREE.Vector3();
    const _one = new THREE.Vector3(1, 1, 1);

    function regionFor(mode) {
        const M = S.ZONE_MARGIN;
        if (mode !== 'play') return { key: mode, box: region.copy(building).expandByScalar(M) };
        const here = zones.here;
        if (here.kind === 'kamar') {
            const r = zones.rooms.find((x) => x.rg.def.number === here.number);
            if (r) return { key: `kamar:${here.number}`, box: region.copy(r.box).expandByScalar(M) };
        }
        if (here.kind === 'koridor') {
            const c = zones.corridors.find((x) => x.floor === here.floor) || zones.corridors[0];
            if (c) return { key: `koridor:${here.floor}`, box: region.copy(c.box).expandByScalar(M) };
        }
        if (here.kind === 'tangga' && zones.stairsBox) return { key: 'tangga', box: region.copy(zones.stairsBox).expandByScalar(M) };
        return { key: 'luar', box: region.copy(building).expandByVector(_v.set(S.OUTDOOR_PAD, M, S.OUTDOOR_PAD)) };
    }

    // frustum ortho kamera bayangan = sudut kotak di ruang pandang cahaya
    function fit(box, dir) {
        box.getCenter(_c);
        sun.target.position.copy(_c);
        sun.position.copy(_c).addScaledVector(dir, S.LIGHT_DISTANCE);
        sun.target.updateMatrixWorld();
        sun.updateMatrixWorld();
        const cam = sun.shadow.camera;
        _m.lookAt(sun.position, _c, cam.up);
        _q.setFromRotationMatrix(_m);
        _w.compose(sun.position, _q, _one).invert();
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z1 = -Infinity;
        for (let i = 0; i < 8; i++) {
            _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(_w);
            x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y); z1 = Math.max(z1, -_v.z);
        }
        cam.left = x0; cam.right = x1; cam.bottom = y0; cam.top = y1;
        cam.near = 0.1;
        cam.far = z1 + 1;
        cam.updateProjectionMatrix();
        fits++;
    }

    let mapOverride = 0;                 // L7 Pengaturan "kualitas bayangan": 0 = ikut preset
    function applyMapSize(mode) {
        const want = mode === 'denah' && quality.preset.shadows ? S.DENAH_MAP : (mapOverride || quality.preset.shadowMapSize);
        if (sun.shadow.mapSize.x !== want) {
            sun.shadow.mapSize.set(want, want);
            if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        }
        mapMode = mode;
    }
    quality.onChange(() => { mapMode = ''; lastKey = ''; });

    let reinstalls = 0;
    function update() {
        if (installShadowLayerPass(renderer, S.CASTER_LAYER)) { reinstalls++; requestShadowUpdate(); }
        const mode = getMode ? getMode() : 'play';
        // ukuran peta mengikuti mode tampilan sebenarnya (pengukur terang L6 tidak memicu alokasi ulang peta)
        const mm = getMapMode ? getMapMode() : mode;
        if (mm !== mapMode) applyMapSize(mm);
        const { key, box } = regionFor(mode);
        const dir = sky.lightDir;
        const isSun = sky.state.isSun;
        const turned = lastDir.angleTo(dir) > L.SHADOW_MIN_DEG * RAD || isSun !== lastIsSun;
        if (key !== lastKey || turned) {
            if (key !== lastKey) setActive(key);
            fit(box, dir);
            lastKey = key;
            lastDir.copy(dir);
            lastIsSun = isSun;
            requestShadowUpdate();
        } else {
            // posisi cahaya mengikuti arah terkini (sky.update menaruhnya relatif ke target)
            sun.position.copy(sun.target.position).addScaledVector(lastDir, S.LIGHT_DISTANCE);
            sun.updateMatrixWorld();
        }
    }

    return {
        sets, building, material: builder.material, keys: builder.keys,
        get buildMs() { return buildMs; },
        get report() { const r = {}; for (const [k, m] of sets) r[k] = m.userData.report; return r; },
        buildAll() { for (const k of builder.keys) ensure(k); return sets.size; },
        get activeKey() { return activeKey; },
        get layerPassReinstalls() { return reinstalls; },
        casters: casterRoot,
        get fits() { return fits; },
        get regionKey() { return lastKey; },
        get region() { return region; },
        update,
        refit() { lastKey = ''; },
        setMapOverride(size) { mapOverride = [1024, 2048].includes(+size) ? +size : 0; mapMode = ''; requestShadowUpdate(); },
        get mapOverride() { return mapOverride; },
    };
}
