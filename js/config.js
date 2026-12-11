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
