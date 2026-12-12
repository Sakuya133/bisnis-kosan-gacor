import {
    SUS_ITEMS, KOS_ITEMS, susScore, interpret, summarize, toCSV, fromCSV, parseCSVRows, mergeResponses, validateResponse,
    itemContribution, CSV_HEADER,
} from './sus.js';

// Uji unit SUS (Step 4, F4). Murni. Dijalankan test.html dan grup 'sus' di tools/selftest.mjs.
const near = (a, b, eps = 1e-9) => a !== null && b !== null && Math.abs(a - b) < eps;
const resp = (id, sus, extra = {}) => ({ id, at: '2026-12-12T10:00:00.000Z', role: 'calon', sus, kos: [4, null, 5], comment: '', ...extra });

export function runSusTests() {
    const out = [];

    // 1. rumus skor
    const cases = [
        [[3, 3, 3, 3, 3, 3, 3, 3, 3, 3], 50, 'semua netral'],
        [[5, 1, 5, 1, 5, 1, 5, 1, 5, 1], 100, 'terbaik'],
        [[1, 5, 1, 5, 1, 5, 1, 5, 1, 5], 0, 'terburuk'],
        [[4, 2, 4, 2, 4, 2, 4, 2, 4, 2], 75, 'setuju positif / tidak setuju negatif'],
        [[5, 3, 3, 3, 3, 3, 3, 3, 3, 3], 55, 'butir 1 (ganjil) = jawaban − 1'],
        [[3, 1, 3, 3, 3, 3, 3, 3, 3, 3], 55, 'butir 2 (genap) = 5 − jawaban'],
        [[5, 5, 5, 5, 5, 5, 5, 5, 5, 5], 50, 'semua 5 (pola asal-isi)'],
        [[5, 1, 4, 2, 5, 1, 4, 2, 5, 1], 90, 'campuran'],
    ];
    const bad = cases.filter(([a, s]) => susScore(a) !== s);
    out.push({ name: 'susScore: ganjil = skor − 1, genap = 5 − skor, jumlah × 2,5 (8 kasus, termasuk yang membedakan ganjil/genap tertukar)',
        pass: !bad.length, detail: bad.length ? bad.map(([a, s, k]) => `${k}: ${susScore(a)} ≠ ${s}`).join('; ') : cases.map(([, s, k]) => `${k} ${s}`).join(', ') });

    // 2. masukan tidak sah
    const invalid = [[3, 3, 3], [3, 3, 3, 3, 3, 3, 3, 3, 3, 6], [3, 3, 3, 3, 3, 3, 3, 3, 3, 0], [3, 3, 3, 3, 3, 3, 3, 3, 3, 2.5], null, [3, 3, 3, 3, 3, 3, 3, 3, 3, '3']];
    out.push({ name: 'susScore: jawaban kurang dari 10, di luar 1–5, pecahan, atau teks → null',
        pass: invalid.every((a) => susScore(a) === null), detail: invalid.map((a) => String(susScore(a))).join(', ') });

    // 3. kontribusi per butir & interpretasi
    out.push({ name: 'Kontribusi per butir (0–4) dan interpretasi: ≥ 68 di atas rata-rata, 50–68 di bawah rata-rata, < 50 perlu perbaikan besar',
        pass: itemContribution(1, 5) === 4 && itemContribution(2, 5) === 0 && itemContribution(10, 1) === 4 && itemContribution(9, 1) === 0
            && interpret(68).key === 'atas' && interpret(67.5).key === 'bawah' && interpret(50).key === 'bawah' && interpret(47.5).key === 'buruk' && interpret(null).key === 'na',
        detail: `68 → ${interpret(68).label}; 67,5 → ${interpret(67.5).label}; 47,5 → ${interpret(47.5).label}` });

    // 4. ringkasan: rata-rata, SD sampel (n − 1), per butir, per peran
    const rs = [
        resp('a', [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]),                                  // 50
        resp('b', [4, 2, 4, 2, 4, 2, 4, 2, 4, 2], { role: 'penyewa', comment: 'oke' }), // 75
        resp('c', [5, 1, 5, 1, 5, 1, 5, 1, 5, 1], { kos: [5, 5, 5] }),               // 100
        { id: 'rusak', sus: [1, 2] },
    ];
    const s = summarize(rs);
    out.push({ name: 'summarize: n, rata-rata, SD sampel, min–maks, rata-rata per butir & kontribusi, butir kos (abaikan kosong), peran, komentar; respons rusak dihitung terpisah',
        pass: s.n === 3 && s.invalid === 1 && near(s.mean, 75) && near(s.sd, 25) && s.min === 50 && s.max === 100 && s.interpretation.key === 'atas'
            && near(s.perItem[0].mean, 4) && near(s.perItem[1].contribution, 3) && near(s.perKos[0].mean, 13 / 3) && s.perKos[1].n === 1
            && s.byRole.calon === 2 && s.byRole.penyewa === 1 && s.comments.length === 1,
        detail: `n ${s.n} (+${s.invalid} rusak), rata-rata ${s.mean}, SD ${s.sd}, ${s.min}–${s.max}; butir 1 ${s.perItem[0].mean}; kos1 ${s.perKos[0].mean.toFixed(2)}` });

    // 5. CSV: pulang-pergi dengan koma, kutip, baris baru, BOM; kolom urutan bebas; skor dihitung ulang
    const tricky = resp('x1', [4, 2, 4, 2, 4, 2, 4, 2, 4, 2], { comment: 'bagus, tapi "lambat"\nbaris 2' });
    const csv = toCSV([tricky, rs[0]]);
    const back = fromCSV('﻿' + csv);
    const rows = parseCSVRows(csv);
    const reorder = [rows[0].slice().reverse(), ...rows.slice(1).map((r) => r.slice().reverse())].map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
    const back2 = fromCSV(reorder);
    out.push({ name: 'CSV (RFC 4180): ekspor → impor identik (koma, kutip ganda, baris baru di komentar, BOM UTF-8, urutan kolom bebas)',
        pass: back.errors.length === 0 && JSON.stringify(back.responses[0]) === JSON.stringify(tricky) && back.responses.length === 2
            && rows[0].join(',') === CSV_HEADER.join(',') && rows[1][CSV_HEADER.indexOf('skor_sus')] === '75' && back2.responses.length === 2
            && back2.responses[0].comment === tricky.comment && csv.includes('\r\n'),
        detail: `header ${rows[0].length} kolom; komentar "${back.responses[0] && back.responses[0].comment.replace('\n', '⏎')}"; urutan terbalik → ${back2.responses.length} respons` });

    // 6. CSV salah: kolom hilang, nilai di luar skala, kutip tak tertutup; gabung tanpa duplikat
    const noCol = fromCSV('id,waktu\n1,2\n');
    const outOfScale = fromCSV(csv.replace(/,75,/, ',75,').replace('x1,2026-12-12T10:00:00.000Z,calon,4', 'x1,2026-12-12T10:00:00.000Z,calon,9'));
    const unclosed = fromCSV('id,"waktu\n');
    const m1 = mergeResponses([rs[0]], back.responses);
    out.push({ name: 'CSV salah ditolak dengan pesan (kolom hilang, nilai 9, kutip tak tertutup); gabung CSV melewati id ganda',
        pass: /kolom tidak ada/.test(noCol.errors[0] || '') && outOfScale.errors.length === 1 && /baris 2/.test(outOfScale.errors[0]) && outOfScale.responses.length === 1
            && /kutip/.test(unclosed.errors[0] || '') && m1.added === 1 && m1.duplicates === 1 && m1.merged.length === 2 && validateResponse(rs[3]).length > 0,
        detail: `${noCol.errors[0]} | ${outOfScale.errors[0]} | ${unclosed.errors[0]} | gabung +${m1.added}, ganda ${m1.duplicates}` });

    // 7. teks butir: placeholder Indonesia + teks asli Brooke, butir kos terpisah dari skor
    out.push({ name: 'Butir SUS: teks Indonesia = placeholder "[ISI DARI SHARFINA & SANTOSO 2016 — butir n]" + teks asli Brooke (1996); 3 butir kos di luar skor SUS',
        pass: SUS_ITEMS.length === 10 && SUS_ITEMS.every((it, i) => it.id_text === `[ISI DARI SHARFINA & SANTOSO 2016 — butir ${i + 1}]` && it.en.length > 20)
            && KOS_ITEMS.length === 3 && SUS_ITEMS[2].en === 'I thought the system was easy to use.',
        detail: `${SUS_ITEMS[0].id_text} / "${SUS_ITEMS[0].en}"` });

    return out;
}
