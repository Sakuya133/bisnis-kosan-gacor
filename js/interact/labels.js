export const ASSET_LABELS = {
    ac_split: 'AC Split',
    bak_putih: 'Bak Mandi',
    bath_mat: 'Keset Kamar Mandi',
    bed_double: 'Kasur Double',
    bed_single: 'Kasur Single',
    chair: 'Kursi',
    desk: 'Meja Belajar',
    gentong: 'Gentong Air',
    headboard_panel: 'Panel Kepala Ranjang',
    nightstand: 'Nakas',
    shelf_floating: 'Rak Gantung',
    shower_column: 'Shower',
    shower_glass: 'Shower (Partisi Kaca)',
    toilet_duduk: 'Kloset Duduk',
    toilet_jongkok: 'Kloset Jongkok',
    wall_shelf: 'Rak Dinding',
    wardrobe_2door: 'Lemari 2 Pintu',
    wardrobe_sliding: 'Lemari Geser',
    wardrobe_tall: 'Lemari Tinggi',
};

export function labelFor(assetName) {
    return ASSET_LABELS[assetName] || assetName;
}

export const DOOR_LABELS = {
    room: 'pintu kamar',
    bath: 'pintu kamar mandi',
    exit: 'pintu keluar',
};
