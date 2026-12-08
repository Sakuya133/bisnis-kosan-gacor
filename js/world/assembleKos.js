import * as THREE from 'three';
import { loadGLB, loadJSON } from './kitLoader.js';

const EXPORT = './export';

const VARIATION = false;

const BED_MAIN_CONFLICTS = ['slot_bed_L', 'slot_bed_R', 'slot_nightstand', 'slot_headpanel'];

const deg2rad = (d) => (d * Math.PI) / 180;

function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function pickVariant(slotName, slotDef, rng, chosenSlots) {

    if (slotName === 'slot_bed_main' && BED_MAIN_CONFLICTS.some((s) => chosenSlots.has(s))) return null;
    if (BED_MAIN_CONFLICTS.includes(slotName) && chosenSlots.has('slot_bed_main')) return null;

    const candidates = (slotDef.accepts || []).filter((a) => {

        return true;
    });
    if (candidates.length === 0) return null;
    return candidates[Math.floor(rng() * candidates.length)];
}

export async function assembleKos(scene) {
    const [rooms, layouts, slotsArr] = await Promise.all([
        loadJSON(`${EXPORT}/rooms.json`),
        loadJSON(`${EXPORT}/layouts.json`),
        loadJSON(`${EXPORT}/slots.json`),
    ]);

    const slots = new Map(slotsArr.map((s) => [s.name, s]));

    const root = new THREE.Group();
    root.name = 'kos_root';
    scene.add(root);

    const corridor = await loadGLB(`${EXPORT}/corridor.glb`);
    corridor.name = 'corridor';
    root.add(corridor);

    const exterior = await loadGLB(`${EXPORT}/exterior.glb`);
    exterior.name = 'exterior';
    root.add(exterior);

    const roomGroups = [];
    for (const r of rooms) {
        const g = new THREE.Group();
        g.name = `room_${r.number}`;
        g.position.set(r.offset[0], r.offset[1], r.offset[2]);
        g.userData = { roomNumber: r.number, preset: r.room_preset, bathPreset: r.bath_preset, seed: r.seed };

        const shell = await loadGLB(`${EXPORT}/shell_room.glb`);
        shell.name = `shell_${r.number}`;
        g.add(shell);

        if (r.has_exit) {
            const extras = await loadGLB(`${EXPORT}/r01_extras.glb`);
            extras.name = `r01_extras_${r.number}`;
            g.add(extras);
        }

        g.traverse((o) => {
            if (o.name === 'door_room' || o.name === 'door_bath' || o.name === 'door_exit') {
                o.userData.isDoor = true;
                o.userData.roomNumber = r.number;
            }
            if (o.name === 'door_room_plate') o.userData.roomNumber = r.number;

            if (o.name && o.name.startsWith('light_')) o.userData.roomNumber = r.number;
        });

        const slotContainer = new THREE.Group();
        slotContainer.name = `slots_${r.number}`;
        g.add(slotContainer);
        g.userData.slotContainer = slotContainer;

        root.add(g);
        roomGroups.push({ def: r, group: g, slotContainer });
    }

    const world = {
        root, rooms, layouts, slots, roomGroups,
        doors: [], lights: [], switches: [], spawn: null, spawnLookDir: null,
        VARIATION,
    };

    await fillAllRooms(world, 0);

    scene.updateMatrixWorld(true);
    collectRefs(world);

    return world;
}

const MODEL_OVERRIDES = {
    chair: './assets/bedroom/chair.glb',
    desk: './assets/bedroom/desk.glb',
    bed_single: './assets/bedroom/single_bed.glb',
    bed_double: './assets/bedroom/double_bed.glb',
    nightstand: './assets/bedroom/nightstand1.glb',
    wardrobe_2door: './assets/bedroom/wardrobe2.glb', 
    wardrobe_tall: './assets/bedroom/wardrobe_thin.glb',
    wardrobe_sliding: './assets/bedroom/wardrobe2.glb',
    shelf_floating: './assets/bedroom/shelf.glb',
    wall_shelf: './assets/bedroom/shelf.glb',
    ac_split: './assets/bedroom/air_conditioner.glb',

    toilet_duduk: './assets/bathroom/toilet.glb',
    toilet_jongkok: './assets/bathroom/toilet_squat.glb',
    gentong: './assets/bathroom/baskom.glb',
    bak_putih: './assets/bathroom/baskom.glb',
    shower_column: './assets/bathroom/shower1.glb',
    shower_glass: './assets/bathroom/shower2.glb',
};

