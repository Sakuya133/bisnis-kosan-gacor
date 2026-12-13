import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { getSettings, updateSettings, SETTINGS_DEFAULTS } from '../core/settings.js';
import { currentModal, openModal, closeModal, lockPointer, unlockPointer, isTouchMode } from './uiState.js';
import { CREDITS, CONTROL_HINTS, TOUCH_HINTS } from '../data/credits.js';
import { createDenah } from './denah.js';

// Menu (Fase I): menu utama di atas scene yang berputar pelan, menu jeda (Esc), Pengaturan, Kredit, Denah 3D,
// dan penghalang pointer lock "klik untuk melanjutkan" (pola three.js misc_controls_pointerlock).
//
// mode  = apa yang menggerakkan kamera: 'orbit' (latar menu utama) | 'play' (pemain + rig) | 'denah' (OrbitControls)
// screen = layar menu yang terbuka: 'menu' | 'pause' | 'settings' | 'credits' | null
// Selama layar jeda/pengaturan/kredit terbuka di mode play, simulasi (pemain, bola) berhenti.
const PAUSE_SCREENS = new Set(['pause', 'settings', 'credits']);
// Step 4 (F5): tombol "Rekam Tur" hanya bila browser bisa merekam kanvas
const canRecord = () => typeof MediaRecorder === 'function' && typeof HTMLCanvasElement !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
// Modal yang menangani Esc sendiri: kustomisasi (H), panel waktu (L7), Step 4: kartu kamar & daftar (F2), pemilik (F3),
// penilaian SUS (F4), tur sinematik (F5), mode foto asli (F6)
const SELF_ESC = new Set(['custom', 'waktu', 'kamar', 'daftar', 'pemilik', 'sus', 'tur', 'foto']);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function hintsHtml() {
    // Step 4 (F8): dua daftar; CSS menampilkan yang sesuai (body.touch → petunjuk layar sentuh)
    const list = (rows, cls, title) => `<div class="mn-hints ${cls}"><div class="mn-hints-title">${title}</div>${rows
        .map(([k, v]) => `<div class="mn-hint"><kbd>${esc(k)}</kbd><span>${esc(v)}</span></div>`).join('')}</div>`;
    return list(CONTROL_HINTS, 'mn-hints-desk', 'Kontrol') + (CONFIG.FEATURES.touch ? list(TOUCH_HINTS, 'mn-hints-touch', 'Kontrol layar sentuh') : '');
}

function creditsHtml() {
    const list = (items, fn) => `<ul>${items.map((x) => `<li>${fn(x)}</li>`).join('')}</ul>`;
    return `<div class="cr-title">${esc(CREDITS.judul)}</div>` +
        `<h3>Tim</h3>` + list(CREDITS.tim, (t) => `<b>${esc(t.nama)}</b> — ${esc(t.peran)}`) +
        `<h3>Aset 3D &amp; tekstur</h3>` + list(CREDITS.aset, (a) => `${esc(a.nama)}<small>Sumber: ${esc(a.sumber)} · Lisensi: ${esc(a.lisensi)}</small>`) +
        `<h3>Pustaka</h3>` + list(CREDITS.pustaka, (p) => `<b>${esc(p.nama)}</b> (${esc(p.lisensi)}) — ${esc(p.ket)}`) +
        `<h3>Referensi algoritma</h3>` + list(CREDITS.referensi, (r) => `${esc(r.topik)}<small>${esc(r.sumber)}</small>`) +
        `<h3>Pemakaian AI</h3>` + list(CREDITS.ai, (x) => esc(x));
}

