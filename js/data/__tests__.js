import { CONFIG } from '../config.js';
import {
    normalizeWaNumber, waLink, validateRoom, validateData, validateContact, bookingMessage, parseIsoDate, formatHarga,
    formatTanggal, parseDeepLink, shareLink, createRoomStore, parseRupiah, parseDecimal,
} from './roomStore.js';

// Uji unit data kamar & booking (Step 4, F2). Murni (tanpa scene, tanpa localStorage). Dijalankan test.html dan grup
// 'booking' di tools/selftest.mjs. Nomor & nama di sini hanya contoh uji, bukan data kos.
const J = (x) => JSON.stringify(x);

export function sampleData() {
    const room = (number, floor, extra = {}) => ({ number, floor, type: 'Single', price_month: null, price_week: null, deposit: null,
        status: 'tersedia', available_from: null, size_m2: null, facilities: ['AC'], notes: '', ...extra });
    return {
        schema_version: 1,
        contact: { owner_name: '[ISI NAMA PEMILIK]', wa_number: '62XXXXXXXXXX' },
        rooms: [room('01', 1), room('02', 1), room('05', 2)],
    };
}

export function runRoomTests() {
    const out = [];

    // 1. normalisasi nomor WhatsApp
    const cases = [
        ['081234567890', '6281234567890'], ['0812-3456-7890', '6281234567890'], ['+62 812-3456-7890', '6281234567890'],
        ['62 812 3456 7890', '6281234567890'], ['(0812) 3456 7890', '6281234567890'], ['0062 812 345 678', '62812345678'],
        ['812 3456 7890', '6281234567890'], ['+1 415 555 2671', '14155552671'],
        ['+62 0812-3456-7890', '6281234567890'],
        ['62XXXXXXXXXX', null], ['', null], ['0812', null], ['abc', null], [null, null], ['+62 0812 3456', null],
        ['1234567890123456', null],
    ];
    const bad = cases.filter(([i, o]) => normalizeWaNumber(i) !== o);
    out.push({ name: 'normalizeWaNumber: 08xx / +62 8xx-xxx / +62 08xx / 0062 / tanpa 0 → 628xxx; placeholder & panjang salah → null',
        pass: !bad.length, detail: bad.length ? bad.map(([i, o]) => `${J(i)} → ${J(normalizeWaNumber(i))} (harus ${J(o)})`).join('; ')
            : `${cases.length} kasus, mis. "+62 812-3456-7890" → ${normalizeWaNumber('+62 812-3456-7890')}` });

    // 2. tautan wa.me + encodeURIComponent
    const l = waLink('0812-3456-7890', 'Halo & tes? 50% #1\nbaris 2');
    const l0 = waLink('62XXXXXXXXXX', 'x');
    out.push({ name: 'waLink: https://wa.me/<nomor>?text=<encodeURIComponent>; nomor placeholder → null',
        pass: l === 'https://wa.me/6281234567890?text=Halo%20%26%20tes%3F%2050%25%20%231%0Abaris%202' && l0 === null,
        detail: `${l} · placeholder → ${l0}` });

    // 3. pesan dari template config
    const room = { number: '03', price_month: 1500000, status: 'tersedia' };
    const contact = { owner_name: 'Pemilik Uji' };
    const msg = bookingMessage(room, contact, { name: '  Budi Uji ', date: '2027-01-05' });
    const wait = bookingMessage({ ...room, status: 'terisi' }, contact, { name: 'Budi Uji', date: '2027-01-05' }, { waitlist: true });
    const ph = bookingMessage({ ...room, price_month: null }, contact, { name: 'A', date: '2027-01-05' });
    out.push({ name: 'bookingMessage: [owner_name] [nomor] [harga] [tanggal] [nama] dari CONFIG.BOOKING; daftar tunggu & harga placeholder',
        pass: msg === 'Halo Pemilik Uji, saya tertarik dengan Kamar 03 (Rp1.500.000/bulan) mulai 5 Januari 2027. Nama saya Budi Uji.'
            && /daftar tunggu/.test(wait) && /Kamar 03/.test(wait) && /\[ISI HARGA\]/.test(ph) && CONFIG.BOOKING.TEMPLATE.includes('[harga]'),
        detail: `"${msg}" · "${wait}"` });

    // 4. validasi kamar
    const base = sampleData().rooms[0];
    const v = (patch, o) => validateRoom({ ...base, ...patch }, o).length;
    const checks = {
        sah_placeholder: v({}) === 0,
        strict_harga_wajib: v({}, { strict: true }) > 0,
        strict_harga_ok: v({ price_month: 1200000, available_from: '2027-01-01' }, { strict: true }) === 0,
        strict_tgl_wajib: v({ price_month: 1200000 }, { strict: true }) > 0,
        harga_0: v({ price_month: 0 }) > 0,
        harga_neg: v({ price_month: -5 }) > 0,
        harga_teks: v({ price_month: '1jt' }) > 0,
        deposit_0_ok: v({ deposit: 0 }) === 0,
        status_salah: v({ status: 'kosong' }) > 0,
        tgl_30feb: v({ available_from: '2027-02-30' }) > 0,
        tgl_format: v({ available_from: '05/01/2027' }) > 0,
        tgl_ok: v({ available_from: '2028-02-29' }) === 0,
        nomor: v({ number: '3' }) > 0,
        lantai: v({ floor: 9 }) > 0,
        fasilitas: v({ facilities: 'AC' }) > 0,
    };
    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    out.push({ name: 'validateRoom: harga > 0 (wajib saat disimpan), tanggal YYYY-MM-DD valid, status dari daftar, nomor/lantai/fasilitas',
        pass: !failed.length, detail: failed.length ? `gagal: ${failed.join(', ')}` : `${Object.keys(checks).length} kasus` });

    // 5. validasi berkas (impor) + kontak
    const d = sampleData();
    const dup = sampleData(); dup.rooms.push({ ...dup.rooms[0] });
    const unk = sampleData(); unk.rooms[2].number = '09';
    const noRooms = { contact: d.contact };
    const vk = validateContact({ owner_name: 'A', wa_number: '0812 3456 7890' }, { strict: true }).length === 0
        && validateContact({ owner_name: 'A', wa_number: '62XXXXXXXXXX' }, { strict: true }).length > 0
        && validateContact({ owner_name: '', wa_number: '0812 3456 7890' }).length > 0;
    out.push({ name: 'validateData: berkas sah, kamar ganda, nomor kamar tak dikenal, tanpa "rooms"; validateContact (WA dinormalisasi)',
        pass: validateData(d, { knownNumbers: ['01', '02', '05'] }).length === 0 && validateData(dup).some((e) => /ganda/.test(e))
            && validateData(unk, { knownNumbers: ['01', '02', '05'] }).some((e) => /tidak ada/.test(e)) && validateData(noRooms).length > 0
            && validateData('x').length > 0 && vk,
        detail: `ganda: ${validateData(dup).join('; ')} · tak dikenal: ${validateData(unk, { knownNumbers: ['01', '02', '05'] }).join('; ')}` });

    // 5b. masukan form pemilik (F3)
    const rp = [['1500000', 1500000], ['1.500.000', 1500000], ['Rp 1.500.000', 1500000], ['rp1.250.000', 1250000], ['', null],
        ['1,5 juta', NaN], ['1.50.000', NaN], ['-5', NaN]];
    const dec = [['12', 12], ['12,5', 12.5], ['9.75', 9.75], ['', null], ['dua', NaN]];
    const same = (a, b) => (Number.isNaN(a) && Number.isNaN(b)) || a === b;
    const rpBad = rp.filter(([i, o]) => !same(parseRupiah(i), o)), decBad = dec.filter(([i, o]) => !same(parseDecimal(i), o));
    out.push({ name: 'parseRupiah / parseDecimal (form pemilik): "Rp 1.500.000" → 1500000, "12,5" → 12.5, kosong → null, salah → NaN',
        pass: !rpBad.length && !decBad.length, detail: rpBad.concat(decBad).map(([i]) => `"${i}" salah`).join('; ') || `${rp.length + dec.length} kasus` });

    // 6. format tampilan placeholder vs angka
    out.push({ name: 'Format: harga/tanggal null → "[ISI HARGA]" / "[ISI TANGGAL]"; angka → Rp1.250.000, tanggal Indonesia',
        pass: formatHarga(null) === '[ISI HARGA]' && formatHarga(1250000) === 'Rp1.250.000' && formatTanggal(null) === '[ISI TANGGAL]'
            && formatTanggal('2027-08-17') === '17 Agustus 2027' && parseIsoDate('2027-13-01') === null,
        detail: `${formatHarga(1250000)}, ${formatTanggal('2027-08-17')}` });

    // 7. deep link
    const nums = ['01', '02', '03', '04', '05', '06', '07', '08'];
    const dl = [
        [parseDeepLink('?room=03&time=16:30', nums), { room: '03', minutes: 990 }],
        [parseDeepLink('?room=3', nums), { room: '03', minutes: null }],
        [parseDeepLink('?time=7.05', nums), { room: null, minutes: 425 }],
        [parseDeepLink('?room=09&time=25:00', nums), { room: null, minutes: null }],
        [parseDeepLink('?room=abc&time=12:60', nums), { room: null, minutes: null }],
        [parseDeepLink('?uji&room=08', nums), { room: '08', minutes: null }],
    ];
    const share = shareLink('03', 990.4, { origin: 'http://127.0.0.1:8123', pathname: '/' });
    out.push({ name: 'Deep link: ?room=03 / ?time=16:30 diurai, nilai salah diabaikan; tautan bagikan ?room=03&time=16:30',
        pass: dl.every(([a, b]) => J(a) === J(b)) && share === 'http://127.0.0.1:8123/?room=03&time=16:30',
        detail: `${dl.map(([a]) => J(a)).join(' ')} · ${share}` });

    // 8. store: override per field, ekspor/impor, reset (tanpa localStorage)
    const st = createRoomStore(sampleData(), { persist: false });
    let events = 0;
    st.onChange(() => events++);
    st.update('02', { price_month: 1100000, status: 'dipesan', type: 'Single' });
    const ov1 = st.overrides;
    const exp = st.exportData();
    const imp = createRoomStore(sampleData(), { persist: false });
    const ri = imp.importData(JSON.parse(JSON.stringify(exp)));
    const badImp = imp.importData({ rooms: [{ number: '01', status: 'x' }] });
    st.reset();
    out.push({ name: 'roomStore: override hanya field yang berubah; ekspor → impor identik; impor tidak sah ditolak utuh; reset ke bawaan',
        pass: J(ov1.rooms) === J({ '02': { price_month: 1100000, status: 'dipesan' } }) && st.get('02').price_month === null
            && ri.ok && imp.get('02').price_month === 1100000 && imp.get('02').status === 'dipesan' && !badImp.ok && imp.get('02').status === 'dipesan'
            && events === 2 && exp.rooms.length === 3,
        detail: `override ${J(ov1.rooms)}; impor ${ri.ok ? 'ok' : ri.errors}; impor salah: ${badImp.errors.slice(0, 2).join('; ')}; event ${events}` });

    return out;
}