const texturedAssets = [
    'chair', 'desk', 'bed_single', 'bed_double',
    'nightstand', 'wardrobe_2door', 'wardrobe_tall',
    'wardrobe_sliding', 'shelf_floating', 'wall_shelf',
    'ac_split', 'toilet_duduk', 'toilet_jongkok',
    'gentong', //'bak_putih', 
    'shower_column', 'shower_glass'
];

export async function fillAllRooms(world, seedBump = 0) {
    for (const rg of world.roomGroups) {

        disposeChildren(rg.slotContainer);

        const r = rg.def;
        const preset = { ...(world.layouts[r.room_preset] || {}), ...(world.layouts[r.bath_preset] || {}) };
        const rng = mulberry32((r.seed + seedBump * 1000) >>> 0);

        const chosen = new Map();
        const chosenSet = new Set();
        const slotNames = Object.keys(preset);

        if (world.VARIATION) {
            for (const slotName of slotNames) {
                const slotDef = world.slots.get(slotName);
                if (!slotDef) continue;
                const asset = pickVariant(slotName, slotDef, rng, chosenSet);
                if (asset) { chosen.set(slotName, asset); chosenSet.add(slotName); }
            }
        } else {
            for (const slotName of slotNames) { chosen.set(slotName, preset[slotName]); }
        }

        for (const [slotName, assetName] of chosen) {
            const slotDef = world.slots.get(slotName);
            if (!slotDef) { console.warn(`[assembleKos] slot tak dikenal: ${slotName}`); continue; }
            //const raw = await loadGLB(`${EXPORT}/catalog/${assetName}.glb`);

            const modelPath = MODEL_OVERRIDES[assetName] || `${EXPORT}/catalog/${assetName}.glb`;
            const raw = await loadGLB(modelPath);

            const cx = visualCenterX(raw);
            if (Math.abs(cx) > 0.5) {
                raw.position.x = -cx;
                if (!warnedParked.has(assetName)) {
                    warnedParked.add(assetName);
                    console.warn(`[assembleKos] aset terparkir dikoreksi (X -= ${cx.toFixed(2)} m): ${assetName}`);
                }
            }

            const asset = new THREE.Group();
            asset.add(raw);
            asset.scale.setScalar(0.8);
            asset.position.set(
                slotDef.pos[0] 
                + ( assetName === 'desk' ? 0.3 : 
                    assetName === 'chair' ? 0.2 : 
                    assetName === 'bed_single' ? -0.7 : 
                    assetName === 'bed_double' ? -0.5 : 
                    assetName === 'nightstand' ? -0.2 : 
                    assetName === 'wall_shelf' ? -0.1 : 
                    assetName === 'wardrobe_sliding' ? 0.3 : 
                    assetName === 'wardrobe_2door' ? 0.3 : 
                    assetName === 'wardrobe_tall' ? 0.2 : 
                    assetName === 'gentong' ? 0.4 : 
                    assetName === 'bak_putih' ? 0.4 : 
                    assetName === 'toilet_jongkok' ? 0.3 : 
                    assetName === 'toilet_duduk' ? 0.4 : 0), 
                slotDef.pos[1] + 
                    (assetName === 'shower_column' ? 1.4 :
                    assetName === 'shower_glass' ? 1.9 :  0), 
                slotDef.pos[2] + 
                    (assetName === 'desk' ? 0.3 : 
                    assetName === 'shower_glass' ? 0.1 :
                    assetName === 'chair' ? 0.2 : 0));
            asset.rotation.y = deg2rad(slotDef.rot_y_deg || 0)
                + (assetName === 'chair' ? Math.PI : 0);


            let dims = null;

            const preserveTexture = texturedAssets.includes(assetName);

            raw.traverse((o) => {
                o.userData.roomNumber = r.number;

                if (o.isMesh && texturedAssets.includes(assetName)) {
                    o.userData.preserveMaterials = true;
                }

                if (o.userData && o.userData.category && o.userData.w !== undefined) {
                    dims = { w: o.userData.w, d: o.userData.d, h: o.userData.h };
                }
            });
            asset.userData.isFurniture = true;
            asset.userData.assetName = assetName;
            asset.userData.slotName = slotName;
            asset.userData.roomNumber = r.number;
            asset.userData.dims = dims;
            rg.slotContainer.add(asset);
        }
    }
}

