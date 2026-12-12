import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { TOUR_SCRIPT } from '../data/tourScript.js';
import { openModal, closeModal, currentModal, unlockPointer } from '../ui/uiState.js';
import { formatHarga, STATUS_LABEL } from '../data/roomStore.js';

// Step 4 (F5): tur sinematik 75 detik + rekam video.
//
// - Jalur kamera: CatmullRomCurve3 (centripetal) lewat posisi yang DIHITUNG dari objek dunia (spawn, koridor lantai 1,
//   pintu kamar, kamar mandi, jendela terbesar, pintu keluar, pusat denah). Arah pandang memakai kurva TERPISAH lewat
//   titik target. Waktu → indeks titik lewat interpolasi kubik monoton (Fritsch–Butland), kemiringan 0 di awal &
//   akhir: kamera mulai dan berhenti halus, tidak pernah mundur, tanpa henti-jalan di tiap titik.
// - Peristiwa (js/data/tourScript.js): pintu dibuka, jam 07:00 → 16:30 → 20:00, hujan di akhir, kartu harga, caption.
// - Selama tur: modal 'tur' (input pemain & tombol lain diblok), simulasi pemain & rig kamera berhenti (main.js),
//   model & bayangan pemain disembunyikan, HUD/Stats disembunyikan (body.tour-on). Tombol Jeda (Spasi) & Lewati (Esc).
// - Setelah tur selesai: keadaan sebelum tur dipulihkan (jam, cuaca, pintu) → menu utama → kuesioner SUS
//   (susForm.show({ reason: 'tur' })). Lewati = langsung pulih tanpa kuesioner.
// - Rekam: renderer dikunci 1920×1080 (pixel ratio 1), tiap frame digambar ke kanvas 2D komposit bersama caption, jam,
//   dan kartu harga (DOM tidak ikut tertangkap captureStream), lalu canvas.captureStream(60) + MediaRecorder
//   (VP9 → VP8 → bawaan), suara cuaca ikut bila AudioContext sudah ada. Hasil: unduhan tur-kos.webm.

// ---------------------------------------------------------------- fungsi murni (diuji js/tour/__tests__.js)

// waktu → indeks titik (pecahan). xs naik tegas. Hermite kubik monoton, kemiringan ujung 0.
export function monotoneMap(xs) {
    const n = xs.length;
    const h = [], m = new Array(n).fill(0);
    for (let k = 0; k < n - 1; k++) h.push(xs[k + 1] - xs[k]);
    for (let k = 1; k < n - 1; k++) {
        const d0 = 1 / h[k - 1], d1 = 1 / h[k];
        const w1 = 2 * h[k] + h[k - 1], w2 = h[k] + 2 * h[k - 1];
        m[k] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
    return (t) => {
        if (t <= xs[0]) return 0;
        if (t >= xs[n - 1]) return n - 1;
        let k = 0;
        while (k < n - 2 && t >= xs[k + 1]) k++;
        const s = (t - xs[k]) / h[k], s2 = s * s, s3 = s2 * s;
        return (2 * s3 - 3 * s2 + 1) * k + (s3 - 2 * s2 + s) * h[k] * m[k] + (-2 * s3 + 3 * s2) * (k + 1) + (s3 - s2) * h[k] * m[k + 1];
    };
}

const smooth = (x) => x * x * (3 - 2 * x);

// [detik, nilai] → nilai pada t (smoothstep antar-titik, tetap di luar rentang)
export function keyValueAt(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 0; i < keys.length - 1; i++) {
        const [a, va] = keys[i], [b, vb] = keys[i + 1];
        if (t < b) return va + (vb - va) * smooth((t - a) / (b - a));
    }
    return keys[keys.length - 1][1];
}

// [detik, nilai] diskret → nilai terakhir yang waktunya ≤ t
export function stepValueAt(keys, t) {
    let v = keys[0][1];
    for (const [a, x] of keys) if (t >= a) v = x;
    return v;
}

// pintu jenis kind pada detik t: event terakhir yang sudah lewat (awal: tertutup)
export function doorStateAt(events, kind, t) {
    let open = false;
    for (const ev of events) if (ev.kind === kind && t >= ev.at) open = ev.open !== false;
    return open;
}

export function captionAt(captions, t) {
    for (const c of captions) if (t >= c.from && t < c.to) return c;
    return null;
}

// {token} → nilai. null bila ada token yang kosong/tidak dikenal (caption itu dilewati, bukan ditampilkan bolong).
export function fillTokens(text, tokens) {
    let bad = false;
    const out = text.replace(/\{(\w+)\}/g, (_, k) => {
        const v = tokens[k];
        if (v === undefined || v === null || v === '') { bad = true; return ''; }
        return String(v);
    });
    return bad ? null : out;
}

export function pickMime(list, isSupported) {
    for (const m of list) { try { if (isSupported(m)) return m; } catch (e) { /* lanjut */ } }
    return null;
}

