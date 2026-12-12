// Step 4 (F4): System Usability Scale (SUS) — skor, ringkasan, CSV. Modul murni (tanpa DOM / localStorage).
//
// Skor SUS (Brooke 1996): 10 butir skala 1–5. Butir ganjil (1,3,5,7,9; kalimat positif) menyumbang (jawaban − 1),
// butir genap (2,4,6,8,10; kalimat negatif) menyumbang (5 − jawaban). Jumlah 0–40 dikali 2,5 → skor 0–100.
// Skor BUKAN persentase. Patokan: rata-rata ±68 (Sauro 2011, gabungan ±500 studi); < 50 = perlu perbaikan besar
// (rentang "not acceptable" Bangor, Kortum & Miller 2008).
//
// Teks butir bahasa Indonesia SENGAJA placeholder: harus diambil dari adaptasi tervalidasi Sharfina & Santoso (2016),
// bukan terjemahan karangan (docs/TODO_DATA.md). Teks asli bahasa Inggris (Brooke 1996) ditampilkan sebagai keterangan.

export const SUS_ITEMS = [
    { id: 'sus1', en: 'I think that I would like to use this system frequently.' },
    { id: 'sus2', en: 'I found the system unnecessarily complex.' },
    { id: 'sus3', en: 'I thought the system was easy to use.' },
    { id: 'sus4', en: 'I think that I would need the support of a technical person to be able to use this system.' },
    { id: 'sus5', en: 'I found the various functions in this system were well integrated.' },
    { id: 'sus6', en: 'I thought there was too much inconsistency in this system.' },
    { id: 'sus7', en: 'I would imagine that most people would learn to use this system very quickly.' },
    { id: 'sus8', en: 'I found the system very cumbersome to use.' },
    { id: 'sus9', en: 'I felt very confident using the system.' },
    { id: 'sus10', en: 'I needed to learn a lot of things before I could get going with this system.' },
].map((it, i) => ({ ...it, n: i + 1, id_text: `[ISI DARI SHARFINA & SANTOSO 2016 — butir ${i + 1}]` }));

// Pertanyaan tambahan khusus kos (buatan tim, BUKAN bagian SUS, tidak masuk skor SUS). Skala 1–5 yang sama.
export const KOS_ITEMS = [
    { id: 'kos1', text: 'Tur virtual ini membantu saya membayangkan ukuran dan tata letak kamar.' },
    { id: 'kos2', text: 'Informasi harga dan ketersediaan kamar mudah saya temukan.' },
    { id: 'kos3', text: 'Setelah tur ini, saya berminat menghubungi pemilik atau mengunjungi kos.' },
];

export const SCALE = [
    { v: 1, label: 'Sangat tidak setuju' }, { v: 2, label: 'Tidak setuju' }, { v: 3, label: 'Netral' },
    { v: 4, label: 'Setuju' }, { v: 5, label: 'Sangat setuju' },
];
export const ROLES = [
    { v: 'calon', label: 'Calon penyewa' }, { v: 'penyewa', label: 'Penyewa saat ini' },
    { v: 'pemilik', label: 'Pemilik / pengelola kos' }, { v: 'lain', label: 'Lainnya' },
];

const isLikert = (x) => Number.isInteger(x) && x >= 1 && x <= 5;

// answers: array 10 angka 1–5 (urutan butir 1..10). null bila tidak lengkap/salah.
export function susScore(answers) {
    if (!Array.isArray(answers) || answers.length !== 10 || !answers.every(isLikert)) return null;
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += i % 2 === 0 ? answers[i] - 1 : 5 - answers[i];   // i genap = butir ganjil
    return sum * 2.5;
}

// Kontribusi per butir (0–4) setelah pembalikan arah, untuk tabel per butir
export function itemContribution(n, v) { return n % 2 === 1 ? v - 1 : 5 - v; }

export function interpret(score) {
    if (score === null || score === undefined || Number.isNaN(score)) return { key: 'na', label: '-' };
    if (score >= 68) return { key: 'atas', label: 'di atas rata-rata (≥ 68)' };
    if (score >= 50) return { key: 'bawah', label: 'di bawah rata-rata (50–68): perlu perbaikan' };
    return { key: 'buruk', label: 'perlu perbaikan besar (< 50)' };
}

const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
// simpangan baku sampel (n − 1); n < 2 → null
const sd = (a) => {
    if (a.length < 2) return null;
    const m = mean(a);
    return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};

