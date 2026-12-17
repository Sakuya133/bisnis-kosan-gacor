import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { requestLightRefresh } from './lighting.js';
import { visualBoxIn } from './colliders.js';
import { kelvinColor } from '../lighting/kelvin.js';
import { loadGLB } from './kitLoader.js';

const PR = CONFIG.PROPS;
const BULB_ON = CONFIG.LIGHTING.BULB_EMISSIVE;

// Plat nomor (CanvasTexture). Step 4 (F2): strip bawah berwarna status kamar (hijau/kuning/merah), digambar ulang
// lewat setPlateStatus() saat data kamar berubah. statusColor null = plat polos seperti Step 1.
function drawPlate(c, num, statusColor = null) {
    const g = c.getContext('2d');
    const strip = statusColor ? CONFIG.BOOKING.PLATE_STRIP_PX : 0;
    g.fillStyle = '#1d1d1f'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#c8a24a'; g.fillRect(6, 6, c.width - 12, c.height - 12 - strip);
    if (strip) { g.fillStyle = statusColor; g.fillRect(6, c.height - 6 - strip, c.width - 12, strip); }
    g.fillStyle = '#1d1d1f';
    g.font = `bold ${strip ? 104 : 120}px Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(num, c.width / 2, (c.height - strip) / 2 + 6);
}

function numberPlateTexture(num) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 192;
    drawPlate(c, num);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

export function setPlateStatus(world, num, statusColor) {
    const plate = world.root.getObjectByName(`plate_number_${num}`);
    if (!plate || !plate.material.map) return false;
    const tex = plate.material.map;
    drawPlate(tex.image, num, statusColor);
    tex.needsUpdate = true;
    plate.userData.statusColor = statusColor;
    return true;
}

export async function addProps(world) {
    addDoorPlates(world);
    addCeilingLamps(world);
    await addWallSwitches(world);
}

function addDoorPlates(world) {
    world.root.traverse((o) => {
        if (o.name !== 'door_room_plate') return;
        const num = o.userData.roomNumber || '00';
        const tex = numberPlateTexture(num);
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1 });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(PR.PLATE.W, PR.PLATE.H), mat);

        plane.rotation.y = Math.PI / 2;
        plane.position.set(0.02, 0, 0);
        plane.name = `plate_number_${num}`;
        o.add(plane);
    });
}

function addCeilingLamps(world) {
    const diskGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.05, 20);
    const bulbGeo = new THREE.SphereGeometry(0.07, 16, 12);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xECECEC, roughness: 0.7 });

    for (const L of world.lights) {
        const fixture = new THREE.Group();
        fixture.position.copy(L.worldPos);

        fixture.position.y -= 0.05;

        const disk = new THREE.Mesh(diskGeo, baseMat);
        fixture.add(disk);

        const bulbMat = new THREE.MeshStandardMaterial({
            color: 0xfff4d6, emissiveIntensity: L.on ? BULB_ON : 0.0, roughness: 1,
        });
        kelvinColor((CONFIG.LIGHTING.POINT[L.kind] || CONFIG.LIGHTING.POINT.room).kelvin, bulbMat.emissive,
            { desaturate: CONFIG.LIGHTING.LAMP_WHITE_BALANCE });     // L4: 2700–3000 K
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.y = -0.05;
        fixture.add(bulb);

        fixture.name = `lamp_${L.name}`;
        world.root.add(fixture);
        L.bulbMesh = bulb;
        L.bulbMat = bulbMat;
    }
}

// Saklar di dinding bagian dalam, di sisi GAGANG pintu kamar (ujung daun yang jauh dari engsel), sejauh GAP dari
// tepi daun. Posisi diturunkan dari bbox daun pintu, jadi ikut ARCH.SCALE dan tidak jatuh di lubang pintu
// (Step 1: saklar tetap di (1,47; 1,1; 1,3), tepat di dalam bukaan pintu).
const _box = new THREE.Box3();
const _hinge = new THREE.Vector3();
const _center = new THREE.Vector3();
export function switchPoseFor(rg) {
    let door = null;
    rg.group.traverse((o) => { if (!door && o.name === 'door_room') door = o; });
    if (!door) return null;
    rg.group.updateMatrixWorld(true);
    visualBoxIn(door, rg.group, _box);             // daun tertutup, di ruang lokal grup kamar
    if (_box.isEmpty()) return null;
    _hinge.setFromMatrixPosition(door.matrixWorld);
    rg.group.worldToLocal(_hinge);
    _box.getCenter(_center);
    const sx = _box.max.x - _box.min.x, sz = _box.max.z - _box.min.z;
    const alongZ = sz >= sx;                        // sumbu dinding = sumbu panjang daun
    const SW = PR.SWITCH;
    const pos = new THREE.Vector3(0, SW.HEIGHT, 0);
    let rotY;
    if (alongZ) {
        const latch = Math.abs(_box.min.z - _hinge.z) > Math.abs(_box.max.z - _hinge.z) ? _box.min.z : _box.max.z;
        const dir = Math.sign(latch - _hinge.z) || -1;
        pos.z = latch + dir * (SW.GAP + SW.W / 2);
        const inward = Math.sign(0 - _hinge.x) || -1; // pusat kamar = titik asal grup
        pos.x = _hinge.x + inward * (SW.D / 2 + 0.002);
        rotY = inward < 0 ? -Math.PI / 2 : Math.PI / 2;
    } else {
        const latch = Math.abs(_box.min.x - _hinge.x) > Math.abs(_box.max.x - _hinge.x) ? _box.min.x : _box.max.x;
        const dir = Math.sign(latch - _hinge.x) || -1;
        pos.x = latch + dir * (SW.GAP + SW.W / 2);
        const inward = Math.sign(0 - _hinge.z) || -1;
        pos.z = _hinge.z + inward * (SW.D / 2 + 0.002);
        rotY = inward < 0 ? Math.PI : 0;
    }
    return { pos, rotY };
}

async function addWallSwitches(world) {
    const template = await loadGLB('./assets/bedroom/switch.glb');
    const rawBox = new THREE.Box3().setFromObject(template);
    const rawCenter = rawBox.getCenter(new THREE.Vector3());

    world.switches = [];
    for (const rg of world.roomGroups) {
        const num = rg.def.number;

        const roomLights = world.lights.filter((l) => l.roomNumber === num && (l.kind === 'room' || l.kind === 'bath'));
        if (roomLights.length === 0) continue;
        const pose = switchPoseFor(rg);
        if (!pose) { console.warn(`[props] pintu kamar ${num} tidak ditemukan; saklar dilewati`); continue; }

        const sw = new THREE.Group();
        const model = template.clone();
        model.position.set(-rawCenter.x, -rawCenter.y, -rawCenter.z);
        model.traverse((o) => {
            if (!o.isMesh) return;
            o.material = Array.isArray(o.material)
                ? o.material.map((m) => m.clone())
                : o.material.clone();
            o.userData.preserveMaterials = true;
            o.userData.isSwitch = true;
            o.userData.noMerge = true;
            o.userData.roomNumber = num;
        });
        sw.add(model);
        sw.position.copy(pose.pos);
        sw.rotation.y = pose.rotY;
        sw.name = `switch_${num}`;
        sw.userData.isSwitch = true;
        sw.userData.noMerge = true;
        sw.userData.roomNumber = num;
        rg.group.add(sw);

        // override (L4): null = ikut lampu otomatis malam; true/false = dipaksa saklar sampai pergantian siang/malam
        const entry = { mesh: sw, roomNumber: num, lights: roomLights, on: true, override: null };
        sw.userData.switchRef = entry;
        sw.traverse((o) => { o.userData.switchRef = entry; });
        world.switches.push(entry);
    }
}

// Satu pintu untuk status lampu (saklar E dan lampu otomatis malam L4). Jumlah PointLight tidak berubah: lampu logis
// mati → pool memasang lampu lain / intensitas 0 di frame berikutnya.
export function setLampOn(L, on) {
    L.on = !!on;
    if (L.pointLight && !L.on) L.pointLight.intensity = 0;
    if (L.bulbMat) L.bulbMat.emissiveIntensity = L.on ? BULB_ON : 0.0;
}

export function setSwitchState(entry, on) {
    entry.on = !!on;
    for (const L of entry.lights) setLampOn(L, entry.on);
    const tint = entry.on ? 0xffffff : 0x8a9096;
    entry.mesh.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && m.color) m.color.set(tint);
    });
    requestLightRefresh();
}

export function toggleSwitch(entry) {
    setSwitchState(entry, !entry.on);
    entry.override = entry.on;          // L4: menimpa lampu otomatis sampai pergantian siang ↔ malam berikutnya
}
