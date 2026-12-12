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
        POINT: {
            room: { color: 0xfff1d6, intensity: 12, distance: 7 },
            bath: { color: 0xfdeccb, intensity: 6, distance: 7 },
            corr: { color: 0xfff1d6, intensity: 10, distance: 8 },
        },
        BULB_EMISSIVE: 1.4,
        // Fase F: pool PointLight. Jumlah lampu di shader tetap (tidak ada kompilasi ulang saat saklar/pindah ruang);
        // lampu logis (world.lights) yang menyala dan terdekat ke kamera (lantai yang sama diutamakan) dipasang ulang.
        MAX_POINT_LIGHTS: 4,
        POOL_INTERVAL: 0.25,       // s
        OTHER_FLOOR_PENALTY: 50,   // m tambahan untuk lampu di lantai lain (cahaya titik tidak terhalang pelat)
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
                      furnitureShadows: false, pointLights: 2, outsideRadius: 8, corridorRadius: 8, cameraFar: 90 },
            sedang: { label: 'Sedang', dprCap: 1.25, dynMin: 0.75, antialias: true, shadows: true, shadowMapSize: 1024,
                      furnitureShadows: false, pointLights: 4, outsideRadius: 12, corridorRadius: Infinity, cameraFar: 200 },
            tinggi: { label: 'Tinggi', dprCap: 1.5, dynMin: 0.75, antialias: true, shadows: true, shadowMapSize: 2048,
                      furnitureShadows: true, pointLights: 6, outsideRadius: 16, corridorRadius: Infinity, cameraFar: 400 },
        },
    },
    ZONES: {
        // Culling per zona: perabot kamar hanya dirender bila kamera/kepala pemain ada di kamar itu, di koridor/tangga
        // lantai yang sama, atau di luar gedung dalam radius preset.outsideRadius (lantai 1 saja: dari tanah lantai 2 tak terlihat).
        // Di koridor/tangga hanya kamar dalam preset.corridorRadius (Rendah 8 m; Sedang/Tinggi tanpa batas).
        ROOM_PAD: 0.05,            // kotak zona kamar diperbesar sedikit (m)
        CORR_HEIGHT: 3.0,          // tinggi zona koridor di atas lantainya (m)
    },
    BLOB_SHADOW: { SIZE: 1.0, OPACITY: 0.45, MAX_HEIGHT: 3.0, LIFT: 0.012 },

    // ---------------------------------------------------------------- lingkungan sekitar (js/world/surroundings.js)
    // Hanya visual (tanpa collider): semuanya di luar batas halaman. Arah: selatan = +Z (sisi gerbang), utara = -Z.
    // Posisi dihitung dari kotak ext_ground (sudah diskala ARCH.SCALE), jadi tidak ada koordinat yang ditulis tangan.
    SURROUNDINGS: {
        ENABLED: true,
        SEED: 2026,                // seed ukuran/warna rumah (deterministik)
        GAP: 3.0,                  // celah tepi tanah kos -> rumah tetangga samping & belakang (m)
        SETBACK: 2.0,              // halaman depan rumah samping: muka depan mundur dari tepi jalan (m)
        GROUND_Y: -0.08,           // tanah luas sedikit di bawah ext_ground (y = -0,02) supaya tidak z-fighting
        GROUND_HALF: 120,          // setengah sisi tanah luas (m)
        GROUND_COLOR: 0x6F7A5A,
        ROAD: { WIDTH: 6, COLOR: 0x4A4A4C, MARK_COLOR: 0xEDEDE8, DASH: 2, DASH_GAP: 2, MARK_W: 0.15, MARK_HALF: 60 },
        SIDEWALK: { WIDTH: 1.5, HEIGHT: 0.12, COLOR: 0xB9B5AC, YARD: 1.5 },   // YARD: halaman depan rumah seberang jalan
        // Jumlah rumah & kedalaman (m) per baris. Muka depan (pintu + jendela) selalu +Z lokal rumah.
        //   seberang : di seberang jalan, menghadap jalan (ke utara, ke arah kos)
        //   barat/timur : tetangga samping, sejajar kos, menghadap jalan (ke selatan, arah yang sama dengan kos)
        //   belakang : di belakang kos, MEMBELAKANGI kos, menghadap jalan belakang (jalannya tidak digambar)
        ROWS: {
            seberang: { count: 4, D: [7, 10] },
            barat:    { count: 3, D: [10, 15] },
            timur:    { count: 3, D: [10, 15] },
            belakang: { count: 7, D: [8, 11] },
        },
        HOUSE: {
            W: [6, 9],             // lebar muka (m), diacak dalam rentang
            FLOOR_H: 3.2, ROOF_H: 1.6, OVERHANG: 0.4,
            TWO_FLOOR_CHANCE: 0.4,
            SPACING: 1.5,          // celah antar-rumah dalam satu baris
        },
        WALL_COLORS: [0xE8DCC8, 0xD9C7A8, 0xCFD8DC, 0xE3B7A0],
        ROOF_COLORS: [0x9A4B3B, 0x7A4A3A, 0x5E5A57],
        DOOR_COLOR: 0x6B4A32,
        WINDOW_COLOR: 0x5C7A8C,
        // Denah 3D memotong semua yang lebih tinggi dari DENAH.CUT_ABOVE (2,6 m). Rumah dipendekkan selama Denah aktif
        // supaya tidak jadi kotak bolong tanpa atap: tinggi maks 2 lantai + atap = 8 m, 8 x 0,3 = 2,4 m < 2,6 m.
        DENAH_SCALE_Y: 0.3,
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
