import * as THREE from 'three';
import { floorTileTexture, woodPlankTexture, graniteTexture, plasterTexture, archVariant } from './textures.js';

// Permukaan arsitektur (sudah diskala (S,1,S)) memakai varian tekstur dengan repeat terkompensasi:
// lantai/plafon (S,S), dinding (S,1). Lihat textures.js.
const floorMap = (tex) => archVariant(tex, 'floor');
const wallMap = () => archVariant(plasterTexture(), 'wall');

const ROOM_WALL_TINTS = {
    '01': 0xF3ECE0,
    '02': 0xF6EDE4,
    '03': 0xF2F2EF,
    '04': 0xEFE8DC,
    '05': 0xF1EDE6,
    '06': 0xF5EBE1,
    '07': 0xEEF0EC,
    '08': 0xF2EADF,
};

const _cache = new Map();
function mat(key, factory) {
    if (!_cache.has(key)) _cache.set(key, factory());
    return _cache.get(key);
}

// Fase F: permukaan polos & kasar (roughness ≥ 0,8, tanpa logam) memakai MeshLambertMaterial: difus saja, jauh lebih
// murah per fragmen daripada PBR, dan pada roughness setinggi itu kilapnya memang hampir tidak terlihat.
const lambert = (p) => new THREE.MeshLambertMaterial(p);

const M = {
    wallDefault: () => mat('wallDefault', () => lambert({ color: 0xF2ECE2, map: wallMap(), side: THREE.DoubleSide })),
    wallMaroon: () => mat('wallMaroon', () => lambert({ color: 0x6B3A35, map: wallMap(), side: THREE.DoubleSide })),
    ceiling: () => mat('ceiling', () => lambert({ color: 0xF7F7F5, side: THREE.DoubleSide })),
    floorRoom: () => mat('floorRoom', () => new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: floorMap(floorTileTexture()), roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide })),
    floorCorr: () => mat('floorCorr', () => new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: floorMap(woodPlankTexture()), roughness: 0.7, side: THREE.DoubleSide })),
    floorBath: () => mat('floorBath', () => new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: floorMap(graniteTexture()), roughness: 0.5, side: THREE.DoubleSide })),
    granite: () => mat('granite', () => new THREE.MeshStandardMaterial({ color: 0x6E6A66, roughness: 0.6 })),
    tile: () => mat('tile', () => new THREE.MeshStandardMaterial({ color: 0xF4F4F2, roughness: 0.4 })),
    wood: () => mat('wood', () => new THREE.MeshStandardMaterial({ color: 0xC9A27E, roughness: 0.7 })),
    woodDark: () => mat('woodDark', () => new THREE.MeshStandardMaterial({ color: 0x8A5A38, roughness: 0.65 })),
    fabric: () => mat('fabric', () => lambert({ color: 0xEDEDED })),
    curtain: () => mat('curtain', () => lambert({ color: 0xC9A88A, side: THREE.DoubleSide })),
    ceramic: () => mat('ceramic', () => new THREE.MeshStandardMaterial({ color: 0xF7F7F5, roughness: 0.25 })),
    // baskom.glb = cangkang tipis (material aslinya doubleSided): tanpa DoubleSide bagian dalamnya hilang
    ceramicDouble: () => mat('ceramicDouble', () => new THREE.MeshStandardMaterial({ color: 0xF7F7F5, roughness: 0.25, side: THREE.DoubleSide })),
    metal: () => mat('metal', () => new THREE.MeshStandardMaterial({ color: 0xB8BCC0, roughness: 0.3, metalness: 0.8 })),
    metalDark: () => mat('metalDark', () => new THREE.MeshStandardMaterial({ color: 0x2E2F31, roughness: 0.5, metalness: 0.6 })),
    mirror: () => mat('mirror', () => new THREE.MeshStandardMaterial({ color: 0xAEC2CE, roughness: 0.05, metalness: 0.9 })),
    ac: () => mat('ac', () => new THREE.MeshStandardMaterial({ color: 0xF4F4F4, roughness: 0.6 })),
    plant: () => mat('plant', () => lambert({ color: 0x4F7A3A, side: THREE.DoubleSide })),
    ground: () => mat('ground', () => lambert({ color: 0x7C7266 })),
    gravel: () => mat('gravel', () => lambert({ color: 0x9A948A })),
    roof: () => mat('roof', () => lambert({ color: 0x9A4B3B, side: THREE.DoubleSide })),
    steel: () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0x9AA0A6, roughness: 0.4, metalness: 0.7 })),
    glass: () => mat('glass', () => new THREE.MeshStandardMaterial({ color: 0xBFD4DE, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide })),
    neutral: () => mat('neutral', () => lambert({ color: 0xBEBEBE, side: THREE.DoubleSide })),
    door: () => mat('door', () => new THREE.MeshStandardMaterial({ color: 0xF5F5F2, roughness: 0.6, side: THREE.DoubleSide })),
};

