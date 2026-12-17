// Info kamar untuk Denah 3D (hover) — Fase I.
// Tipe kamar mengikuti export/rooms.json (lantai 2 = salinan lantai 1, kamar k+4 di atas kamar k).
// HARGA ADALAH CONTOH untuk demo virtual tour: ganti dengan harga sewa sebenarnya sebelum dipakai.
export const ROOM_TYPES = {
    Single: { label: 'Single', harga: 1200000, kasur: '1 kasur single' },
    SinglePlus: { label: 'Single Plus', harga: 1400000, kasur: '1 kasur single + meja & lemari besar' },
    Double: { label: 'Double', harga: 1650000, kasur: 'kasur untuk 2 orang' },
    Twin: { label: 'Twin', harga: 1800000, kasur: '2 kasur single' },
};

export const ROOMS_INFO = {
    '01': { tipe: 'Twin', catatan: 'Pintu keluar langsung ke halaman' },
    '02': { tipe: 'Single' },
    '03': { tipe: 'Double' },
    '04': { tipe: 'SinglePlus', catatan: 'Paling dekat tangga' },
    '05': { tipe: 'Twin', catatan: 'Lantai 2, di atas kamar 01' },
    '06': { tipe: 'Single', catatan: 'Lantai 2' },
    '07': { tipe: 'Double', catatan: 'Lantai 2' },
    '08': { tipe: 'SinglePlus', catatan: 'Lantai 2, paling dekat tangga' },
};

export const FASILITAS_UMUM = ['KM dalam', 'AC', 'lemari', 'meja belajar', 'listrik token'];

export function formatRupiah(n) {
    return 'Rp ' + Math.round(n).toLocaleString('id-ID');
}

export function roomInfo(number) {
    const r = ROOMS_INFO[number];
    if (!r) return null;
    const t = ROOM_TYPES[r.tipe] || { label: r.tipe, harga: 0, kasur: '' };
    return { number, tipe: r.tipe, label: t.label, harga: r.harga || t.harga, kasur: t.kasur, catatan: r.catatan || '' };
}
