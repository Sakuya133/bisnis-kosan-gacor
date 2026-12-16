import { CONFIG } from '../config.js';
import { currentModal, openModal, closeModal, lockPointer, unlockPointer } from './uiState.js';
import { formatClock, formatDate } from '../lighting/timeOfDay.js';
import { LIGHT_COPY } from '../data/lightCopy.js';

// Step 3 (L7): UI waktu & profil cahaya.
// - HUD jam pojok kanan atas (jam WIB, ikon matahari/bulan, tanggal, kecepatan); klik/T = panel waktu
// - Panel waktu (T): slider 00:00–24:00, lompat Pagi/Siang/Sore/Malam, kecepatan 0×/1×/10× + jeda, tanggal
//   Hari ini/21 Juni/21 Desember. Di mode tur panel ini modal (pointer lock dilepas, pemain berhenti).
// - Pintasan [ / ]: mundur/maju 30 menit (tur & denah)
// - Kartu "Profil Cahaya Kamar 0X" sekali per kamar per tur saat masuk kamar, tombol 1–4 = lompat ke jam ukur
// - Denah 3D: bilah waktu + ringkasan profil cahaya di tooltip hover kamar
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num1 = (x) => (Math.round(x * 10) / 10).toString().replace('.', ',');
const ICON_SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.6"/><g stroke-width="2" stroke-linecap="round"><path d="M12 1.8v3M12 19.2v3M1.8 12h3M19.2 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M4.8 19.2l2.1-2.1M17.1 6.9l2.1-2.1"/></g></svg>';
const ICON_MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 2.5a9.6 9.6 0 1 0 6 16.2A8.2 8.2 0 0 1 15.5 2.5z"/></svg>';

export const JUMPS = [[420, 'Pagi'], [720, 'Siang'], [990, 'Sore'], [1200, 'Malam']];