// Material dasar bersama (mis. 'wallDefault') — JANGAN diubah; clone() dulu untuk pemakaian per kamar (Fase H).
export function getMaterial(key) {
    return M[key] ? M[key]() : null;
}

const _loggedUnknown = new Set();

function pickMaterial(name, roomNumber) {
    if (!name) return M.neutral();

    if (/glass|_kaca|window.*glass/i.test(name)) return M.glass();
    if (/boven|win_.*leaf|win_W_glass|r01_win_leaf|r01_win_boven/i.test(name)) return M.glass();
    if (/mirror/i.test(name)) return M.mirror();

    if (/canopy_beam|meter_pipe|bracket|towel_rack|floor_drain|shower_rail|knob|handle|curtain_rod|ext_gate|fence/i.test(name)) return M.steel();

    if (/^door_|_door$|door_.*panel|louvre|door_room_plate/i.test(name)) return M.door();

    if (/^corr_wall_W/i.test(name)) return M.wallMaroon();
    if (/wall/i.test(name)) {
        if (roomNumber && ROOM_WALL_TINTS[roomNumber]) {
            const key = `wallRoom_${roomNumber}`;
            return mat(key, () => lambert({ color: ROOM_WALL_TINTS[roomNumber], map: wallMap(), side: THREE.DoubleSide }));
        }
        return M.wallDefault();
    }

    if (/corr_floor/i.test(name)) return M.floorCorr();
    if (/bath_floor|bath_platform/i.test(name)) return M.floorBath();
    if (/room_floor|r01_exit_path/i.test(name)) return M.floorRoom();
    if (/ceiling/i.test(name)) return M.ceiling();

    if (/toilet|soap|bak_putih|gentong_base|bath_roster/i.test(name)) return M.ceramic();
    if (/gentong/i.test(name)) return M.ceramic();
    if (/shower_col|shower_head/i.test(name)) return M.metalDark();
    if (/platform/i.test(name)) return M.granite();

    if (/bed\d?_frame|bed\d?_headboard|headboard|wardrobe|desk|nightstand|shelf|chair|bath_mat/i.test(name)) return M.wood();

    if (/mattress|pillow/i.test(name)) return M.fabric();

    if (/curtain/i.test(name)) return M.curtain();

    if (/ac_split|ac_out|ac_body/i.test(name)) return M.ac();
    if (/meter_box/i.test(name)) return M.ac();

    if (/corr_end/i.test(name)) return M.wallDefault();

    if (/ext_plant|tree_crown/i.test(name)) return M.plant();
    if (/tree_trunk|planter/i.test(name)) return M.woodDark();
    if (/ext_ground/i.test(name)) return M.ground();
    if (/ext_gravel/i.test(name)) return M.gravel();
    if (/ext_roof/i.test(name)) return M.roof();

    if (/vent_frame|frame/i.test(name)) return M.wallDefault();

    if (!_loggedUnknown.has(name)) {
        _loggedUnknown.add(name);
        console.log(`[materials] tanpa pola cocok → abu netral: "${name}"`);
    }
    return M.neutral();
}

export function applyMaterials(root) {
    root.traverse((o) => {
        if (!o.isMesh) return;
        if (o.name && o.name.startsWith('col_')) { o.visible = false; return; }
        if (o.userData.preserveMaterials) return;

        const roomNumber = o.userData?.roomNumber;
        const key = o.userData.materialKey;                       // dipaksa oleh katalog aset (mis. bak_putih)
        const m = key && M[key] ? M[key]() : pickMaterial(o.name, roomNumber);
        if (m) {
            o.material = m;
            o.castShadow = true;
            o.receiveShadow = true;
        }
    });
}

export function applyTexture(material, url) {
    const tex = new THREE.TextureLoader().load(url);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    material.map = tex;
    material.needsUpdate = true;
    return tex;
}
