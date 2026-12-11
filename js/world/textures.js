import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Tekstur prosedural (CanvasTexture): tanpa unduhan, tetap offline. Satu kanvas = 1 m × 1 m karena UV kit
// world-scale (1 tile = 1 m). Semua tekstur di-cache per id dan dipakai bersama.
//
// Kompensasi ARCH_SCALE (Fase C): geometri arsitektur diskala (s, 1, s) sedangkan UV tetap, jadi 1 unit UV
// kini selebar s meter. Supaya 1 tile tetap ±1 m: lantai/plafon repeat (s, s), dinding repeat (s, 1).
// Karena `repeat` melekat pada objek Texture, varian per jenis permukaan dibuat dengan texture.clone()
// (gambar sumber dipakai bersama).

const T = CONFIG.TEXTURES;
const _cache = new Map();
let _anisotropy = T.ANISOTROPY;

export function setMaxAnisotropy(n) { _anisotropy = Math.min(T.ANISOTROPY, n || 1); }

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function canvasTexture(id, draw, { color = true } = {}) {
    if (_cache.has(id)) return _cache.get(id);
    const c = document.createElement('canvas');
    c.width = c.height = T.CANVAS;
    const g = c.getContext('2d');
    draw(g, T.CANVAS);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = _anisotropy;
    tex.name = id;
    _cache.set(id, tex);
    return tex;
}

// Lingkaran yang menyambung di tepi kanvas (digambar ulang di posisi tergeser ±S) supaya tekstur mulus saat diulang.
function wrapDisc(g, x, y, r) {
    const S = g.canvas.width;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const cx = x + dx, cy = y + dy;
        if (cx + r < 0 || cx - r > S || cy + r < 0 || cy - r > S) continue;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
    }
}

function speckle(g, n, rnd, colors, rMin, rMax, alpha = 1) {
    const S = g.canvas.width;
    g.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
        g.fillStyle = colors[Math.floor(rnd() * colors.length)];
        const r = rMin + rnd() * (rMax - rMin);
        wrapDisc(g, rnd() * S, rnd() * S, r);
    }
    g.globalAlpha = 1;
}

// Plester dinding: hampir putih dengan noda lembut & butiran halus. Warna akhir = warna material × tekstur,
// jadi satu tekstur dipakai semua dinding (cat per kamar di Fase H cukup mengganti warna material).
export function plasterTexture() {
    return canvasTexture('plaster', (g, S) => {
        const rnd = mulberry(5);
        g.fillStyle = '#fbfbfb';
        g.fillRect(0, 0, S, S);
        for (let i = 0; i < 70; i++) {
            const v = 238 + Math.floor(rnd() * 14);
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.globalAlpha = 0.22;
            wrapDisc(g, rnd() * S, rnd() * S, 20 + rnd() * 60);
        }
        g.globalAlpha = 1;
        speckle(g, 2500, rnd, ['#e6e6e6', '#ffffff', '#efefef'], 0.5, 1.3, 0.55);
    });
}

// Ubin keramik 50×50 cm, krem keabuan, nat tipis.
export function floorTileTexture() {
    return canvasTexture('floorTile', (g, S) => {
        const rnd = mulberry(11);
        const n = Math.round(1 / T.FLOOR_TILE);
        const cell = S / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const v = 222 + Math.floor(rnd() * 10);
            g.fillStyle = `rgb(${v},${v - 2},${v - 8})`;
            g.fillRect(i * cell, j * cell, cell, cell);
        }
        speckle(g, 900, rnd, ['#cfcac0', '#e9e5dc', '#d8d2c6'], 0.6, 2.2, 0.5);
        g.strokeStyle = '#b9b3a7';
        g.lineWidth = 3;
        for (let i = 0; i <= n; i++) {
            g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, S); g.stroke();
            g.beginPath(); g.moveTo(0, i * cell); g.lineTo(S, i * cell); g.stroke();
        }
    });
}

// Papan kayu 20 cm, sambungan berselang, serat halus.
export function woodPlankTexture() {
    return canvasTexture('woodPlank', (g, S) => {
        const rnd = mulberry(23);
        const n = Math.round(1 / T.PLANK_WIDTH);
        const w = S / n;
        for (let i = 0; i < n; i++) {
            const base = [160 + rnd() * 30, 98 + rnd() * 20, 58 + rnd() * 14].map(Math.floor);
            g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
            g.fillRect(i * w, 0, w, S);
            g.strokeStyle = `rgba(70,40,20,0.18)`;
            g.lineWidth = 1;
            for (let k = 0; k < 14; k++) {
                const x = i * w + rnd() * w;
                g.beginPath(); g.moveTo(x, 0);
                g.bezierCurveTo(x + (rnd() - 0.5) * 10, S * 0.33, x + (rnd() - 0.5) * 10, S * 0.66, x + (rnd() - 0.5) * 6, S);
                g.stroke();
            }
            const joint = (i % 2 ? 0.5 : 0) * S + rnd() * 0.1 * S;
            g.fillStyle = 'rgba(50,28,14,0.55)';
            g.fillRect(i * w, joint % S, w, 3);
            g.fillRect(i * w, 0, 2, S);
        }
    });
}

// Granit gelap berbintik (lantai KM).
export function graniteTexture() {
    return canvasTexture('granite', (g, S) => {
        const rnd = mulberry(37);
        g.fillStyle = '#3b3c3f';
        g.fillRect(0, 0, S, S);
        speckle(g, 4000, rnd, ['#2a2b2d', '#55575b', '#6b6d70', '#1f2022'], 0.8, 2.6, 0.8);
        speckle(g, 260, rnd, ['#9a9ca0', '#b8b4aa'], 0.6, 1.6, 0.9);
    });
}

// Varian tekstur dengan repeat terkompensasi untuk permukaan arsitektur yang diskala (s, 1, s).
// surface: 'floor' (lantai/plafon) → (s, s), 'wall' → (s, 1), lainnya → (1, 1).
export function archVariant(tex, surface, s = CONFIG.ARCH.SCALE) {
    const key = `${tex.name}@${surface}@${s}`;
    if (_cache.has(key)) return _cache.get(key);
    const v = tex.clone();
    v.name = key;
    if (surface === 'floor') v.repeat.set(s, s);
    else if (surface === 'wall') v.repeat.set(s, 1);
    v.needsUpdate = true;
    _cache.set(key, v);
    return v;
}
