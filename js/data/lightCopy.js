// Step 3 (L6): aturan teks rekomendasi "Profil Cahaya Kamar" dari dua hasil analisis:
//   sun   = sunAnalysis.get(n, tanggal)  → jam sinar matahari langsung per kamar (raycast tiap 6 menit)
//   meter = lightMeter.get(n, tanggal)   → indeks terang relatif 0–100 di 07:00/12:00/16:30/20:00 (boleh null:
//                                           belum diukur)
// Semua kalimat ada di sini supaya mudah disunting tim konten tanpa menyentuh logika.
import { formatInterval } from '../lighting/sunAnalysis.js';

export const LIGHT_COPY = {
    disclaimer: 'Indeks relatif hasil render, bukan lux.',
    meterTitle: 'Terang di dalam kamar',
    sunTitle: 'Sinar matahari langsung',
    // kalimat utama per periode dominan ({iv} = interval sinar langsung pada periode itu)
    sun: {
        pagi: 'Kena matahari pagi {iv} → kamar cepat terang & hangat di pagi hari, lebih sejuk menjelang sore. Cocok untuk yang suka bangun pagi.',
        siang: 'Kena matahari siang {iv} → terang di tengah hari, tetapi bisa terasa panas; tirai membantu.',
        sore: 'Kena matahari sore {iv} → siang hari cenderung lebih hangat. Cocok untuk yang kuliah pagi.',
    },
    // dua periode sama kuat (label "Siang & Sore" dsb.)
    sunMulti: 'Kena matahari {periods} {iv} → kamar terang hampir sepanjang hari dan bisa terasa hangat; tirai membantu.',
    noSun: {
        dim: 'Tidak kena sinar langsung → sejuk, butuh lampu di siang hari.',
        ok: 'Tidak kena sinar langsung → sejuk; siang hari tetap cukup terang dari cahaya langit.',
        unknown: 'Tidak kena sinar langsung → sejuk; siang hari mungkin butuh lampu.',
    },
    // jendela lain yang kena sinar di periode berbeda dari kalimat utama
    otherWindow: '{window} juga kena sinar {iv}.',
    // saran dari pengukur terang
    meter: {
        noonDim: 'Siang hari terasa {label} → nyalakan lampu untuk membaca atau bekerja.',
        noonBright: 'Siang hari {label} tanpa lampu.',
        nightDim: 'Malam hari lampu kamar terasa {label}; tambahkan lampu meja bila perlu.',
    },
    periodNames: { pagi: 'pagi', siang: 'siang', sore: 'sore' },
    pending: 'Mengukur terang kamar…',
};

const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));

// interval yang beririsan dengan periode tertentu (menit lokal)
function intervalsIn(sun, keys, periods) {
    const ranges = keys.map((k) => periods.find((p) => p[0] === k)).filter(Boolean);
    const first = periods[0][1], last = periods[periods.length - 1][2];
    return sun.intervals.filter((iv) => ranges.some(([, a, b]) => {
        const lo = a === first ? -Infinity : a, hi = b === last ? Infinity : b;   // sebelum 06:00 / sesudah 18:00 ikut
        return iv.to >= lo && iv.from < hi;
    }));
}

// Hasil: { headline, lines[], label, meterLine, disclaimer }
export function buildLightCopy(sun, meter, { periods, meterLabels } = {}) {
    const C = LIGHT_COPY;
    const out = { headline: '', lines: [], label: sun ? sun.label : '', meterLine: '', disclaimer: C.disclaimer };
    if (!sun) return out;
    const P = periods || [['pagi', 360, 600], ['siang', 600, 840], ['sore', 840, 1080]];
    const noon = meter ? meter.values.find((v) => v.min === 720) : null;
    const night = meter ? meter.values.find((v) => v.min === 1200) : null;
    const labels = (meterLabels || [[0, 'Gelap'], [20, 'Redup'], [40, 'Cukup'], [65, 'Terang']]).map((l) => l[1]);
    const dimLabels = labels.slice(0, 2);                       // Gelap, Redup

    if (!sun.main) {
        out.headline = !noon ? C.noSun.unknown : dimLabels.includes(noon.label) ? C.noSun.dim : C.noSun.ok;
    } else {
        const ivs = intervalsIn(sun, sun.keys, P);
        const iv = (ivs.length ? ivs : sun.intervals).map(formatInterval).join(', ');
        out.headline = sun.keys.length > 1
            ? fill(C.sunMulti, { periods: sun.keys.map((k) => C.periodNames[k]).join('–'), iv })
            : fill(C.sun[sun.main], { iv });
        // jendela yang menambah sinar di luar interval kalimat utama (hanya bagian yang belum disebut)
        const inHead = (x) => ivs.some((y) => x.from >= y.from && x.to <= y.to);
        for (const w of sun.windows) {
            const extra = w.intervals.filter((x) => !inHead(x));
            if (!extra.length) continue;
            out.lines.push(fill(C.otherWindow, { window: w.label.charAt(0).toUpperCase() + w.label.slice(1), iv: extra.map(formatInterval).join(', ') }));
        }
    }
    if (meter) {
        out.meterLine = meter.values.map((v) => `${v.clock} ${v.label} ${v.index}`).join(' · ');
        if (noon && sun.main !== null && dimLabels.includes(noon.label)) out.lines.push(fill(C.meter.noonDim, { label: noon.label.toLowerCase() }));
        else if (noon && noon.label === labels[labels.length - 1]) out.lines.push(fill(C.meter.noonBright, { label: noon.label.toLowerCase() }));
        if (night && dimLabels.includes(night.label)) out.lines.push(fill(C.meter.nightDim, { label: night.label.toLowerCase() }));
    }
    return out;
}
