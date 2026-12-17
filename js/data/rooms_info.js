// Info tipe kamar untuk tooltip Denah 3D. Tipe mengikuti export/rooms.json (lantai 2 = salinan lantai 1).
// Harga tidak ditulis di sini (jangan mengarang harga).
export const ROOM_TYPES = {
    Single: { label: 'Single', kasur: '1 kasur single' },
    SinglePlus: { label: 'Single Plus', kasur: '1 kasur single + meja & lemari besar' },
    Double: { label: 'Double', kasur: 'kasur untuk 2 orang' },
    Twin: { label: 'Twin', kasur: '2 kasur single' },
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

export function roomInfo(number) {
    const r = ROOMS_INFO[number];
    if (!r) return null;
    const t = ROOM_TYPES[r.tipe] || { label: r.tipe, kasur: '' };
    return { number, tipe: r.tipe, label: t.label, kasur: t.kasur, catatan: r.catatan || '' };
}
