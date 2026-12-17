import * as THREE from 'three';
import { loadGLB, loadJSON } from './kitLoader.js';
import { buildFurnitureCollider } from './colliders.js';
import { createAsset, preloadAssets, catalogDims, ASSET_SOURCES } from './assetCatalog.js';
import { planRoom, evaluateLayout } from './layoutPlanner.js';
import { roomFeatures } from './roomFeatures.js';
import { upperFloorDefs, buildUpperFloor } from './floors.js';
import { buildStairs } from './stairs.js';
import { CONFIG } from '../config.js';

const EXPORT = './export';

// Fase C: arsitektur diskala (S, 1, S) terhadap titik asal dunia supaya ruangan lebih lega
// (kamar 3×4 → 4,05×5,4 m, koridor 1,0 → 1,35 m, pintu 0,85 → 1,15 m). Tinggi tidak berubah.
// Perabot TIDAK diskala; posisinya (x·S, y, z·S). Pintu berputar di sumbu Y; skala XZ yang seragam
// komutatif dengan rotasi Y, jadi daun pintu tidak terdistorsi (shear) saat membuka.
const S = CONFIG.ARCH.SCALE;

// Mesh "benda" (pivot node di pusat benda) yang ikut pindah tapi tidak ikut melebar:
// pohon & tanaman (kalau diskala jadi gepeng) dan pelat nomor pintu (angkanya jadi lebar).
const KEEP_PROPORTION_RE = /^(ext_tree_crown|ext_tree_trunk|ext_plant_\d+|door_room_plate)$/;

function scaleArch(group) {
    group.scale.set(S, 1, S);
    group.userData.archScale = S;
    group.traverse((o) => {
        if (o !== group && o.name && KEEP_PROPORTION_RE.test(o.name)) o.scale.set(o.scale.x / S, o.scale.y, o.scale.z / S);
    });
}

// Muka ujung atap KM (ext_roof_bath_*, x −3,0..−1,5) sebidang dengan dinding barat kamar (x −1,5): z-fighting
// berupa garis merah di dinding kamar. Atap dipendekkan ROOF_INSET dari sisi kamar (BLENDER_ISSUES #6).
const ROOF_INSET = 0.01;
function fixBathRoofs(exterior) {
    exterior.traverse((o) => {
        if (!o.isMesh || !/^ext_roof_bath_\d+$/.test(o.name)) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const w = o.geometry.boundingBox.max.x - o.geometry.boundingBox.min.x;  // lebar lokal (kit)
        const k = (w - ROOF_INSET / S) / w;
        o.scale.x *= k;
        o.position.x -= (w * (1 - k)) / 2;      // sisi barat tetap, sisi kamar mundur
    });
}

