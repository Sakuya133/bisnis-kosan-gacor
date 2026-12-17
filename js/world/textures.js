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

function canvasTexture(id, draw, { color = true, size = T.CANVAS } = {}) {
    if (_cache.has(id)) return _cache.get(id);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    draw(g, size);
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

// ---------------------------------------------------------------- Fase H: wallpaper & seprai (prosedural, tileable)
// Satu kanvas = satu ulangan motif. Semua bentuk yang melewati tepi digambar ulang di posisi tergeser ±S (wrapDraw),
// jadi tekstur menyambung mulus dengan RepeatWrapping. Warna & ukuran motif dari CONFIG.CUSTOM.

// fn(g) menggambar bentuk di sekitar (0,0); dipanggil untuk setiap salinan tergeser yang menyentuh kanvas
function wrapDraw(g, x, y, r, fn) {
    const S = g.canvas.width;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
        const cx = x + dx, cy = y + dy;
        if (cx + r < 0 || cx - r > S || cy + r < 0 || cy - r > S) continue;
        g.save(); g.translate(cx, cy); fn(g); g.restore();
    }
}

function paperGrain(g, rnd, alpha = 0.18) {
    const S = g.canvas.width;
    speckle(g, Math.round(S * S / 220), rnd, ['#ffffff', '#000000'], 0.4, 1.0, alpha * 0.35);
}

function weave(g, rnd, alpha = 0.10) {
    // anyaman halus: garis horizontal & vertikal tipis 1 px tiap 3 px, terang-gelap acak
    const S = g.canvas.width;
    for (let i = 0; i < S; i += 3) {
        g.globalAlpha = alpha * (0.5 + rnd());
        g.fillStyle = rnd() < 0.5 ? '#ffffff' : '#000000';
        g.fillRect(i, 0, 1, S);
        g.globalAlpha = alpha * (0.5 + rnd());
        g.fillStyle = rnd() < 0.5 ? '#ffffff' : '#000000';
        g.fillRect(0, i, S, 1);
    }
    g.globalAlpha = 1;
}

const WALLPAPER = {
    // garis vertikal: dasar krem, pita sage diapit garis tipis gelap
    stripes(g, S, [base, band, line], rnd) {
        g.fillStyle = base; g.fillRect(0, 0, S, S);
        g.fillStyle = band; g.fillRect(S * 0.5, 0, S * 0.32, S);
        g.fillStyle = line;
        g.fillRect(S * 0.47, 0, Math.max(2, S * 0.012), S);
        g.fillRect(S * 0.84, 0, Math.max(2, S * 0.012), S);
        g.globalAlpha = 0.5; g.fillRect(S * 0.12, 0, Math.max(1, S * 0.006), S); g.globalAlpha = 1;
        paperGrain(g, rnd);
    },
    // bunga lima kelopak, susunan half-drop (dua bunga per ulangan) + titik kecil
    floral(g, S, [bg, petal, leaf, accent], rnd) {
        g.fillStyle = bg; g.fillRect(0, 0, S, S);
        const R = S * 0.085;
        const flower = (gg) => {
            gg.fillStyle = leaf;
            for (const a of [0.6, 3.7]) {
                gg.save(); gg.rotate(a); gg.beginPath(); gg.ellipse(R * 1.55, 0, R * 0.75, R * 0.3, 0, 0, Math.PI * 2); gg.fill(); gg.restore();
            }
            gg.fillStyle = petal;
            for (let k = 0; k < 5; k++) {
                gg.save(); gg.rotate(k * Math.PI * 2 / 5); gg.beginPath(); gg.ellipse(R * 0.62, 0, R * 0.62, R * 0.36, 0, 0, Math.PI * 2); gg.fill(); gg.restore();
            }
            gg.fillStyle = accent; gg.beginPath(); gg.arc(0, 0, R * 0.26, 0, Math.PI * 2); gg.fill();
        };
        wrapDraw(g, S * 0.25, S * 0.25, R * 2.4, flower);
        wrapDraw(g, S * 0.75, S * 0.75, R * 2.4, flower);
        g.fillStyle = leaf;
        for (const [x, y] of [[0.75, 0.25], [0.25, 0.75], [0.5, 0.0], [0.0, 0.5], [0.5, 0.5]]) {
            wrapDraw(g, x * S, y * S, S * 0.02, (gg) => { gg.beginPath(); gg.arc(0, 0, S * 0.012, 0, Math.PI * 2); gg.fill(); });
        }
        paperGrain(g, rnd);
    },
    // kisi wajik (trellis) dengan wajik kecil di tengah
    trellis(g, S, [bg, line, inner], rnd) {
        g.fillStyle = bg; g.fillRect(0, 0, S, S);
        g.strokeStyle = line; g.lineWidth = Math.max(2, S * 0.028); g.lineJoin = 'miter';
        g.beginPath(); g.moveTo(0, S / 2); g.lineTo(S / 2, 0); g.lineTo(S, S / 2); g.lineTo(S / 2, S); g.closePath(); g.stroke();
        // sudut kanvas: potongan garis yang menyambung ke ulangan tetangga
        for (const [x, y] of [[0, 0], [S, 0], [0, S], [S, S]]) {
            g.beginPath(); g.moveTo(x - S / 2, y); g.lineTo(x, y - S / 2); g.lineTo(x + S / 2, y); g.lineTo(x, y + S / 2); g.closePath(); g.stroke();
        }
        g.fillStyle = inner;
        const d = S * 0.09;
        g.beginPath(); g.moveTo(S / 2, S / 2 - d); g.lineTo(S / 2 + d, S / 2); g.lineTo(S / 2, S / 2 + d); g.lineTo(S / 2 - d, S / 2); g.closePath(); g.fill();
        g.fillStyle = line;
        for (const [x, y] of [[0, 0], [S, 0], [0, S], [S, S]]) {
            g.beginPath(); g.arc(x, y, S * 0.035, 0, Math.PI * 2); g.fill();
        }
        paperGrain(g, rnd);
    },
};

