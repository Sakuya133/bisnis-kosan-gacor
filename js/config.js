// Semua angka tuning dikumpulkan di sini (satu tempat). Modul lain mengimpor CONFIG,
// bukan menulis angka sendiri. Satuan: meter, detik, derajat bila disebut.

export const CONFIG = {
    // ---------------------------------------------------------------- arsitektur
    ARCH: {
        SCALE: 1.35,               // skala horizontal (XZ) grup arsitektur; perabot tidak diskala (Fase C)
        ROOM_PITCH: 4.0,           // jarak antar-kamar di kit (m, sebelum skala): offset kamar k = -k·PITCH·SCALE
    },

    // Fase E: lantai 2 (kamar 05–08 di atas 01–04) + tangga U di ujung utara koridor
    FLOORS: {
        COUNT: 2,
        HEIGHT: 4.1,               // jarak antar-lantai (m)
        SEED_OFFSET: 100,          // seed kamar lantai 2 = seed kamar di bawahnya + 100
        FILL_EPS: 0.005,           // kotak pengisi celah eksterior dijauhkan dari bidang lantai/plafon (z-fighting)
        BELT: { BELOW: 0.05, ABOVE: 0.05, OUT: 0.02 },   // sabuk di garis lantai antar-lantai (luar dinding)
    },
    STAIRS: {
        RISERS: 11,                // per flight; tinggi anak tangga = LANDING_Y / RISERS ≈ 0,186
        TREAD: 0.27,
        WIDTH: 1.1,
        LANDING_Y: 2.05,
        LANDING_DEPTH: 1.2,
        CORE_WALL: 0.2,            // dinding tengah di antara dua flight
        HALL_DEPTH: 1.12,          // ruang datar di kaki flight 1 (lantai 1) dan di puncak flight 2 (lantai 2)
        WALL: 0.15,                // tebal dinding menara tangga
        SLAB: 0.2,                 // tebal pelat lantai 2 di atas hall
        RAMP_DROP: 1 / 3,          // bidang collider miring diturunkan 1/3 tinggi anak tangga dari garis hidung tangga
        ROOF_ABOVE: 0.1,           // atap menara di atas puncak dinding kamar lantai 2
        HEADROOM_MIN: 2.1,
    },
    RAILING: {
        HEIGHT: 1.0,               // tinggi visual
        COLLIDER_HEIGHT: 1.5,      // collider lebih tinggi dari visual: tidak bisa dilompati
        POST_SPACING: 1.2,
        BAR: 0.05,
    },

    // ---------------------------------------------------------------- fisika & pemain
    PHYSICS: {
        GRAVITY: 30,
        STEPS_PER_FRAME: 5,        // substep per frame (pola games_fps)
        MAX_FRAME_DELTA: 0.05,     // delta frame dibatasi (s) sebelum dibagi ke substep
        COLLISION_ITERATIONS: 3,   // resolusi tumbukan maksimal per substep (kurangi getar di sudut)
        FLOOR_NORMAL_MIN_Y: 0.15,  // kontak dengan normal.y ≥ ini dianggap lantai (ramp tangga ±34° → 0,83)
        GROUND_SNAP: 0.25,         // turun-tempel ke lantai maks. sejauh ini (turun ramp tanpa melayang)
    },
    PLAYER: {
        RADIUS: 0.3,
        HEIGHT: 1.7,               // tinggi total kapsul (kaki → puncak)
        WALK_ACCEL_FLOOR: 18,      // percepatan input di lantai (kecepatan akhir = accel / DAMPING)
        RUN_ACCEL_FLOOR: 32,
        WALK_ACCEL_AIR: 6,
        RUN_ACCEL_AIR: 12,
        DAMPING: 4,                // redaman kecepatan (exp(-k·dt))
        OOB_Y: -5,                 // di bawah ini → respawn ke spawn_player
    },
    COLLISION: {
        MAX_TRIANGLE_EDGE: 4.0,    // segitiga collider dipecah sampai sisi ≤ ini (m)
        MAX_SUBDIV: 7,
        BUILTIN_COLLIDER_MAX_RATIO: 1.5,   // col_* bawaan perabot > 1,5× bbox visual → dianggap rusak
        FURNITURE_COLLIDER_MIN_HEIGHT: 0.05, // perabot lebih rendah (keset) tanpa collider
        DOOR_COLLIDER_MIN_THICKNESS: 0.1,
        OCTREE_MAX_PAD: 0.0173,    // margin sisi MAX kotak akar octree (lihat collision.js)
    },
    BALLS: {
        COUNT: 20,                 // pool bola (hanya bola yang sudah dilempar yang disimulasikan)
        RADIUS: 0.2,
        THROW_MIN: 15,
        THROW_MAX: 30,
        LIFETIME: 12,              // detik sebelum bola kembali ke pool
    },
    CAMERA: {
        FOV: 75,                   // default; bisa diubah di Pengaturan (FOV_MIN–FOV_MAX)
        FOV_MIN: 60,
        FOV_MAX: 90,
        NEAR: 0.05,
        FAR: 1000,
        MOUSE_SENSITIVITY: 1 / 500,  // radian per piksel (dikali pengaturan Sensitivitas 0,25–3)
        SWITCH_TIME: 0.3,          // V: transisi third ↔ first person (s)
        // Fase G — third person: spring arm dari bahu (pola SpringArm Godot / three.js games_fps)
        TPS: {
            PIVOT_HEIGHT: 1.5,     // tinggi bahu di atas kaki (m)
            RIGHT: 0.35,           // geser bahu ke kanan (m); dicek raycast supaya pivot tidak masuk dinding
            DISTANCE: 2.5,         // panjang lengan bawaan (m); roda mouse: DIST_MIN–DIST_MAX
            DIST_MIN: 1.2,
            DIST_MAX: 4.0,
            ZOOM_PER_PIXEL: 0.0025,
            HIT_PAD: 0.2,          // kamera berhenti 0,2 m sebelum titik tabrak
            PROBE: 0.1,            // 4 sinar tambahan di sekitar sumbu lengan (sapuan "tebal" ±PROBE m)
            CLEARANCE: 0.14,       // jarak minimum kamera ke segitiga statis (near plane 0,05 tidak menembus)
            LERP_OUT: 4,           // lengan memanjang pelan (1/s); memendek seketika (tidak pernah menembus)
            HIDE_BELOW: 0.6,       // Soldier disembunyikan bila lengan < 0,6 m
            PITCH_MIN: -1.2, PITCH_MAX: 0.75, PITCH_DEFAULT: -0.22,
        },
        // first person: mata 1,6 m di atas kaki, head-bob saat berjalan (bisa dimatikan di Pengaturan)
        FPS: {
            EYE: 1.6,
            PITCH_MIN: -1.45, PITCH_MAX: 1.45, PITCH_DEFAULT: 0,
            BOB_STEP: 0.75,        // m per langkah (fase bob maju π per langkah)
            BOB_V: 0.035,          // amplitudo naik-turun (m)
            BOB_H: 0.022,          // amplitudo sisi (m)
            BOB_FADE: 8,           // 1/s
        },
    },
    CHARACTER: {
        URL: './assets/Soldier.glb',
        ANIM_FADE: 0.35,
    },

    // ---------------------------------------------------------------- perabot (normalisasi aset, Fase D)
    // Semua model dinormalisasi ke konvensi kit: origin = tengah-belakang-bawah, depan = +Z lokal.
    // scale: angka atau [sx, sy, sz]; mountY: tinggi sisi bawah untuk benda yang ditempel di dinding;
    // yMode 'origin': tinggi origin model dipertahankan (kloset jongkok: bibir di lantai, mangkuk di bawahnya).
    FURNITURE: {
        bed_single: { scale: 0.85 },
        bed_double: { scale: 0.85 },
        nightstand: { scale: 0.8 },
        wardrobe_2door: { scale: 0.85 },
        wardrobe_sliding: { scale: 0.9 },
        wardrobe_tall: { scale: 0.85 },
        desk: { scale: [0.7, 1, 1] },        // meja 1,96 m dipendekkan jadi ±1,37 m tanpa mengubah tinggi
        chair: { scale: 1 },
        wall_shelf: { scale: 1, mountY: 1.45 },
        shelf_floating: { scale: 0.8, mountY: 1.2 },
        ac_split: { scale: 0.75, mountY: 3.2 },
        headboard_panel: { scale: 1, mountY: 0.07 },
        toilet_duduk: { scale: 1 },
        toilet_jongkok: { scale: 1, yMode: 'origin' },
        gentong: { scale: 0.6 },
        bak_putih: { scale: 0.65 },
        shower_column: { scale: 1, mountY: 0.9 },
        shower_glass: { scale: 1, mountY: 0.75 },
        bath_mat: { scale: 1 },
    },

    // ---------------------------------------------------------------- planner tata letak (Fase D)
    LAYOUT: {
        MODE: 'procedural',        // 'procedural' | 'preset' (slot dari layouts.json)
        ITERATIONS: 4000,
        T0: 10,                    // disapu 5–40 di tools/planner_bench: 10 memberi biaya akhir rata-rata terendah
        COOLING: 0.999,            // T ← COOLING·T tiap iterasi
        MAX_RETRIES: 5,            // suku hard ≠ 0 → ulang dengan seed+1, lalu fallback preset
        TARGET_MS: 30,
        SEED_BUMP: 7919,           // R: seed kamar + bump·SEED_BUMP
        WEIGHTS: { hard: 1000, clearance: 50, wall: 20, relation: 10, access: 30, balance: 5 },
        HARD_PENALTY: 0.01,        // tambahan per pelanggaran (m²) supaya tumpang tindih kecil tetap terasa
        MOVES: { shift: 0.5, snap: 0.2, rotate: 0.15, swap: 0.15 },
        SHIFT_SIGMA: 0.2,
        CLEARANCE: { bed: 0.6, wardrobe: 0.7, desk: 0.7 },
        CLEAR_BLOCK_MAX_Y: 1.0,    // benda yang sisi bawahnya di atas ini tidak menghalangi clearance
        DOOR_CLEARANCE: 0.7,       // ruang bebas di depan pintu KM & pintu keluar
        DOOR_SWING_PAD: 0.05,
        WALL_GAP: 0.015,           // dinding kit = bidang tanpa tebal, dipakai dua kamar: perabot dijauhkan 1,5 cm (z-fighting/tembus)
        WINDOW_DEPTH: 0.5,
        WINDOW_BLOCK_H: 1.2,       // benda lebih tinggi dari ini tidak boleh menutupi zona jendela
        OPENING_DEPTH: 0.3,        // pita di depan bukaan pintu/jendela untuk benda tempel dinding
        GRID: 0.1,                 // grid BFS aksesibilitas
        INFLATE: 0.3,              // rintangan dimekarkan (≈ radius pemain)
        ACCESS_OFFSET: 0.4,        // titik akses di depan/samping perabot
        ENTRY_DEPTH: 0.45,         // titik mulai BFS di dalam pintu kamar
        CHAIR_DESK_MAX: 0.4,
        CHAIR_TUCK: 0.12,          // kursi sedikit masuk ke bawah meja
        SIDE_MODE_COST: 0.5,       // ranjang single menempel dinding dari samping: boleh, sedikit dihukum
        ROOM_TYPES: { Twin: 0.25, Single: 0.3, Double: 0.25, SinglePlus: 0.2 },
        GRAMMAR: {
            Twin: { required: ['bed_single', 'bed_single', 'headboard_panel', 'nightstand', 'wardrobe', 'desk', 'ac_split'],
                    optional: [['chair', 0.85], ['wall_shelf', 0.3], ['shelf_floating', 0.35]] },
            Single: { required: ['bed_single', 'wardrobe', 'desk'],
                      optional: [['nightstand', 0.7], ['chair', 0.85], ['wall_shelf', 0.5], ['shelf_floating', 0.4], ['ac_split', 0.5]] },
            Double: { required: ['bed_double', 'nightstand', 'wardrobe', 'desk', 'ac_split'],
                      optional: [['nightstand', 0.6], ['chair', 0.85], ['shelf_floating', 0.5], ['wall_shelf', 0.3]] },
            SinglePlus: { required: ['bed_single', 'nightstand', 'wardrobe', 'desk', 'ac_split'],
                          optional: [['nightstand', 0.4], ['chair', 0.9], ['wall_shelf', 0.5], ['shelf_floating', 0.5]] },
        },
        WARDROBES: { wardrobe_2door: 0.4, wardrobe_tall: 0.3, wardrobe_sliding: 0.3 },
    },

    // ---------------------------------------------------------------- interaksi
    INTERACT: {
        REACH: 2.0,                // jangkauan E dari kamera (m)
        DOOR_TIME: 0.4,            // durasi buka/tutup pintu (s)
        POPUP_MS: 3500,
    },

    // ---------------------------------------------------------------- pencahayaan
    LIGHTING: {
        HEMI: { sky: 0xcfe2f0, ground: 0x5a5248, intensity: 0.55 },
        // pos/target/extent dalam koordinat kit (sebelum ARCH.SCALE); lighting.js mengalikan X/Z dengan skala.
        SUN: { color: 0xfff2de, intensity: 2.3, pos: [-4, 20, 10], target: [0, 0, -6], mapSize: 1024, bias: -0.0005, normalBias: 0.03,
               extent: 16, near: 1, far: 80 },
        // Step 3 (L4): warna lampu dari suhu warna ±2700–3000 K (kelvin.js); intensitas dinaikkan karena warna hangat
        // berluminans lebih rendah daripada putih kekuningan Step 2 (0xfff1d6)
        POINT: {
            room: { kelvin: 2900, intensity: 12, distance: 7 },
            bath: { kelvin: 3000, intensity: 6, distance: 7 },
            corr: { kelvin: 2800, intensity: 10, distance: 8 },
        },
        LAMP_WHITE_BALANCE: 0.45,  // L4: adaptasi putih mata parsial — warna Kelvin lampu didesaturasi segini (2900 K murni tampak jingga pekat)
        BULB_EMISSIVE: 1.4,
        // Fase F: pool PointLight. Jumlah lampu di shader tetap (tidak ada kompilasi ulang saat saklar/pindah ruang);
        // lampu logis (world.lights) yang menyala dan terdekat ke kamera (lantai yang sama diutamakan) dipasang ulang.
        MAX_POINT_LIGHTS: 4,
        POOL_INTERVAL: 0.25,       // s
        OTHER_FLOOR_PENALTY: 50,   // m tambahan untuk lampu di lantai lain (cahaya titik tidak terhalang pelat)

        // ---- Step 3 (L1): lokasi, zona waktu, orientasi gedung
        LAT: -7.2575,              // Surabaya
        LON: 112.7521,
        TZ_OFFSET_MIN: 420,        // WIB = UTC+7; jam lokal → Date: Date.UTC(y, m, d, jam − 7, menit)
        TZ_LABEL: 'WIB',
        // Konvensi scene: utara = −Z (Blender +Y), timur = +X, atas = +Y.
        // BUILDING_ROTATION_DEG = azimut kompas (searah jarum jam dari utara) yang ditunjuk sumbu −Z scene.
        // 0 = asumsi saat ini (−Z menunjuk utara); isi dengan orientasi kos asli bila sudah diketahui.
        BUILDING_ROTATION_DEG: 0,
        TIME: {
            DEFAULT_MINUTES: 420,  // 07:00
            SPEEDS: [0, 1, 10],    // 1× = 1 jam game per REAL_SECONDS_PER_GAME_HOUR detik nyata
            DEFAULT_SPEED: 1,
            REAL_SECONDS_PER_GAME_HOUR: 60,
            STEP_MINUTES: 30,      // [ / ] mundur / maju
            EVENT_MIN_DELTA: 0.25, // menit: 'timechange' dikirim bila jam bergeser ≥ ini (atau saat set/ganti tanggal)
            PRESETS: { pagi: 420, siang: 720, sore: 990, malam: 1200 },   // 07:00 · 12:00 · 16:30 · 20:00
            DATES: { juni: [6, 21], desember: [12, 21] },                 // [bulan, tanggal] untuk banding musim
        },

        // ---- Step 3 (L2): langit, matahari/bulan, hemisphere, env map, exposure.
        // Semua kurva memakai ketinggian GEOMETRIS matahari (°). Warna [r, g, b] dalam sRGB 0–1.
        SKY: {
            // [ketinggian°, turbidity, rayleigh, mieCoefficient, mieDirectionalG] (Preetham, three Sky)
            TABLE: [
                [-8, 9, 0.8, 0.006, 0.80],
                [-2, 10, 2.2, 0.008, 0.86],
                [3, 9, 2.6, 0.008, 0.85],
                [10, 6.5, 2.0, 0.005, 0.80],
                [25, 4.5, 1.5, 0.004, 0.78],
                [60, 3.5, 1.2, 0.003, 0.76],
            ],
            SCALE: 0.55,                          // pengali keluaran shader Sky (contoh three.js memakai exposure 0,5)
            NIGHT_ZENITH: [0.0026, 0.0042, 0.0105],   // langit malam (linear), di zenit
            NIGHT_HORIZON: [0.0105, 0.0080, 0.0068],  // dekat cakrawala: pendar lampu kota
            NIGHT_FROM: 2, NIGHT_FULL: -10,       // ° matahari: langit malam mulai / penuh
            NIGHT_MOON: 0.55,                     // tambahan terang langit malam × iluminasi bulan
        },
        SUN_KELVIN: [[-1, 2000], [1, 2200], [4, 2600], [8, 3500], [15, 4400], [30, 5300], [50, 5800], [90, 6100]],
        SUN_INTENSITY: [[-0.833, 0], [0, 0.12], [2, 0.45], [5, 0.95], [10, 1.5], [20, 2.1], [35, 2.45], [60, 2.7], [90, 2.8]],
        MOON: {
            KELVIN: 4100, DESATURATE: 0.6, TINT: [0.70, 0.82, 1.0],   // ±4100 K, didesaturasi, dingin kebiruan
            INTENSITY: 0.32,                      // × iluminasi (fraksi) × ketinggian
            ALT_FADE: [-1, 8],                    // ° bulan: cahaya bulan 0 → penuh
            SIZE_DEG: 2.4,                        // diameter tampak sprite (bulan asli 0,52°, diperbesar supaya terbaca)
        },
        SWITCH: { MOON_BELOW: -4, SUN_ABOVE: 2 }, // ° matahari: satu DirectionalLight berpindah matahari ↔ bulan
        LIGHT_MIN_ALT: 4,                         // ° arah cahaya dijepit minimal segini (bayangan tidak tak terhingga)
        LIGHT_DISTANCE: 45,                       // m dari target bayangan ke DirectionalLight
        SHADOW_MIN_DEG: 0.25,                     // ° pergeseran arah cahaya yang memicu render ulang peta bayangan
        // Malam: tone mapping ACES memotong input linear < ±0,01 menjadi hitam, jadi malam memakai exposure lebih
        // tinggi (luar 2,4) + hemisphere biru yang cukup kuat; lampu dalam kamar diimbangi exposure dalam ruangan ±1,15.
        // Siang (≥ 30°) sama dengan Step 2: hemisphere 0,55, langit 0xcfe2f0, tanah 0x5a5248.
        HEMI_INTENSITY: [[-14, 0.75], [-6, 0.72], [-2, 0.62], [2, 0.5], [8, 0.48], [20, 0.53], [45, 0.55]],
        HEMI_NIGHT_MOON: 0.25,
        // L4: pantulan dalam ruangan (pengganti GI). Di dalam kamar (faktor EXPOSURE.FACTOR, dihaluskan seperti adaptasi
        // mata) warna langit hemisphere dinetralkan dengan luminans tetap (adaptasi putih), dan warna "tanah" diganti
        // pantulan lantai = langit × FLOOR_BOUNCE (plafon menerima cahaya dari lantai keramik, bukan dari tanah halaman).
        // LEVEL < 1: langit hanya masuk lewat jendela, jadi cahaya sekitar di dalam lebih redup daripada di luar; arah &
        // gradien terang dari jendela diberikan lampu isi (INTERIOR.FILL_*)
        HEMI_INDOOR: { MIX: 0.9, LEVEL: 0.6, SKY_TINT: [1.0, 0.985, 0.95], GROUND_TINT: [1.0, 0.96, 0.9], FLOOR_BOUNCE: 0.6 },                    // tambahan hemisphere malam × iluminasi bulan × ketinggian bulan
        HEMI_SKY: [[-14, 0.42, 0.47, 0.60], [-5, 0.50, 0.52, 0.66], [0, 0.70, 0.64, 0.70], [4, 0.82, 0.74, 0.70], [12, 0.80, 0.84, 0.90], [30, 0.81, 0.886, 0.94]],
        HEMI_GROUND: [[-14, 0.16, 0.16, 0.20], [-5, 0.22, 0.20, 0.22], [2, 0.42, 0.32, 0.26], [12, 0.36, 0.33, 0.29], [30, 0.353, 0.322, 0.282]],
        // kabut = warna cakrawala; langit di bawah cakrawala (tepi halaman) memakai warna yang sama
        FOG: [[-14, 0.105, 0.095, 0.100], [-5, 0.20, 0.19, 0.24], [0, 0.55, 0.45, 0.42], [5, 0.74, 0.66, 0.60], [15, 0.66, 0.73, 0.80], [40, 0.624, 0.722, 0.80]],
        ENV: {
            SIZE: 64,                             // px per sisi CubeCamera → PMREM (336×256)
            MIN_DEG: 2,                           // regenerasi bila matahari/bulan bergeser > ini …
            MIN_INTERVAL: 1.0,                    // … dan paling cepat 1× per detik
            INTENSITY: [[-12, 0.12], [-2, 0.25], [5, 0.45], [20, 0.55]],
            INDOOR: 0.2,                          // pengali di dalam kamar (langit hanya terlihat lewat jendela; L4: 0,45 → 0,2)
        },
        STARS: { COUNT: 1600, SIZE: 2.2, SUN_VISIBLE: -4, SUN_FULL: -14, MOON_WASH: 0.5 },

        // ---- Step 3 (L3): bukaan & bayangan
        OPENINGS: {
            CURTAIN_GATHER: 0.14,                 // gorden kamar 01 dikumpulkan ke ujung rel (lebar × ini)
            CURTAIN_THICKEN: 2.5,                 // … dan menebal seperti kain terkumpul
        },
        SHADOW: {
            BIAS: -0.0002, NORMAL_BIAS: 0.03,     // titik awal dari soal, disetel di laporan L3
            ZONE_MARGIN: 1.0,                     // m: frustum ortho = kotak zona pemain + margin
            OUTDOOR_PAD: 8,                       // m: di luar gedung = gedung + halaman sekitar
            DENAH_MAP: 2048,                      // denah: seluruh gedung pada peta 2048
            CASTER_LAYER: 1,                      // penghalang tebal tak terlihat, hanya dilihat kamera bayangan
            CASTER_THICK: 0.135,                  // m: tebal lempeng penghalang di luar interior zona (= tebal collider kit)
            CASTER_MARGIN: 0.05,                  // m: tepi muka diperpanjang tebal + ini (lempeng bertemu di sudut luar)
            CASTER_CELL: 0.025,                   // m: grid rasterisasi bidang dinding visual
            CASTER_COPLANAR: 0.02,                // m: segitiga dianggap sebidang dengan muka interior bila sedekat ini
            CASTER_MIN_FEATURE: 0.05,             // m: fitur tertutup lebih tipis dari 2× ini (jeruji, kusen) diabaikan
            CASTER_MAX_TRIS: 2000,                // mesh lebih rumit dari ini bukan dinding (aset) → tidak dihitung
            LIGHT_DISTANCE: 60,                   // m: jarak DirectionalLight dari pusat zona (near 0,1)
        },
        // ---- Step 3 (L4): cahaya dalam ruangan siang & malam (interiorLight.js)
        INTERIOR: {
            // Isi cahaya jendela: RectAreaLight di bidang jendela menghadap ke dalam, hanya kamar yang ditempati.
            FILL_COUNT: 2,                        // pool tetap (aturan #4): dua jendela terbesar × pandang langit
            FILL_KINDS: ['jendela-selatan', 'jendela-barat', 'jendela-koridor', 'bovenlight'],   // roster = ventilasi KM
            // luminansi langit vs ketinggian matahari (°); lampu = luminansi × pandang langit × transmisi
            // (di atas luminansi langit fisik: lampu isi juga menggantikan pantulan antar-dinding yang tidak dihitung)
            FILL_LUMINANCE: [[-6, 0], [-2, 0.25], [2, 2.75], [8, 6.75], [20, 10.5], [45, 12.5], [90, 13]],
            FILL_SUN_BOOST: 0.6,                  // × max(0, normal jendela · arah matahari): halaman di depan jendela tersinari
            FILL_GLASS: 0.85,                     // transmisi kaca
            FILL_MIN_VIEW: 0.12,                  // jendela yang hampir tak melihat langit tetap mendapat pantulan
            FILL_INSET: 0.03,                     // m: lampu di muka dalam kusen, sedikit masuk ke kamar
            SKY_VIEW_RAYS: 48,                    // sinar per titik sampel (3×3 titik per jendela), dihitung sekali
            GROUND_REFLECT: 0.3,                  // sinar yang mengenai tanah halaman dihitung segini (pantulan)
            TWIN_ROUGHNESS: 0.95,                 // kembaran Standard untuk dinding/plafon kamar aktif (Lambert tidak kena RectAreaLight)
            // Lampu malam otomatis: lampu kamar/KM/koridor menyala bila matahari di bawah ini; saklar menimpa
            // sampai pergantian siang ↔ malam berikutnya
            LAMPS_AUTO_BELOW: -2,
            // Jendela menyala dari luar: kaca kamar yang lampunya hidup diberi emissive hangat
            GLOW_KELVIN: 2800,
            GLOW: 2.4,                            // emissiveIntensity kaca (opacity kaca 0,35 → tampak ±⅓)
            GLOW_INSIDE: 0.15,                    // dilihat dari dalam kamar itu sendiri: hanya pantulan tipis
            GLOW_FADE: [-4, 3],                   // ° matahari: penuh di bawah, hilang di atas
        },
        // ---- Step 3 (L6): profil cahaya kamar
        SUN_ANALYSIS: {
            FROM: 330, TO: 1110, STEP: 6,         // menit lokal: 05:30–18:30 tiap 6 menit
            // periode label (menit lokal, [awal, akhir)); sebelum 06:00 ikut Pagi, sesudah 18:00 ikut Sore
            PERIODS: [['pagi', 360, 600], ['siang', 600, 840], ['sore', 840, 1080]],
            MIN_POINTS: 2,                        // jendela "kena sinar" bila ≥ 2 dari 9 titik sampelnya tersinari
            MIN_RUN: 2,                           // …selama ≥ 2 sampel berturut-turut (sinar sesaat = celah model, dibuang)
            MERGE_GAP: 1,                         // celah ≤ 1 sampel (6 menit, mis. bayangan tiang) tidak memecah interval
            SECOND_SHARE: 0.5,                    // periode kedua ikut disebut di label bila ≥ 50 % jam periode utama
        },
        METER: {
            SIZE: 64,                             // render target 64×64, 4 arah (U/T/S/B) dari tengah kamar
            EYE: 1.2,                             // m di atas lantai kamar
            FOV: 90,
            TIMES: [420, 720, 990, 1200],         // 07:00, 12:00, 16:30, 20:00 (lampu sesuai otomatis)
            // exposure saat mengukur: null = adaptasi mata di dalam kamar pada jam itu (yang dilihat pemain; sama untuk
            // semua kamar pada jam yang sama, jadi kamar tetap bisa dibandingkan); angka = exposure tetap
            EXPOSURE: null,
            FULL: 0.75,                           // rata-rata luma tampil (0–1, setelah exposure + ACES) = indeks 100
            // ambang label indeks (≥): Gelap < 25 ≤ Redup < 50 ≤ Cukup < 72 ≤ Terang. Dikalibrasi pada render ini
            // (preset Sedang): kamar berjendela besar siang ±90, kamar lantai 1 siang ±77, malam berlampu ±57–60
            LABELS: [[0, 'Gelap'], [25, 'Redup'], [50, 'Cukup'], [72, 'Terang']],
        },
        // ---- Step 3 (L5): berkas cahaya geometri (lightShafts.js)
        SHAFTS: {
            REBUILD_DEG: 0.5,                     // ° pergeseran matahari yang memicu bangun ulang prisma
            MAX_LEN: 12,                          // m: sinar sudut kaca yang tak mengenai apa-apa dipotong segini
            // opacity vs ketinggian matahari (°): kuat pagi/sore, tipis siang
            OPACITY: [[0, 0], [2, 0.18], [8, 0.3], [20, 0.26], [40, 0.12], [65, 0.05], [90, 0.04]],
            FULL_INTENSITY: 1.5,                  // intensitas matahari untuk opacity penuh (fajar/senja lebih tipis)
            DUST: 150, DUST_SIZE: 0.012, DUST_SPEED: 0.04, DUST_OPACITY: 1.6,
        },
        EXPOSURE: {
            OUTDOOR: [[-14, 2.4], [-6, 2.2], [-2, 1.7], [2, 1.25], [8, 1.05], [20, 0.97], [90, 0.95]],
            // L4: siang lampu kamar mati → cahaya dalam = langit lewat jendela (lebih redup), mata beradaptasi lebih jauh
            INDOOR: [[-14, 1.15], [-6, 1.15], [-2, 1.3], [0, 1.55], [2, 1.85], [5, 2.2], [8, 2.4], [90, 2.5]],
            // 0 = luar, 1 = dalam ruangan. L4: koridor lantai 1 tertutup dinding marun (siang tanpa lampu → mata
            // beradaptasi seperti di dalam), koridor lantai 2 balkon terbuka (hampir luar)
            FACTOR: { kamar: 1, koridor1: 0.8, koridor2: 0.15, koridor: 0.45, tangga: 0.45, luar: 0 },
            TAU: 0.33,                            // s: adaptasi mata (±95 % dalam 1 s)
        },
    },

    // ---------------------------------------------------------------- performa (Fase F)
    RENDER: {
        DPR_CAP: 1.25,             // pixel ratio = min(devicePixelRatio, cap preset) × skala resolusi dinamis
        // Resolusi dinamis: fps < LOW_FPS selama LOW_TIME s → skala −STEP (≥ min preset); fps > HIGH_FPS selama HIGH_TIME s → +STEP.
        DYNAMIC_RES: { LOW_FPS: 40, LOW_TIME: 3, HIGH_FPS: 58, HIGH_TIME: 3, STEP: 0.1, MAX: 1.0, SAMPLE: 0.5 },
    },
    QUALITY: {
        DEFAULT: 'sedang',
        // sedang = angka spesifikasi (bayangan 1024, 4 PointLight, min(dpr, 1,25)); antialias berlaku setelah muat ulang
        PRESETS: {
            rendah: { label: 'Rendah', dprCap: 0.8, dynMin: 0.6, antialias: false, shadows: false, shadowMapSize: 512,
                      furnitureShadows: false, pointLights: 2, outsideRadius: 8, corridorRadius: 8, cameraFar: 90,
                      // Step 3: Rendah mematikan env map, berkas cahaya, dan isi cahaya jendela
                      envMap: false, shafts: false, windowFill: false,
                      // Step 4 (F1): AO 'off' | 'half' (setengah resolusi) | 'full'
                      // Step 4 (F5): tourRecord false = tombol Rekam Tur nonaktif (video 1080p real-time terlalu berat)
                      ao: 'off', rainDrops: 3000, wetPbr: false, tourRecord: false,
                      // Step 4 (F6): jumlah maksimum Gaussian splat di Mode Foto Asli (splat terpenting dulu)
                      splatMax: 150000 },
            sedang: { label: 'Sedang', dprCap: 1.25, dynMin: 0.75, antialias: true, shadows: true, shadowMapSize: 1024,
                      furnitureShadows: false, pointLights: 4, outsideRadius: 12, corridorRadius: Infinity, cameraFar: 200,
                      envMap: true, shafts: true, windowFill: true,
                      ao: 'half', rainDrops: 7000, wetPbr: true, tourRecord: true, splatMax: 300000 },
            tinggi: { label: 'Tinggi', dprCap: 1.5, dynMin: 0.75, antialias: true, shadows: true, shadowMapSize: 2048,
                      furnitureShadows: true, pointLights: 6, outsideRadius: 16, corridorRadius: Infinity, cameraFar: 400,
                      envMap: true, shafts: true, windowFill: true,
                      ao: 'full', rainDrops: 12000, wetPbr: true, tourRecord: true, splatMax: 600000 },
        },
    },
    // ---------------------------------------------------------------- Step 4 (F1): ambient occlusion (N8AO)
    // Pipeline (js/render/ao.js): EffectComposer → N8AOPass (merender scene, menggantikan RenderPass) → OutputPass
    // (tone mapping + sRGB) → FXAA. Satuan dunia meter; kamar ±4–5 m. Per preset: QUALITY.PRESETS.*.ao.
    AO: {
        RADIUS: 0.5,               // m: satu–dua orde di bawah ukuran kamar
        DISTANCE_FALLOFF: 1.0,
        INTENSITY: 2.5,
        QUALITY_MODE: 'Medium',    // setQualityMode SEKALI saat start (ganti sampel/denoise = kompilasi ulang shader AO)
        // README N8AO: MSAA hardware tidak bekerja dengan AO (scene dirender ke render target) → FXAA setelah OutputPass
        FXAA: true,
    },

    // ---------------------------------------------------------------- Step 4: flag fitur
    // false = fitur tidak dibuat sama sekali (modul tidak dipasang, menu/tombolnya tidak tampil). Selain flag ini,
    // tiap fitur yang berat juga diatur preset kualitas (QUALITY.PRESETS: ao, rainDrops, wetPbr, tourRecord, splatMax).
    FEATURES: {
        ao: true,            // F1 ambient occlusion (N8AO)
        booking: true,       // F2 harga, status, kartu kamar, booking WhatsApp, deep link
        admin: true,         // F3 mode pemilik
        sus: true,           // F4 kuesioner SUS
        cinematic: true,     // F5 tur sinematik + rekam video
        splat: true,         // F6 mode foto asli (Gaussian splat)
        weather: true,       // F7 cuaca
        touch: true,         // F8 kontrol sentuh (HP)
    },

    // ---------------------------------------------------------------- Step 4 (F2): harga, status, booking WhatsApp
    BOOKING: {
        DATA_URL: 'js/data/rooms_info.json',   // data bawaan (placeholder; isi asli lewat Mode Pemilik / ganti berkas)
        STORAGE_KEY: 'kos.rooms.v1',           // override Mode Pemilik di localStorage
        DEFAULT_COUNTRY: '62',                 // kode negara untuk nomor lokal 08xx
        // Pesan otomatis: [owner_name] [nomor] [harga] [tanggal] [nama]
        TEMPLATE: 'Halo [owner_name], saya tertarik dengan Kamar [nomor] (Rp[harga]/bulan) mulai [tanggal]. Nama saya [nama].',
        WAITLIST_TEMPLATE: 'Halo [owner_name], Kamar [nomor] sedang terisi. Saya ingin masuk daftar tunggu mulai [tanggal]. Nama saya [nama].',
        STATUS_COLORS: { tersedia: '#2fbf71', dipesan: '#f2c94c', terisi: '#eb5757' },
        PLATE_STRIP_PX: 34,                    // tinggi strip status di plat pintu (kanvas 256 × 192 px)
    },

    // ---------------------------------------------------------------- Step 4 (F3): Mode Pemilik
    ADMIN: {
        // PIN BUKAN PENGAMAN: tertulis di kode sumber yang dikirim ke setiap pengunjung, dan data hanya tersimpan di
        // localStorage browser pemilik. Gunanya mencegah tamu mengubah data secara tidak sengaja. Ganti sesuka hati.
        PIN: '1234',
        HASH: '#admin',                        // buka langsung: http://…/#admin
        RESET_CONFIRM_MS: 4000,                // jendela klik kedua "Reset ke default"
    },

    // ---------------------------------------------------------------- Step 4 (F4): penilaian SUS
    SUS: {
        STORAGE_KEY: 'kos.sus.v1',             // respons di perangkat ini (array JSON); rekap & CSV di Mode Pemilik
    },

    // ---------------------------------------------------------------- Step 4 (F5): tur sinematik + rekam video
    // Jalur, jam, cuaca, pintu, dan caption ada di js/data/tourScript.js; posisi kamera dihitung dari objek dunia.
    TOUR: {
        FOV: 60,                               // lensa tur (derajat, vertikal); dikembalikan setelah tur
        EYE: 1.55,                             // tinggi mata di atas lantai (m)
        REC: {
            W: 1920, H: 1080, FPS: 60,         // ukuran video dikunci; canvas.captureStream(FPS)
            BITRATE: 12e6,                     // bit/s untuk MediaRecorder
            FILE: 'tur-kos.webm',
            // urutan codec yang dicoba (MediaRecorder.isTypeSupported): VP9 → VP8 → bawaan browser
            MIME: ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
            MIME_AUDIO: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'],
            CAPTION_PX: 40,                    // ukuran huruf caption di video 1080p
            // true: caption, jam & kartu harga digambar sebagai overlay WebGL di atas frame (ikut terekam);
            // false: hanya gambar 3D
            OVERLAY: true,
        },
    },

    // ---------------------------------------------------------------- Step 4 (F6): Mode Foto Asli (Gaussian splat)
    SPLAT: {
        // Hasil capture asli (Scaniverse → PLY → tools/ply_to_splat.py, lihat docs/SPLAT_CAPTURE.md) BELUM ADA.
        // Sementara: data uji SINTETIS dari model 3D kamar 01 (tools/make_test_ply.mjs), diberi label di layar.
        // Setelah capture asli ada: ganti FILE, set SYNTHETIC false, selaraskan (panel Penyelarasan) → alignment.json.
        FILE: 'assets/splat/uji_sintetis_kamar01.splat',
        SYNTHETIC: true,
        ALIGNMENT: 'assets/splat/alignment.json',   // posisi/rotasi/skala splat terhadap model (diekspor dari panel)
        URL_PARAM: 'splat',                          // ?splat=assets/splat/x.splat (uji/perf) menimpa FILE
        NEAR: 0.02,                                  // splat lebih dekat dari ini (m) tidak diurut/digambar
        BACKGROUND: 0x15181d,                        // latar saat model disembunyikan
        FOV: 70,
        FLY: { SPEED: 1.6, FAST: 4, LOOK: 0.0035 },  // m/s, m/s (Shift), radian per piksel seret
        ORBIT: { MIN: 0.3, MAX: 25 },                // jarak kamera orbit (m)
        COMPARE_OPACITY: 0.5,                        // transparansi splat awal di mode Bandingkan
        TEST_MIN_EDGE_R: 0.5,                        // uji: korelasi tepi minimum model vs splat (diisi dari pengukuran, lihat laporan)
    },

    // ---------------------------------------------------------------- Step 4 (F8): kontrol layar sentuh (HP/tablet)
    // Aktif bila matchMedia('(pointer: coarse)') (atau Pengaturan → Kontrol layar sentuh: Nyala, atau ?sentuh di URL).
    TOUCH: {
        QUERY: '(pointer: coarse)',
        PRESET: 'rendah',              // preset awal di perangkat sentuh (pilihan pengguna disimpan terpisah: touchQuality)
        // dipaksa selama mode sentuh, apa pun presetnya: pixel ratio tepat 1 (HP DPR 2–3 → 1; Rendah desktop 0,8 → 1,
        // layar HP kecil sehingga 1× tetap murah dan teks/garis tidak kabur), AO & berkas cahaya mati
        OVERRIDE: { dprCap: 1, ao: 'off', shafts: false },
        JOYSTICK: { SIZE: 110, COLOR: 'rgba(255,255,255,0.9)', FADE_MS: 120, REST_OPACITY: 0.55 },
        MOVE_ZONE: { W: 0.42, H: 0.62 },   // zona joystick kiri bawah (fraksi layar)
        DEADZONE: 0.12,                // |vektor| di bawah ini = diam
        RUN_FORCE: 0.92,               // |vektor| ≥ ini = lari (ibu jari di tepi lingkaran)
        LOOK_SCALE: 1.6,               // swipe (px) × LOOK_SCALE × sensitivitas mouse
        TAP_MS: 220, TAP_PX: 10,       // sentuhan singkat di zona lihat = ketuk (tidak memutar kamera)
    },

    // ---------------------------------------------------------------- Step 4 (F7): cuaca
    // Analisis matahari & pengukur terang Step 3 (L6) TETAP mengasumsikan langit cerah: selama pengukuran, cuaca
    // dinetralkan (lihat js/weather/weather.js).
    WEATHER: {
        DEFAULT: 'cerah',
        TRANSITION_S: 7,                       // transisi antar-cuaca (spesifikasi: 5–10 s), smoothstep
        // Pengali terhadap hasil Step 3 tiap frame (setelah sky.update): sun/hemi/fill/env = intensitas cahaya,
        // turbidity = tambahan turbiditas langit, grey = kabut & hemisphere ke abu-abu, fog = skala jarak kabut,
        // exposure = kompensasi adaptasi mata, cloud = tutupan kubah awan, cloudLight = kecerahan awan (mendung gelap),
        // rain = kepadatan hujan, wet = permukaan basah, lightning = boleh ada kilat
        STATES: {
            cerah:   { label: 'Cerah', sun: 1,    hemi: 1,    fill: 1,    env: 1,    turbidity: 0,  grey: 0,    fog: 1,    exposure: 1,    cloud: 0, cloudLight: 1,    rain: 0,   wet: 0, lightning: 0 },
            berawan: { label: 'Berawan', sun: 0.3,  hemi: 0.82, fill: 0.75, env: 0.8,  turbidity: 5,  grey: 0.35, fog: 0.85, exposure: 1.2,  cloud: 0.72, cloudLight: 1, rain: 0,   wet: 0, lightning: 0 },
            hujan:   { label: 'Hujan', sun: 0.06, hemi: 0.6,  fill: 0.5,  env: 0.55, turbidity: 9,  grey: 0.65, fog: 0.45, exposure: 1.45, cloud: 0.96, cloudLight: 0.6, rain: 0.7, wet: 1, lightning: 0 },
            badai:   { label: 'Badai', sun: 0.02, hemi: 0.45, fill: 0.4,  env: 0.4,  turbidity: 11, grey: 0.8,  fog: 0.32, exposure: 1.55, cloud: 1, cloudLight: 0.42,    rain: 1,   wet: 1, lightning: 1 },
        },
        // mode acak (seeded): kemendungan = noise nilai 1D yang mulus terhadap waktu permainan (hari × 1440 + menit),
        // dibagi periode; ambang menentukan cuaca. Sore (14–18) sedikit lebih mendung (hujan sore tropis).
        RANDOM: { SEED: 7, PERIOD_MIN: 180, THRESHOLDS: [0.42, 0.66, 0.86], AFTERNOON_BIAS: 0.12 },
        RAIN: {
            BOX_PLAY: [28, 18, 28],            // kotak hujan mengikuti kamera (m)
            BOX_VIEW: [46, 26, 46],            // menu utama / denah: berpusat di gedung
            SPEED: 9.5, LENGTH: 0.55, WIND: [0.18, 0.06], FADE_DIST: 22, OPACITY: 0.55,
            // jejak gedung yang beratap (kamar + koridor + menara tangga): hujan tidak turun di dalamnya
            ROOF_PAD: 0.15,
        },
        // kubah awan: proyeksi bidang awan (uv = arah.xz / arah.y × SCALE), tekstur noise fbm TEX×TEX yang bisa diulang
        CLOUDS: { TEX: 256, OCTAVES: 5, PERIOD: 8, SCALE: 0.32, DRIFT: [0.004, 0.0015], BRIGHT: 1.1, STORM_DARK: 0.55 },
        WET: {
            // permukaan luar ruangan yang bisa basah (nama mesh); material di-clone (Lambert → Standard basah)
            TARGETS: ['ext_ground', 'ext_gravel', 'merged_exterior_0', 'merged_exterior_1', 'merged_exterior_2', 'ext_tree_trunk'],
            DARKEN: 0.42, ROUGHNESS: 0.22, DRY_ROUGHNESS: 0.95, ENV: 0.35, UP_S: 6, DRY_S: 30,
            SKY_GROUND_DARKEN: 0.5,            // tanah di bawah cakrawala (shader langit) ikut gelap saat basah
        },
        LIGHTNING: {
            MIN_GAP_S: 6, MAX_GAP_S: 16,       // jeda antar-kilat saat badai
            DIST: [280, 900],                  // jarak sambaran (m): guntur tertunda jarak / 343 s
            // camera.far per preset hanya 90–400 m: kilat digambar di jarak R ≤ 0,85 × far dengan SUDUT yang sama
            // seperti sambaran sungguhan sejauh d dari dasar awan CLOUD_BASE m (tinggi gambar = R × CLOUD_BASE / d)
            CLOUD_BASE: 500, FAR_FRACTION: 0.7, DEPTH: 6, ROUGH: 0.22, BRANCHES: 2, WIDTH_RAD: 0.006,
            FLASH_HEMI: 2.5, FLASH_SKY: 0.9, FLASH_CLOUD: 2, DAY_DAMP: 0.55, DURATION_S: 0.42,
        },
        AUDIO: { RAIN_GAIN: 0.35, THUNDER_GAIN: 0.9, INDOOR_CUTOFF: 900, OUTDOOR_CUTOFF: 7000, SPEED_OF_SOUND: 343 },
    },

    ZONES: {
        // Culling per zona: perabot kamar hanya dirender bila kamera/kepala pemain ada di kamar itu, di koridor/tangga
        // lantai yang sama, atau di luar gedung dalam radius preset.outsideRadius (lantai 1 saja: dari tanah lantai 2 tak terlihat).
        // Di koridor/tangga hanya kamar dalam preset.corridorRadius (Rendah 8 m; Sedang/Tinggi tanpa batas).
        ROOM_PAD: 0.05,            // kotak zona kamar diperbesar sedikit (m)
        CORR_HEIGHT: 3.0,          // tinggi zona koridor di atas lantainya (m)
    },
    BLOB_SHADOW: { SIZE: 1.0, OPACITY: 0.45, MAX_HEIGHT: 3.0, LIFT: 0.012 },

    // ---------------------------------------------------------------- properti kecil (props.js)
    PROPS: {
        SWITCH: { HEIGHT: 1.2, GAP: 0.12, W: 0.08, H: 0.12, D: 0.02 },  // saklar di sisi gagang pintu kamar
        PLATE: { W: 0.14, H: 0.105 },                                  // pelat nomor kamar
    },

    // ---------------------------------------------------------------- tekstur prosedural (CanvasTexture)
    TEXTURES: {
        CANVAS: 512,               // resolusi kanvas = 1 m × 1 m (UV kit world-scale: 1 tile = 1 m)
        FLOOR_TILE: 0.5,           // ubin keramik kamar 50 × 50 cm
        PLANK_WIDTH: 0.2,          // papan kayu koridor 20 cm
        ANISOTROPY: 8,
    },

    // ---------------------------------------------------------------- kustomisasi kamar (Fase H)
    CUSTOM: {
        STORAGE_KEY: 'kos.custom.v1',
        // Lapisan cat per kamar = salinan bidang dinding milik kamar itu, menghadap ke dalam (FrontSide), di bidang yang
        // sama dengan dinding asli; menang uji kedalaman lewat polygonOffset (bukan geser geometri) sehingga
        // saklar/bingkai yang menempel di dinding tetap di depan.
        POLYGON_OFFSET: { FACTOR: -1, UNITS: -2 },
        WALL_PICK_PAD: 0.25,      // titik tabrak collider dinding ≤ 0,25 m di luar kotak kamar masih dihitung dinding kamar itu
        TEXTURE_SIZE: 512,        // kanvas wallpaper & seprai (px per ulangan tekstur)
        // Dinding: 4 cat (warna × tekstur plester) + 3 wallpaper prosedural. size = lebar satu ulangan motif (m).
        WALL_OPTIONS: [
            { id: 'krem', label: 'Cat Krem', type: 'cat', color: '#EADCC0' },
            { id: 'peach', label: 'Cat Peach', type: 'cat', color: '#F3C3A1' },
            { id: 'putih', label: 'Cat Putih', type: 'cat', color: '#F6F5F1' },
            { id: 'abu', label: 'Cat Abu', type: 'cat', color: '#B4B7BA' },
            { id: 'wp_garis', label: 'Wallpaper Garis', type: 'wallpaper', pattern: 'stripes', size: 0.6, colors: ['#E9E3D3', '#B7C2A9', '#8E9C80'] },
            { id: 'wp_bunga', label: 'Wallpaper Bunga', type: 'wallpaper', pattern: 'floral', size: 0.5, colors: ['#C8D3DC', '#F4EFE4', '#8FA3B5', '#D9A79B'] },
            { id: 'wp_geo', label: 'Wallpaper Geometris', type: 'wallpaper', pattern: 'trellis', size: 0.4, colors: ['#E7D8C2', '#B4835C', '#F3EBDD'] },
        ],
        // Seprai: tekstur menggantikan map material kain kasur (normal/roughness map kain asli tetap dipakai).
        // repeat = ulangan per 1 unit UV (gingham asli: 4 kotak besar per unit UV).
        SHEET_OPTIONS: [
            { id: 'kotak_coklat', label: 'Kotak-kotak Coklat', pattern: 'plaid', repeat: 4, colors: ['#8C5E3C', '#5C3A22', '#C49A6C', '#EBDDBF'] },
            { id: 'abu_polos', label: 'Abu Polos', pattern: 'plain', colors: ['#9B9EA2', '#8F9296', '#A7AAAE'] },
            { id: 'daun_kuning', label: 'Motif Daun Kuning', pattern: 'leaves', repeat: 3, colors: ['#E3B53C', '#6F7C2E', '#F7E8B8', '#C8962A'] },
            { id: 'putih_polos', label: 'Putih Polos', pattern: 'plain', colors: ['#F3F2EE', '#E9E8E3', '#FAFAF7'] },
        ],
        SHEET_ROUGHNESS: 0.9,     // kain matte (clone seprai tanpa normal/roughness map gingham)
        // Material kain kasur yang boleh diganti (nama material di GLB) → kanal UV + repeat tambahan dari GLB
        SHEET_MATERIALS: {
            'Black Gingham Fabric': { channel: 0, repeat: 1 },               // single_bed.glb (dipakai semua kamar)
            'Pink Quilted Diamond Weave Rug': { channel: 1, repeat: 1 },      // double_bed.glb: selimut (UV kanal 1);
            // "Pink Linen Fabric - cavani" di double_bed.glb ternyata sarung bantal, bukan seprai
        },
    },

    // ---------------------------------------------------------------- menu & denah 3D (Fase I)
    MENU: {
        TEST_PARAM: 'uji',        // ?uji → langsung tur tanpa menu/penghalang pointer lock (alat headless)
        // menu utama: kamera mengorbit gedung pelan-pelan
        // FILM_OFFSET (mm, film 35 mm): negatif = gambar bergeser ke kanan, menjauhi panel menu di kiri
        ORBIT: { RADIUS: 30, HEIGHT: 14, SPEED: 0.06, TARGET_Y: 3.5, START_ANGLE: 0.9, FOV: 50, NEAR: 0.3, FILM_OFFSET: -5 },
        SENS_MIN: 0.25, SENS_MAX: 3, SENS_STEP: 0.05,
        ESC_DEBOUNCE: 0.3,        // s: Esc yang melepas pointer lock tidak langsung menutup menu jeda lagi
        LOCK_TIMEOUT: 1.0,        // s: tunggu pointer lock sebelum penghalang "klik untuk lanjut" ditampilkan
    },
    DENAH: {
        FOV: 50,
        NEAR: 0.3,                // near lebih jauh dari tur (0,05) supaya kedalaman tidak berkedip dari 30 m
        CUT_ABOVE: 2.6,           // bidang potong (klip) 2,6 m di atas lantai terpilih: plafon, atap, lantai atas hilang
        TARGET_Y: 1.0,            // titik orbit 1 m di atas lantai terpilih
        HEMI_BOOST: 2.2,          // peta bayangan tidak ikut terpotong → cahaya hemisphere ditambah supaya kamar terbaca
        MIN_DIST: 6, MAX_DIST: 70,
        MAX_POLAR: 1.3,           // rad dari atas; tidak bisa melihat dari bawah tanah
        DAMPING: 0.08,
        START: { DIST: 30, POLAR: 0.75, AZIMUTH: 0.85 },
        CLICK_PX: 6,              // geser mouse ≤ 6 px = klik (bukan putar kamera)
        HIGHLIGHT: '#00ff9d', HIGHLIGHT_OPACITY: 0.3,
        ENTER_OFFSET: 0.8,        // masuk tur: berdiri 0,8 m di depan pintu kamar (sisi koridor)
    },

    // ---------------------------------------------------------------- debug & ukur
    DEBUG: {
        PERF_INTERVAL: 2.0,        // detik per sampel perfProbe
        PERF_HISTORY: 60,          // jumlah sampel disimpan
        OCTREE_HELPER_COLOR: 0xffd400,
        COLLIDER_WIRE_COLOR: 0x00e5ff,
        DOOR_WIRE_COLOR: 0xff4fd8,
        COLLIDER_NEAR: 8,          // radius mode F4 "dekat" (m)
    },
};