const deg2rad = (d) => (d * Math.PI) / 180;
const LC = CONFIG.LAYOUT;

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
    scaleArch(corridor);
    const cCeil1 = corridor.getObjectByName('corr_ceiling');
    if (cCeil1) cCeil1.position.x += 0.003;
    root.add(corridor);

    const exterior = await loadGLB(`${EXPORT}/exterior.glb`);
    exterior.name = 'exterior';
    scaleArch(exterior);
    fixBathRoofs(exterior);
    root.add(exterior);

    // Fase E: kamar lantai 2 (05–08) dibuat dari kamar lantai 1 (posisi +FLOORS.HEIGHT, seed +SEED_OFFSET)
    const floor1 = rooms.map((r) => ({ ...r, floor: 1 }));
    const allRooms = [...floor1, ...upperFloorDefs(floor1)];

    const roomGroups = [];
    for (const r of allRooms) {
        const g = new THREE.Group();
        g.name = `room_${r.number}`;
        g.position.set(r.offset[0] * S, r.offset[1], r.offset[2] * S);   // z = −4·k·S
        g.userData = { roomNumber: r.number, preset: r.room_preset, bathPreset: r.bath_preset, seed: r.seed, floor: r.floor };

        const shell = await loadGLB(`${EXPORT}/shell_room.glb`);
        shell.name = `shell_${r.number}`;
        scaleArch(shell);
        g.add(shell);

        if (r.has_exit) {
            const extras = await loadGLB(`${EXPORT}/r01_extras.glb`);
            extras.name = `r01_extras_${r.number}`;
            scaleArch(extras);
            g.add(extras);
        }

        g.traverse((o) => {
            if (o.name === 'door_room' || o.name === 'door_bath' || o.name === 'door_exit') {
                o.userData.isDoor = true;
                o.userData.roomNumber = r.number;
            }
            if (o.name === 'door_room_plate') o.userData.roomNumber = r.number;

            if (o.name && o.name.startsWith('light_')) o.userData.roomNumber = r.number;
            o.userData.floor = r.floor;
        });

        const slotContainer = new THREE.Group();
        slotContainer.name = `slots_${r.number}`;
        g.add(slotContainer);
        g.userData.slotContainer = slotContainer;

        root.add(g);
        roomGroups.push({ def: r, group: g, slotContainer });
    }

    // menara tangga + lantai 2 (koridor balkon, pengisi celah, atap naik, batas utara)
    root.updateMatrixWorld(true);
    const corrFloor = corridor.getObjectByName('corr_floor');
    const corrBox = new THREE.Box3().setFromObject(corrFloor);
    const wallN = roomGroups[0].group.getObjectByName('room_wall_N');
    const topY = (CONFIG.FLOORS.COUNT - 1) * CONFIG.FLOORS.HEIGHT + new THREE.Box3().setFromObject(wallN).max.y + CONFIG.STAIRS.ROOF_ABOVE;
    const corrTop = new THREE.Box3().setFromObject(corridor.getObjectByName('corr_ceiling')).max.y;
    const stairs = buildStairs(null, corrBox, { topY, corrTop });
    root.add(stairs.group);
    const corridor2 = await loadGLB(`${EXPORT}/corridor.glb`);
    scaleArch(corridor2);
    const cCeil2 = corridor2.getObjectByName('corr_ceiling');
    if (cCeil2) cCeil2.position.x += 0.003;
    const upper = buildUpperFloor({ root, roomGroups }, corridor, corridor2, exterior, stairs);
    await replaceCorridorBox(root, /^ac_out_\d+$/, './assets/corridor/outdoor_unit.glb', 'outdoor_unit');
    await replaceCorridorBox(root, /^meter_box_\d+$/, './assets/corridor/electric_meter.glb', 'electric_meter');

    const world = {
        root, rooms: allRooms, layouts, slots, roomGroups,
        floorHeight: CONFIG.FLOORS.HEIGHT, stairs, upper,
        archScale: S,
        doors: [], lights: [], switches: [], spawn: null, spawnLookDir: null,
        brokenColliders: new Map(),   // col_* bawaan perabot yang rusak (nama → ukuran), untuk laporan
        layoutMode: LC.MODE,
    };

    // Pintu & lampu dikumpulkan dulu: fitur kamar untuk planner membaca pintu (ayunan, bukaan).
    scene.updateMatrixWorld(true);
    collectRefs(world);
    await fillAllRooms(world, 0);
    scene.updateMatrixWorld(true);

    return world;
}

// ------------------------------------------------------------------ isi kamar (Fase D)
// Mode 'procedural': planner SA (layoutPlanner.js) per kamar; hard ≠ 0 setelah retry → fallback preset.
// Mode 'preset': slot dari layouts.json (posisi slot × ARCH.SCALE). Perlengkapan KM selalu dari slot.
const ROOM_ASSETS = Object.keys(ASSET_SOURCES).filter((n) => CONFIG.FURNITURE[n] && !/^(toilet|gentong|bak_|shower|bath_mat)/.test(n));

function presetEntries(world, rg, dims, part) {
    const r = rg.def;
    const preset = world.layouts[part === 'bath' ? r.bath_preset : r.room_preset] || {};
    const out = [];
    for (const [slotName, asset] of Object.entries(preset)) {
        const slot = world.slots.get(slotName);
        if (!slot || !ASSET_SOURCES[asset]) { console.warn(`[assembleKos] slot/aset tak dikenal: ${slotName} → ${asset}`); continue; }
        const mountY = (CONFIG.FURNITURE[asset] || {}).mountY;
        out.push({ asset, slotName, x: slot.pos[0] * S, y: mountY !== undefined ? mountY : slot.pos[1], z: slot.pos[2] * S, rot: slot.rot_y_deg || 0 });
    }
    // kursi preset: menghadap meja, di depan meja (slot kit mengarahkan kursi menjauhi meja)
    const desk = out.find((e) => e.asset === 'desk'), chair = out.find((e) => e.asset === 'chair');
    if (desk && chair && dims.desk && dims.chair) {
        const a = deg2rad(desk.rot), f = [Math.sin(a), Math.cos(a)];
        const dist = dims.desk.d + dims.chair.d - LC.CHAIR_TUCK;   // origin kursi = sisi belakangnya
        chair.x = desk.x + f[0] * dist; chair.z = desk.z + f[1] * dist; chair.rot = (desk.rot + 180) % 360;
    }
    return out;
}

