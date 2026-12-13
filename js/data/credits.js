// Kredit (Fase I) — ditampilkan di menu Kredit.
// Isian "[isi …]" belum ada di dokumen repo: lengkapi oleh tim (jangan dikarang).
export const CREDITS = {
    judul: 'Bisnis Kosan Gacor — Virtual Tour Kos',

    tim: [
        { nama: 'Gusde', peran: '[isi peran]' },
        { nama: 'Jorrel', peran: 'Material & tekstur di Three.js (export/HANDOFF.md)' },
        { nama: 'Andra', peran: '[isi peran]' },
        { nama: 'Ami', peran: '[isi peran]' },
    ],

    aset: [
        { nama: 'Kit arsitektur kos — shell kamar, koridor, eksterior (export/*.glb)', sumber: 'Dibuat tim di Blender (ekspor glTF Blender I/O 5.3)', lisensi: 'Milik tim' },
        { nama: 'Perabot kamar (assets/bedroom/*.glb): kasur single & double, lemari, meja, kursi, nakas, rak, AC, gorden, jendela, saklar', sumber: '[isi sumber]', lisensi: '[isi lisensi]' },
        { nama: 'Perabot kamar mandi (assets/bathroom/*.glb): kloset duduk & jongkok, shower, gayung, baskom', sumber: '[isi sumber]', lisensi: '[isi lisensi]' },
        { nama: 'Tekstur kain di dalam GLB kasur (nama berkas Fabric007 / Fabric055)', sumber: 'Pola nama seperti ambientCG — [konfirmasi sumber]', lisensi: '[CC0 bila benar dari ambientCG — konfirmasi]' },
        { nama: 'Karakter Soldier.glb', sumber: 'Contoh three.js (tekstur bernama "vanguard") — [konfirmasi sumber]', lisensi: '[isi lisensi]' },
        { nama: 'Tekstur prosedural: ubin, kayu, granit, plester, 3 wallpaper, 4 seprai', sumber: 'Dibuat dengan kode (js/world/textures.js), tanpa foto', lisensi: 'Bagian dari proyek' },
    ],

    pustaka: [
        { nama: 'three.js r163', lisensi: 'MIT', ket: 'termasuk addon GLTFLoader, Octree, Capsule, BufferGeometryUtils, OrbitControls, Sky (model langit Preetham), RectAreaLightUniformsLib (di-vendor di vendor/three/)' },
        { nama: 'lil-gui', lisensi: 'MIT', ket: 'panel debug (tombol G)' },
        { nama: 'stats.js', lisensi: 'MIT', ket: 'tampilan FPS (Pengaturan)' },
        { nama: 'SunCalc v2.1.4 (Volodymyr Agafonkin)', lisensi: 'BSD-2-Clause', ket: 'posisi matahari & bulan, fase bulan (vendor/suncalc/, lisensi di vendor/suncalc/LICENSE)' },
        { nama: 'N8AO 2.1.1 (N8python)', lisensi: 'CC0 1.0', ket: 'ambient occlusion layar, Step 4 F1 (vendor/n8ao/, berkas LICENSE = CC0; package.json menulis ISC)' },
        { nama: 'nipplejs 1.0.4 (Yoann Moinet)', lisensi: 'MIT', ket: 'joystick layar sentuh, Step 4 F8 (vendor/nipplejs/, lisensi di vendor/nipplejs/LICENSE)' },
        { nama: 'three.js addon postprocessing r163', lisensi: 'MIT', ket: 'EffectComposer, Pass, ShaderPass, OutputPass, FXAAShader, CopyShader (vendor/three/addons/postprocessing & shaders)' },
    ],

    referensi: [
        { topik: 'Tata letak perabot (layoutPlanner, simulated annealing)', sumber: 'Yu dkk. 2011, "Make it Home: Automatic Optimization of Furniture Arrangement", ACM TOG 30(4), doi:10.1145/2010324.1964981' },
        { topik: 'Suku biaya tata letak', sumber: 'Merrell dkk. 2011, "Interactive Furniture Layout Using Interior Design Guidelines", ACM TOG 30(4)' },
        { topik: 'Tata letak berbasis batasan & aset', sumber: 'Holodeck (Yang dkk., CVPR 2024), arXiv:2312.09067' },
        { topik: 'Interior prosedural', sumber: 'Infinigen Indoors (Raistrick dkk., CVPR 2024), arXiv:2406.11824' },
        { topik: 'Pembanding generator berbasis batasan', sumber: 'Karth & Smith 2017, "WaveFunctionCollapse is Constraint Solving in the Wild", FDG 2017' },
        { topik: 'Kapsul + Octree, substep fisika, pointer lock', sumber: 'Contoh three.js games_fps dan misc_controls_pointerlock' },
        { topik: 'Gerak karakter vs geometri (pembanding)', sumber: 'three-mesh-bvh, contoh characterMovement' },
        { topik: 'Performa (draw call, gabung mesh, bayangan)', sumber: 'Discover three.js — Tips and Tricks' },
        { topik: 'Kamera third person', sumber: 'Godot SpringArm3D (spring arm)' },
        { topik: '[lengkapi topik]', sumber: 'Undersander 2013 — [lengkapi judul & sumber]' },
        { topik: 'Kustomisasi warna/material per objek', sumber: 'Codrops 2019, "How to Build a Color Customizer App for a 3D Model with Three.js"' },
        { topik: 'Skala arsitektur (pintu 110–140 cm)', sumber: 'World of Level Design — panduan skala' },
        { topik: 'Langit siang (Step 3)', sumber: 'Preetham, Shirley & Smits 1999, "A Practical Analytic Model for Daylight", SIGGRAPH \'99, doi:10.1145/311535.311545; implementasi three.js examples/jsm/objects/Sky.js' },
        { topik: 'Suhu warna cahaya (Kelvin → RGB)', sumber: 'Tanner Helland 2012, "How to Convert Temperature (K) to RGB: Algorithm and Sample Code", tannerhelland.com' },
        { topik: 'Env map PMREM tanpa regenerasi tiap frame', sumber: 'Forum three.js: "Bad performances when animating a PMREMGenerator environment" (discourse.threejs.org/t/48043)' },
        { topik: 'Isi cahaya jendela (RectAreaLight three.js, Step 3 L4)', sumber: 'Heitz, Dupuy, Hill & Neubelt 2016, "Real-Time Polygonal-Light Shading with Linearly Transformed Cosines", ACM TOG 35(4) (SIGGRAPH 2016)' },
        { topik: 'Berkas cahaya geometri sebagai pengganti god rays (Step 3 L5)', sumber: 'Forum three.js: "How do I get dynamic realistic sun rays in WebGPU?" (discourse.threejs.org/t/66430)' },
        { topik: 'Analisis jam sinar matahari per kamar (Step 3 L6)', sumber: 'Building Sunlight Simulator (SeanWong17, github.com/SeanWong17/building-sunlight-simulator) — raycast titik sampel tiap 6 menit; SunForm (JakeWhiteArchitecture, github.com/JakeWhiteArchitecture/sunform)' },
        { topik: 'Gaussian splat (Step 4 F6)', sumber: 'Kerbl, Kopanas, Leimkühler & Drettakis 2023, "3D Gaussian Splatting for Real-Time Radiance Field Rendering", ACM TOG 42(4) (SIGGRAPH 2023)' },
        { topik: 'Proyeksi kovarians ke layar (EWA, Step 4 F6)', sumber: 'Zwicker, Pfister, van Baar & Gross 2002, "EWA Splatting", IEEE TVCG 8(3)' },
        { topik: 'Format .splat & renderer WebGL rujukan (Step 4 F6)', sumber: 'antimatter15/splat (Kevin Kwok), MIT — convert.py & main.js dibaca untuk tata letak 32 byte dan tekstur kovarians; kode tidak disalin (github.com/antimatter15/splat)' },
        { topik: 'Format SPZ Scaniverse (panduan capture)', sumber: 'Niantic, nianticlabs/spz (MIT) dan pengumuman scaniverse.com/news/spz-gaussian-splat-open-source-file-format' },
        { topik: 'Sampel permukaan data uji sintetis (alat)', sumber: 'Deret R2: Martin Roberts 2018, "The Unreasonable Effectiveness of Quasirandom Sequences" (extremelearning.com.au); peta persegi → segitiga: Eric Heitz 2019, "A Low-Distortion Map Between Triangle and Square"' },
        { topik: 'Penetrasi sinar langsung lewat bukaan', sumber: 'RadVR — "A 6DOF Virtual Reality Daylighting Analysis Tool", arXiv:1907.01652' },
        { topik: 'Jumlah lampu tetap, kompilasi ulang shader, frustum bayangan (Step 3)', sumber: 'Discover three.js — Tips and Tricks (discoverthreejs.com/tips-and-tricks)' },
        { topik: 'Alternatif melubangi dinding untuk jendela (dipertimbangkan, tidak dipakai)', sumber: 'three-bvh-csg (Garrett Johnson, github.com/gkjohnson/three-bvh-csg)' },
        { topik: 'Bocor cahaya bayangan di sambungan dinding (penghalang tebal, bias)', sumber: 'Forum three.js: "Directional light shadow weird edges / light leaks inside" (discourse.threejs.org/t/62402)' },
    ],

    ai: [
        'Kode, alat uji headless, dan laporan Step 2 dikerjakan bersama asisten AI (agen coding di terminal) dari prompt fase A–J yang disiapkan tim.',
        'Setiap fase diverifikasi otomatis (Chrome headless dengan GPU asli, console 0 error, uji collision/layout/kamera/kustomisasi/menu) dan lewat screenshot yang ditinjau.',
        'Rasa kontrol, kenyamanan kamera, dan estetika tetap perlu dicek manusia. Rincian per fase: docs/AI_USAGE.md.',
    ],
};