// HTML profil cahaya (kartu tur & tooltip denah). compact: tanpa teks rekomendasi panjang.
export function profileHtml(profile, { compact = false, pending = false } = {}) {
    if (!profile || !profile.sun) return '';
    const { sun, meter, copy } = profile;
    const M = CONFIG.LIGHTING.METER;
    const bar = (min) => {
        const v = meter ? meter.values.find((x) => x.min === min) : null;
        const h = v ? Math.max(4, v.index) : 0;
        const cls = v ? `lp-${v.label.toLowerCase()}` : 'lp-wait';
        return `<div class="lp-bar ${cls}" title="${v ? `${v.clock}: ${v.label} (${v.index})` : ''}"><div class="lp-track"><div class="lp-fill" style="height:${h}%"></div></div>` +
            `<div class="lp-val">${v ? v.index : '…'}</div><div class="lp-t">${formatClock(min)}</div></div>`;
    };
    const sunLine = sun.main
        ? `Sinar langsung <b>${esc(sun.text)}</b> · ${num1(sun.hours)} jam`
        : 'Tidak kena sinar matahari langsung';
    let h = `<div class="lp${compact ? ' lp-compact' : ''}">` +
        `<div class="lp-top"><span class="lp-label${sun.main ? '' : ' lp-none'}">${esc(sun.main ? sun.label : 'Tanpa sinar langsung')}</span>` +
        `<span class="lp-date">${esc(formatDate(profile.date))}</span></div>` +
        `<div class="lp-sun">${sunLine}</div>` +
        `<div class="lp-meter"><div class="lp-mtitle">${esc(LIGHT_COPY.meterTitle)}${pending && !meter ? ` — ${esc(LIGHT_COPY.pending)}` : ''}</div>` +
        `<div class="lp-bars">${M.TIMES.map(bar).join('')}</div></div>`;
    if (!compact) {
        h += `<div class="lp-copy">${esc(copy.headline)}</div>`;
        if (copy.lines.length) h += `<ul class="lp-lines">${copy.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    }
    h += `<div class="lp-disc">${esc(LIGHT_COPY.disclaimer)}</div></div>`;
    return h;
}

export function createTimeUI({ time, sys, menus, zones, renderer, testMode = false }) {
    const T = CONFIG.LIGHTING.TIME;
    const denah = menus.denah;

    // ---------------------------------------------------------------- DOM
    const hud = document.createElement('div');
    hud.id = 'time-hud';
    hud.title = 'Panel waktu (T)';
    hud.innerHTML = '<span class="th-icon"></span><span class="th-time"></span><span class="th-zone">WIB</span><span class="th-date"></span><span class="th-speed"></span>';
    const panel = document.createElement('div');
    panel.id = 'time-panel';
    panel.hidden = true;
    panel.innerHTML = `
        <div class="tp-card">
            <div class="tp-head"><span class="tp-title">Waktu</span><span class="tp-clock"></span>
                <button type="button" class="tp-close" data-tp="close">Tutup (T)</button></div>
            <div class="tp-info"></div>
            <div class="tp-slider"><input type="range" min="0" max="1439" step="1" data-tp="slider" aria-label="Jam">
                <div class="tp-ticks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></div>
            <div class="tp-row"><span class="tp-lbl">Lompat ke</span>${JUMPS.map(([m, n]) => `<button type="button" data-min="${m}">${n} ${formatClock(m)}</button>`).join('')}</div>
            <div class="tp-row"><span class="tp-lbl">Kecepatan</span>${T.SPEEDS.map((s) => `<button type="button" data-speed="${s}">${s}×</button>`).join('')}
                <button type="button" data-tp="pause" class="tp-pause">Jeda</button></div>
            <div class="tp-row"><span class="tp-lbl">Tanggal</span><button type="button" data-date="today">Hari ini</button>
                <button type="button" data-date="6-21">21 Juni</button><button type="button" data-date="12-21">21 Desember</button></div>
            <div class="tp-foot">[ / ] mundur/maju 30 menit · T atau Esc menutup panel</div>
        </div>`;
    const card = document.createElement('div');
    card.id = 'light-card';
    card.hidden = true;
    card.innerHTML = `
        <div class="lc-head"><span class="lc-title"></span><button type="button" class="lc-close" data-lc="close" title="Tutup (X)">×</button></div>
        <div class="lc-body"></div>
        <div class="lc-jumps"><span class="tp-lbl">Lihat jam</span>${JUMPS.map(([m], i) => `<button type="button" data-min="${m}"><kbd>${i + 1}</kbd> ${formatClock(m)}</button>`).join('')}</div>
        <div class="lc-foot">Tombol 1–4 melompatkan waktu · X menutup kartu</div>`;
    document.body.append(hud, panel, card);
    const $ = (root, sel) => root.querySelector(sel);
    const slider = $(panel, '[data-tp="slider"]');

    // denah: bilah waktu di HUD denah (bawah tengah)
    const dbar = document.createElement('div');
    dbar.className = 'dn-time';
    dbar.innerHTML = `<span class="dn-clock"></span>
        <input type="range" min="0" max="1439" step="1" data-dn="slider" aria-label="Jam">
        ${JUMPS.map(([m]) => `<button type="button" data-min="${m}">${formatClock(m)}</button>`).join('')}
        <select data-dn="date"><option value="today">Hari ini</option><option value="6-21">21 Juni</option><option value="12-21">21 Desember</option></select>`;
    denah.hud.appendChild(dbar);
    const dslider = $(dbar, '[data-dn="slider"]');

    // ---------------------------------------------------------------- status
    let panelOpen = false, dragging = false;
    let cardRoom = null, autoCard = !testMode;
    const shown = new Set();
    let lastTours = menus.tours;
    let lastHudKey = '', lastCardKey = '';
    const st = { jumps: 0, steps: 0, cards: 0 };

    // ---------------------------------------------------------------- aksi waktu
    function jump(min) {
        time.set({ minutes: min });
        sys.settle();
        st.jumps++;
        sync(true);
    }
    function step(delta) {
        time.step(delta);
        sys.settle();
        st.steps++;
        sync(true);
    }
    function setDate(v) {
        const y = time.date.y;
        if (v === 'today') time.set({ date: 'hari-ini' });
        else { const [m, d] = v.split('-').map(Number); time.set({ date: { y, m, d } }); }
        sys.settle();
        sync(true);
        refreshProfiles();
    }
    function setSpeed(s) { time.set({ speed: s, paused: false }); sync(true); }
    function togglePause() { time.set({ paused: !time.paused }); sync(true); }

    // ---------------------------------------------------------------- panel waktu
    function openPanel() {
        if (panelOpen || menus.mode !== 'play' || currentModal()) return false;
        panelOpen = true;
        openModal('waktu');
        unlockPointer();
        panel.hidden = false;
        sync(true);
        return true;
    }
    function closePanel() {
        if (!panelOpen) return false;
        panelOpen = false;
        panel.hidden = true;
        closeModal('waktu');
        if (!menus.testMode && menus.mode === 'play') lockPointer();
        return true;
    }

    // ---------------------------------------------------------------- tampilan
    function dateKey() { const d = time.date; return `${d.y}-${d.m}-${d.d}`; }
    function sync(force = false) {
        const clock = formatClock(time.minutes);
        const night = time.sun.altitude <= 0;
        const speed = time.paused ? 'jeda' : `${time.speed}×`;
        const key = `${clock}|${night}|${speed}|${dateKey()}`;
        if (force || key !== lastHudKey) {
            lastHudKey = key;
            $(hud, '.th-icon').innerHTML = night ? ICON_MOON : ICON_SUN;
            hud.classList.toggle('night', night);
            $(hud, '.th-time').textContent = clock;
            $(hud, '.th-date').textContent = time.dateLabel();
            $(hud, '.th-speed').textContent = speed;
            $(dbar, '.dn-clock').textContent = `${clock} WIB`;
            if (!panel.hidden) {
                $(panel, '.tp-clock').textContent = `${clock} WIB`;
                const tm = time.times();
                const rise = formatClock(time.minutesOf(tm.sunrise)), set = formatClock(time.minutesOf(tm.sunset));
                $(panel, '.tp-info').textContent = `${time.dateLabel()} · matahari ${num1(time.sun.altitude * 180 / Math.PI)}° · terbit ${rise} · terbenam ${set}`;
                for (const b of panel.querySelectorAll('[data-speed]')) b.classList.toggle('active', !time.paused && +b.dataset.speed === time.speed);
                $(panel, '[data-tp="pause"]').classList.toggle('active', time.paused);
                $(panel, '[data-tp="pause"]').textContent = time.paused ? 'Lanjut' : 'Jeda';
                const today = time.isToday, d = time.date;
                for (const b of panel.querySelectorAll('[data-date]')) {
                    const v = b.dataset.date;
                    b.classList.toggle('active', v === 'today' ? today : v === `${d.m}-${d.d}`);
                }
            }
            if (!dragging) {
                const v = Math.floor(time.minutes);
                if (+slider.value !== v) slider.value = v;
                if (+dslider.value !== v) dslider.value = v;
            }
            const sel = $(dbar, '[data-dn="date"]');
            const d = time.date, dv = time.isToday ? 'today' : `${d.m}-${d.d}`;
            if ([...sel.options].some((o) => o.value === dv) && sel.value !== dv) sel.value = dv;
        }
    }

    // ---------------------------------------------------------------- profil cahaya
    function profileFor(n) {
        const p = sys.profile(n);
        if (!p.meter) {
            sys.meter.measure(n).then(() => refreshProfiles()).catch((e) => console.error('[waktu] pengukur terang gagal:', e));
        }
        return p;
    }
    function renderCard() {
        if (cardRoom === null) return;
        const p = profileFor(cardRoom);
        const key = `${cardRoom}|${dateKey()}|${p.meter ? 1 : 0}`;
        if (key === lastCardKey) return;
        lastCardKey = key;
        $(card, '.lc-title').textContent = `Profil Cahaya Kamar ${cardRoom}`;
        $(card, '.lc-body').innerHTML = profileHtml(p, { pending: true });
    }
    function showCard(n) {
        cardRoom = n;
        lastCardKey = '';
        card.hidden = false;
        st.cards++;
        renderCard();
    }
    function hideCard() { cardRoom = null; card.hidden = true; }
    function refreshProfiles() {
        lastCardKey = '';
        renderCard();
        if (denah.active && denah.hovered) denah.refreshTip();
    }
    denah.tipExtra = (n) => `<div class="dt-light">${profileHtml(profileFor(n), { compact: true, pending: true })}</div>`;

    // ---------------------------------------------------------------- input
    hud.addEventListener('click', () => { if (menus.mode === 'play') openPanel(); });
    panel.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.tp === 'close') closePanel();
        else if (b.dataset.tp === 'pause') togglePause();
        else if (b.dataset.min) jump(+b.dataset.min);
        else if (b.dataset.speed) setSpeed(+b.dataset.speed);
        else if (b.dataset.date) setDate(b.dataset.date);
    });
    const onSlide = (el) => {
        dragging = true;
        time.set({ minutes: +el.value });
        sync(true);
    };
    for (const el of [slider, dslider]) {
        el.addEventListener('input', () => onSlide(el));
        el.addEventListener('change', () => { dragging = false; sys.settle(); sync(true); });
    }
    dbar.addEventListener('click', (e) => { const b = e.target.closest('button[data-min]'); if (b) jump(+b.dataset.min); });
    $(dbar, '[data-dn="date"]').addEventListener('change', (e) => setDate(e.target.value));
    card.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.lc === 'close') hideCard();
        else if (b.dataset.min) jump(+b.dataset.min);
    });

    window.addEventListener('keydown', (e) => {
        if (e.repeat && e.code !== 'BracketLeft' && e.code !== 'BracketRight') return;
        const m = currentModal();
        const play = menus.mode === 'play' && !menus.screen;
        if (e.code === 'KeyT') {
            if (panelOpen) { closePanel(); e.preventDefault(); } else if (play && !m) { if (openPanel()) e.preventDefault(); }
            return;
        }
        if (e.code === 'Escape' && panelOpen) { closePanel(); e.preventDefault(); return; }
        if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
            if ((play && (!m || m === 'waktu')) || m === 'denah') { step(e.code === 'BracketLeft' ? -30 : 30); e.preventDefault(); }
            return;
        }
        if (!play || m || cardRoom === null) return;
        const d = /^Digit([1-4])$/.exec(e.code);
        if (d) { jump(JUMPS[+d[1] - 1][0]); e.preventDefault(); return; }
        if (e.code === 'KeyX') hideCard();
    });

    // ---------------------------------------------------------------- per frame
    function frame() {
        sync(false);
        if (menus.tours !== lastTours) { lastTours = menus.tours; shown.clear(); }
        // kartu profil: sekali per kamar per tur, saat masuk kamar di mode tur
        const here = zones.here;
        const room = menus.mode === 'play' && here.kind === 'kamar' ? here.number : null;
        if (room === null) { if (cardRoom !== null) hideCard(); }
        else if (room !== cardRoom) {
            if (cardRoom !== null) hideCard();
            if (autoCard && !shown.has(room)) { shown.add(room); showCard(room); }
        }
        const vis = (menus.mode === 'play' && !menus.screen) || menus.mode === 'denah';
        if (hud.hidden === vis) hud.hidden = !vis;
        const m = currentModal();
        const hideC = cardRoom === null || !!menus.screen || (!!m && m !== 'waktu');
        if (card.hidden !== hideC) card.hidden = hideC;
    }

    sync(true);
    return {
        hud, panel, card, denahBar: dbar,
        frame, openPanel, closePanel, jump, step, setDate, setSpeed, togglePause, showCard, hideCard,
        get panelOpen() { return panelOpen; },
        get cardRoom() { return cardRoom; },
        get shownRooms() { return [...shown]; },
        get state() { return st; },
        setAutoCard(v) { autoCard = !!v; },
    };
}