export function fmtSec(s) {
    const v = Math.max(0, Math.floor(s));
    return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

export function recordSupported(win = globalThis) {
    return typeof win.MediaRecorder === 'function' && !!(win.HTMLCanvasElement && win.HTMLCanvasElement.prototype.captureStream);
}

// ---------------------------------------------------------------- jalur dari objek dunia

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// kotak pintu saat TERTUTUP (rotasi daun sementara dikembalikan), pusat, sumbu tipis (normal dinding)
function doorFrame(d) {
    const rot = d.node.rotation.y;
    d.node.rotation.y = d.closedRotY;
    d.node.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(d.node);
    d.node.rotation.y = rot;
    d.node.updateMatrixWorld(true);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const axis = size.x < size.z ? V(1, 0, 0) : V(0, 0, 1);
    return { c, axis, box };
}
// arah satuan sepanjang axis yang menunjuk dari a ke b
const toward = (axis, a, b) => axis.clone().multiplyScalar(Math.sign(b.clone().sub(a).dot(axis)) || 1);

export function shotPoses({ world, zones, sys, denah, room: R }) {
    const T = CONFIG.TOUR;
    const room = zones.rooms.find((x) => x.rg.def.number === R);
    if (!room) throw new Error(`tur: kamar ${R} tidak ada`);
    const floorY = room.box.min.y + 0.3;
    const E = floorY + T.EYE;
    const rc = room.box.getCenter(new THREE.Vector3()).setY(floorY);
    const door = (kind) => world.doors.find((d) => d.roomNumber === R && d.kind === kind);
    const dRoom = door('room'), dBath = door('bath'), dExit = door('exit');
    if (!dRoom) throw new Error(`tur: pintu kamar ${R} tidak ada`);
    const corr = (zones.corridors.find((c) => c.floor === room.floor) || zones.corridors[0]).box;
    const corrX = (corr.min.x + corr.max.x) / 2;
    const spawn = world.spawn.clone();
    const farZ = spawn.z > (corr.min.z + corr.max.z) / 2 ? corr.min.z : corr.max.z;
    const along = Math.sign(farZ - spawn.z) || -1;
    const inward = toward(V(1, 0, 0), V(corrX, 0, 0), rc);      // dari koridor ke deretan kamar

    const P = new Map();
    const put = (id, pos, look) => P.set(id, { pos: pos.clone(), look: look.clone() });
    const at = (v, y) => V(v.x, y, v.z);

    // halaman → masuk koridor → menyusuri koridor
    // pembuka: dari depan lahan, agak ke sisi kamar (pohon halaman tidak menutupi), memandang mulut koridor
    put('halaman', at(spawn, floorY + 4.2).addScaledVector(inward, 3.5).add(V(0, 0, -along * 8.5)), at(spawn, floorY + 2.2).add(V(0, 0, along * 3)));
    put('masuk', V(corrX, E, spawn.z - along * 0.6), V(corrX - 0.1, E - 0.1, farZ));
    // pintu kamar: in = ke dalam kamar, side = arah ke pusat kamar sepanjang dinding pintu
    const fr = doorFrame(dRoom);
    const din = toward(fr.axis, fr.c, rc);
    const sideAxis = V(din.z !== 0 ? 1 : 0, 0, din.x !== 0 ? 1 : 0);
    const side = toward(sideAxis, fr.c, rc);
    const dc = at(fr.c, 0);
    const p = (base, a, b, y) => base.clone().addScaledVector(din, a).addScaledVector(side, b).setY(y);
    put('koridor', V(corrX + 0.15, E, dc.z - along * 0.8), V(corrX - 0.2, E - 0.1, farZ + along * 4));
    put('pintu', p(dc, -0.95, 0, E), p(dc, 3, 0, E - 0.15));
    put('pintu_tahan', p(dc, -0.75, 0, E), p(dc, 3, -0.1, E - 0.2));
    put('ambang', p(dc, 0.7, 0, E), p(dc, 4, 1.5, floorY + 1.1));
    put('kamar', p(dc, 1.5, 0.3, E + 0.1), p(dc, 5, 3.5, floorY + 0.7));
    put('kamar_geser', p(dc, 1.9, 0.9, E + 0.1), p(dc, 4.5, 4.5, floorY + 0.7));
    // kamar mandi: dari ambang pintu KM, memandang ke dalam
    if (dBath) {
        const fb = doorFrame(dBath);
        // KM lebih kecil dari kamar: pusat kamar+KM ada di sisi kamar, jadi KM di sisi seberang pintu KM
        const out = toward(fb.axis, fb.c, rc);                  // dari KM ke kamar
        let bathC = null;
        room.rg.group.traverse((o) => { if (!bathC && o.isMesh && o.name === 'bath_floor') bathC = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); });
        if (!bathC) bathC = fb.c.clone().addScaledVector(out, -1);
        put('km', at(fb.c, E).addScaledVector(out, 0.9), at(bathC, floorY + 0.9));
        put('km_dekat', at(fb.c, E).addScaledVector(out, 0.45), at(bathC, floorY + 0.8).addScaledVector(out, -0.3));
    } else {
        put('km', p(dc, 3, 1, E), p(dc, 5, 2, floorY + 0.9));
        put('km_dekat', p(dc, 3.2, 1.2, E), p(dc, 5, 2.2, floorY + 0.8));
    }
    // jendela terbesar kamar ini (normal = ke luar)
    const wins = (sys.interior.choices.get(R) || []).slice().sort((a, b) => b.geom.width * b.geom.height - a.geom.width * a.geom.height);
    const w = wins[0];
    const wp = w ? at(w.geom.pos, E) : p(dc, 4, -1, E);
    const wn = w ? w.op.normal.clone().setY(0).normalize() : side.clone().negate();
    // jendela & lantai di depannya (tempat sinar jatuh) dari dalam kamar; kamera maju pelan selama jam dipercepat
    const wperp = V(-wn.z, 0, wn.x);
    put('jendela', wp.clone().addScaledVector(wn, -3.0).addScaledVector(wperp, 0.4).setY(floorY + 1.6), wp.clone().addScaledVector(wperp, 0.2).setY(floorY + 1.2));
    put('jendela_dekat', wp.clone().addScaledVector(wn, -2.4).addScaledVector(wperp, -0.3).setY(floorY + 1.55), wp.clone().setY(floorY + 1.1));
    // keluar lewat pintu keluar kamar (bila ada), lalu menoleh ke gedung di malam hari dan naik ke pandangan denah
    let ec, eout;
    if (dExit) { const fe = doorFrame(dExit); ec = at(fe.c, 0); eout = toward(fe.axis, rc, fe.c); } else { ec = dc.clone(); eout = din.clone().negate(); }
    // 0,55 m di dalam pintu keluar: di zona bebas DOOR_CLEARANCE planner tata letak (perabot tidak boleh di sana)
    put('pintu_keluar', at(ec, E).addScaledVector(eout, -0.55), at(ec, E).addScaledVector(eout, 4));
    // di luar: menoleh ke halaman (sisi koridor), lalu mundur memandang gedung, lalu naik ke pandangan denah
    put('luar', at(ec, E + 0.2).addScaledVector(eout, 2.4), at(ec, E).addScaledVector(eout, 2.6).addScaledVector(inward, -6));
    put('luar_balik', at(ec, floorY + 2.6).addScaledVector(eout, 6.5).addScaledVector(inward, -1.5), at(ec, floorY + 2.4).addScaledVector(eout, -3));
    const dn = denah ? denah.center.clone() : rc.clone();
    put('naik', at(ec, floorY + 11).addScaledVector(eout, 12), at(dn, floorY + 1));
    put('denah', at(dn, floorY + 24).addScaledVector(eout, 15).addScaledVector(inward, -5), at(dn, floorY).addScaledVector(eout, 2.5));
    // titik di tengah kamar yang boleh digeser menjauhi perabot (tata letak bisa diacak: tombol R / Mode Kustomisasi)
    const flexible = ['kamar', 'kamar_geser', 'km', 'jendela', 'jendela_dekat'];
    const hinge = new THREE.Vector3();
    dRoom.node.getWorldPosition(hinge);
    return { poses: P, floorY, room, flexible, hinge, doorWidth: Math.max(fr.box.max.x - fr.box.min.x, fr.box.max.z - fr.box.min.z),
        doors: { room: dRoom, bath: dBath, exit: dExit } };
}

