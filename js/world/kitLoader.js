import { DefaultLoadingManager } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const _gltfLoader = new GLTFLoader();
const _cache = new Map();

export async function loadGLB(url) {
    if (!_cache.has(url)) {
        _cache.set(url, new Promise((resolve, reject) => {
            _gltfLoader.load(
                url,
                (gltf) => resolve(gltf.scene),
                undefined,
                (err) => {
                    _cache.delete(url);
                    reject(new Error(`Gagal memuat GLB: ${url} — ${err?.message || err}`));
                }
            );
        }));
    }
    const original = await _cache.get(url);
    return original.clone(true);
}

// fetch tidak lewat LoadingManager → didaftarkan manual supaya layar muat ikut menghitungnya (Fase I)
export async function loadJSON(url) {
    DefaultLoadingManager.itemStart(url);
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Gagal memuat JSON: ${url} (HTTP ${res.status})`);
        return await res.json();
    } catch (e) {
        DefaultLoadingManager.itemError(url);
        throw e;
    } finally {
        DefaultLoadingManager.itemEnd(url);
    }
}
