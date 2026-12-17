import * as THREE from 'three';
import { loadGLB } from './kitLoader.js';
import { geometryBaseBox } from './colliders.js';
import { CONFIG } from '../config.js';

// Katalog aset perabot (Fase D). Setiap model dinormalisasi ke konvensi kit (export/HANDOFF.md §1):
// origin = tengah-BELAKANG-bawah, depan = +Z lokal, lebar = X, tinggi = Y. Semua model bertekstur di assets/
// sudah menghadap +Z (diperiksa dengan lembar kontak), jadi normalisasi cukup skala + geser dari Box3 visual.
// Ini menggantikan angka koreksi per model Step 1 (desk +0,3, bed_single −0,7, …).
//
// Hasil createAsset() adalah clone yang berbagi geometri & material dengan cache kitLoader: JANGAN dispose,
// JANGAN ubah materialnya (clone dulu bila perlu per kamar).

const EXPORT = './export';

// Model bertekstur dari tim (assets/, commit 02af94b) dipakai bila ada; sisanya katalog kit.
// textured: material bawaan dipertahankan; materialKey: paksa material bernama dari materials.js.
export const ASSET_SOURCES = {
    bed_single: { url: './assets/bedroom/single_bed.glb', textured: true },
    bed_double: { url: './assets/bedroom/double_bed.glb', textured: true },
    nightstand: { url: './assets/bedroom/nightstand1.glb', textured: true },
    wardrobe_2door: { url: './assets/bedroom/wardrobe2.glb', textured: true },
    wardrobe_sliding: { url: './assets/bedroom/wardrobe2.glb', textured: true },
    wardrobe_tall: { url: './assets/bedroom/wardrobe_thin.glb', textured: true },
    desk: { url: './assets/bedroom/desk.glb', textured: true },
    chair: { url: './assets/bedroom/chair.glb', textured: true },
    wall_shelf: { url: './assets/bedroom/shelf.glb', textured: true },
    shelf_floating: { url: './assets/bedroom/shelf.glb', textured: true },
    ac_split: { url: './assets/bedroom/air_conditioner.glb', textured: true },
    headboard_panel: { url: `${EXPORT}/catalog/headboard_panel.glb`, textured: false },
    toilet_duduk: { url: './assets/bathroom/toilet.glb', textured: true },
    toilet_jongkok: { url: './assets/bathroom/toilet_squat.glb', textured: true },
    gentong: { url: './assets/bathroom/baskom.glb', textured: true },
    bak_putih: { url: './assets/bathroom/baskom.glb', textured: false, materialKey: 'ceramicDouble' },
    shower_column: { url: './assets/bathroom/shower1.glb', textured: true },
    shower_glass: { url: './assets/bathroom/shower2.glb', textured: true },
    bath_mat: { url: `${EXPORT}/catalog/bath_mat.glb`, textured: false },
};

const _info = new Map();
const _box = new THREE.Box3();
const _tmp = new THREE.Box3();

function visualBox(root) {
    root.updateMatrixWorld(true);
    _box.makeEmpty();
    root.traverse((o) => {
        if (!o.isMesh || (o.name && o.name.startsWith('col_'))) return;
        _tmp.copy(geometryBaseBox(o.geometry)).applyMatrix4(o.matrixWorld);
        _box.union(_tmp);
    });
    return _box;
}

function scaleOf(name) {
    const s = (CONFIG.FURNITURE[name] || {}).scale ?? 1;
    return Array.isArray(s) ? s : [s, s, s];
}

// Info normalisasi per aset (dimuat & dihitung sekali): { dims {w,h,d,mountY?}, offset [x,y,z], scale [sx,sy,sz] }
export function loadAssetInfo(name) {
    if (_info.has(name)) return _info.get(name);
    const src = ASSET_SOURCES[name];
    if (!src) return Promise.reject(new Error(`aset tidak dikenal: ${name}`));
    const p = loadGLB(src.url).then((raw) => {
        const b = visualBox(raw);
        const [sx, sy, sz] = scaleOf(name);
        const F = CONFIG.FURNITURE[name] || {};
        const keepY = F.yMode === 'origin';
        const offset = [-(b.min.x + b.max.x) / 2 * sx, keepY ? 0 : -b.min.y * sy, -b.min.z * sz];
        const h = keepY ? b.max.y * sy : (b.max.y - b.min.y) * sy;
        const dims = { w: (b.max.x - b.min.x) * sx, h, d: (b.max.z - b.min.z) * sz };
        if (F.mountY !== undefined) dims.mountY = F.mountY;
        return { name, src, dims, offset, scale: [sx, sy, sz] };
    });
    _info.set(name, p);
    p.catch(() => _info.delete(name));
    return p;
}

export async function preloadAssets(names) {
    await Promise.all([...new Set(names)].map(loadAssetInfo));
}

// Dimensi untuk planner (meter): { nama: { w, h, d, mountY? } }
export async function catalogDims(names) {
    const out = {};
    for (const n of new Set(names)) out[n] = { ...(await loadAssetInfo(n)).dims };
    return out;
}

// Grup aset ternormalisasi: origin tengah-belakang-bawah, depan +Z.
export async function createAsset(name, roomNumber) {
    const info = await loadAssetInfo(name);
    const raw = await loadGLB(info.src.url);
    const norm = new THREE.Group();
    norm.name = `norm_${name}`;
    norm.scale.set(...info.scale);
    norm.position.set(...info.offset);
    norm.add(raw);
    const asset = new THREE.Group();
    asset.name = `furn_${name}`;
    asset.add(norm);
    raw.traverse((o) => {
        o.userData.roomNumber = roomNumber;
        o.userData.inFurniture = true;
        if (!o.isMesh) return;
        if (info.src.textured) o.userData.preserveMaterials = true;
        if (info.src.materialKey) o.userData.materialKey = info.src.materialKey;
    });
    const d = info.dims;
    Object.assign(asset.userData, {
        isFurniture: true, assetName: name, roomNumber,
        dims: { w: Math.round(d.w * 100), d: Math.round(d.d * 100), h: Math.round(d.h * 100) },
    });
    return asset;
}