// Hindari perabot: (1) titik fleksibel yang menabrak dipindah ke tempat bebas terdekat (cincin 0,25–1,5 m),
// (2) kurva disampel; sampel yang menabrak mendorong dua titik fleksibel di sekitarnya searah normal tabrakan
// (octree.sphereIntersect), diulang sampai bersih. Titik tetap (pintu, ambang) tidak pernah digeser; titik baru harus
// di dalam kamar, tidak menembus dinding, dan di luar ayunan pintu kamar (pintu ditutup lagi saat kamera di dalam).
export function avoidObstacles(ids, pts, plan, { furniture, solid, map, duration, radius = 0.2, rounds = 12 }) {
    const n = pts.length;
    const flex = new Set(ids.map((id, i) => (plan.flexible.includes(id) ? i : -1)).filter((i) => i >= 0));
    const box = plan.room.box;
    const sph = new THREE.Sphere(new THREE.Vector3(), radius);
    const hit = (p, trees, r = radius) => { sph.center.copy(p); sph.radius = r; for (const o of trees) { const x = o && o.sphereIntersect(sph); if (x) return x; } return null; };
    const swing = plan.doorWidth + 0.35;
    const ok = (q) => q.x > box.min.x + 0.35 && q.x < box.max.x - 0.35 && q.z > box.min.z + 0.35 && q.z < box.max.z - 0.35
        && Math.hypot(q.x - plan.hinge.x, q.z - plan.hinge.z) > swing && !hit(q, [furniture(), solid()], radius + 0.1);
    let moved = 0;
    for (const i of flex) {
        const p = pts[i].pos;
        if (!hit(p, [furniture()], radius + 0.1)) continue;
        let best = null;
        for (let r = 0.25; r <= 1.5 + 1e-6 && !best; r += 0.25) {
            for (let k = 0; k < 16; k++) {
                const q = p.clone().add(new THREE.Vector3(Math.cos(k * Math.PI / 8) * r, 0, Math.sin(k * Math.PI / 8) * r));
                if (ok(q)) { best = q; break; }
            }
        }
        if (best) { p.copy(best); moved++; }
    }
    let left = [];
    for (let round = 0; round <= rounds; round++) {
        const curve = new THREE.CatmullRomCurve3(pts.map((x) => x.pos), false, 'centripetal');
        const push = new Map();
        left = [];
        for (let t = 0; t <= duration + 1e-6; t += 0.05) {
            const k = map(t);
            const r = hit(curve.getPoint(k / (n - 1)), [furniture()]);
            if (!r) continue;
            left.push(+t.toFixed(2));
            const d = new THREE.Vector3(r.normal.x, 0, r.normal.z);
            if (d.lengthSq() < 1e-6) continue;
            d.normalize().multiplyScalar(r.depth + 0.12);
            for (const j of [Math.floor(k), Math.ceil(k)]) {
                if (!flex.has(j)) continue;
                const cur = push.get(j);
                if (!cur || d.lengthSq() > cur.lengthSq()) push.set(j, d);
            }
        }
        if (!left.length || round === rounds) break;
        let any = false;
        for (const [j, d] of push) {
            const q = pts[j].pos.clone().add(d);
            if (ok(q)) { pts[j].pos.copy(q); moved++; any = true; }
        }
        if (!any) break;
    }
    return { moved, left };
}