const SHEET = {
    // tartan sederhana: pita gelap lebar + pita terang sempit + garis krem tipis, horizontal & vertikal transparan
    plaid(g, S, { repeat = 4, colors: [base, dark, light, line] }, rnd) {
        g.fillStyle = base; g.fillRect(0, 0, S, S);
        const r = S / repeat;
        const band = (color, alpha, off, w) => {
            g.fillStyle = color; g.globalAlpha = alpha;
            for (let i = 0; i < repeat; i++) {
                g.fillRect(i * r + off * r, 0, w * r, S);
                g.fillRect(0, i * r + off * r, S, w * r);
            }
            g.globalAlpha = 1;
        };
        band(dark, 0.55, 0.0, 0.38);
        band(light, 0.55, 0.56, 0.14);
        band(line, 0.75, 0.8, 0.035);
        weave(g, rnd, 0.05);
    },
    // polos: hanya butiran halus (garis anyaman acak membentuk pola kotak samar dari jauh — tidak "polos")
    plain(g, S, { colors: [base, ...noise] }, rnd) {
        g.fillStyle = base; g.fillRect(0, 0, S, S);
        speckle(g, Math.round(S * S / 40), rnd, noise, 0.4, 0.9, 0.4);
    },
    // daun runcing bertulang tengah, dua warna, posisi & sudut acak (deterministik) per ulangan
    leaves(g, S, { repeat = 3, colors: [bg, leafA, leafB, vein] }, rnd) {
        g.fillStyle = bg; g.fillRect(0, 0, S, S);
        const r = S / repeat;
        const L = r * 0.34;
        const leaf = (color, ang) => (gg) => {
            gg.rotate(ang);
            gg.fillStyle = color;
            gg.beginPath();
            gg.moveTo(-L, 0);
            gg.quadraticCurveTo(0, -L * 0.55, L, 0);
            gg.quadraticCurveTo(0, L * 0.55, -L, 0);
            gg.fill();
            gg.strokeStyle = vein; gg.lineWidth = Math.max(1, L * 0.06);
            gg.beginPath(); gg.moveTo(-L * 0.95, 0); gg.lineTo(L * 0.8, 0); gg.stroke();
            gg.lineWidth = Math.max(1, L * 0.035);
            for (const t of [-0.45, -0.1, 0.25]) {
                gg.beginPath(); gg.moveTo(t * L, 0); gg.lineTo(t * L + L * 0.22, -L * 0.2); gg.moveTo(t * L, 0); gg.lineTo(t * L + L * 0.22, L * 0.2); gg.stroke();
            }
        };
        for (let i = 0; i < repeat; i++) for (let j = 0; j < repeat; j++) {
            const x0 = i * r, y0 = j * r;
            wrapDraw(g, x0 + r * (0.3 + rnd() * 0.1), y0 + r * (0.3 + rnd() * 0.1), L * 1.1, leaf(leafA, rnd() * Math.PI));
            wrapDraw(g, x0 + r * (0.75 + rnd() * 0.1), y0 + r * (0.72 + rnd() * 0.1), L * 1.1, leaf(leafB, rnd() * Math.PI));
        }
        weave(g, rnd, 0.03);
    },
};

// Wallpaper untuk lapisan cat (UV dalam meter): repeat = 1 / ukuran motif.
export function wallpaperTexture(opt) {
    const tex = canvasTexture(`wallpaper_${opt.id}`, (g, S) => WALLPAPER[opt.pattern](g, S, opt.colors, mulberry(101)),
        { size: CONFIG.CUSTOM.TEXTURE_SIZE });
    tex.repeat.set(1 / opt.size, 1 / opt.size);
    return tex;
}

// Seprai: satu tekstur dasar per pilihan; varian per kanal UV/repeat (texture.clone berbagi gambar sumber).
export function sheetTexture(opt, { channel = 0, repeat = 1 } = {}) {
    const base = canvasTexture(`sheet_${opt.id}`, (g, S) => SHEET[opt.pattern](g, S, opt, mulberry(202)),
        { size: CONFIG.CUSTOM.TEXTURE_SIZE });
    if (channel === 0 && repeat === 1) return base;
    const key = `sheet_${opt.id}|${channel}|${repeat}`;
    if (_cache.has(key)) return _cache.get(key);
    const t = base.clone();
    t.channel = channel;
    t.repeat.set(repeat, repeat);
    t.needsUpdate = true;
    _cache.set(key, t);
    return t;
}

