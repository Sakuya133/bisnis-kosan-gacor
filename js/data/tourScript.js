// Step 4 (F5): naskah tur sinematik (75 detik). Murni data, dibaca js/tour/cinematic.js.
//
// SHOTS: titik kamera berurutan + waktu tibanya (s). Posisi & arah pandang tiap titik DIHITUNG dari objek dunia
//   (spawn, koridor, pintu kamar ROOM, kamar mandi, jendela terbesar, pintu keluar, pusat denah), lihat shotPoses()
//   di cinematic.js. Kamera mengikuti CatmullRomCurve3 lewat semua posisi; arah pandang mengikuti kurva TERPISAH
//   lewat semua titik target. Waktu → parameter kurva lewat interpolasi kubik monoton (mulai & berhenti halus).
// TIME: [detik, menit] — jam dunia, diinterpolasi smoothstep antar-titik (07:00 → 16:30 → 20:00).
// WEATHER: [detik, cuaca] — cuaca diganti saat detik itu terlewati (transisi cuaca 7 s).
// DOORS: pintu kamar ROOM yang dibuka/ditutup (jenis dari world.doors: room / bath / exit; open bawaan true).
//   Pintu kamar 01 membuka ke dalam dan menutupi jendela selatan, jadi ditutup lagi setelah kamera masuk.
// CARD: kartu harga kamar tampil di rentang ini.
// CAPTIONS: teks bawah layar. Token {…} diisi dari data nyata saat tur dimulai:
//   {lantai} {jumlah_kamar} {kamar} {tipe} {fasilitas} {fasilitas_km} {harga} {status} {sinar}
//   Harga & fasilitas dari roomStore (placeholder "[ISI HARGA]" bila pemilik belum mengisi), {sinar} dari analisis
//   jam sinar Step 3 (selalu untuk langit cerah). Jangan menulis klaim yang tidak ada datanya.

export const TOUR_SCRIPT = {
    DURATION: 75,
    ROOM: '01',
    SHOTS: [
        { id: 'halaman', t: 0 },
        { id: 'masuk', t: 6 },
        { id: 'koridor', t: 11 },
        { id: 'pintu', t: 15 },
        { id: 'pintu_tahan', t: 17.5 },
        { id: 'ambang', t: 20 },
        { id: 'kamar', t: 24 },
        { id: 'kamar_geser', t: 28.5 },
        { id: 'km', t: 31.5 },
        { id: 'km_dekat', t: 35 },
        { id: 'jendela', t: 39 },
        { id: 'jendela_dekat', t: 48 },
        { id: 'pintu_keluar', t: 51.5 },
        { id: 'luar', t: 55 },
        { id: 'luar_balik', t: 61 },
        { id: 'naik', t: 67 },
        { id: 'denah', t: 75 },
    ],
    TIME: [[0, 420], [39.5, 420], [47.5, 990], [52, 990], [59, 1200]],
    WEATHER: [[0, 'cerah'], [60, 'hujan']],
    DOORS: [
        { at: 15.3, kind: 'room' },
        { at: 25.5, kind: 'room', open: false },
        { at: 29.5, kind: 'bath' },
        { at: 49.8, kind: 'exit' },
    ],
    CARD: { from: 21, to: 29.5 },
    CAPTIONS: [
        { from: 0.5, to: 6, text: 'Kos {lantai} lantai dengan {jumlah_kamar} kamar.' },
        { from: 6.5, to: 14, text: 'Koridor beratap menghubungkan semua kamar; tangga ada di ujung koridor.' },
        { from: 14.5, to: 20, text: 'Kamar {kamar} · tipe {tipe}.' },
        { from: 20.5, to: 29.5, text: 'Fasilitas: {fasilitas}.' },
        { from: 30, to: 37.5, text: 'Kamar mandi dalam: {fasilitas_km}.' },
        { from: 38.5, to: 44, text: '{sinar}' },
        { from: 44, to: 48.5, text: 'Waktu dipercepat 07:00 → 16:30; jam sinar dihitung untuk langit cerah.' },
        { from: 52.5, to: 60, text: 'Malam hari lampu kamar menyala otomatis.' },
        { from: 61, to: 68, text: 'Cuaca bisa diganti (cerah, berawan, hujan, badai) di panel waktu, tombol T.' },
        { from: 68.5, to: 75, text: 'Lihat semua kamar, harga, dan status di Denah 3D.' },
    ],
};
