import { CONFIG } from '../config.js';
import { TOUR_SCRIPT } from '../data/tourScript.js';
import { monotoneMap, keyValueAt, stepValueAt, doorStateAt, captionAt, fillTokens, pickMime, fmtSec } from './cinematic.js';

// Uji unit tur sinematik (Step 4, F5). Murni (tanpa renderer). Dijalankan test.html dan grup 'tur' di tools/selftest.mjs.
export function runTourTests() {
    const out = [];
    const S = TOUR_SCRIPT;

    // 1. naskah: 75 s, titik urut naik, mulai 0 & selesai tepat di DURATION, urutan sesuai spesifikasi
    const ts = S.SHOTS.map((s) => s.t);
    const ids = S.SHOTS.map((s) => s.id);
    const order = ['halaman', 'masuk', 'koridor', 'pintu', 'kamar', 'km', 'jendela', 'pintu_keluar', 'luar', 'denah'];
    const idx = order.map((id) => ids.indexOf(id));
    out.push({ name: 'Naskah: 75 s, waktu titik naik tegas dari 0 sampai 75, urutan halaman → koridor → pintu → kamar → KM → jendela → keluar → denah',
        pass: S.DURATION === 75 && ts[0] === 0 && ts[ts.length - 1] === S.DURATION && ts.every((t, i) => i === 0 || t > ts[i - 1])
            && idx.every((v, i) => v >= 0 && (i === 0 || v > idx[i - 1])),
        detail: `${S.SHOTS.length} titik · ${ids.join(' → ')}` });

    // 2. pemetaan waktu → indeks: monoton, melewati tiap titik tepat waktunya, kemiringan 0 di awal & akhir
    const map = monotoneMap(ts);
    const samples = [];
    for (let t = 0; t <= S.DURATION; t += 0.05) samples.push(map(t));
    const mono = samples.every((v, i) => i === 0 || v >= samples[i - 1] - 1e-12);
    const hits = ts.every((t, i) => Math.abs(map(t) - i) < 1e-9);
    const startSlope = (map(0.01) - map(0)) / 0.01, midSlope = (map(30.01) - map(30)) / 0.01;
    const endSlope = (map(S.DURATION) - map(S.DURATION - 0.01)) / 0.01;
    out.push({ name: 'Waktu → titik jalur: kubik monoton (tidak mundur, tidak melewati titik), tepat di tiap titik, mulai & berhenti halus',
        pass: mono && hits && startSlope < 0.05 * midSlope && endSlope < 0.05 * midSlope && map(-1) === 0 && map(99) === ts.length - 1,
        detail: `kemiringan awal ${startSlope.toFixed(4)}, t=30 ${midSlope.toFixed(3)}, akhir ${endSlope.toFixed(4)} titik/s` });

    // 3. jam 07:00 → 16:30 → 20:00, cuaca cerah → hujan di akhir
    const m = (t) => keyValueAt(S.TIME, t);
    const mins = [];
    for (let t = 0; t <= S.DURATION; t += 0.25) mins.push(m(t));
    out.push({ name: 'Jam tur: 07:00 → 16:30 → 20:00 tanpa mundur; cuaca cerah lalu hujan di bagian akhir',
        pass: m(0) === 420 && mins.includes(990) && m(S.DURATION) === 1200 && mins.every((v, i) => i === 0 || v >= mins[i - 1] - 1e-9)
            && stepValueAt(S.WEATHER, 0) === 'cerah' && stepValueAt(S.WEATHER, S.DURATION) === 'hujan' && S.WEATHER[S.WEATHER.length - 1][0] > S.DURATION * 0.66,
        detail: `t=0 ${m(0)} · t=47.5 ${m(47.5)} · t=75 ${m(75)} menit; hujan mulai t=${S.WEATHER[S.WEATHER.length - 1][0]} s` });

    // 4. pintu: kamar dibuka sebelum kamera masuk, ditutup lagi; KM & keluar dibuka; keadaan dari event terakhir
    const ok4 = !doorStateAt(S.DOORS, 'room', 0) && doorStateAt(S.DOORS, 'room', 16) && !doorStateAt(S.DOORS, 'room', 30)
        && doorStateAt(S.DOORS, 'bath', 31) && doorStateAt(S.DOORS, 'exit', 60) && !doorStateAt(S.DOORS, 'exit', 49);
    const enter = S.SHOTS.find((s) => s.id === 'ambang').t;
    const opened = S.DOORS.find((d) => d.kind === 'room' && d.open !== false).at;
    out.push({ name: 'Pintu: pintu kamar terbuka sebelum kamera melewati ambang, KM & pintu keluar dibuka, keadaan bisa dihitung di detik mana pun',
        pass: ok4 && opened + CONFIG.INTERACT.DOOR_TIME < enter - 1,
        detail: `buka pintu kamar ${opened} s, lewat ambang ${enter} s` });

    // 5. caption: tidak tumpang tindih, dalam rentang tur; token diisi, token kosong → caption dilewati
    const caps = S.CAPTIONS.slice().sort((a, b) => a.from - b.from);
    const noOverlap = caps.every((c, i) => c.from < c.to && c.to <= S.DURATION && c.from >= 0 && (i === 0 || c.from >= caps[i - 1].to));
    const filled = fillTokens('Kamar {kamar} · {harga}', { kamar: '01', harga: '[ISI HARGA] / bulan' });
    const empty = fillTokens('Fasilitas: {fasilitas}.', { fasilitas: '' });
    out.push({ name: 'Caption: urut tanpa tumpang tindih, captionAt memilih yang aktif; token {…} diisi data, token kosong → caption tidak ditampilkan',
        pass: noOverlap && captionAt(S.CAPTIONS, 2) === caps[0] && captionAt(S.CAPTIONS, -1) === null && filled === 'Kamar 01 · [ISI HARGA] / bulan' && empty === null
            && fillTokens('{tidak_ada}', {}) === null,
        detail: `${caps.length} caption · "${filled}"` });

    // 6. codec: VP9 → VP8 → bawaan; tidak ada yang didukung → null; format waktu
    const sup = (list) => (m) => list.includes(m);
    const R = CONFIG.TOUR.REC;
    out.push({ name: 'Rekam: codec VP9 dipilih bila ada, lalu VP8, lalu webm bawaan; 1920×1080 @ 60, berkas tur-kos.webm',
        pass: pickMime(R.MIME, sup(['video/webm;codecs=vp9', 'video/webm;codecs=vp8'])) === 'video/webm;codecs=vp9'
            && pickMime(R.MIME, sup(['video/webm;codecs=vp8', 'video/webm'])) === 'video/webm;codecs=vp8'
            && pickMime(R.MIME, sup(['video/webm'])) === 'video/webm' && pickMime(R.MIME, sup([])) === null
            && pickMime(R.MIME, () => { throw new Error('x'); }) === null
            && R.W === 1920 && R.H === 1080 && R.FPS === 60 && R.FILE === 'tur-kos.webm' && fmtSec(75) === '01:15' && fmtSec(-3) === '00:00',
        detail: `urutan ${R.MIME.join(' → ')}` });
    return out;
}
