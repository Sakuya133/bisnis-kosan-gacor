import { CONFIG } from '../config.js';
import { currentModal, openModal, closeModal, lockPointer, unlockPointer } from './uiState.js';
import {
    STATUS_LIST, STATUS_LABEL, validateRoom, validateContact, normalizeWaNumber, waLink, parseRupiah, parseDecimal,
    formatHarga, formatNumber,
} from '../data/roomStore.js';

// Step 4 (F3): Mode Pemilik. Dibuka lewat #admin atau Pengaturan → "Mode Pemilik", dikunci PIN dari CONFIG.ADMIN.
//
// JUJUR SOAL KEAMANAN: PIN hanya mencegah tamu mengubah data tanpa sengaja. PIN tertulis di js/config.js (terkirim ke
// setiap pengunjung), dan semua perubahan hanya tersimpan di localStorage browser ini. Situs untuk pengunjung lain baru
// berubah bila berkas js/data/rooms_info.json diganti dengan hasil "Ekspor JSON".
//
// Tab: Kamar (form per kamar + validasi), Kontak (nama + WhatsApp dengan pratinjau link), Data (ekspor/impor/reset).
// Tab lain (rekap penilaian SUS, F4) dipasang lewat addTab().

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HONEST = 'PIN ini <b>bukan pengaman</b>: PIN tertulis di kode situs dan siapa pun bisa membacanya. Gunanya hanya ' +
    'mencegah tamu mengubah data tanpa sengaja. Perubahan tersimpan <b>di browser ini saja</b>; agar pengunjung lain ' +
    'melihatnya, ekspor JSON lalu ganti berkas <code>js/data/rooms_info.json</code> di situs.';

