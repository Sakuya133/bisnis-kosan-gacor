import { CONFIG } from '../config.js';
import { currentModal, openModal, closeModal, lockPointer, unlockPointer } from './uiState.js';
import {
    STATUS_LABEL, PLACEHOLDER, formatHarga, formatTanggal, formatNumber, bookingMessage, waLink, todayIso, parseIsoDate, shareLink,
} from '../data/roomStore.js';
import { setPlateStatus } from '../world/props.js';

// Step 4 (F2): kartu kamar, Daftar Kamar, booking WhatsApp, plat pintu berstatus, deep link & tautan bagikan.
//
// - Mode tur: kartu ringkas di kiri bawah saat pemain masuk kamar, SEKALI per kamar per tur (pola kartu profil cahaya
//   Step 3). B = kartu detail + booking (modal, pointer dilepas, pemain berhenti); X = tutup.
// - Denah 3D: tooltip hover memuat harga & status; KLIK kamar membuka kartu detail (dengan tombol "Masuk tur di depan
//   pintu", yang dulu langsung dilakukan oleh klik).
// - Menu utama & jeda: "Daftar Kamar" (tabel 8 kamar, urut harga/status); klik baris = kartu detail.
// Modal menyimpan modal sebelumnya (menu/jeda/denah/daftar) dan memulihkannya saat ditutup.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function statusBadge(status) {
    const col = CONFIG.BOOKING.STATUS_COLORS[status] || '#888';
    return `<span class="rc-badge" data-status="${esc(status)}" style="--st:${col}">${esc(STATUS_LABEL[status] || status)}</span>`;
}

