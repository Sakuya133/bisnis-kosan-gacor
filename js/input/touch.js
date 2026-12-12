import nipplejs from 'nipplejs';
import { CONFIG } from '../config.js';
import { getSettings } from '../core/settings.js';
import { currentModal, setTouchMode, unlockPointer } from '../ui/uiState.js';
import { analogFromJoystick, isTap, touchPresetName } from './touchMath.js';

// Step 4 (F8): kontrol layar sentuh (HP/tablet).
//
// - Aktif bila (pointer: coarse), Pengaturan → Kontrol layar sentuh: Nyala, atau ?sentuh di URL (js/input/touchMath.js).
// - Tanpa pointer lock (lockPointer jadi no-op, penghalang "klik untuk melanjutkan" tidak muncul).
// - Preset awal Rendah + override CONFIG.TOUCH.OVERRIDE (DPR maks 1, AO & berkas cahaya mati) apa pun presetnya;
//   pilihan preset di mode sentuh disimpan terpisah (touchQuality), setelan desktop tidak berubah.
// - Joystick nipplejs (mode dinamis) di zona kiri bawah → gerak analog pemain; swipe di bagian layar lain → lihat.
// - Tombol: Interaksi (= E, labelnya kata kerja sasaran: "Buka pintu"), Kamera (= V), Menu (= Esc), dan tombol
//   kontekstual: "Kamar 0N" (kartu detail, = B) di dalam kamar, "Waktu" (panel waktu, = T) di tempat lain.
// - touch-action: none; layar penuh + kunci landscape saat Mulai Tur; ajakan memutar HP bila tegak (CSS).
// - Kartu kamar ringkas pindah ke kanan atas (tidak menabrak joystick). Kartu profil cahaya tidak muncul otomatis
//   (layar HP terlalu pendek untuk dua kartu); ringkasan cahaya ada di kartu detail kamar (tombol "Kamar 0N").
export function createTouchControls({ menus, interaction, zones, roomCard = null, timeUI = null, quality, player, cinematic = null, testMode = false }) {
    const T = CONFIG.TOUCH;
    const st = { enabled: 0, disabled: 0, moves: 0, looks: 0, taps: 0, fullscreen: 0, lastAnalog: { x: 0, y: 0, mag: 0, run: false } };
    let active = false, manager = null;

    // ---------------------------------------------------------------- DOM
    const root = document.createElement('div');
    root.id = 'touch-ui';
    root.hidden = true;
    root.innerHTML = `
        <div class="tc-look" data-tc-zone="look"></div>
        <div class="tc-move" data-tc-zone="move"></div>
        <button type="button" class="tc-btn tc-menu" data-tc="menu" aria-label="Menu">☰ Menu</button>
        <div class="tc-cluster">
            <button type="button" class="tc-btn tc-context" data-tc="context">Waktu</button>
            <button type="button" class="tc-btn tc-camera" data-tc="camera">Kamera</button>
            <button type="button" class="tc-btn tc-interact" data-tc="interact">Interaksi</button>
        </div>`;
    const rotate = document.createElement('div');
    rotate.id = 'rotate-prompt';
    rotate.innerHTML = `<div class="rp-card"><div class="rp-icon">⟳</div><div class="rp-title">Putar HP ke posisi mendatar</div>
        <div class="rp-text">Tur kos paling nyaman dalam mode landscape.</div><button type="button" data-tc="rotate-ok">Lanjutkan saja</button></div>`;
    document.body.append(root, rotate);
    const moveZone = root.querySelector('.tc-move');
    const lookZone = root.querySelector('.tc-look');
    const btn = (k) => root.querySelector(`[data-tc="${k}"]`);
    rotate.querySelector('[data-tc="rotate-ok"]').addEventListener('click', () => document.body.classList.add('rotate-dismissed'));

    const api = {
        // layar penuh + kunci landscape (butuh gesture; gagal diam-diam di browser yang tidak mendukung). Diganti uji.
        requestFullscreen() {
            const el = document.documentElement;
            if (document.fullscreenElement || !el.requestFullscreen) return Promise.resolve(false);
            return el.requestFullscreen({ navigationUI: 'hide' })
                .then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape').catch(() => {}) : null))
                .then(() => true, () => false);
        },
    };

    const canControl = () => active && menus.mode === 'play' && !menus.screen && !currentModal() && !(cinematic && cinematic.active);

    // ---------------------------------------------------------------- joystick (nipplejs)
    function createJoystick() {
        if (manager) return;
        manager = nipplejs.create({
            zone: moveZone, mode: 'dynamic', multitouch: false, maxNumberOfJoysticks: 1,
            size: T.JOYSTICK.SIZE, color: T.JOYSTICK.COLOR, fadeTime: T.JOYSTICK.FADE_MS, restOpacity: T.JOYSTICK.REST_OPACITY,
        });
        manager.on('move', (evt) => {
            if (!canControl()) { player.setAnalogMove(0, 0, false); return; }
            const a = analogFromJoystick(evt.data && evt.data.vector);
            st.lastAnalog = a;
            st.moves++;
            player.setAnalogMove(a.x, a.y, a.run);
        });
        manager.on('end', () => { st.lastAnalog = { x: 0, y: 0, mag: 0, run: false }; player.setAnalogMove(0, 0, false); });
    }
    function destroyJoystick() {
        if (manager) { manager.destroy(); manager = null; }
        player.setAnalogMove(0, 0, false);
    }

    // ---------------------------------------------------------------- swipe = lihat
    const pointers = new Map();
    lookZone.addEventListener('pointerdown', (e) => {
        if (!canControl()) return;
        try { lookZone.setPointerCapture(e.pointerId); } catch (err) { /* event sintetis / tidak didukung */ }
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
        e.preventDefault();
    });
    lookZone.addEventListener('pointermove', (e) => {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (!canControl() || (dx === 0 && dy === 0)) return;
        player.applyLookDelta(dx * T.LOOK_SCALE, dy * T.LOOK_SCALE);
        st.looks++;
        e.preventDefault();
    });
    const endLook = (e) => {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        pointers.delete(e.pointerId);
        if (isTap(performance.now() - p.t0, Math.hypot(e.clientX - p.x0, e.clientY - p.y0))) st.taps++;
    };
    lookZone.addEventListener('pointerup', endLook);
    lookZone.addEventListener('pointercancel', endLook);

    // ---------------------------------------------------------------- tombol
    function press(k) {
        if (k === 'menu') { if (active && menus.mode === 'play' && !menus.screen && !currentModal()) menus.openPause(); return; }
        if (!canControl()) return;
        if (k === 'interact') { const it = interaction.current; if (it) interaction.activate(it); }
        else if (k === 'camera') {
            const next = player.getState().viewMode === 'third' ? 'first' : 'third';
            window.dispatchEvent(new CustomEvent('player-view-change', { detail: next }));
        } else if (k === 'context') {
            const here = zones.here;
            if (here.kind === 'kamar' && roomCard) roomCard.openDetail(here.number, { from: 'tour' });
            else if (timeUI) timeUI.openPanel();
        }
    }
    root.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-tc]');
        if (b) { e.preventDefault(); press(b.dataset.tc); }
    });

    // layar penuh saat memulai tur dari menu (gesture pengguna)
    menus.root.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-action]');
        if (!active || !b || !['start', 'resume', 'cinematic', 'record'].includes(b.dataset.action)) return;
        st.fullscreen++;
        api.requestFullscreen();
    }, true);

    // ---------------------------------------------------------------- per frame: label tombol, visibilitas
    let lastInteract = null, lastContext = null;
    function frame() {
        if (!active) return;
        // tersembunyi selama menu, modal (panel waktu, kartu detail, kustomisasi, SUS, …) dan tur sinematik
        const show = menus.mode === 'play' && !menus.screen && !currentModal() && !(cinematic && cinematic.active);
        if (root.hidden === show) root.hidden = !show;
        if (!show) return;
        const it = interaction.current;
        const label = it ? (interaction.hintText(it) || '').replace(/^E\s*—\s*/, '') || 'Interaksi' : 'Interaksi';
        if (label !== lastInteract) {
            lastInteract = label;
            const b = btn('interact');
            b.textContent = label;
            b.classList.toggle('ready', !!it);
        }
        const here = zones.here;
        const ctx = here.kind === 'kamar' && roomCard ? `Kamar ${here.number}` : 'Waktu';
        if (ctx !== lastContext) { lastContext = ctx; btn('context').textContent = ctx; }
    }

    // ---------------------------------------------------------------- nyala / mati
    function enable() {
        if (active) return false;
        active = true;
        st.enabled++;
        setTouchMode(true);
        unlockPointer();
        document.body.classList.add('touch');
        if (!quality.override) quality.setOverride(T.OVERRIDE, { key: 'touchQuality', name: touchPresetName(getSettings()) });
        if (timeUI && !testMode) timeUI.setAutoCard(false);
        createJoystick();
        lastInteract = lastContext = null;
        frame();
        return true;
    }
    function disable() {
        if (!active) return false;
        active = false;
        st.disabled++;
        destroyJoystick();
        pointers.clear();
        setTouchMode(false);
        document.body.classList.remove('touch', 'rotate-dismissed');
        root.hidden = true;
        if (quality.override) quality.setOverride(null, { key: 'quality', name: getSettings().quality });
        if (timeUI && !testMode) timeUI.setAutoCard(true);
        return true;
    }

    return {
        enable, disable, frame, press, api, root, rotate, moveZone, lookZone,
        get active() { return active; },
        get manager() { return manager; },
        get state() { return st; },
    };
}