export function createMenus(ctx) {
    const { renderer, camera, world, zones, quality, rig, customPanel, customizer, stats, hemi, player, lightingSys, time } = ctx;
    const M = CONFIG.MENU, C = CONFIG.CAMERA, H = CONFIG.FLOORS.HEIGHT;

    let mode = 'orbit';
    let screen = null;
    let parent = null;            // asal layar pengaturan/kredit/denah: 'menu' | 'pause'
    let orbitAngle = M.ORBIT.START_ANGLE;
    let pauseAt = -1e9;
    let lockPendingUntil = 0;
    let blockerDismissed = false;
    let test = !!ctx.testMode;
    let tours = 0;
    let cine = false;             // Step 4 (F5): tur sinematik berjalan (mode 'play' tanpa kendali pemain)

    // Step 4 (F2): klik kamar di denah → kartu detail (self.onRoomClick dari roomCard); tanpa kartu → langsung tur
    const denah = createDenah({ renderer, camera, world, zones, hemi, onPickRoom: (n) => (self.onRoomClick ? self.onRoomClick(n) : pickRoom(n)),
        renderFrame: ctx.renderFrame, compileTarget: ctx.compileTarget });
    denah.onBack = () => exitDenah();
    const center = denah.center;

    // ---------------------------------------------------------------- DOM
    const C_ = CONFIG.CAMERA;
    const root = document.createElement('div');
    root.id = 'menu-root';
    root.innerHTML = `
        <section class="mn-screen mn-main" data-screen="menu" hidden>
            <div class="mn-side">
                <div class="mn-brand">Bisnis Kosan Gacor</div>
                <div class="mn-tag">Virtual tour kos 2 lantai · 8 kamar</div>
                <nav class="mn-buttons">
                    <button type="button" data-action="start" class="primary">Mulai Tur</button>
                    ${CONFIG.FEATURES.cinematic ? '<button type="button" data-action="cinematic">Tur Sinematik</button>' : ''}
                    ${CONFIG.FEATURES.cinematic && canRecord() ? '<button type="button" data-action="record">Rekam Tur</button>' : ''}
                    ${CONFIG.FEATURES.splat ? '<button type="button" data-action="foto">Mode Foto Asli</button>' : ''}
                    <button type="button" data-action="denah">Denah 3D</button>
                    ${CONFIG.FEATURES.booking ? '<button type="button" data-action="rooms">Daftar Kamar</button>' : ''}
                    ${CONFIG.FEATURES.sus ? '<button type="button" data-action="sus">Beri Penilaian</button>' : ''}
                    <button type="button" data-action="settings">Pengaturan</button>
                    <button type="button" data-action="credits">Kredit</button>
                </nav>
                ${hintsHtml()}
            </div>
        </section>
        <section class="mn-screen mn-center" data-screen="pause" hidden>
            <div class="mn-card">
                <div class="mn-head">Jeda</div>
                <nav class="mn-buttons">
                    <button type="button" data-action="resume" class="primary">Lanjut</button>
                    <button type="button" data-action="custom">Kustomisasi Kamar</button>
                    <button type="button" data-action="settings">Pengaturan</button>
                    <button type="button" data-action="denah">Denah 3D</button>
                    ${CONFIG.FEATURES.booking ? '<button type="button" data-action="rooms">Daftar Kamar</button>' : ''}
                    ${CONFIG.FEATURES.sus ? '<button type="button" data-action="sus">Beri Penilaian</button>' : ''}
                    <button type="button" data-action="main">Menu Utama</button>
                </nav>
                ${hintsHtml()}
            </div>
        </section>
        <section class="mn-screen mn-center" data-screen="settings" hidden>
            <div class="mn-card mn-settings">
                <div class="mn-head">Pengaturan</div>
                <label class="mn-row"><span>Kualitas grafis</span>
                    <select data-set="quality">${quality.presets.map((p) => `<option value="${esc(p.key)}">${esc(p.label)}</option>`).join('')}</select></label>
                <div class="mn-note" data-note="quality" hidden></div>
                <label class="mn-row"><span>FOV</span>
                    <input type="range" data-set="fov" min="${C_.FOV_MIN}" max="${C_.FOV_MAX}" step="1"><output data-out="fov"></output></label>
                <label class="mn-row"><span>Sensitivitas mouse / usap</span>
                    <input type="range" data-set="sensitivity" min="${M.SENS_MIN}" max="${M.SENS_MAX}" step="${M.SENS_STEP}"><output data-out="sensitivity"></output></label>
                <label class="mn-row mn-check"><span>Head-bob (first person)</span><input type="checkbox" data-set="headBob"></label>
                <label class="mn-row mn-check"><span>Tampilkan FPS</span><input type="checkbox" data-set="showFps"></label>
                ${CONFIG.FEATURES.touch ? `<label class="mn-row" title="Otomatis: aktif di perangkat dengan layar sentuh sebagai penunjuk utama (HP/tablet)"><span>Kontrol layar sentuh</span>
                    <select data-set="touchMode"><option value="auto">Otomatis</option><option value="on">Nyala</option><option value="off">Mati</option></select></label>
                <div class="mn-note" data-note="touch" hidden>Mode sentuh: kualitas mulai dari Rendah, resolusi 1×, AO &amp; berkas cahaya mati.</div>` : ''}
                <div class="mn-sub">Pencahayaan, waktu &amp; cuaca</div>
                <label class="mn-row mn-check"><span>Berkas cahaya matahari</span><input type="checkbox" data-set="shafts"></label>
                <label class="mn-row mn-check" title="env map: pantulan & cahaya sekitar dari langit"><span>Pantulan langit</span><input type="checkbox" data-set="envMap"></label>
                <label class="mn-row mn-check" title="bayangan halus di sudut & sela perabot (N8AO)"><span>Ambient occlusion (AO)</span><input type="checkbox" data-set="ao"></label>
                <label class="mn-row"><span>Kualitas bayangan</span>
                    <select data-set="shadowMap"><option value="0">Ikut preset</option><option value="1024">1024</option><option value="2048">2048</option></select></label>
                ${CONFIG.FEATURES.weather ? `<label class="mn-row"><span>Volume suara cuaca</span>
                    <input type="range" data-set="weatherVolume" min="0" max="100" step="5"><output data-out="weatherVolume"></output></label>` : ''}
                <label class="mn-row"><span>Kecepatan waktu awal</span>
                    <select data-set="timeSpeed">${CONFIG.LIGHTING.TIME.SPEEDS.map((s) => `<option value="${s}">${s === 0 ? '0× (berhenti)' : `${s}×`}</option>`).join('')}</select></label>
                <div class="mn-note" data-note="lighting" hidden>Preset Rendah mematikan berkas cahaya, env map, AO, dan isi cahaya jendela.</div>
                ${CONFIG.FEATURES.admin ? `<div class="mn-sub">Pemilik kos</div>
                <div class="mn-row"><span>Harga, status kamar, kontak WhatsApp</span><button type="button" data-action="owner" class="mn-inline">Mode Pemilik</button></div>` : ''}
                <div class="mn-actions">
                    <button type="button" data-action="defaults">Kembalikan bawaan</button>
                    <button type="button" data-action="back" class="primary">Kembali</button>
                </div>
            </div>
        </section>
        <section class="mn-screen mn-center" data-screen="credits" hidden>
            <div class="mn-card mn-credits">
                <div class="mn-head">Kredit</div>
                <div class="mn-scroll">${creditsHtml()}</div>
                <div class="mn-actions"><button type="button" data-action="back" class="primary">Kembali</button></div>
            </div>
        </section>
        <div id="blocker" hidden>
            <div class="bk-card">
                <div class="bk-title">Klik untuk melanjutkan tur</div>
                <div class="bk-sub">WASD jalan · mouse lihat · E interaksi · V kamera · T waktu · Esc menu jeda</div>
            </div>
        </div>`;
    document.body.appendChild(root);
    const screens = [...root.querySelectorAll('.mn-screen')];
    const blocker = root.querySelector('#blocker');
    const $set = (k) => root.querySelector(`[data-set="${k}"]`);
    const $out = (k) => root.querySelector(`[data-out="${k}"]`);

    // ---------------------------------------------------------------- utilitas
    function syncBody() {
        document.body.dataset.mode = mode;
        document.body.classList.toggle('ui-menu', mode !== 'play' || !!screen);
    }

    // filmOffset menggeser gambar (bukan kamera): gedung di menu utama bergeser ke kanan, tidak tertutup panel menu
    function lens(fov, near, film = 0) {
        if (camera.fov !== fov || camera.near !== near || camera.filmOffset !== film) {
            camera.fov = fov; camera.near = near; camera.filmOffset = film; camera.updateProjectionMatrix();
        }
    }
    const playLens = () => lens(THREE.MathUtils.clamp(getSettings().fov || C.FOV, C.FOV_MIN, C.FOV_MAX), C.NEAR);

    function show(name) {
        screen = name;
        for (const s of screens) s.hidden = s.dataset.screen !== name;
        if (name) openModal(name);
        else { const m = currentModal(); if (m && m !== 'custom' && m !== 'denah') closeModal(m); }
        if (name === 'settings') syncSettings();
        if (name === 'pause') pauseAt = performance.now();
        if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
        syncBody();
    }

    function requestLock() {
        if (test) return;
        lockPendingUntil = performance.now() + M.LOCK_TIMEOUT * 1000;
        lockPointer();
    }

    function enterPlay() {
        mode = 'play';
        playLens();
        rig.snap();
        syncBody();
    }

    function playerFloor() {
        const f = player.getState().feet.y;
        return Math.max(1, Math.min(CONFIG.FLOORS.COUNT, Math.floor((f + 0.5) / H) + 1));
    }

    // ---------------------------------------------------------------- aksi
    function startTour() {
        show(null);
        enterPlay();
        player.respawn();
        tours++;
        requestLock();
    }
    function resume() {
        if (mode !== 'play') return;
        show(null);
        requestLock();
    }
    function openPause() {
        if (mode !== 'play') return;
        blockerDismissed = false;
        parent = null;
        show('pause');
    }
    function openMain() {
        if (denah.active) { denah.exit(); closeModal('denah'); }
        mode = 'orbit';
        parent = null;
        show('menu');
    }
    function openSub(name) {
        parent = screen === 'menu' || screen === 'pause' ? screen : (mode === 'play' ? 'pause' : 'menu');
        show(name);
    }
    function back() {
        show(parent || (mode === 'play' ? 'pause' : 'menu'));
    }
    function openDenah() {
        parent = mode === 'play' ? 'pause' : 'menu';
        const f = mode === 'play' ? playerFloor() : 1;
        show(null);
        mode = 'denah';
        openModal('denah');
        denah.enter(f);
        syncBody();
    }
    function exitDenah() {
        if (!denah.active) return;
        denah.exit();
        closeModal('denah');
        if (parent === 'pause') { enterPlay(); show('pause'); } else { mode = 'orbit'; show('menu'); }
    }
    // klik kamar di denah: berdiri di depan pintunya, menghadap pintu
    function pickRoom(n) {
        const pose = denah.doorPose(n);
        if (!pose) return false;
        denah.exit();
        closeModal('denah');
        show(null);
        enterPlay();
        player.setPose(pose);
        tours++;
        requestLock();
        return true;
    }
    function openCustom() {
        const rg = customizer.roomAt(player.getHead(new THREE.Vector3()));
        const n = (rg && rg.def.number) || customPanel.room || world.roomGroups[0].def.number;
        show(null);
        customPanel.open(n, 'wall', { fromMenu: true });
    }
    function onCustomClosed(info) {
        if (info && info.fromMenu && mode === 'play') openPause();
    }
    function resetDefaults() {
        const d = SETTINGS_DEFAULTS;
        updateSettings({ fov: d.fov, sensitivity: d.sensitivity, headBob: d.headBob, showFps: d.showFps,
            shafts: d.shafts, envMap: d.envMap, shadowMap: d.shadowMap, timeSpeed: d.timeSpeed, ao: d.ao, weatherVolume: d.weatherVolume });
        // F9: di mode sentuh bawaannya CONFIG.TOUCH.PRESET (tersimpan di touchQuality), bukan preset desktop
        const defQ = isTouchMode() ? CONFIG.TOUCH.PRESET : d.quality;
        if (quality.name !== defQ) quality.apply(defQ);
        syncSettings();
    }

    const ACTIONS = {
        start: startTour, resume, denah: openDenah, main: openMain, custom: openCustom, back,
        settings: () => openSub('settings'), credits: () => openSub('credits'), defaults: resetDefaults,
        rooms: () => { if (self.onRoomList) self.onRoomList(); },
        owner: () => { if (self.onOwner) self.onOwner(); },
        sus: () => { if (self.onSus) self.onSus(); },
        cinematic: () => { if (self.onCinematic) self.onCinematic({ record: false }); },
        record: () => { if (self.onCinematic) self.onCinematic({ record: true }); },
        foto: () => { if (self.onFoto) self.onFoto(); },
    };
    function act(a) { const f = ACTIONS[a]; if (f) f(); return !!f; }

    root.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-action]');
        if (b) act(b.dataset.action);
    });

    // ---------------------------------------------------------------- pengaturan
    function syncSettings() {
        const s = getSettings();
        $set('quality').value = quality.name;
        $set('fov').value = s.fov;
        $set('sensitivity').value = s.sensitivity;
        $set('headBob').checked = !!s.headBob;
        $set('showFps').checked = !!s.showFps;
        if ($set('touchMode')) { $set('touchMode').value = s.touchMode; root.querySelector('[data-note="touch"]').hidden = !isTouchMode(); }
        // Step 3 (L7): pencahayaan — preset Rendah mengunci berkas cahaya & env map (mati)
        const P = quality.preset;
        $set('shafts').checked = !!s.shafts && P.shafts !== false;
        $set('shafts').disabled = P.shafts === false;
        $set('envMap').checked = !!s.envMap && P.envMap !== false;
        $set('envMap').disabled = P.envMap === false;
        $set('ao').checked = !!s.ao && P.ao !== 'off' && CONFIG.FEATURES.ao;
        $set('ao').disabled = P.ao === 'off' || !CONFIG.FEATURES.ao;
        $set('shadowMap').value = String(s.shadowMap || 0);
        $set('shadowMap').disabled = !P.shadows;
        $set('timeSpeed').value = String(s.timeSpeed);
        root.querySelector('[data-note="lighting"]').hidden = P.shafts !== false;
        $out('fov').textContent = `${Math.round(s.fov)}°`;
        $out('sensitivity').textContent = `${(+s.sensitivity).toFixed(2).replace('.', ',')}×`;
        if ($set('weatherVolume')) { $set('weatherVolume').value = s.weatherVolume; $out('weatherVolume').textContent = `${Math.round(s.weatherVolume)} %`; }
        const ctxAA = !!(renderer.getContextAttributes() || {}).antialias;
        const note = root.querySelector('[data-note="quality"]');
        const want = !!quality.preset.antialias;
        note.hidden = ctxAA === want;
        note.textContent = want ? 'Antialias preset ini aktif setelah halaman dimuat ulang.' : 'Antialias tetap aktif sampai halaman dimuat ulang.';
    }
    root.addEventListener('input', (e) => {
        const k = e.target.dataset && e.target.dataset.set;
        if (k === 'fov' || k === 'sensitivity' || k === 'weatherVolume') { updateSettings({ [k]: +e.target.value }); syncSettings(); }
    });
    root.addEventListener('change', (e) => {
        const k = e.target.dataset && e.target.dataset.set;
        if (k === 'quality') quality.apply(e.target.value);
        else if (k === 'headBob' || k === 'showFps' || k === 'shafts' || k === 'envMap' || k === 'ao') updateSettings({ [k]: e.target.checked });
        else if (k === 'shadowMap' || k === 'timeSpeed') updateSettings({ [k]: +e.target.value });
        else if (k === 'touchMode') { updateSettings({ touchMode: e.target.value }); if (self.onTouchMode) self.onTouchMode(e.target.value); }
        else return;
        syncSettings();
    });
    const applyFpsDisplay = () => { if (stats) stats.dom.style.display = getSettings().showFps ? '' : 'none'; };
    window.addEventListener('settings-change', applyFpsDisplay);
    applyFpsDisplay();

    // ---------------------------------------------------------------- pointer lock & Esc
    document.addEventListener('pointerlockchange', () => {
        lockPendingUntil = 0;
        if (document.pointerLockElement) { blockerDismissed = false; return; }
        if (mode === 'play' && !currentModal()) openPause();     // Esc / alt-tab saat bermain
    });
    document.addEventListener('pointerlockerror', () => { lockPendingUntil = 0; });

    window.addEventListener('keydown', (e) => {
        if (e.code !== 'Escape' || e.repeat) return;
        const m = currentModal();
        if (SELF_ESC.has(m)) return;                                  // panel yang menangani Esc sendiri
        if (performance.now() - pauseAt < M.ESC_DEBOUNCE * 1000) return;   // Esc yang barusan melepas pointer lock
        if (screen === 'settings' || screen === 'credits') { back(); return; }
        if (m === 'denah') { exitDenah(); return; }
        if (screen === 'pause') { resume(); return; }
        if (screen === 'menu') return;
        if (mode !== 'play') return;
        // Biasanya browser sendiri melepas pointer lock saat Esc (keydown tidak sampai / pointerlockchange duluan).
        // Bila keydown Esc sampai selagi masih terkunci (mis. input sintetis), lepas sendiri lalu jeda.
        if (document.pointerLockElement) unlockPointer();
        openPause();
    });

    blocker.addEventListener('click', () => {
        blockerDismissed = true;            // lock gagal (cooldown Chrome / tidak didukung) → tidak terjebak di penghalang
        blocker.hidden = true;
        requestLock();
    });
    function updateBlocker() {
        const want = !test && !isTouchMode() && mode === 'play' && !currentModal() && !document.pointerLockElement
            && !blockerDismissed && performance.now() > lockPendingUntil;
        if (blocker.hidden === want) blocker.hidden = !want;
    }

    // ---------------------------------------------------------------- per frame
    function frame(dt) {
        if (mode === 'orbit') {
            const O = M.ORBIT;
            orbitAngle += dt * O.SPEED;
            lens(O.FOV, O.NEAR, window.innerWidth > 900 ? O.FILM_OFFSET : 0);
            camera.position.set(center.x + Math.sin(orbitAngle) * O.RADIUS, O.HEIGHT, center.z + Math.cos(orbitAngle) * O.RADIUS);
            camera.lookAt(center.x, O.TARGET_Y, center.z);
        } else if (mode === 'denah') {
            lens(CONFIG.DENAH.FOV, CONFIG.DENAH.NEAR);
            denah.update(dt);
        }
        updateBlocker();
    }

    // Awal: menu utama, atau langsung tur tanpa penghalang bila ?uji (alat headless).
    // Step 4 (F2): deep link ?room=03 → langsung tur di depan pintu kamar itu (penghalang "klik untuk melanjutkan").
    function start({ room = null } = {}) {
        if (room && denah.doorPose(room)) {
            if (test) { enterPlay(); show(null); player.setPose(denah.doorPose(room)); tours++; return; }
            pickRoom(room);
            return;
        }
        if (test) { enterPlay(); show(null); } else { mode = 'orbit'; show('menu'); }
    }

    // Step 4 (F5): tur sinematik memakai mode 'play' (pencahayaan interior, zona, hujan & suara dalam ruangan bekerja
    // seperti saat berjalan) tetapi tanpa simulasi pemain; kamera digerakkan js/tour/cinematic.js.
    // Rekam Tur mengikuti preset kualitas (Rendah: tourRecord false → tombol nonaktif dengan keterangan)
    function syncRecordButton() {
        const b = root.querySelector('[data-action="record"]');
        if (!b) return;
        const off = quality.preset.tourRecord === false;
        b.disabled = off;
        b.title = off ? `Rekam Tur mati di preset ${quality.preset.label}. Ganti kualitas ke Sedang/Tinggi di Pengaturan.` : 'Putar tur 75 detik sambil merekam video 1920×1080 (tur-kos.webm)';
    }
    syncRecordButton();
    quality.onChange(() => syncRecordButton());

    function beginCinematic() {
        if (denah.active) { denah.exit(); closeModal('denah'); }
        show(null);
        parent = null;
        mode = 'play';
        cine = true;
        syncBody();
    }
    function endCinematic() {
        cine = false;
        openMain();
    }

    const self = {
        start, frame, act, show, openPause, openMain, openDenah, exitDenah, pickRoom, startTour, resume, back,
        beginCinematic, endCinematic,
        onCustomClosed, syncSettings,
        setTestMode(v) { test = !!v; updateBlocker(); },
        get mode() { return mode; },
        get screen() { return screen; },
        get parent() { return parent; },
        get tours() { return tours; },
        get testMode() { return test; },
        get simulate() { return mode === 'play' && !cine && !PAUSE_SCREENS.has(screen); },
        get cinematic() { return cine; },
        get lightProbe() { return mode === 'denah' ? denah.lightFocus : camera; },
        get orbitAngle() { return orbitAngle; },
        denah, root, blocker,
        // Step 4 (F2): dipasang roomCard
        onRoomClick: null,
        onRoomList: null,
        onOwner: null,          // Step 4 (F3): ownerPanel
        onSus: null,            // Step 4 (F4): kuesioner SUS
        onCinematic: null,      // Step 4 (F5): tur sinematik / rekam tur
        onTouchMode: null,      // Step 4 (F8): Pengaturan → Kontrol layar sentuh berubah
        onFoto: null,           // Step 4 (F6): Mode Foto Asli (Gaussian splat)
    };
    return self;
}