export function saveTextFile(filename, text, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createOwnerPanel({ store, menus, testMode = false }) {
    const A = CONFIG.ADMIN;
    const el = document.createElement('div');
    el.id = 'owner-panel';
    el.hidden = true;
    document.body.appendChild(el);

    let open = false, unlocked = false, prev = null, fromPlay = false;
    let tab = 'kamar', room = store.numbers()[0];
    let resetArmedUntil = 0;
    const extraTabs = [];           // { key, label, render(paneEl), onShow? }
    const st = { saves: 0, lastError: null, exported: null, imported: null };
    const api = { save: saveTextFile };   // uji mengganti api.save agar tidak mengunduh berkas

    el.innerHTML = `
        <div class="op-card" role="dialog" aria-label="Mode Pemilik">
            <div class="rc-head"><span class="rm-title">Mode Pemilik</span>
                <button type="button" class="op-lockbtn" data-op="lock" hidden title="Kunci lagi">Kunci</button>
                <button type="button" class="rc-x" data-op="close" title="Tutup (Esc)">×</button></div>
            <form class="op-lock" data-op="lockform" novalidate>
                <label>PIN pemilik <input type="password" name="pin" inputmode="numeric" autocomplete="off" maxlength="12"></label>
                <button type="submit" class="primary">Buka</button>
                <div class="op-msg" data-op="pinmsg"></div>
                <p class="op-honest">${HONEST}</p>
            </form>
            <div class="op-main" data-op="main" hidden>
                <nav class="op-tabs" data-op="tabs"></nav>
                <div class="op-pane" data-op="pane"></div>
                <p class="op-honest op-small">${HONEST}</p>
            </div>
        </div>`;
    const $ = (sel) => el.querySelector(sel);
    const lockForm = $('[data-op="lockform"]');
    const main = $('[data-op="main"]');
    const pane = $('[data-op="pane"]');

    // ---------------------------------------------------------------- buka / tutup / PIN
    function show() {
        if (open) return;
        prev = currentModal();
        fromPlay = menus.mode === 'play' && !menus.screen;
        if (menus.mode === 'play') unlockPointer();
        open = true;
        openModal('pemilik');
        el.hidden = false;
        renderLock();
        if (!unlocked) setTimeout(() => { if (open && !unlocked) lockForm.elements.pin.focus(); }, 0);
    }
    function hide({ restore = true } = {}) {
        if (!open) return;
        open = false;
        el.hidden = true;
        closeModal('pemilik');
        if (location.hash === A.HASH) history.replaceState(null, '', location.pathname + location.search);
        if (restore && prev) openModal(prev);
        if (restore && fromPlay && !testMode && menus.mode === 'play' && !menus.screen && !currentModal()) lockPointer();
        prev = null;
    }
    function renderLock() {
        lockForm.hidden = unlocked;
        main.hidden = !unlocked;
        $('[data-op="lock"]').hidden = !unlocked;
        if (unlocked) render();
        else { lockForm.elements.pin.value = ''; $('[data-op="pinmsg"]').textContent = ''; }
    }
    function tryPin(pin) {
        if (String(pin) === String(A.PIN)) { unlocked = true; renderLock(); return true; }
        const m = $('[data-op="pinmsg"]');
        m.textContent = 'PIN salah.'; m.className = 'op-msg err';
        lockForm.elements.pin.select();
        return false;
    }
    lockForm.addEventListener('submit', (e) => { e.preventDefault(); tryPin(lockForm.elements.pin.value); });

    // ---------------------------------------------------------------- render tab
    function tabs() {
        return [{ key: 'kamar', label: 'Kamar' }, { key: 'kontak', label: 'Kontak' }, { key: 'data', label: 'Data' }, ...extraTabs];
    }
    function render() {
        $('[data-op="tabs"]').innerHTML = tabs().map((t) => `<button type="button" data-tab="${t.key}" class="${t.key === tab ? 'on' : ''}">${esc(t.label)}</button>`).join('');
        if (tab === 'kamar') renderRoom();
        else if (tab === 'kontak') renderContact();
        else if (tab === 'data') renderData();
        else { const t = extraTabs.find((x) => x.key === tab); if (t) t.render(pane); }
    }
    function setTab(k) { tab = k; render(); }

    function roomButtons() {
        return store.all().map((r) => `<button type="button" data-room="${r.number}" class="${r.number === room ? 'on' : ''}" title="${esc(STATUS_LABEL[r.status])}">
            <i style="background:${CONFIG.BOOKING.STATUS_COLORS[r.status]}"></i>${r.number}${store.isOverridden(r.number) ? '<sup title="diubah di browser ini">•</sup>' : ''}</button>`).join('');
    }
    function renderRoom() {
        const r = store.get(room);
        const num = (v) => (v === null || v === undefined ? '' : String(v));
        const rp = (v) => (v === null || v === undefined ? '' : formatNumber(v));
        pane.innerHTML = `
            <div class="op-rooms">${roomButtons()}</div>
            <form class="op-form" data-op="roomform" novalidate>
                <div class="op-fixed">Kamar <b>${r.number}</b> · lantai ${r.floor} · tipe ${esc(r.type)} <span>(dari model 3D)</span></div>
                <label>Status <select name="status">${STATUS_LIST.map((s) => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}</select></label>
                <label>Tersedia mulai <input type="date" name="available_from" value="${esc(r.available_from || '')}"></label>
                <label>Harga per bulan (Rp) <input type="text" name="price_month" inputmode="numeric" placeholder="mis. 1.500.000" value="${rp(r.price_month)}"></label>
                <label>Harga per minggu (Rp, opsional) <input type="text" name="price_week" inputmode="numeric" placeholder="kosongkan bila tidak ada" value="${rp(r.price_week)}"></label>
                <label>Deposit (Rp, 0 = tanpa deposit) <input type="text" name="deposit" inputmode="numeric" placeholder="kosongkan bila belum tahu" value="${rp(r.deposit)}"></label>
                <label>Ukuran (m², opsional) <input type="text" name="size_m2" inputmode="decimal" placeholder="mis. 12,5" value="${esc(num(r.size_m2).replace('.', ','))}"></label>
                <label class="op-wide">Fasilitas (satu per baris) <textarea name="facilities" rows="4">${esc(r.facilities.join('\n'))}</textarea></label>
                <label class="op-wide">Catatan <input type="text" name="notes" maxlength="160" value="${esc(r.notes || '')}"></label>
                <div class="op-msg op-wide" data-op="roommsg"></div>
                <div class="op-actions op-wide">
                    <button type="button" data-op="roomdefault" ${store.isOverridden(room) ? '' : 'disabled'}>Kembalikan kamar ini ke bawaan</button>
                    <button type="submit" class="primary">Simpan kamar ${r.number}</button>
                </div>
            </form>`;
    }
    // form → patch + daftar error (validateRoom strict + kesalahan ketik angka)
    function readRoomForm(f) {
        const e = [];
        const money = (name, label) => {
            const v = parseRupiah(f.elements[name].value);
            if (Number.isNaN(v)) e.push(`${label}: tulis angka saja, mis. 1500000 atau 1.500.000`);
            return Number.isNaN(v) ? undefined : v;
        };
        const patch = {
            status: f.elements.status.value,
            available_from: f.elements.available_from.value || null,
            price_month: money('price_month', 'harga per bulan'),
            price_week: money('price_week', 'harga per minggu'),
            deposit: money('deposit', 'deposit'),
            size_m2: (() => { const v = parseDecimal(f.elements.size_m2.value); if (Number.isNaN(v)) e.push('ukuran: tulis angka, mis. 12,5'); return Number.isNaN(v) ? undefined : v; })(),
            facilities: f.elements.facilities.value.split(/\n|,/).map((x) => x.trim()).filter(Boolean),
            notes: f.elements.notes.value.trim(),
        };
        // semua kesalahan sekaligus; field yang salah ketik tidak dilaporkan dua kali oleh validasi skema
        const cand = { ...store.get(room), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
        const typo = e.map((x) => x.split(':')[0]);
        e.push(...validateRoom(cand, { strict: true }).filter((x) => !typo.some((t) => x.startsWith(t))));
        return { patch, errors: e };
    }
    function saveRoom() {
        const f = pane.querySelector('[data-op="roomform"]');
        const { patch, errors } = readRoomForm(f);
        const msg = pane.querySelector('[data-op="roommsg"]');
        if (errors.length) {
            st.lastError = errors;
            msg.innerHTML = `Belum disimpan:<ul>${errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
            msg.className = 'op-msg op-wide err';
            return false;
        }
        store.update(room, patch);
        st.saves++;
        st.lastError = null;
        renderRoom();
        const m2 = pane.querySelector('[data-op="roommsg"]');
        m2.textContent = `Kamar ${room} tersimpan (${formatHarga(store.get(room).price_month)}/bulan, ${STATUS_LABEL[store.get(room).status]}). Kartu kamar, plat pintu, dan denah sudah diperbarui.`;
        m2.className = 'op-msg op-wide ok';
        return true;
    }

    function waPreview(raw) {
        const n = normalizeWaNumber(raw);
        if (!raw.trim()) return { ok: false, html: 'Isi nomor WhatsApp pemilik.' };
        if (!n) return { ok: false, html: 'Nomor belum valid. Contoh: <code>0812 3456 7890</code> atau <code>+62 812-3456-7890</code>.' };
        const link = waLink(n, 'Halo');
        return { ok: true, n, html: `Dipakai sebagai <b>${n}</b> → <a href="${esc(link)}" target="_blank" rel="noopener">${esc(`https://wa.me/${n}`)}</a> (klik untuk mencoba)` };
    }
    function renderContact() {
        const c = store.contact();
        pane.innerHTML = `
            <form class="op-form" data-op="contactform" novalidate>
                <label class="op-wide">Nama pemilik (dipakai di sapaan pesan) <input type="text" name="owner_name" maxlength="60" value="${esc(c.owner_name)}"></label>
                <label class="op-wide">Nomor WhatsApp <input type="text" name="wa_number" inputmode="tel" value="${esc(c.wa_number)}"></label>
                <div class="op-preview op-wide" data-op="wapreview"></div>
                <div class="op-msg op-wide" data-op="contactmsg"></div>
                <div class="op-actions op-wide"><button type="submit" class="primary">Simpan kontak</button></div>
            </form>`;
        updatePreview();
    }
    function updatePreview() {
        const f = pane.querySelector('[data-op="contactform"]');
        if (!f) return null;
        const p = waPreview(f.elements.wa_number.value);
        const box = pane.querySelector('[data-op="wapreview"]');
        box.innerHTML = p.html;
        box.className = `op-preview op-wide ${p.ok ? 'ok' : 'err'}`;
        return p;
    }
    function saveContact() {
        const f = pane.querySelector('[data-op="contactform"]');
        const c = { owner_name: f.elements.owner_name.value.trim(), wa_number: f.elements.wa_number.value.trim() };
        const errors = validateContact(c, { strict: true });
        const msg = pane.querySelector('[data-op="contactmsg"]');
        if (errors.length) {
            st.lastError = errors;
            msg.innerHTML = `Belum disimpan:<ul>${errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
            msg.className = 'op-msg op-wide err';
            return false;
        }
        store.setContact({ owner_name: c.owner_name, wa_number: normalizeWaNumber(c.wa_number) });
        st.saves++;
        renderContact();
        const m2 = pane.querySelector('[data-op="contactmsg"]');
        m2.textContent = 'Kontak tersimpan. Tombol "Booking via WhatsApp" kini memakai nomor ini.';
        m2.className = 'op-msg op-wide ok';
        return true;
    }

    function renderData() {
        const ov = store.overrides;
        const nRooms = Object.keys(ov.rooms).length, contact = Object.keys(ov.contact).length > 0;
        pane.innerHTML = `
            <div class="op-data">
                <p>Perubahan di browser ini: <b>${nRooms} kamar</b>${contact ? ' + <b>kontak</b>' : ''}${!nRooms && !contact ? ' (belum ada)' : ''}.</p>
                <div class="op-block"><b>Ekspor JSON</b> — unduh seluruh data (bawaan + perubahan) sebagai <code>rooms_info.json</code>.
                    Ganti berkas <code>js/data/rooms_info.json</code> di situs dengan berkas ini agar semua pengunjung melihat data baru.
                    <div class="op-actions"><button type="button" data-op="export" class="primary">Ekspor JSON</button></div></div>
                <div class="op-block"><b>Impor JSON</b> — muat berkas hasil ekspor (mis. dari laptop lain). Berkas diperiksa dulu;
                    bila ada yang salah, tidak ada yang diubah.
                    <div class="op-actions"><label class="op-file">Pilih berkas… <input type="file" accept=".json,application/json" data-op="import"></label></div></div>
                <div class="op-block"><b>Reset ke default</b> — hapus semua perubahan di browser ini dan kembali ke isi
                    <code>rooms_info.json</code>.
                    <div class="op-actions"><button type="button" data-op="reset" class="danger">Reset ke default</button></div></div>
                <div class="op-msg" data-op="datamsg"></div>
            </div>`;
    }
    function exportJson() {
        const text = JSON.stringify(store.exportData(), null, 2) + '\n';
        st.exported = text;
        api.save('rooms_info.json', text);
        dataMsg('Berkas rooms_info.json diunduh.', 'ok');
        return text;
    }
    async function importFile(file) {
        let obj;
        try { obj = JSON.parse(await file.text()); } catch (e) {
            st.imported = { ok: false, errors: ['bukan JSON yang sah'] };
            dataMsg(`Impor gagal: "${file.name}" bukan JSON yang sah (${e.message}). Data tidak diubah.`, 'err');
            return st.imported;
        }
        const r = store.importData(obj);
        st.imported = r;
        if (!r.ok) {
            dataMsg(`Impor gagal, data tidak diubah:<ul>${r.errors.slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${r.errors.length > 8 ? `…dan ${r.errors.length - 8} lagi` : ''}`, 'err', true);
        } else {
            renderData();
            dataMsg(`Impor berhasil: ${r.rooms} kamar dari "${file.name}".`, 'ok');
        }
        return r;
    }
    function resetClick() {
        const now = performance.now();
        const b = pane.querySelector('[data-op="reset"]');
        if (now > resetArmedUntil) {
            resetArmedUntil = now + A.RESET_CONFIRM_MS;
            b.textContent = 'Yakin? Klik lagi untuk menghapus semua perubahan';
            setTimeout(() => { if (b.isConnected && performance.now() > resetArmedUntil) b.textContent = 'Reset ke default'; }, A.RESET_CONFIRM_MS + 50);
            return false;
        }
        resetArmedUntil = 0;
        store.reset();
        renderData();
        dataMsg('Semua perubahan dihapus. Data kembali ke rooms_info.json.', 'ok');
        return true;
    }
    function dataMsg(text, cls, html = false) {
        const m = pane.querySelector('[data-op="datamsg"]');
        if (!m) return;
        if (html) m.innerHTML = text; else m.textContent = text;
        m.className = `op-msg ${cls}`;
    }

    // ---------------------------------------------------------------- event
    el.addEventListener('click', (e) => {
        if (e.target === el) { hide(); return; }
        const t = e.target.closest('button');
        if (!t) return;
        if (t.dataset.op === 'close') hide();
        else if (t.dataset.op === 'lock') { unlocked = false; renderLock(); }
        else if (t.dataset.tab) setTab(t.dataset.tab);
        else if (t.dataset.room) { room = t.dataset.room; renderRoom(); }
        else if (t.dataset.op === 'roomdefault') {
            store.update(room, Object.fromEntries(Object.entries(store.defaults.rooms.find((r) => r.number === room)).filter(([k]) => k !== 'number')));
            renderRoom();
            const m = pane.querySelector('[data-op="roommsg"]');
            m.textContent = `Kamar ${room} kembali ke data bawaan.`; m.className = 'op-msg op-wide ok';
        } else if (t.dataset.op === 'export') exportJson();
        else if (t.dataset.op === 'reset') resetClick();
    });
    el.addEventListener('submit', (e) => {
        e.preventDefault();
        if (e.target.dataset.op === 'roomform') saveRoom();
        else if (e.target.dataset.op === 'contactform') saveContact();
    });
    el.addEventListener('input', (e) => { if (e.target.name === 'wa_number') updatePreview(); });
    el.addEventListener('change', (e) => {
        if (e.target.dataset.op === 'import' && e.target.files && e.target.files[0]) {
            const f = e.target.files[0];
            e.target.value = '';
            importFile(f);
        }
    });
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Escape' && open && currentModal() === 'pemilik') { hide(); e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    // data berubah dari tempat lain (mis. impor di tab lain tidak mungkin, tapi uji/kartu kamar bisa): segarkan tombol kamar
    store.onChange(() => {
        if (!open || !unlocked) return;
        const r = pane.querySelector('.op-rooms');
        if (r) r.innerHTML = roomButtons();
    });

    // akses: tombol di Pengaturan + #admin (saat dimuat dan hashchange)
    menus.onOwner = () => show();
    const checkHash = () => { if (location.hash === A.HASH && !open) show(); };
    window.addEventListener('hashchange', checkHash);

    return {
        el, show, hide, tryPin, setTab, saveRoom, saveContact, exportJson, importFile, resetClick, updatePreview, checkHash,
        selectRoom(n) { room = n; if (open && unlocked && tab === 'kamar') renderRoom(); },
        addTab(t) { extraTabs.push(t); if (open && unlocked) render(); },
        get pane() { return pane; },
        get isOpen() { return open; },
        get unlocked() { return unlocked; },
        get tab() { return tab; },
        get room() { return room; },
        get state() { return st; },
        api,
        lock() { unlocked = false; if (open) renderLock(); },
    };
}