export const CONTROL_HINTS = [
    ['WASD', 'jalan (Shift = lari)'],
    ['Mouse', 'lihat · roda = jarak kamera'],
    ['Klik', 'kunci kursor · tahan-lepas = lempar bola'],
    ['E', 'pintu, saklar, info perabot, cat & seprai'],
    ['V', 'first / third person'],
    ['R', 'acak ulang isi kamar'],
    ['L', 'denah 2D kamar (overlay)'],
    ['T', 'panel waktu (jam, kecepatan, tanggal)'],
    ['[ / ]', 'mundur / maju 30 menit'],
    ['1–4', 'di kartu profil cahaya: lihat jam 07:00 / 12:00 / 16:30 / 20:00'],
    ['F3 / F4', 'panel performa / collider'],
    ['G', 'sembunyikan panel debug'],
    ['Esc', 'menu jeda'],
];

// Step 4 (F8): petunjuk kontrol di HP/tablet (mode sentuh)
export const TOUCH_HINTS = [
    ['Kiri', 'joystick: geser ibu jari untuk jalan (tepi = lari)'],
    ['Kanan', 'usap untuk melihat sekeliling'],
    ['Interaksi', 'pintu, saklar, info perabot (sama dengan E)'],
    ['Kamera', 'first / third person (sama dengan V)'],
    ['Kamar / Waktu', 'kartu kamar di dalam kamar, panel waktu di luar'],
    ['☰ Menu', 'menu jeda: Denah 3D, Daftar Kamar, Pengaturan'],
];