export function validateResponse(r) {
    const e = [];
    if (!r || typeof r !== 'object') return ['bukan objek'];
    if (typeof r.id !== 'string' || !r.id) e.push('id kosong');
    if (!Array.isArray(r.sus) || r.sus.length !== 10 || !r.sus.every(isLikert)) e.push('10 jawaban SUS harus 1–5');
    if (!Array.isArray(r.kos) || r.kos.length !== KOS_ITEMS.length || !r.kos.every((x) => x === null || isLikert(x))) e.push('jawaban tambahan harus 1–5 atau kosong');
    if (!ROLES.some((x) => x.v === r.role)) e.push('peran responden tidak dikenal');
    if (typeof r.comment !== 'string') e.push('komentar harus teks');
    return e;
}

export function summarize(responses) {
    const valid = responses.filter((r) => !validateResponse(r).length);
    const scores = valid.map((r) => susScore(r.sus));
    const m = mean(scores);
    const perItem = SUS_ITEMS.map((it, i) => {
        const vals = valid.map((r) => r.sus[i]);
        return { n: it.n, mean: mean(vals), contribution: mean(vals.map((v) => itemContribution(it.n, v))) };
    });
    const perKos = KOS_ITEMS.map((it, i) => {
        const vals = valid.map((r) => r.kos[i]).filter((v) => v !== null);
        return { id: it.id, mean: mean(vals), n: vals.length };
    });
    const byRole = Object.fromEntries(ROLES.map((x) => [x.v, valid.filter((r) => r.role === x.v).length]));
    return {
        n: valid.length, invalid: responses.length - valid.length,
        mean: m, sd: sd(scores), min: scores.length ? Math.min(...scores) : null, max: scores.length ? Math.max(...scores) : null,
        interpretation: interpret(m), perItem, perKos, byRole, scores,
        comments: valid.filter((r) => r.comment.trim()).map((r) => ({ role: r.role, text: r.comment.trim(), at: r.at })),
    };
}

// ---------------------------------------------------------------- CSV (RFC 4180: koma, kutip ganda, CRLF)
export const CSV_HEADER = ['id', 'waktu', 'peran', ...SUS_ITEMS.map((x) => x.id), 'skor_sus', ...KOS_ITEMS.map((x) => x.id), 'komentar'];

function csvCell(v) {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(responses) {
    const rows = [CSV_HEADER];
    for (const r of responses) {
        rows.push([r.id, r.at || '', r.role, ...r.sus, susScore(r.sus), ...r.kos.map((x) => (x === null ? '' : x)), r.comment]);
    }
    return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function parseCSVRows(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    const s = String(text).replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
            if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
            else cell += c;
        } else if (c === '"') q = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n' || c === '\r') {
            if (c === '\r' && s[i + 1] === '\n') i++;
            row.push(cell); rows.push(row); row = []; cell = '';
        } else cell += c;
    }
    if (q) throw new Error('tanda kutip tidak ditutup');
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

// CSV → { responses, errors }. Kolom dicari lewat judul (urutan bebas); skor_sus diabaikan (dihitung ulang).
export function fromCSV(text) {
    let rows;
    try { rows = parseCSVRows(text); } catch (e) { return { responses: [], errors: [`CSV rusak: ${e.message}`] }; }
    if (!rows.length) return { responses: [], errors: ['berkas kosong'] };
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const miss = CSV_HEADER.filter((h) => h !== 'skor_sus' && !head.includes(h));
    if (miss.length) return { responses: [], errors: [`kolom tidak ada: ${miss.join(', ')}`] };
    const col = (row, h) => row[head.indexOf(h)];
    const num = (v) => (v === undefined || String(v).trim() === '' ? null : Number(v));
    const responses = [], errors = [];
    rows.slice(1).forEach((row, i) => {
        const r = {
            id: (col(row, 'id') || '').trim(), at: (col(row, 'waktu') || '').trim(), role: (col(row, 'peran') || '').trim(),
            sus: SUS_ITEMS.map((x) => num(col(row, x.id))), kos: KOS_ITEMS.map((x) => num(col(row, x.id))), comment: col(row, 'komentar') || '',
        };
        const e = validateResponse(r);
        if (e.length) errors.push(`baris ${i + 2}: ${e.join('; ')}`); else responses.push(r);
    });
    return { responses, errors };
}

// gabung tanpa duplikat (id sama = respons yang sama, mis. CSV yang sama diimpor dua kali)
export function mergeResponses(base, incoming) {
    const seen = new Set(base.map((r) => r.id));
    const added = [];
    let dup = 0;
    for (const r of incoming) { if (seen.has(r.id)) dup++; else { seen.add(r.id); added.push(r); } }
    return { merged: [...base, ...added], added: added.length, duplicates: dup };
}

export function newId() {
    const rnd = (globalThis.crypto && crypto.getRandomValues) ? [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('')
        : Math.random().toString(16).slice(2, 14);
    return `r-${Date.now().toString(36)}-${rnd}`;
}