export function createRoomCard({ store, menus, zones, world, time, denah, testMode = false }) {
    const st = { cards: 0, opened: 0, lastLink: null, lastMessage: null, lastShare: null, copied: null };
    const typeLabel = (t) => ({ SinglePlus: 'Single Plus' }[t] || t || '');

    // ---------------------------------------------------------------- DOM
    const mini = document.createElement('div');
    mini.id = 'room-card';
    mini.hidden = true;
    const modal = document.createElement('div');
    modal.id = 'room-modal';
    modal.hidden = true;
    const list = document.createElement('div');
    list.id = 'room-list';
    list.hidden = true;
    document.body.append(mini, list, modal);

    let miniRoom = null;
    let detailRoom = null, detailFrom = null, detailPrev = null;
    let listOpen = false, listPrev = null;
    let sortKey = 'number', sortDir = 1;
    const shown = new Set();
    let lastTours = menus.tours;
    let autoCard = !testMode;        // ?uji: kartu otomatis mati agar tidak mengganggu uji lain (seperti kartu cahaya L7)

    // ---------------------------------------------------------------- kartu ringkas (tur)
    function renderMini() {
        const r = miniRoom && store.get(miniRoom);
        if (!r) return;
        mini.innerHTML = `
            <div class="rc-head"><span class="rc-title">Kamar ${esc(r.number)} · ${esc(typeLabel(r.type))}</span>${statusBadge(r.status)}
                <button type="button" class="rc-x" data-rc="close" title="Tutup (X)">×</button></div>
            <div class="rc-price">${esc(formatHarga(r.price_month))} <span>/ bulan</span></div>
            <div class="rc-row">Tersedia mulai ${esc(formatTanggal(r.available_from))}</div>
            <div class="rc-actions"><button type="button" data-rc="detail"><kbd>B</kbd> Detail &amp; booking</button>
                <span class="rc-foot"><kbd>X</kbd> tutup</span></div>`;
    }
    function showMini(n) { miniRoom = n; st.cards++; renderMini(); mini.hidden = false; }
    function hideMini() { miniRoom = null; mini.hidden = true; }

    // ---------------------------------------------------------------- kartu detail (modal)
    function lightHtml(n) {
        try { return denah && denah.tipExtra ? denah.tipExtra(n) : ''; } catch (e) { return ''; }
    }
    function renderDetail() {
        const r = store.get(detailRoom);
        if (!r) return;
        // isi form dipertahankan bila kartu digambar ulang karena data berubah (mis. Mode Pemilik)
        const old = modal.dataset.room === detailRoom ? modal.querySelector('[data-rm="form"]') : null;
        const keep = old ? { nama: old.elements.nama.value, tanggal: old.dataset.dateTouched ? old.elements.tanggal.value : null } : null;
        const c = store.contact();
        const waOk = !!store.waNumber;
        const waitlist = r.status === 'terisi';
        const today = todayIso();
        const avail = parseIsoDate(r.available_from) ? r.available_from : null;
        const startDefault = avail && avail > today ? avail : today;
        const canTour = detailFrom !== 'tour';
        modal.innerHTML = `
            <div class="rm-card" role="dialog" aria-label="Kamar ${esc(r.number)}">
                <div class="rc-head"><span class="rm-title">Kamar ${esc(r.number)} · ${esc(typeLabel(r.type))}</span>${statusBadge(r.status)}
                    <button type="button" class="rc-x" data-rm="close" title="Tutup (Esc)">×</button></div>
                <div class="rm-price">${esc(formatHarga(r.price_month))} <span>/ bulan</span>
                    ${r.price_week ? `<span class="rm-week">· ${esc(formatHarga(r.price_week))} / minggu</span>` : ''}</div>
                <div class="rm-grid">
                    <div><span>Lantai</span>${esc(r.floor)}</div>
                    <div><span>Ukuran</span>${r.size_m2 ? `${esc(String(r.size_m2).replace('.', ','))} m²` : esc(PLACEHOLDER.size)}</div>
                    <div><span>Deposit</span>${r.deposit === null || r.deposit === undefined ? esc(PLACEHOLDER.deposit) : esc(formatHarga(r.deposit))}</div>
                    <div><span>Tersedia mulai</span>${esc(formatTanggal(r.available_from))}</div>
                </div>
                <div class="rm-fac">${r.facilities.map((f) => `<span>${esc(f)}</span>`).join('')}</div>
                ${r.notes ? `<div class="rm-notes">${esc(r.notes)}</div>` : ''}
                ${lightHtml(r.number)}
                <form class="rm-book" data-rm="form" novalidate>
                    <div class="rm-sub">${waitlist ? 'Kamar terisi: tanya daftar tunggu' : 'Booking via WhatsApp'}</div>
                    <label>Nama <input type="text" name="nama" maxlength="60" autocomplete="name" placeholder="Nama Anda"></label>
                    <label>Mulai <input type="date" name="tanggal" min="${today}" value="${startDefault}"></label>
                    <button type="submit" class="primary" data-rm="book" ${waOk ? '' : 'disabled'}>${waitlist ? 'Tanya daftar tunggu' : 'Booking via WhatsApp'}</button>
                    <div class="rm-msg" data-rm="msg">${waOk ? `Pesan dikirim ke ${esc(c.owner_name)} lewat WhatsApp (tab baru).`
                        : 'Nomor WhatsApp pemilik belum diisi (placeholder). Isi lewat Mode Pemilik atau js/data/rooms_info.json.'}</div>
                </form>
                <div class="rm-actions">
                    <button type="button" data-rm="share">Bagikan kamar ini</button>
                    ${canTour ? '<button type="button" data-rm="tour">Masuk tur di depan pintu</button>' : ''}
                    <button type="button" data-rm="close">Tutup</button>
                </div>
                <div class="rm-share" data-rm="sharebox" hidden><input type="text" readonly><span data-rm="sharemsg"></span></div>
            </div>`;
        modal.dataset.room = detailRoom;
        if (keep) {
            const f = modal.querySelector('[data-rm="form"]');
            f.elements.nama.value = keep.nama;
            if (keep.tanggal) { f.elements.tanggal.value = keep.tanggal; f.dataset.dateTouched = '1'; }
        }
    }
    function openDetail(n, { from = 'tour' } = {}) {
        if (!store.get(n)) return false;
        if (detailRoom !== null) closeDetail({ restore: false });
        detailPrev = currentModal();
        detailRoom = n; detailFrom = from;
        if (from === 'tour') unlockPointer();
        openModal('kamar');
        renderDetail();
        modal.hidden = false;
        st.opened++;
        if (from === 'tour') hideMini();
        return true;
    }
    function closeDetail({ restore = true } = {}) {
        if (detailRoom === null) return false;
        const from = detailFrom, prev = detailPrev;
        detailRoom = null; detailFrom = null; detailPrev = null;
        modal.hidden = true;
        delete modal.dataset.room;
        closeModal('kamar');
        if (restore && prev) openModal(prev);
        if (restore && from === 'tour' && !testMode && menus.mode === 'play' && !menus.screen && !currentModal()) lockPointer();
        return true;
    }
    function book() {
        const r = store.get(detailRoom);
        const form = modal.querySelector('[data-rm="form"]');
        const msg = modal.querySelector('[data-rm="msg"]');
        const name = form.elements.nama.value.trim();
        const date = form.elements.tanggal.value;
        if (!name) { msg.textContent = 'Isi nama dulu.'; msg.className = 'rm-msg err'; form.elements.nama.focus(); return null; }
        if (!parseIsoDate(date) || date < todayIso()) { msg.textContent = 'Pilih tanggal mulai yang valid (hari ini atau sesudahnya).'; msg.className = 'rm-msg err'; return null; }
        const text = bookingMessage(r, store.contact(), { name, date }, { waitlist: r.status === 'terisi' });
        const link = waLink(store.contact().wa_number, text);
        if (!link) { msg.textContent = 'Nomor WhatsApp pemilik belum valid.'; msg.className = 'rm-msg err'; return null; }
        st.lastLink = link; st.lastMessage = text;
        window.open(link, '_blank', 'noopener');
        msg.textContent = 'WhatsApp dibuka di tab baru.'; msg.className = 'rm-msg ok';
        return link;
    }
    async function share(n = detailRoom) {
        const link = shareLink(n, time.minutes);
        st.lastShare = link;
        const box = modal.querySelector('[data-rm="sharebox"]');
        const input = box && box.querySelector('input');
        const out = box && box.querySelector('[data-rm="sharemsg"]');
        let copied = false;
        try {
            if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(link); copied = true; }
        } catch (e) { copied = false; }
        if (box) {
            box.hidden = false;
            input.value = link;
            if (!copied) {      // tanpa Clipboard API (mis. dibuka lewat IP LAN tanpa HTTPS): pilih teks + execCommand
                input.focus(); input.select();
                try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
            }
            out.textContent = copied ? 'Link disalin ke clipboard.' : 'Salin link di atas (Ctrl+C).';
        }
        st.copied = copied;
        return { link, copied };
    }
    modal.addEventListener('click', (e) => {
        if (e.target === modal) { closeDetail(); return; }             // klik di luar kartu
        const b = e.target.closest('button[data-rm]');
        if (!b || b.type === 'submit') return;
        const a = b.dataset.rm;
        if (a === 'close') closeDetail();
        else if (a === 'share') share();
        else if (a === 'tour') {
            const n = detailRoom, fromList = listOpen;
            closeDetail({ restore: false });
            if (fromList) closeList({ restore: false });
            menus.pickRoom(n);
        }
    });
    modal.addEventListener('submit', (e) => { e.preventDefault(); book(); });
    // tanggal yang dipilih pengguna dipertahankan saat kartu digambar ulang; tanggal bawaan ikut data terbaru
    modal.addEventListener('input', (e) => { if (e.target.name === 'tanggal') e.target.form.dataset.dateTouched = '1'; });

    // ---------------------------------------------------------------- Daftar Kamar
    const STATUS_ORDER = { tersedia: 0, dipesan: 1, terisi: 2 };
    function sortedRooms() {
        const rooms = store.all();
        const key = (r) => {
            if (sortKey === 'price') return r.price_month ?? Infinity;          // placeholder di bawah
            if (sortKey === 'status') return STATUS_ORDER[r.status] ?? 9;
            return +r.number;
        };
        return rooms.sort((a, b) => {
            const ka = key(a), kb = key(b);
            if (ka === kb) return +a.number - +b.number;
            if (ka === Infinity) return 1;
            if (kb === Infinity) return -1;
            return (ka < kb ? -1 : 1) * sortDir;
        });
    }
    function renderList() {
        const arrow = (k) => (sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : '');
        list.innerHTML = `
            <div class="rl-card" role="dialog" aria-label="Daftar Kamar">
                <div class="rc-head"><span class="rm-title">Daftar Kamar</span>
                    <button type="button" class="rc-x" data-rl="close" title="Tutup (Esc)">×</button></div>
                <div class="rl-hint">Klik judul kolom Harga / Status untuk mengurutkan · klik baris untuk detail &amp; booking</div>
                <table><thead><tr>
                    <th data-sort="number">Kamar${arrow('number')}</th><th>Lantai</th><th>Tipe</th>
                    <th data-sort="price">Harga / bulan${arrow('price')}</th><th data-sort="status">Status${arrow('status')}</th><th>Tersedia mulai</th>
                </tr></thead><tbody>${sortedRooms().map((r) => `
                    <tr data-room="${esc(r.number)}"><td>${esc(r.number)}</td><td>${esc(r.floor)}</td><td>${esc(typeLabel(r.type))}</td>
                    <td>${esc(formatHarga(r.price_month))}</td><td>${statusBadge(r.status)}</td><td>${esc(formatTanggal(r.available_from))}</td></tr>`).join('')}
                </tbody></table>
                <div class="rm-actions"><button type="button" data-rl="close" class="primary">Tutup</button></div>
            </div>`;
    }
    function openList() {
        if (listOpen) return;
        listPrev = currentModal();
        listOpen = true;
        if (menus.mode === 'play') unlockPointer();
        openModal('daftar');
        renderList();
        list.hidden = false;
    }
    function closeList({ restore = true } = {}) {
        if (!listOpen) return;
        listOpen = false;
        list.hidden = true;
        const prev = listPrev; listPrev = null;
        closeModal('daftar');
        if (restore && prev) openModal(prev);
    }
    function setSort(k) {
        if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; }
        renderList();
    }
    list.addEventListener('click', (e) => {
        if (e.target === list) { closeList(); return; }
        const th = e.target.closest('th[data-sort]');
        if (th) { setSort(th.dataset.sort); return; }
        if (e.target.closest('[data-rl="close"]')) { closeList(); return; }
        const tr = e.target.closest('tr[data-room]');
        if (tr) openDetail(tr.dataset.room, { from: 'daftar' });
    });

    // ---------------------------------------------------------------- denah & menu
    denah.tipInfo = (n) => {
        const r = store.get(n);
        if (!r) return '';
        return `<div class="dt-title">Kamar ${esc(r.number)} · ${esc(typeLabel(r.type))} ${statusBadge(r.status)}</div>` +
            `<div class="dt-price">${esc(formatHarga(r.price_month))} <span>/ bulan</span></div>` +
            `<div class="dt-row">Tersedia mulai ${esc(formatTanggal(r.available_from))}</div>` +
            (r.notes ? `<div class="dt-row">${esc(r.notes)}</div>` : '');
    };
    denah.tipFoot = 'Klik untuk detail, booking, atau masuk tur';
    const help = document.querySelector('[data-dn="clickhelp"]');
    if (help) help.textContent = 'klik kamar untuk detail, booking, atau masuk tur';
    menus.onRoomClick = (n) => openDetail(n, { from: 'denah' });
    menus.onRoomList = () => openList();

    // ---------------------------------------------------------------- plat pintu & perubahan data
    function syncPlates() {
        let n = 0;
        for (const r of store.all()) if (setPlateStatus(world, r.number, CONFIG.BOOKING.STATUS_COLORS[r.status])) n++;
        return n;
    }
    st.plates = syncPlates();
    store.onChange(() => {
        syncPlates();
        if (miniRoom) renderMini();
        if (detailRoom) renderDetail();
        if (listOpen) renderList();
        if (denah.active && denah.hovered) denah.refreshTip();
    });

    // ---------------------------------------------------------------- input
    window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const m = currentModal();
        if (e.code === 'Escape') {
            if (m === 'kamar') { closeDetail(); e.preventDefault(); e.stopImmediatePropagation(); }
            else if (m === 'daftar') { closeList(); e.preventDefault(); e.stopImmediatePropagation(); }
            return;
        }
        if (menus.mode !== 'play' || menus.screen || m) return;
        if (e.code === 'KeyB') {
            const here = zones.here;
            const n = miniRoom || (here.kind === 'kamar' ? here.number : null);
            if (n) { openDetail(n, { from: 'tour' }); e.preventDefault(); }
        } else if (e.code === 'KeyX' && miniRoom) hideMini();
    }, true);
    mini.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-rc]');
        if (!b) return;
        if (b.dataset.rc === 'close') hideMini();
        else if (b.dataset.rc === 'detail' && miniRoom) openDetail(miniRoom, { from: 'tour' });
    });

    // ---------------------------------------------------------------- per frame
    function frame() {
        if (menus.tours !== lastTours) { lastTours = menus.tours; shown.clear(); }
        const here = zones.here;
        const room = menus.mode === 'play' && here.kind === 'kamar' ? here.number : null;
        if (room === null) { if (miniRoom !== null) hideMini(); }
        else if (room !== miniRoom) {
            if (miniRoom !== null) hideMini();
            if (autoCard && !shown.has(room)) { shown.add(room); showMini(room); }
        }
        const m = currentModal();
        const hide = miniRoom === null || !!menus.screen || (!!m && m !== 'waktu');
        if (mini.hidden !== hide) mini.hidden = hide;
    }

    return {
        mini, modal, list, frame, openDetail, closeDetail, openList, closeList, book, share, setSort, showMini, hideMini, syncPlates,
        get miniRoom() { return miniRoom; },
        get detailRoom() { return detailRoom; },
        get listOpen() { return listOpen; },
        get shownRooms() { return [...shown]; },
        get state() { return st; },
        sortedNumbers: () => sortedRooms().map((r) => r.number),
        setAutoCard(v) { autoCard = !!v; },
        formatNumber,
    };
}
