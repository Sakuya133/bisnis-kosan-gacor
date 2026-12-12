import { CONFIG } from '../config.js';

// Step 4 (F2/F3): data kamar = bawaan dari js/data/rooms_info.json (fetch) + override pemilik di localStorage.
// Override disimpan per field ({ contact: {...}, rooms: { '03': { price_month: ... } } }), jadi field yang tidak diubah
// pemilik tetap mengikuti berkas JSON bila tim memperbaruinya. Semua akses localStorage dibungkus try/catch.
//
// Placeholder: null (angka/tanggal) atau teks "[ISI …]" / "62XXXXXXXXXX". Tidak ada harga atau nomor karangan.

export const STATUS_LIST = ['tersedia', 'dipesan', 'terisi'];
export const STATUS_LABEL = { tersedia: 'Tersedia', dipesan: 'Dipesan', terisi: 'Terisi' };
export const PLACEHOLDER = { price: '[ISI HARGA]', date: '[ISI TANGGAL]', size: '[ISI UKURAN]', deposit: '[ISI DEPOSIT]' };
export const ROOM_FIELDS = ['number', 'floor', 'type', 'price_month', 'price_week', 'deposit', 'status', 'available_from',
    'size_m2', 'facilities', 'notes'];

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

// ---------------------------------------------------------------- nomor WhatsApp
// Format click-to-chat resmi (FAQ WhatsApp): nomor internasional lengkap TANPA "+", tanpa nol di depan, tanpa spasi,
// kurung, atau tanda hubung. "08xx" (lokal Indonesia) → "628xx"; "+62 8xx-xxx" → "628xxx"; "0062…" → "62…".
// Mengembalikan null bila bukan nomor (mis. placeholder "62XXXXXXXXXX") atau panjang di luar 10–15 digit (E.164).
export function normalizeWaNumber(raw, country = CONFIG.BOOKING.DEFAULT_COUNTRY) {
    if (raw === null || raw === undefined) return null;
    const s = String(raw).trim();
    if (!s || /[^\d\s+\-().]/.test(s)) return null;          // huruf (placeholder X) atau simbol lain
    const plus = s.startsWith('+');
    let d = s.replace(/\D/g, '');
    if (!plus && d.startsWith('00')) d = d.slice(2);             // awalan internasional 00
    else if (!plus && d.startsWith('0')) d = country + d.slice(1);   // nomor lokal 08xx
    else if (!plus && d.startsWith('8')) d = country + d;        // nomor lokal tanpa 0 (8xx)
    if (d.startsWith(country + '0')) d = country + d.slice(country.length + 1);   // salah ketik umum "+62 0812…"
    if (!d || d.startsWith('0') || d.length < 10 || d.length > 15) return null;
    return d;
}