// ---------------------------------------------------------------- tur

export function createCinematic({ renderer, scene, camera, time, sys, world, zones, menus, weather = null, interaction, roomStore = null,
    susForm = null, quality, setModelHidden = null, denah = null, collision = null, testMode = false }) {
    const T = CONFIG.TOUR, REC = T.REC;
    const S = TOUR_SCRIPT;
    const D = S.DURATION;
    const st = { runs: 0, finished: 0, skipped: 0, lastVideo: null, lastError: null, avoid: null };
    const listeners = new Set();
    let active = false, paused = false, t = 0, recording = false;
    let saved = null, posCurve = null, lookCurve = null, map = null, layout = null, tokens = {};
    let rec = null;
    const api = {
        // unduhan lewat <a download> (diganti uji agar tidak benar-benar mengunduh)
        save(blob, name) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = name;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        },
    };

    // ---------------------------------------------------------------- DOM
    const ui = document.createElement('div');
    ui.id = 'tour-ui';
    ui.hidden = true;
    ui.innerHTML = `
        <div class="tr-top"><span class="tr-rec" hidden>● Merekam</span><span class="tr-clock"></span></div>
        <div class="tr-card" hidden></div>
        <div class="tr-cap" hidden></div>
        <div class="tr-bar">
            <div class="tr-prog"><div class="tr-fill"></div></div>
            <span class="tr-time"></span>
            <button type="button" data-tr="pause">Jeda <kbd>Spasi</kbd></button>
            <button type="button" data-tr="skip">Lewati <kbd>Esc</kbd></button>
        </div>`;
    const toast = document.createElement('div');
    toast.id = 'tour-toast';
    toast.hidden = true;
    document.body.append(ui, toast);
    const $ = (sel) => ui.querySelector(sel);
    ui.addEventListener('click', (e) => {
        const b = e.target.closest('[data-tr]');
        if (!b) return;
        if (b.dataset.tr === 'pause') togglePause();
        else if (b.dataset.tr === 'skip') skip();
    });
    window.addEventListener('keydown', (e) => {
        if (!active || currentModal() !== 'tur') return;
        if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); skip(); }
        else if (e.code === 'Space' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); togglePause(); }
    }, true);
    let toastTimer = 0;
    function showToast(text, ms = 6000) {
        toast.textContent = text;
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { toast.hidden = true; }, ms);
    }

    // ---------------------------------------------------------------- data teks
    const typeLabel = (x) => ({ SinglePlus: 'Single Plus' }[x] || x || '');
    const isBath = (f) => /toilet|shower|kloset|wastafel|bak mandi/i.test(f);
    function buildTokens() {
        const r = roomStore ? roomStore.get(S.ROOM) : null;
        const fac = r && Array.isArray(r.facilities) ? r.facilities : [];
        let sinar = '';
        try { const pr = sys.profile(S.ROOM); sinar = pr && pr.copy ? pr.copy.headline : ''; } catch (e) { sinar = ''; }
        return {
            lantai: CONFIG.FLOORS.COUNT,
            jumlah_kamar: world.roomGroups.length,
            kamar: S.ROOM,
            tipe: r ? typeLabel(r.type) : typeLabel((world.roomGroups.find((g) => g.def.number === S.ROOM) || { def: {} }).def.type),
            fasilitas: fac.filter((f) => !isBath(f) && !/^KM\b/i.test(f)).join(', '),
            fasilitas_km: fac.filter(isBath).join(', '),
            harga: r ? `${formatHarga(r.price_month)} / bulan` : '',
            status: r ? (STATUS_LABEL[r.status] || r.status) : '',
            sinar,
        };
    }
    function cardInfo() {
        const r = roomStore ? roomStore.get(S.ROOM) : null;
        if (!r) return null;
        return { title: `Kamar ${r.number} · ${typeLabel(r.type)}`, price: `${formatHarga(r.price_month)} / bulan`, status: STATUS_LABEL[r.status] || r.status,
            color: CONFIG.BOOKING.STATUS_COLORS[r.status] || '#888' };
    }

    // ---------------------------------------------------------------- penerapan keadaan pada detik t
    const _look = new THREE.Vector3();
    let capText = null, cardOn = false;
    function apply(tt, prev) {
        const n = S.SHOTS.length;
        const u = map(tt) / (n - 1);
        camera.position.copy(posCurve.getPoint(u));
        lookCurve.getPoint(u, _look);
        camera.lookAt(_look);
        camera.updateMatrixWorld();
        // jam dunia
        const minutes = keyValueAt(S.TIME, tt);
        if (minutes !== time.minutes) time.set({ minutes, silent: true });     // eksak: ekor smoothstep < 1e-3 menit tetap diterapkan
        // cuaca & pintu: saat detiknya terlewati (prev = null → loncat: set seketika)
        if (weather) {
            const want = stepValueAt(S.WEATHER, tt);
            if (prev === null) { if (weather.target !== want || weather.progress < 1) weather.set(want, { instant: true }); }
            else for (const [at, w] of S.WEATHER) if (prev < at && tt >= at) weather.set(w);
        }
        for (const kind of Object.keys(layout.doors)) {
            const d = layout.doors[kind];
            if (!d) continue;
            const want = doorStateAt(S.DOORS, kind, tt);
            if (prev === null) { if ((d.target === 1) !== want || d.moving || d.t !== d.target) interaction.setDoorOpen(d, want); }
            else if (want !== doorStateAt(S.DOORS, kind, prev) && (d.target === 1) !== want) interaction.toggleDoor(d);
        }
        // caption & kartu
        const c = captionAt(S.CAPTIONS, tt);
        const text = c ? fillTokens(c.text, tokens) : null;
        if (text !== capText) {
            capText = text;
            const el = $('.tr-cap');
            el.textContent = text || '';
            el.hidden = !text;
        }
        const wantCard = tt >= S.CARD.from && tt < S.CARD.to && !!cardInfo();
        if (wantCard !== cardOn) {
            cardOn = wantCard;
            const el = $('.tr-card');
            if (cardOn) {
                const ci = cardInfo();
                el.innerHTML = `<div class="trc-title">${escHtml(ci.title)}</div><div class="trc-price">${escHtml(ci.price)}</div>
                    <div class="trc-status" style="--st:${ci.color}">${escHtml(ci.status)}</div>`;
            }
            el.hidden = !cardOn;
        }
        $('.tr-clock').textContent = `${clockOf(time.minutes)} WIB`;
        $('.tr-fill').style.width = `${(100 * tt / D).toFixed(2)}%`;
        $('.tr-time').textContent = `${fmtSec(tt)} / ${fmtSec(D)}`;
    }
    const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const clockOf = (m) => { const v = Math.floor(m + 1e-6); return `${String(Math.floor(v / 60) % 24).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };

    // ---------------------------------------------------------------- rekam
    // Video = kanvas WebGL itu sendiri (canvas.captureStream). Caption, jam & kartu harga digambar ke kanvas 2D HANYA
    // saat teksnya berubah, diunggah sebagai tekstur, lalu digambar sebagai quad layar setelah postfx (2 draw call).
    // Versi pertama menyalin tiap frame WebGL ke kanvas 2D komposit (drawImage): 31,7 fps vs 45,9 fps tanpa salinan.
    let ov = null;
    function overlay() {
        if (ov) return ov;
        const W = REC.W, H = REC.H;
        const scene2 = new THREE.Scene();
        const cam = new THREE.OrthographicCamera(0, W, H, 0, -1, 1);
        const layer = (w, h, x, y) => {
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const tex = new THREE.CanvasTexture(canvas);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.minFilter = THREE.LinearFilter;
            tex.generateMipmaps = false;
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
                new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
            mesh.position.set(x + w / 2, H - y - h / 2, 0);       // x, y = pojok kiri atas dalam piksel video
            mesh.frustumCulled = false;
            scene2.add(mesh);
            return { canvas, g: canvas.getContext('2d'), tex, mesh, key: null };
        };
        ov = { scene: scene2, cam, main: layer(W, H, 0, 0), clock: layer(360, 90, W - 360, 0), draws: 0, uploads: 0 };
        return ov;
    }
    function setupRecording() {
        const W = REC.W, H = REC.H;
        const r = { saved: { css: renderer.domElement.style.cssText, aspect: camera.aspect }, chunks: [], mime: null, t0: performance.now(), audioDest: null };
        rec = r;
        quality.lockPixelRatio(1);
        renderer.setSize(W, H, false);
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
        letterbox();
        r.overlay = REC.OVERLAY !== false;
        if (r.overlay) {
            const o = overlay();
            o.main.key = o.clock.key = null;
            renderer.compile(o.scene, o.cam);
            ui.classList.add('rec-overlay');      // caption/jam/kartu DOM disembunyikan: yang tampil = yang terekam
        }
        const stream = renderer.domElement.captureStream(REC.FPS);
        const au = weather && weather.audio;
        // hanya bila AudioContext berjalan: track audio dari konteks yang 'suspended' tidak menghasilkan sampel dan
        // muxer WebM menunggu audio → video 0 byte
        if (au && au.ctx && au.ctx.state === 'running' && au.nodes && au.nodes.master) {
            try {
                r.audioDest = au.ctx.createMediaStreamDestination();
                au.nodes.master.connect(r.audioDest);
                for (const tr of r.audioDest.stream.getAudioTracks()) stream.addTrack(tr);
            } catch (e) { r.audioDest = null; }
        }
        const hasAudio = stream.getAudioTracks().length > 0;
        r.mime = pickMime(hasAudio ? REC.MIME_AUDIO : REC.MIME, (m) => MediaRecorder.isTypeSupported(m)) || '';
        r.stream = stream;
        r.mr = new MediaRecorder(stream, r.mime ? { mimeType: r.mime, videoBitsPerSecond: REC.BITRATE } : { videoBitsPerSecond: REC.BITRATE });
        // closure ke r (bukan rec): potongan terakhir datang SETELAH stop, saat rec sudah null
        r.mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
        r.done = new Promise((res) => { r.mr.onstop = res; });
        r.mr.start(1000);
        recording = true;
        $('.tr-rec').hidden = false;
        $('[data-tr="skip"]').innerHTML = 'Batal <kbd>Esc</kbd>';
    }
    function letterbox() {
        const s = Math.min(window.innerWidth / REC.W, window.innerHeight / REC.H);
        const w = Math.round(REC.W * s), h = Math.round(REC.H * s);
        const el = renderer.domElement;
        el.style.width = `${w}px`; el.style.height = `${h}px`;
        el.style.position = 'fixed';
        el.style.left = `${Math.round((window.innerWidth - w) / 2)}px`;
        el.style.top = `${Math.round((window.innerHeight - h) / 2)}px`;
    }
    window.addEventListener('resize', () => { if (recording) letterbox(); });
    const fontOf = () => getComputedStyle(document.body).fontFamily || 'sans-serif';
    function drawMain(g, W, H) {
        const k = H / 1080, font = fontOf();
        g.clearRect(0, 0, W, H);
        if (cardOn) {
            const ci = cardInfo();
            const x = 40 * k, y = H - 300 * k, w = 520 * k, h = 150 * k;
            g.fillStyle = 'rgba(16,18,22,0.9)';
            roundRect(g, x, y, w, h, 12 * k); g.fill();
            g.fillStyle = ci.color; g.fillRect(x, y, w, 5 * k);
            g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#fff';
            g.font = `700 ${Math.round(32 * k)}px ${font}`; g.fillText(ci.title, x + 22 * k, y + 22 * k);
            g.font = `800 ${Math.round(36 * k)}px ${font}`; g.fillText(ci.price, x + 22 * k, y + 66 * k);
            g.font = `600 ${Math.round(24 * k)}px ${font}`; g.fillStyle = ci.color; g.fillText(ci.status, x + 22 * k, y + 112 * k);
        }
        if (capText) {
            const px = Math.round(REC.CAPTION_PX * k);
            g.font = `600 ${px}px ${font}`;
            const lines = wrap(g, capText, W * 0.78).slice(0, 3);
            const lh = px * 1.3, pad = 18 * k;
            const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 2;
            const bh = lines.length * lh + pad * 2 - (lh - px);
            const bx = (W - bw) / 2, by = H - 70 * k - bh;
            g.fillStyle = 'rgba(0,0,0,0.6)';
            roundRect(g, bx, by, bw, bh, 10 * k); g.fill();
            g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'top';
            lines.forEach((l, i) => g.fillText(l, W / 2, by + pad + i * lh));
        }
    }
    function drawClock(g, w, h, text) {
        g.clearRect(0, 0, w, h);
        g.font = `700 30px ${fontOf()}`;
        g.textAlign = 'right'; g.textBaseline = 'top';
        boxText(g, text, w - 36, 30, 14, 'right');
    }
    // dipanggil main.js tepat setelah postfx.render: overlay digambar di atas frame akhir (sebelum ditangkap stream)
    function afterRender() {
        if (!recording || !rec || !rec.overlay || !ov) return;
        const keyMain = `${capText}|${cardOn}`;
        if (ov.main.key !== keyMain) { drawMain(ov.main.g, REC.W, REC.H); ov.main.tex.needsUpdate = true; ov.main.key = keyMain; ov.uploads++; }
        const clock = $('.tr-clock').textContent;
        if (ov.clock.key !== clock) { drawClock(ov.clock.g, ov.clock.canvas.width, ov.clock.canvas.height, clock); ov.clock.tex.needsUpdate = true; ov.clock.key = clock; ov.uploads++; }
        const ac = renderer.autoClear;
        renderer.autoClear = false;
        renderer.setRenderTarget(null);
        renderer.render(ov.scene, ov.cam);
        renderer.autoClear = ac;
        ov.draws++;
    }
    function boxText(g, text, x, y, pad, align) {
        const w = g.measureText(text).width, h = parseInt(g.font.match(/(\d+)px/)[1], 10);
        g.fillStyle = 'rgba(0,0,0,0.55)';
        roundRect(g, align === 'right' ? x - w - pad : x - pad, y - pad * 0.6, w + pad * 2, h + pad * 1.2, pad * 0.7); g.fill();
        g.fillStyle = '#fff';
        g.fillText(text, x, y);
    }
    function roundRect(g, x, y, w, h, r) {
        g.beginPath();
        g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
    }
    function wrap(g, text, maxW) {
        const words = text.split(' '), lines = [];
        let line = '';
        for (const wd of words) {
            const tryLine = line ? `${line} ${wd}` : wd;
            if (g.measureText(tryLine).width > maxW && line) { lines.push(line); line = wd; } else line = tryLine;
        }
        if (line) lines.push(line);
        return lines;
    }
    async function stopRecording(discard) {
        if (!rec) return null;
        const r = rec;
        rec = null;
        recording = false;
        ui.classList.remove('rec-overlay');
        $('.tr-rec').hidden = true;
        $('[data-tr="skip"]').innerHTML = 'Lewati <kbd>Esc</kbd>';
        if (r.mr.state !== 'inactive') r.mr.stop();
        // ukuran layar kembali
        quality.lockPixelRatio(null);
        renderer.domElement.style.cssText = r.saved.css;
        renderer.setSize(window.innerWidth, window.innerHeight);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        await r.done;
        for (const tr of r.stream.getTracks()) tr.stop();
        if (r.audioDest) { try { weather.audio.nodes.master.disconnect(r.audioDest); } catch (e) { /* sudah lepas */ } }
        if (discard) { st.lastVideo = { discarded: true }; return null; }
        const type = (r.mime || 'video/webm').split(';')[0];
        const blob = new Blob(r.chunks, { type });
        st.lastVideo = { bytes: blob.size, type, mime: r.mime, audio: !!r.audioDest, overlay: r.overlay, seconds: +((performance.now() - r.t0) / 1000).toFixed(1), file: REC.FILE };
        api.save(blob, REC.FILE);
        showToast(`Video tersimpan: ${REC.FILE} (${(blob.size / 1048576).toFixed(1)} MB, ${r.mime || 'webm'}). Lihat README untuk konversi ke MP4.`);
        return st.lastVideo;
    }

    // ---------------------------------------------------------------- mulai / jeda / akhir
    function start({ record = false } = {}) {
        if (active) return false;
        if (record && !recordSupported()) { showToast('Browser ini tidak mendukung perekaman video (MediaRecorder / captureStream).'); return false; }
        if (record && quality.preset.tourRecord === false) {
            showToast(`Rekam Tur mati di preset ${quality.preset.label}. Ganti kualitas ke Sedang/Tinggi di Pengaturan.`);
            return false;
        }
        st.runs++;
        saved = {
            minutes: time.minutes, date: { ...time.date }, speed: time.speed, paused: time.paused,
            weather: weather ? { target: weather.target, mode: weather.mode } : null,
            fov: camera.fov, near: camera.near, modal: currentModal(), mode: menus.mode, doors: [],
        };
        menus.beginCinematic();
        openModal('tur');
        if (document.pointerLockElement) unlockPointer();
        document.body.classList.add('tour-on');
        const model = scene.getObjectByName('pemain'), blob = scene.getObjectByName('player_blob_shadow');
        saved.model = model ? model.visible : null;
        saved.blob = blob ? blob.visible : null;
        if (setModelHidden) setModelHidden(true);
        if (blob) blob.visible = false;
        // pintu kamar tur: simpan, tutup, lalu hitung jalur dari kusen tertutup
        layout = shotPoses({ world, zones, sys, denah, room: S.ROOM });
        for (const d of Object.values(layout.doors)) if (d) { saved.doors.push([d, d.target]); interaction.setDoorOpen(d, false); }
        const pts = S.SHOTS.map((s) => layout.poses.get(s.id));
        map = monotoneMap(S.SHOTS.map((s) => s.t));
        if (collision) {
            const oc = () => collision.octrees();
            st.avoid = avoidObstacles(S.SHOTS.map((s) => s.id), pts, layout, { furniture: () => oc()[1], solid: () => oc()[0], map, duration: D });
            if (st.avoid.left.length) console.warn(`[tur] jalur masih menyentuh perabot di ${st.avoid.left.slice(0, 6).join(', ')} s`);
        }
        posCurve = new THREE.CatmullRomCurve3(pts.map((x) => x.pos), false, 'centripetal');
        lookCurve = new THREE.CatmullRomCurve3(pts.map((x) => x.look), false, 'centripetal');
        tokens = buildTokens();
        time.set({ minutes: S.TIME[0][1], paused: true, silent: true });
        camera.fov = T.FOV;
        camera.updateProjectionMatrix();
        active = true; paused = false; t = 0; capText = null; cardOn = false;
        $('.tr-cap').hidden = true; $('.tr-card').hidden = true;
        $('[data-tr="pause"]').innerHTML = 'Jeda <kbd>Spasi</kbd>';
        ui.hidden = false;
        apply(0, null);
        sys.settle();
        if (record) {
            try { setupRecording(); } catch (e) { st.lastError = String(e && e.message || e); console.error('[tur] rekam gagal:', e); showToast(`Perekaman gagal: ${st.lastError}`); }
        }
        emit('start');
        return true;
    }
    function togglePause() {
        if (!active) return;
        paused = !paused;
        if (rec && rec.mr.state !== 'inactive') { if (paused) rec.mr.pause(); else rec.mr.resume(); }
        $('[data-tr="pause"]').innerHTML = paused ? 'Lanjut <kbd>Spasi</kbd>' : 'Jeda <kbd>Spasi</kbd>';
        ui.classList.toggle('paused', paused);
    }
    function update(dt) {
        if (!active || paused) return;
        const prev = t;
        t = Math.min(D, t + dt);
        apply(t, prev);
        if (t >= D) finish({ skipped: false });
    }
    // uji & screenshot: lompat ke detik tt (keadaan diterapkan seketika)
    function seek(tt) {
        if (!active) return;
        t = Math.max(0, Math.min(D, tt));
        apply(t, null);
    }
    function skip() { return active ? finish({ skipped: true }) : null; }
    function finish({ skipped }) {
        if (!active) return null;
        active = false; paused = false;
        ui.hidden = true;
        ui.classList.remove('paused');
        const wasRecording = !!rec;
        const done = rec ? stopRecording(skipped) : Promise.resolve(null);
        // pulihkan dunia
        for (const [d, target] of saved.doors) interaction.setDoorOpen(d, target === 1);
        time.set({ minutes: saved.minutes, date: saved.date, speed: saved.speed, paused: saved.paused });
        if (weather && saved.weather) {
            if (saved.weather.mode === 'acak') weather.setMode('acak');
            else weather.set(saved.weather.target, { instant: true });
        }
        camera.fov = saved.fov; camera.near = saved.near; camera.updateProjectionMatrix();
        if (setModelHidden && saved.model !== null) setModelHidden(!saved.model);
        const blob = scene.getObjectByName('player_blob_shadow');
        if (blob && saved.blob !== null) blob.visible = saved.blob;
        document.body.classList.remove('tour-on');
        closeModal('tur');
        menus.endCinematic();
        sys.settle();
        if (skipped) st.skipped++; else st.finished++;
        if (!skipped && !wasRecording && susForm && CONFIG.FEATURES.sus) susForm.show({ reason: 'tur' });
        emit(skipped ? 'skip' : 'end');
        return done;
    }
    function emit(ev) { for (const fn of listeners) { try { fn(ev); } catch (e) { console.error('[tur] listener gagal:', e); } } }

    return {
        start, update, afterRender, seek, skip, togglePause, api,
        onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        recordSupported: () => recordSupported(),
        poses: () => layout && layout.poses,
        get doors() { return layout ? layout.doors : null; },
        get active() { return active; },
        get paused() { return paused; },
        get t() { return t; },
        get duration() { return D; },
        get recording() { return recording; },
        get sizeLocked() { return recording; },
        get caption() { return capText; },
        get cardVisible() { return cardOn; },
        get tokens() { return tokens; },
        get curves() { return { pos: posCurve, look: lookCurve, map }; },
        get state() { return st; },
        get ui() { return ui; },
        get toast() { return toast; },
        get overlay() { return ov; },
    };
}
