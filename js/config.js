// Semua angka tuning dikumpulkan di sini (satu tempat). Modul lain mengimpor CONFIG,
// bukan menulis angka sendiri. Satuan: meter, detik, derajat bila disebut.

export const CONFIG = {
    // ---------------------------------------------------------------- arsitektur
    ARCH: {
        SCALE: 1.35,               // skala horizontal (XZ) grup arsitektur; perabot tidak diskala (Fase C)
        ROOM_PITCH: 4.0,           // jarak antar-kamar di kit (m, sebelum skala): offset kamar k = -k·PITCH·SCALE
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
        THIRD_DISTANCE: 6,
        THIRD_DISTANCE_MIN: 2.5,
        THIRD_DISTANCE_MAX: 12,
        THIRD_HEIGHT: 2.8,
        FIRST_DISTANCE: 0.2,
        FIRST_HEIGHT: 1.0,
        MOUSE_SENSITIVITY: 1 / 500,  // radian per piksel
        FOLLOW_LERP: 8,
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
        SUN: { color: 0xfff2de, intensity: 2.3, pos: [-4, 20, 10], target: [0, 0, -6], mapSize: 2048, bias: -0.0004, normalBias: 0.02,
               extent: 16, near: 1, far: 80 },
        POINT: {
            room: { color: 0xfff1d6, intensity: 12, distance: 7 },
            bath: { color: 0xfdeccb, intensity: 6, distance: 7 },
            corr: { color: 0xfff1d6, intensity: 10, distance: 8 },
        },
        BULB_EMISSIVE: 1.4,
    },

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