export function waLink(number, text) {
    const n = normalizeWaNumber(number);
    if (!n) return null;
    return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

// ---------------------------------------------------------------- format
export function formatNumber(n) { return Math.round(n).toLocaleString('id-ID'); }
export function formatHarga(n) { return isNum(n) ? `Rp${formatNumber(n)}` : PLACEHOLDER.price; }
export function formatTanggal(iso) {
    const d = parseIsoDate(iso);
    return d ? `${d.d} ${BULAN[d.m - 1]} ${d.y}` : PLACEHOLDER.date;
}
export function parseIsoDate(iso) {
    if (typeof iso !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;   // 2026-02-30 dsb.
    return { y, m: mo, d };
}
export function todayIso() {
    const t = new Date();
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Pesan otomatis dari template di config ([owner_name] [nomor] [harga] [tanggal] [nama]).
export function bookingMessage(room, contact, { name, date }, { waitlist = false } = {}) {
    const B = CONFIG.BOOKING;
    const tpl = waitlist ? B.WAITLIST_TEMPLATE : B.TEMPLATE;
    const vals = {
        owner_name: (contact && contact.owner_name) || '',
        nomor: room.number,
        harga: isNum(room.price_month) ? formatNumber(room.price_month) : PLACEHOLDER.price,
        tanggal: formatTanggal(date),
        nama: (name || '').trim(),
    };
    return tpl.replace(/\[(owner_name|nomor|harga|tanggal|nama)\]/g, (_, k) => vals[k]);
}

// ---------------------------------------------------------------- deep link & tautan bagikan
const pad2 = (n) => String(n).padStart(2, '0');
// ?room=03 (atau 3) → '03' bila kamar ada; ?time=16:30 / 16.30 → menit. Nilai tidak sah diabaikan (null).
export function parseDeepLink(search, knownNumbers = null) {
    const p = new URLSearchParams(search || '');
    let room = null, minutes = null;
    const r = (p.get('room') || '').trim();
    if (/^\d{1,2}$/.test(r)) {
        const n = pad2(+r);
        if (!knownNumbers || knownNumbers.includes(n)) room = n;
    }
    const t = /^(\d{1,2})[:.](\d{2})$/.exec((p.get('time') || '').trim());
    if (t && +t[1] < 24 && +t[2] < 60) minutes = +t[1] * 60 + +t[2];
    return { room, minutes };
}

export function shareLink(room, minutes, loc = globalThis.location) {
    const m = Math.round(minutes) % 1440;
    return `${loc.origin}${loc.pathname}?room=${encodeURIComponent(room)}&time=${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

// Masukan rupiah dari form pemilik: "1500000", "1.500.000", "Rp 1.500.000" → 1500000; kosong → null; salah → NaN
export function parseRupiah(s) {
    const t = String(s ?? '').replace(/^\s*rp\.?\s*/i, '').replace(/\s+/g, '');
    if (!t) return null;
    if (/^\d+$/.test(t) || /^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
    return NaN;
}
// "12", "12,5", "12.5" → angka; kosong → null; salah → NaN
export function parseDecimal(s) {
    const t = String(s ?? '').trim().replace(',', '.');
    if (!t) return null;
    return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

// ---------------------------------------------------------------- validasi skema
// strict = simpan dari form pemilik: harga per bulan WAJIB angka > 0 dan tanggal tersedia wajib. Tanpa strict (berkas
// bawaan / impor), null = placeholder yang belum diisi dan tetap sah.
export function validateRoom(r, { strict = false } = {}) {
    const e = [];
    if (!r || typeof r !== 'object') return ['data kamar bukan objek'];
    if (typeof r.number !== 'string' || !/^\d{2}$/.test(r.number)) e.push('nomor kamar harus 2 digit, mis. "03"');
    if (!Number.isInteger(r.floor) || r.floor < 1 || r.floor > CONFIG.FLOORS.COUNT) e.push(`lantai harus 1–${CONFIG.FLOORS.COUNT}`);
    const pos = (k, label, allowNull = true, min = 0, excl = true) => {
        const v = r[k];
        if (v === null || v === undefined) { if (!allowNull) e.push(`${label} wajib diisi`); return; }
        if (!isNum(v) || (excl ? v <= min : v < min)) e.push(`${label} harus angka ${excl ? '>' : '≥'} ${min}`);
    };
    pos('price_month', 'harga per bulan', !strict);
    pos('price_week', 'harga per minggu');
    pos('deposit', 'deposit', true, 0, false);
    pos('size_m2', 'ukuran (m²)');
    if (!STATUS_LIST.includes(r.status)) e.push(`status harus salah satu: ${STATUS_LIST.join(', ')}`);
    if (r.available_from === null || r.available_from === undefined || r.available_from === '') {
        if (strict) e.push('tanggal tersedia wajib diisi');
    } else if (!parseIsoDate(r.available_from)) e.push('tanggal tersedia harus tanggal valid YYYY-MM-DD');
    if (!Array.isArray(r.facilities) || r.facilities.some((f) => typeof f !== 'string')) e.push('fasilitas harus daftar teks');
    if (r.notes !== undefined && r.notes !== null && typeof r.notes !== 'string') e.push('catatan harus teks');
    return e;
}

export function validateContact(c, { strict = false } = {}) {
    const e = [];
    if (!c || typeof c !== 'object') return ['kontak bukan objek'];
    if (typeof c.owner_name !== 'string' || !c.owner_name.trim()) e.push('nama pemilik wajib diisi');
    if (typeof c.wa_number !== 'string') e.push('nomor WhatsApp harus teks');
    else if (strict && !normalizeWaNumber(c.wa_number)) e.push('nomor WhatsApp tidak valid (contoh: 0812… atau +62 812…)');
    return e;
}

// Seluruh berkas (impor JSON): kamar unik, nomor dikenal (bila knownNumbers diberikan), kontak sah.
export function validateData(obj, { knownNumbers = null } = {}) {
    const e = [];
    if (!obj || typeof obj !== 'object') return ['berkas bukan objek JSON'];
    if (!Array.isArray(obj.rooms) || !obj.rooms.length) return ['tidak ada daftar "rooms"'];
    const seen = new Set();
    for (const r of obj.rooms) {
        const re = validateRoom(r);
        if (re.length) e.push(`kamar ${r && r.number ? r.number : '?'}: ${re.join('; ')}`);
        if (r && r.number) {
            if (seen.has(r.number)) e.push(`kamar ${r.number} ganda`);
            seen.add(r.number);
            if (knownNumbers && !knownNumbers.includes(r.number)) e.push(`kamar ${r.number} tidak ada di gedung`);
        }
    }
    if (obj.contact !== undefined) e.push(...validateContact(obj.contact).map((x) => `kontak: ${x}`));
    return e;
}

// ---------------------------------------------------------------- store
export function createRoomStore(defaults, { storageKey = CONFIG.BOOKING.STORAGE_KEY, persist = true } = {}) {
    const base = JSON.parse(JSON.stringify(defaults));
    const byNum = new Map(base.rooms.map((r) => [r.number, r]));
    const numbers = base.rooms.map((r) => r.number).sort();
    let ov = { contact: {}, rooms: {} };
    let persistOn = persist;
    const listeners = new Set();

    try {
        const raw = persistOn ? localStorage.getItem(storageKey) : null;
        if (raw) {
            const o = JSON.parse(raw);
            if (o && typeof o === 'object') ov = { contact: o.contact || {}, rooms: o.rooms || {} };
        }
    } catch (e) { /* abaikan: pakai bawaan */ }

    function save() {
        if (!persistOn) return;
        try {
            if (!Object.keys(ov.contact).length && !Object.keys(ov.rooms).length) localStorage.removeItem(storageKey);
            else localStorage.setItem(storageKey, JSON.stringify(ov));
        } catch (e) { /* abaikan */ }
    }
    function emit(what) { for (const fn of listeners) { try { fn(what); } catch (e) { console.error('[kamar] listener gagal:', e); } } }

    const get = (n) => {
        const d = byNum.get(n);
        if (!d) return null;
        const r = { ...d, ...(ov.rooms[n] || {}) };
        r.facilities = [...(r.facilities || [])];
        return r;
    };
    const contact = () => ({ ...base.contact, ...ov.contact });

    // patch hanya field yang beda dari bawaan yang disimpan sebagai override
    function update(n, patch) {
        const d = byNum.get(n);
        if (!d) throw new Error(`kamar ${n} tidak ada`);
        const cur = ov.rooms[n] ? { ...ov.rooms[n] } : {};
        for (const [k, v] of Object.entries(patch)) {
            if (k === 'number' || !ROOM_FIELDS.includes(k)) continue;
            if (JSON.stringify(v) === JSON.stringify(d[k])) delete cur[k];
            else cur[k] = v;
        }
        if (Object.keys(cur).length) ov.rooms[n] = cur; else delete ov.rooms[n];
        save();
        emit({ room: n });
        return get(n);
    }
    function setContact(patch) {
        for (const [k, v] of Object.entries(patch)) {
            if (k !== 'owner_name' && k !== 'wa_number') continue;
            if (v === base.contact[k]) delete ov.contact[k]; else ov.contact[k] = v;
        }
        save();
        emit({ contact: true });
        return contact();
    }
    function exportData() {
        return {
            _catatan: base._catatan,
            schema_version: base.schema_version || 1,
            exported_at: new Date().toISOString(),
            contact: contact(),
            rooms: numbers.map(get),
        };
    }
    function importData(obj) {
        const errors = validateData(obj, { knownNumbers: numbers });
        if (errors.length) return { ok: false, errors };
        const next = { contact: {}, rooms: {} };
        for (const r of obj.rooms) {
            const d = byNum.get(r.number);
            const diff = {};
            for (const k of ROOM_FIELDS) if (k !== 'number' && k in r && JSON.stringify(r[k]) !== JSON.stringify(d[k])) diff[k] = r[k];
            if (Object.keys(diff).length) next.rooms[r.number] = diff;
        }
        if (obj.contact) for (const k of ['owner_name', 'wa_number']) if (obj.contact[k] !== undefined && obj.contact[k] !== base.contact[k]) next.contact[k] = obj.contact[k];
        ov = next;
        save();
        emit({ all: true });
        return { ok: true, errors: [], rooms: obj.rooms.length };
    }
    function reset() { ov = { contact: {}, rooms: {} }; save(); emit({ all: true }); }

    return {
        get, contact, update, setContact, exportData, importData, reset,
        all: () => numbers.map(get),
        numbers: () => [...numbers],
        isOverridden: (n) => !!ov.rooms[n],
        get overrides() { return JSON.parse(JSON.stringify(ov)); },
        onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        // uji: simpan/kembalikan override tanpa menyentuh localStorage
        snapshot: () => JSON.stringify(ov),
        restore(s) { ov = JSON.parse(s); save(); emit({ all: true }); },
        setPersist(v) { persistOn = !!v; },
        get waNumber() { return normalizeWaNumber(contact().wa_number); },
        defaults: base,
    };
}

export async function loadRoomStore(url = CONFIG.BOOKING.DATA_URL, opts) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const json = await res.json();
    const errors = validateData(json);
    if (errors.length) console.warn('[kamar] rooms_info.json tidak sesuai skema:', errors);
    return createRoomStore(json, opts);
}