function presetPlan(world, rg, dims, extra = {}) {
    const entries = presetEntries(world, rg, dims, 'room');
    const plan = evaluateLayout(rg.features, dims, entries, { type: rg.def.room_preset, preset: true, ...extra });
    plan.items.forEach((it, i) => { it.y = entries[i].y; it.slotName = entries[i].slotName; });
    return plan;
}

async function addFurniture(world, rg, asset, x, y, z, rotDeg, slotName = null) {
    const obj = await createAsset(asset, rg.def.number);
    obj.position.set(x, y, z);
    obj.rotation.y = deg2rad(rotDeg);
    obj.userData.slotName = slotName;
    rg.slotContainer.add(obj);
    obj.updateMatrixWorld(true);
    const col = buildFurnitureCollider(obj, asset, world.brokenColliders);
    if (col) { col.userData.roomNumber = rg.def.number; col.userData.interactRoot = obj; }
    return obj;
}

// Rencanakan satu kamar (tanpa membangun 3D). seed: undefined → seed kamar + bump.
export function planFor(world, rg, dims, seedBump = 0, seedOverride) {
    if (!rg.features) rg.features = roomFeatures(world, rg);
    if (world.layoutMode === 'preset') return presetPlan(world, rg, dims);
    const seed = seedOverride !== undefined ? seedOverride >>> 0 : (rg.def.seed + seedBump * LC.SEED_BUMP) >>> 0;
    const plan = planRoom(rg.features, dims, seed);
    if (plan.valid) return plan;
    console.warn(`[assembleKos] kamar ${rg.def.number}: planner gagal (hard ${plan.terms.hard.toFixed(3)}, seed ${seed}) → preset`);
    return presetPlan(world, rg, dims, { fallback: true, failedSeed: seed, failedTerms: plan.terms });
}

export async function buildRoom(world, rg, plan) {
    for (let i = rg.slotContainer.children.length - 1; i >= 0; i--) rg.slotContainer.remove(rg.slotContainer.children[i]);
    rg.plan = plan;
    for (const it of plan.items) await addFurniture(world, rg, it.asset, it.x, it.y, it.z, it.rot, it.slotName || null);
    const dims = world.dims;
    for (const e of presetEntries(world, rg, dims, 'bath')) await addFurniture(world, rg, e.asset, e.x, e.y, e.z, e.rot, e.slotName);
}

export async function fillAllRooms(world, seedBump = 0) {
    if (!world.dims) {
        const bathAssets = Object.values(world.layouts).filter((v) => typeof v === 'object').flatMap((v) => Object.values(v));
        await preloadAssets([...ROOM_ASSETS, ...bathAssets.filter((a) => ASSET_SOURCES[a])]);
        world.dims = await catalogDims([...ROOM_ASSETS, ...bathAssets.filter((a) => ASSET_SOURCES[a])]);
    }
    for (const rg of world.roomGroups) {
        const plan = planFor(world, rg, world.dims, seedBump);
        await buildRoom(world, rg, plan);
    }
}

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

// Ganti mesh kotak koridor (ac_out_*, meter_box_*) dengan model GLB, pertahankan mesh asli sebagai collider tak terlihat.
async function replaceCorridorBox(root, nameRe, url, prefix) {
    const targets = [];
    root.traverse((o) => { if (o.isMesh && nameRe.test(o.name)) targets.push(o); });
    if (targets.length === 0) return;

    const template = await loadGLB(url);
    const rawBox = new THREE.Box3().setFromObject(template);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawCenter = rawBox.getCenter(new THREE.Vector3());

    for (const box of targets) {
        if (!box.geometry.boundingBox) box.geometry.computeBoundingBox();
        const bb = box.geometry.boundingBox;
        const size = bb.getSize(new THREE.Vector3());
        const k = Math.min(size.z / rawSize.x, size.y / rawSize.y);

        const wrap = new THREE.Group();
        const model = template.clone();
        model.position.set(-rawCenter.x, -rawCenter.y, -rawBox.min.z);
        model.traverse((o) => {
            if (!o.isMesh) return;
            o.userData.preserveMaterials = true;
            o.userData.noCollide = true;
            o.castShadow = true;
            o.receiveShadow = true;
        });
        wrap.add(model);
        wrap.scale.setScalar(k);
        wrap.rotation.y = Math.PI / 2;
        wrap.position.set(box.position.x + bb.min.x + 0.003, box.position.y, box.position.z);
        wrap.name = `${prefix}_${box.name}`;
        box.parent.add(wrap);

        box.visible = false;
        box.userData.isCollider = true;
        box.userData.noMerge = true;
    }
}
