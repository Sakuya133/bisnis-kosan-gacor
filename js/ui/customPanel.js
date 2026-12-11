import { openModal, closeModal, currentModal, lockPointer, unlockPointer } from './uiState.js';
import { wallpaperTexture, sheetTexture } from '../world/textures.js';

// Panel kustomisasi kamar (Fase H). Dibuka dengan E pada dinding/kasur (atau dari menu jeda, Fase I).
//   klik pilihan atau tombol 1–9 · 0 = bawaan · Tab = Dinding ↔ Seprai · E / Esc = tutup
// Selama terbuka: pointer lock dilepas, semua tombol (kecuali F1–F12) ditangkap di fase capture supaya
// gerak pemain / V / R / L tidak ikut terpicu.
const TABS = { wall: 'Dinding', sheet: 'Seprai' };

function thumb(tex, size = 72) {
    const src = tex && tex.image;
    if (!src || !src.width) return '';
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    // tampilkan satu ulangan motif (wallpaper/seprai) apa adanya
    g.drawImage(src, 0, 0, size, size);
    return c.toDataURL('image/png');
}

export function createCustomPanel(customizer, { getRoomNumbers, onOpen, onClose } = {}) {
    const el = document.createElement('div');
    el.id = 'custom-panel';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Kustomisasi kamar');
    el.innerHTML = `
        <div class="cp-card">
            <div class="cp-head">
                <div class="cp-title">Kustomisasi Kamar</div>
                <label class="cp-room">Kamar <select></select></label>
                <button class="cp-close" title="Tutup (E / Esc)">✕</button>
            </div>
            <div class="cp-tabs"></div>
            <div class="cp-options"></div>
            <div class="cp-foot">Klik atau tekan <b>1–<span class="cp-max">7</span></b> · <b>0</b> bawaan · <b>Tab</b> ganti bagian · <b>E</b>/<b>Esc</b> tutup</div>
        </div>`;
    document.body.append(el);
    const $ = (s) => el.querySelector(s);
    const sel = $('.cp-room select');
    const tabsEl = $('.cp-tabs');
    const optsEl = $('.cp-options');

    let room = null, tab = 'wall', relock = false, fromMenu = false;
    const thumbs = new Map();

    function options() { return tab === 'wall' ? customizer.wallOptions : customizer.sheetOptions; }
    function currentId() { const s = room && customizer.get(room); return s ? (tab === 'wall' ? s.wall : s.sheet) : null; }

    function swatch(opt) {
        const key = `${tab}:${opt.id}`;
        if (!thumbs.has(key)) {
            let url = '';
            if (tab === 'wall') url = opt.type === 'wallpaper' ? thumb(wallpaperTexture(opt)) : '';
            else url = thumb(sheetTexture(opt));
            thumbs.set(key, url);
        }
        const url = thumbs.get(key);
        if (url) return `background-image:url(${url});background-size:cover`;
        return `background:${opt.color}`;
    }

    function render() {
        const nums = getRoomNumbers ? getRoomNumbers() : [...customizer.rooms.keys()];
        sel.innerHTML = nums.map((n) => `<option value="${n}"${n === room ? ' selected' : ''}>${n}</option>`).join('');
        $('.cp-title').textContent = `Kustomisasi Kamar ${room}`;
        tabsEl.innerHTML = Object.entries(TABS).map(([k, label]) =>
            `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${label}</button>`).join('');
        const cur = currentId();
        const list = options();
        $('.cp-max').textContent = String(list.length);
        optsEl.innerHTML =
            `<button class="cp-opt${cur === null ? ' active' : ''}" data-id="">` +
            `<span class="cp-key">0</span><span class="cp-sw cp-default"></span><span class="cp-label">Bawaan</span></button>` +
            list.map((o, i) => `<button class="cp-opt${cur === o.id ? ' active' : ''}" data-id="${o.id}">` +
                `<span class="cp-key">${i + 1}</span><span class="cp-sw" style="${swatch(o)}"></span>` +
                `<span class="cp-label">${o.label}</span></button>`).join('');
    }

    function choose(id) {
        if (!room) return;
        if (tab === 'wall') customizer.setWall(room, id || null);
        else customizer.setSheet(room, id || null);
        render();
    }

    function select(index) {            // 0 = bawaan, 1..n = pilihan
        const list = options();
        if (index === 0) choose(null);
        else if (index >= 1 && index <= list.length) choose(list[index - 1].id);
    }

    // fromMenu (Fase I, dari menu jeda): menutup panel kembali ke menu jeda, bukan mengunci kursor lagi
    function open(roomNumber, t = 'wall', { fromMenu: fm = false } = {}) {
        if (!customizer.room(roomNumber)) return false;
        room = roomNumber;
        tab = TABS[t] ? t : 'wall';
        fromMenu = !!fm;
        relock = !fromMenu && !!document.pointerLockElement;
        el.hidden = false;
        openModal('custom');
        unlockPointer();
        render();
        if (onOpen) onOpen(room, tab);
        return true;
    }

    function close({ lock = true } = {}) {
        if (el.hidden) return;
        el.hidden = true;
        closeModal('custom');
        if (lock && relock && !fromMenu) lockPointer();     // kembali ke permainan (butuh gesture: tombol E / klik ✕)
        if (onClose) onClose(room, { fromMenu });
    }

    el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.classList.contains('cp-close')) { relock = true; close(); return; }
        if (b.dataset.tab) { tab = b.dataset.tab; render(); return; }
        if (b.classList.contains('cp-opt')) choose(b.dataset.id);
    });
    sel.addEventListener('change', () => { room = sel.value; render(); });

    window.addEventListener('keydown', (e) => {
        if (el.hidden || currentModal() !== 'custom') return;
        if (/^F\d+$/.test(e.code)) return;                   // F3/F4 debug tetap jalan
        if (e.target === sel && /^Arrow/.test(e.code)) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        if (e.repeat) return;
        const m = /^(Digit|Numpad)(\d)$/.exec(e.code);
        if (m) { select(+m[2]); return; }
        if (e.code === 'Tab') { tab = tab === 'wall' ? 'sheet' : 'wall'; render(); return; }
        if (e.code === 'Escape' || e.code === 'KeyE') { relock = relock || e.code === 'KeyE'; close(); }
    }, { capture: true });

    return {
        open, close, select,
        setTab(t) { if (TABS[t]) { tab = t; render(); } },
        get isOpen() { return !el.hidden; },
        get room() { return room; },
        get tab() { return tab; },
        el,
    };
}