const _vcBox = new THREE.Box3();
const _vcTmp = new THREE.Box3();
function visualCenterX(root) {
    root.updateMatrixWorld(true);
    _vcBox.makeEmpty();
    let has = false;
    root.traverse((o) => {
        if (o.isMesh && !(o.name && o.name.startsWith('col_'))) {
            _vcTmp.setFromObject(o); _vcBox.union(_vcTmp); has = true;
        }
    });
    return has ? (_vcBox.min.x + _vcBox.max.x) / 2 : 0;
}
const warnedParked = new Set();

function collectRefs(world) {
    world.doors = [];
    world.lights = [];

    world.root.traverse((o) => {
        if (o.userData && o.userData.isDoor) {
            const angleDeg = (o.userData.open_angle_deg !== undefined)
                ? o.userData.open_angle_deg
                : DOOR_FALLBACK_DEG[o.name] || 90;
            world.doors.push({
                node: o,
                kind: o.name.replace('door_', ''),
                roomNumber: o.userData.roomNumber,
                openAngle: deg2rad(angleDeg),
                closedRotY: o.rotation.y,
                t: 0,
                target: 0,
                moving: false,
            });
        }
        if (o.name && o.name.startsWith('light_')) {
            const wp = new THREE.Vector3();
            o.getWorldPosition(wp);
            let kind = 'corr';
            if (o.name.startsWith('light_room')) kind = 'room';
            else if (o.name.startsWith('light_bath')) kind = 'bath';
            world.lights.push({
                empty: o, name: o.name, kind,
                roomNumber: o.userData.roomNumber || null,
                worldPos: wp, pointLight: null, on: true,
            });
        }
        if (o.name === 'spawn_player') {
            const wp = new THREE.Vector3();
            o.getWorldPosition(wp);
            world.spawn = wp;

            world.spawnLookDir = new THREE.Vector3(0, 0, -1);
        }
    });

    if (!world.spawn) {
        console.warn('[assembleKos] spawn_player tidak ditemukan; fallback (2,1,2).');
        world.spawn = new THREE.Vector3(2, 1, 2);
        world.spawnLookDir = new THREE.Vector3(0, 0, -1);
    }
}

const DOOR_FALLBACK_DEG = { door_room: 90, door_bath: 90, door_exit: -90 };

const STRUCTURAL_RE = /^(room|bath|corr)_(floor|ceiling)$/;
export function isStaticCollider(name) {
    if (!name) return false;
    if (name.startsWith('col_door')) return false;

    if (name.startsWith('ext_') || name.startsWith('col_ext')) return false;
    if (name.startsWith('col_')) return true;
    if (STRUCTURAL_RE.test(name)) return true;
    if (name.startsWith('corr_wall') || name.startsWith('corr_end')) return true;
    return false;
}

const _gbox = new THREE.Box3();
const _gsize = new THREE.Vector3();
const OVERSIZE_M = 8;
const warnedOversize = new Set();
const isFurnitureCollider = (name) =>
    name.startsWith('col_') && !/^col_(room|bath|r01|door|ext|corr)/.test(name);

export function collectStaticColliderMeshes(world) {
    const out = [];
    world.root.updateMatrixWorld(true);
    world.root.traverse((o) => {
        if (!o.isMesh || !isStaticCollider(o.name)) return;
        if (isFurnitureCollider(o.name)) {
            let g = o.geometry, tmp = false;
            if (g.index !== null) { g = g.toNonIndexed(); tmp = true; }
            _gbox.setFromBufferAttribute(g.getAttribute('position')).applyMatrix4(o.matrixWorld);
            if (tmp) g.dispose();
            _gbox.getSize(_gsize);
            if (Math.max(_gsize.x, _gsize.y, _gsize.z) > OVERSIZE_M) {
                if (!warnedOversize.has(o.name)) {
                    warnedOversize.add(o.name);
                    console.warn(`[collision] collider perabot raksasa dilewati (data export rusak): ${o.name} ` +
                        `${_gsize.x.toFixed(1)}×${_gsize.y.toFixed(1)}×${_gsize.z.toFixed(1)} m`);
                }
                return;
            }
        }
        out.push(o);
    });
    return out;
}

export function collectInteractables(world) {
    const roots = [];
    world.root.traverse((o) => {
        if (o.userData && (o.userData.isDoor || o.userData.isFurniture || o.userData.isSwitch)) roots.push(o);
    });
    return roots;
}

function disposeChildren(group) {
    for (let i = group.children.length - 1; i >= 0; i--) {
        group.remove(group.children[i]);
    }
}
