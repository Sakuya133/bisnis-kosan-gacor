// Semua angka tuning dikumpulkan di sini (satu tempat). Modul lain mengimpor CONFIG,
// bukan menulis angka sendiri. Satuan: meter, detik, derajat bila disebut.

export const CONFIG = {
    // ---------------------------------------------------------------- fisika & pemain
    PHYSICS: {
        GRAVITY: 30,
        STEPS_PER_FRAME: 5,        // substep per frame (pola games_fps)
        MAX_FRAME_DELTA: 0.05,     // delta frame dibatasi (s) sebelum dibagi ke substep
    },
    PLAYER: {
        RADIUS: 0.35,
        HEIGHT: 1.35,              // tinggi total kapsul (kaki → puncak)
        WALK_ACCEL_FLOOR: 18,      // percepatan input di lantai
        RUN_ACCEL_FLOOR: 32,
        WALK_ACCEL_AIR: 6,
        RUN_ACCEL_AIR: 12,
        DAMPING: 4,                // redaman kecepatan (exp(-k·dt))
        OOB_Y: -25,                // di bawah ini → respawn
    },
    CAMERA: {
        FOV: 70,
        NEAR: 0.1,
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
        SUN: { color: 0xfff2de, intensity: 2.3, pos: [-4, 20, 10], target: [0, 0, -6], mapSize: 2048, bias: -0.0004, normalBias: 0.02 },
        POINT: {
            room: { color: 0xfff1d6, intensity: 12, distance: 7 },
            bath: { color: 0xfdeccb, intensity: 6, distance: 7 },
            corr: { color: 0xfff1d6, intensity: 10, distance: 8 },
        },
        BULB_EMISSIVE: 1.4,
    },

    // ---------------------------------------------------------------- debug & ukur
    DEBUG: {
        PERF_INTERVAL: 2.0,        // detik per sampel perfProbe
        PERF_HISTORY: 60,          // jumlah sampel disimpan
        OCTREE_HELPER_COLOR: 0xffd400,
        COLLIDER_WIRE_COLOR: 0x00e5ff,
        DOOR_WIRE_COLOR: 0xff4fd8,
    },
};
