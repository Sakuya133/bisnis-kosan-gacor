import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { isStaticColliderMesh } from '../world/colliders.js';
import { getSettings, updateSettings } from '../core/settings.js';
import { wallpaperTexture, sheetTexture } from '../world/textures.js';
import { currentModal, isTouchMode } from '../ui/uiState.js';
import { getSunPosition, localToDate } from '../lighting/timeOfDay.js';
import { toggleSwitch } from '../world/props.js';
import { TESTS4 } from './selfTest4.js';

// Uji deterministik di halaman (dimuat hanya oleh tools/selftest.mjs lewat import dinamis).
// Fisika pemain disimulasikan dengan dt tetap (60 fps × STEPS_PER_FRAME substep), tanpa render,
// jadi hasilnya bisa diulang. Semua posisi diambil dari dunia (lantai, daun pintu), bukan di-hardcode.

const _b = new THREE.Box3();

function worldBox(obj) {
    obj.updateWorldMatrix(true, true);
    return new THREE.Box3().setFromObject(obj, true);
}

function findAll(root, pred) {
    const out = [];
    root.traverse((o) => { if (pred(o)) out.push(o); });
    return out;
}

// Yaw supaya arah maju = (dx, dz). Arah maju pemain = (-sin yaw, 0, -cos yaw).
const yawToward = (dx, dz) => Math.atan2(-dx, -dz);

function makeSim(kos) {
    const { player, collision, interaction } = kos;
    const STEPS = CONFIG.PHYSICS.STEPS_PER_FRAME;
    const keys = player.keyStates;
    function clearKeys() { for (const k of Object.keys(keys)) keys[k] = false; }
    function feet() {
        const c = player.collider;
        return new THREE.Vector3(c.start.x, c.start.y - c.radius, c.start.z);
    }
    function center() {
        const c = player.collider;
        return new THREE.Vector3((c.start.x + c.end.x) / 2, (c.start.y + c.end.y) / 2, (c.start.z + c.end.z) / 2);
    }
    // onFrame(t) mengatur input; check(t) dipanggil tiap substep, return string = gagal.
    function simulate(seconds, onFrame, check) {
        const frameDt = 1 / 60;
        const dt = frameDt / STEPS;
        const frames = Math.round(seconds * 60);
        for (let f = 0; f < frames; f++) {
            const t = f * frameDt;
            if (onFrame) onFrame(t);
            for (let i = 0; i < STEPS; i++) {
                player.update(dt, collision.octrees());
                if (check) {
                    const err = check(t);
                    if (err) { clearKeys(); return err; }
                }
            }
            interaction.updateDoors(frameDt);
        }
        clearKeys();
        return null;
    }
    function place(x, y, z, yaw = 0) {
        kos.setPose({ x, y, z, yaw, pitch: 0 });
        player.velocity.set(0, 0, 0);
        // satu substep kecil supaya status lantai terisi
        player.update(1e-4, collision.octrees());
    }
    return { simulate, place, feet, center, keys, clearKeys };
}

function closeAllDoors(kos) {
    for (const d of kos.world.doors) kos.interaction.setDoorOpen(d, false);
}

function roomBoxes(kos) {
    const out = [];
    for (const rg of kos.world.roomGroups) {
        const floor = findAll(rg.group, (o) => o.isMesh && o.name === 'room_floor')[0];
        const bath = findAll(rg.group, (o) => o.isMesh && o.name === 'bath_floor')[0];
        out.push({ number: rg.def.number, rg, floor: floor && worldBox(floor), bath: bath && worldBox(bath) });
    }
    return out;
}

function doorInfo(kos, d) {
    // bbox daun pintu saat tertutup (dunia)
    const box = worldBox(d.node);
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const alongX = size.x > size.z; // daun membentang di X → bidang pintu tegak lurus Z
    return { box, center: c, alongX };
}

// ------------------------------------------------------------------ uji
function testWallStress(kos, sim) {
    const r = CONFIG.PLAYER.RADIUS;
    const tol = r * 0.5;
    const results = [];
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (const room of roomBoxes(kos)) {
        if (!room.floor) continue;
        closeAllDoors(kos);
        const fb = room.floor;
        const cx = (fb.min.x + fb.max.x) / 2, cz = (fb.min.z + fb.max.z) / 2;
        sim.place(cx, fb.max.y, cz, 0);
        let target = 0;
        let maxPen = 0;
        const err = sim.simulate(20, (t) => {
            const phase = Math.floor(t / 1.5);
            if (phase !== target) target = phase;
            // arah: bergantian ke sudut acak & dinding acak
            const ang = rnd() < 0.02 ? rnd() * Math.PI * 2 : null;
            if (ang !== null || t === 0) {
                const p = sim.center();
                const corners = [[fb.min.x, fb.min.z], [fb.max.x, fb.min.z], [fb.min.x, fb.max.z], [fb.max.x, fb.max.z]];
                const [tx, tz] = corners[Math.floor(rnd() * 4)];
                kos.player.setLook(yawToward(tx - p.x, tz - p.z), 0);
            }
            sim.keys.KeyW = true;
            sim.keys.ShiftLeft = true;
        }, () => {
            const c = sim.center();
            const pen = Math.max(fb.min.x + r - c.x, c.x - (fb.max.x - r), fb.min.z + r - c.z, c.z - (fb.max.z - r), 0);
            maxPen = Math.max(maxPen, pen);
            if (pen > tol) return `menembus dinding kamar ${room.number}: penetrasi ${pen.toFixed(3)} m di (${c.x.toFixed(2)}, ${c.z.toFixed(2)})`;
            if (sim.feet().y < fb.max.y - 0.05) return `jatuh menembus lantai kamar ${room.number} (y=${sim.feet().y.toFixed(2)})`;
            return null;
        });
        results.push({ name: `lari 20 s menabrak dinding/sudut kamar ${room.number}`, pass: !err, detail: err || `penetrasi maks ${(maxPen * 100).toFixed(1)} cm (batas ${(tol * 100).toFixed(0)} cm)` });
    }
    return results;
}

// Lari 20 s ke arah acak di dalam sebuah kotak lantai (KM / koridor); cek penetrasi dinding pada sumbu `axes`.
function stressInBox(kos, sim, label, fb, axes, seed0) {
    const r = CONFIG.PLAYER.RADIUS;
    const tol = r * 0.5;
    let seed = seed0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const cx = (fb.min.x + fb.max.x) / 2, cz = (fb.min.z + fb.max.z) / 2;
    sim.place(cx, fb.max.y, cz, 0);
    let maxPen = 0;
    const err = sim.simulate(20, (t) => {
        if (t === 0 || rnd() < 0.02) {
            const p = sim.center();
            const tx = fb.min.x + rnd() * (fb.max.x - fb.min.x), tz = fb.min.z + rnd() * (fb.max.z - fb.min.z);
            const ex = axes.includes('x') ? (rnd() < 0.5 ? fb.min.x - 1 : fb.max.x + 1) : tx;
            kos.player.setLook(yawToward(ex - p.x, tz - p.z), 0);
        }
        sim.keys.KeyW = true; sim.keys.ShiftLeft = true;
    }, () => {
        const c = sim.center();
        const insideZ = c.z > fb.min.z && c.z < fb.max.z;
        let pen = 0;
        if (axes.includes('x') && insideZ) pen = Math.max(pen, fb.min.x + r - c.x, c.x - (fb.max.x - r));
        if (axes.includes('z')) pen = Math.max(pen, fb.min.z + r - c.z, c.z - (fb.max.z - r));
        maxPen = Math.max(maxPen, pen);
        if (pen > tol) return `menembus dinding ${label}: penetrasi ${pen.toFixed(3)} m di (${c.x.toFixed(2)}, ${c.z.toFixed(2)})`;
        // tenggelam menembus pelat (bukan sudah di lantai lain: sejak Fase E pemain bisa turun lewat tangga)
        const fy = sim.feet().y, insideX = c.x > fb.min.x && c.x < fb.max.x;
        if (insideZ && insideX && fy < fb.max.y - 0.05 && fy > fb.max.y - 1.5) return `jatuh menembus lantai ${label}`;
        return null;
    });
    return { name: `lari 20 s menabrak dinding/sudut ${label}`, pass: !err, detail: err || `penetrasi maks ${(maxPen * 100).toFixed(1)} cm (batas ${(tol * 100).toFixed(0)} cm)` };
}

function testBathAndCorridorStress(kos, sim) {
    const out = [];
    closeAllDoors(kos);
    for (const room of roomBoxes(kos)) if (room.bath) out.push(stressInBox(kos, sim, `KM ${room.number}`, room.bath, ['x', 'z'], 777 + +room.number));
    const floors = findAll(kos.world.root, (o) => o.isMesh && o.name === 'corr_floor');
    for (const f of floors) out.push(stressInBox(kos, sim, `koridor y=${worldBox(f).max.y.toFixed(1)}`, worldBox(f), ['x'], 4242));
    return out;
}

function testCorridorFloor(kos, sim) {
    const floors = findAll(kos.world.root, (o) => o.isMesh && o.name === 'corr_floor');
    const out = [];
    for (const f of floors) {
        const b = worldBox(f);
        const x = (b.min.x + b.max.x) / 2;
        sim.place(x, b.max.y, b.max.z - 0.5, yawToward(0, -1));
        let minY = Infinity;
        let err = sim.simulate(8, () => { sim.keys.KeyW = true; sim.keys.ShiftLeft = true; }, () => {
            const y = sim.feet().y; minY = Math.min(minY, y);
            return y < b.max.y - 0.05 ? `jatuh menembus lantai koridor (y=${y.toFixed(2)})` : null;
        });
        const reachedNorth = sim.center().z < b.min.z + 1.5;
        if (!err && !reachedNorth) err = `tidak sampai ujung utara koridor (z=${sim.center().z.toFixed(2)}, ujung ${b.min.z.toFixed(2)})`;
        out.push({ name: `koridor y=${b.max.y.toFixed(1)}: jalan ujung ke ujung`, pass: !err, detail: err || `y minimum ${minY.toFixed(3)} m` });
    }
    return out;
}

function testDoors(kos, sim) {
    const r = CONFIG.PLAYER.RADIUS;
    const out = [];
    for (const d of kos.world.doors) {
        closeAllDoors(kos);
        const info = doorInfo(kos, d);
        // sisi pendekatan: dari luar ruangan yang dimasuki pintu (room: dari koridor +X, bath: dari kamar +X, exit: dari dalam kamar −Z)
        let start, push, crossed, label;
        const c = info.center;
        if (d.kind === 'room') {
            const plane = info.box.max.x;
            start = [plane + 0.65, c.z]; push = [-1, 0];
            crossed = () => sim.center().x < plane - r * 0.5;
            label = `pintu kamar ${d.roomNumber}`;
        } else if (d.kind === 'bath') {
            const plane = info.box.max.x;
            start = [plane + 0.65, c.z]; push = [-1, 0];
            crossed = () => sim.center().x < plane - r * 0.5;
            label = `pintu KM ${d.roomNumber}`;
        } else {
            const plane = info.box.min.z;
            start = [c.x, plane - 0.65]; push = [0, 1];
            crossed = () => sim.center().z > info.box.max.z + r * 0.5;
            label = `pintu keluar ${d.roomNumber}`;
        }
        const floorY = info.box.min.y;
        // tertutup → harus menahan
        sim.place(start[0], floorY, start[1], yawToward(push[0], push[1]));
        let err = sim.simulate(3, () => { sim.keys.KeyW = true; sim.keys.ShiftLeft = true; }, () => crossed() ? `${label} tertutup bisa ditembus` : null);
        out.push({ name: `${label} tertutup menahan`, pass: !err, detail: err || 'tertahan' });
        // terbuka → bisa dilewati
        kos.interaction.setDoorOpen(d, true);
        sim.place(start[0], floorY, start[1], yawToward(push[0], push[1]));
        sim.simulate(3, () => { sim.keys.KeyW = true; });
        const passed = crossed();
        out.push({ name: `${label} terbuka bisa dilewati`, pass: passed, detail: passed ? 'lewat' : `tertahan di (${sim.center().x.toFixed(2)}, ${sim.center().z.toFixed(2)})` });
        kos.interaction.setDoorOpen(d, false);
    }
    return out;
}

function testYard(kos, sim) {
    const gravel = findAll(kos.world.root, (o) => o.isMesh && o.name === 'ext_gravel')[0];
    if (!gravel) return [{ name: 'halaman depan', pass: false, detail: 'ext_gravel tidak ditemukan' }];
    const b = worldBox(gravel);
    const x = b.max.x - 0.6, z = (b.min.z + b.max.z) / 2 + 0.6;
    sim.place(x, 0.05, z, 0);
    let minY = Infinity;
    const err = sim.simulate(2, null, () => { minY = Math.min(minY, sim.feet().y); return minY < -0.1 ? `jatuh (y=${minY.toFixed(2)})` : null; });
    const st = kos.player.getState();
    return [{ name: 'halaman depan: berdiri di tanah', pass: !err && st.onFloor, detail: err || `y=${sim.feet().y.toFixed(3)}, onFloor=${st.onFloor}` }];
}

function testOutOfBounds(kos, sim) {
    sim.place(0, -10, 0, 0);
    const respawned = kos.player.teleportIfOob();
    const f = sim.feet();
    const sp = kos.world.spawn;
    const ok = respawned && f.distanceTo(sp) < 0.5;
    return [{ name: `di bawah y=${CONFIG.PLAYER.OOB_Y} → respawn ke spawn_player`, pass: ok, detail: `kaki (${f.x.toFixed(2)}, ${f.y.toFixed(2)}, ${f.z.toFixed(2)})` }];
}

// ------------------------------------------------------------------ Fase C: skala arsitektur
// Kriteria: pintu, collider, lampu, dan empty ikut bergeser benar. Ukuran kit (3×4 m kamar, koridor 1 m,
// daun pintu 0,85 m) adalah fakta kit; yang diuji adalah hasil skalanya di dunia.
const _v = new THREE.Vector3();
const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
const insideXZ = (p, b, m = 0) => p.x >= b.min.x - m && p.x <= b.max.x + m && p.z >= b.min.z - m && p.z <= b.max.z + m;
const fmt = (v) => `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;

// Raycast interaksi dari kepala pemain ke titik `target` (kamera dipindah sementara ke kepala).
function interactFrom(kos, sim, from, target) {
    sim.place(from.x, from.y, from.z, yawToward(target.x - from.x, target.z - from.z));
    const cam = kos.camera;
    const saved = { p: cam.position.clone(), q: cam.quaternion.clone() };
    const head = new THREE.Vector3();
    kos.player.getState();
    head.set(sim.center().x, from.y + CONFIG.PLAYER.HEIGHT - CONFIG.PLAYER.RADIUS * 0.5, sim.center().z);
    cam.position.copy(head);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    const hit = kos.interaction.raycast();
    cam.position.copy(saved.p); cam.quaternion.copy(saved.q); cam.updateMatrixWorld(true);
    return hit;
}

function testArchScale(kos, sim) {
    const S = kos.world.archScale || 1;
    const out = [];
    const rooms = roomBoxes(kos);
    const corr = findAll(kos.world.root, (o) => o.isMesh && o.name === 'corr_floor').map(worldBox);

    // 1. Ukuran hasil skala
    const fs = rooms[0].floor.getSize(new THREE.Vector3());
    out.push({ name: `kamar ${(3 * S).toFixed(2)} × ${(4 * S).toFixed(2)} m`, pass: near(fs.x, 3 * S) && near(fs.z, 4 * S), detail: `${fs.x.toFixed(3)} × ${fs.z.toFixed(3)} m` });
    const cs = corr[0].getSize(new THREE.Vector3());
    out.push({ name: `lebar koridor ${(1 * S).toFixed(2)} m`, pass: near(cs.x, 1 * S), detail: `${cs.x.toFixed(3)} m, panjang ${cs.z.toFixed(2)} m` });
    const dr = kos.world.doors.find((d) => d.kind === 'room');
    const dl = visualLeafBox(dr.node);
    const dw = Math.max(dl.max.x - dl.min.x, dl.max.z - dl.min.z);
    out.push({ name: `lebar pintu kamar ${(0.85 * S).toFixed(2)} m`, pass: near(dw, 0.85 * S), detail: `${dw.toFixed(3)} m, tinggi ${(dl.max.y - dl.min.y).toFixed(2)} m` });

    // 2. Kamar bersambung tanpa celah/tumpang tindih; koridor menempel dinding timur kamar
    let gap = 0;
    const byFloor = new Map();
    for (const r of rooms) { const f = r.rg.def.floor || 1; if (!byFloor.has(f)) byFloor.set(f, []); byFloor.get(f).push(r); }
    for (const list of byFloor.values()) {
        for (let i = 1; i < list.length; i++) gap = Math.max(gap, Math.abs(list[i].floor.max.z - list[i - 1].floor.min.z));
    }
    const cgap = Math.abs(corr[0].min.x - rooms[0].floor.max.x);
    out.push({ name: 'kamar bersambung & koridor menempel', pass: gap < 0.01 && cgap < 0.01, detail: `celah antar-kamar maks ${(gap * 100).toFixed(1)} cm, koridor ${(cgap * 100).toFixed(1)} cm` });

    // 3. Collider pintu = daun pintu (ukuran & posisi)
    let worstDoor = 0, worstName = '';
    for (const d of kos.world.doors) {
        const leaf = visualLeafBox(d.node);
        const cols = findAll(d.node, (o) => o.isMesh && o.name.startsWith('col_door'));
        if (!cols.length) { worstDoor = Infinity; worstName = d.node.name + ' tanpa collider'; continue; }
        const cb = new THREE.Box3(); for (const c of cols) cb.union(worldBox(c));
        const err = Math.max(...['x', 'y', 'z'].map((k) => {
            const lsz = leaf.max[k] - leaf.min[k], csz = cb.max[k] - cb.min[k];
            // sumbu tipis: collider boleh lebih tebal (min. 0,1 m), pusatnya harus sama
            if (lsz < 0.15) return Math.abs((leaf.max[k] + leaf.min[k]) / 2 - (cb.max[k] + cb.min[k]) / 2);
            return Math.max(Math.abs(leaf.min[k] - cb.min[k]), Math.abs(leaf.max[k] - cb.max[k]));
        }));
        if (err > worstDoor) { worstDoor = err; worstName = `${d.node.name} kamar ${d.roomNumber}`; }
    }
    out.push({ name: `collider ${kos.world.doors.length} pintu menempel di daunnya`, pass: worstDoor < 0.03, detail: `selisih maks ${(worstDoor * 100).toFixed(1)} cm (${worstName})` });

    // 4. Collider dinding kit menempel di dinding visualnya (col_X ↔ X)
    let worstWall = 0, worstWallName = '', pairs = 0;
    for (const rg of kos.world.roomGroups) {
        const byName = new Map();
        rg.group.traverse((o) => { if (o.isMesh) byName.set(o.name, o); });
        for (const [name, col] of byName) {
            if (!name.startsWith('col_') || name.startsWith('col_door') || name.startsWith('col_gen')) continue;
            const vis = byName.get(name.slice(4));
            if (!vis) continue;
            pairs++;
            const cb = worldBox(col), vb = worldBox(vis);
            const sep = Math.max(0, ...['x', 'y', 'z'].map((k) => Math.max(cb.min[k] - vb.max[k], vb.min[k] - cb.max[k])));
            const long = Math.max(...['x', 'y', 'z'].map((k) => {
                const a = cb.max[k] - cb.min[k], b = vb.max[k] - vb.min[k];
                return (a > 0.2 && b > 0.2) ? Math.abs(a - b) : 0;
            }));
            const e = Math.max(sep, long);
            if (e > worstWall) { worstWall = e; worstWallName = `${name} kamar ${rg.def.number}`; }
        }
    }
    out.push({ name: `${pairs} collider dinding kit menempel di mesh visualnya`, pass: pairs > 0 && worstWall < 0.02, detail: `selisih maks ${(worstWall * 100).toFixed(1)} cm ${worstWallName}` });

    // 5. Lampu (empty light_*) di dalam ruangnya
    const bad = [];
    for (const L of kos.world.lights) {
        const p = L.worldPos;
        const r = rooms.find((x) => x.number === L.roomNumber);
        const box = L.kind === 'room' ? r && r.floor : L.kind === 'bath' ? r && r.bath
            : L.name.startsWith('light_stairs') ? kos.world.stairs.box : corr.find((c) => insideXZ(p, c, 0.01));
        if (!box || !insideXZ(p, box, 0.01) || p.y < 2.0) bad.push(`${L.name}${L.roomNumber ? ' ' + L.roomNumber : ''} ${fmt(p)}`);
    }
    out.push({ name: `${kos.world.lights.length} lampu di dalam ruangnya`, pass: bad.length === 0, detail: bad.length ? bad.join('; ') : 'semua di dalam' });

    // 6. Empty: spawn di lantai koridor, slot_* di dalam kamar/KM-nya
    const sp = kos.world.spawn;
    const spOk = corr.some((c) => insideXZ(sp, c, 0.01));
    const badSlots = [];
    for (const r of rooms) {
        r.rg.group.traverse((o) => {
            if (!o.name || !o.name.startsWith('slot_') || o.isMesh || o === r.rg.slotContainer) return;
            o.getWorldPosition(_v);
            if (!insideXZ(_v, r.floor, 0.01) && !(r.bath && insideXZ(_v, r.bath, 0.01))) badSlots.push(`${o.name} ${r.number} ${fmt(_v)}`);
        });
    }
    out.push({ name: 'spawn_player di koridor, empty slot_* di kamar/KM', pass: spOk && badSlots.length === 0, detail: `spawn ${fmt(sp)}${badSlots.length ? '; di luar: ' + badSlots.join('; ') : ''}` });

    // 7. Saklar di dinding dalam, di luar bukaan pintu, bisa ditarget E
    const swBad = [];
    let swHit = 0;
    for (const sw of kos.world.switches) {
        const r = rooms.find((x) => x.number === sw.roomNumber);
        const door = kos.world.doors.find((d) => d.kind === 'room' && d.roomNumber === sw.roomNumber);
        const leaf = visualLeafBox(door.node);
        const p = sw.mesh.getWorldPosition(new THREE.Vector3());
        const onWall = Math.abs(p.x - r.floor.max.x) < 0.03;
        const outsideOpening = p.z < leaf.min.z - 0.05 || p.z > leaf.max.z + 0.05;
        if (!onWall || !outsideOpening) swBad.push(`saklar ${sw.roomNumber} ${fmt(p)}`);
        const from = new THREE.Vector3(p.x - 1.0, r.floor.max.y, p.z);
        const hit = interactFrom(kos, sim, from, p);
        if (hit === sw.mesh) swHit++;
        else swBad.push(`saklar ${sw.roomNumber} tidak tertarget (${hit ? hit.name : 'kosong'})`);
    }
    out.push({ name: 'saklar di dinding sisi gagang pintu & bisa ditarget E', pass: swBad.length === 0, detail: swBad.length ? swBad.join('; ') : `${swHit}/${kos.world.switches.length} tertarget` });

    // 8. Pintu kamar bisa ditarget E dari koridor
    const doorBad = [];
    for (const d of kos.world.doors.filter((x) => x.kind === 'room')) {
        const c = visualLeafBox(d.node).getCenter(new THREE.Vector3());
        const cb = corr.reduce((a, b) => (Math.abs(b.max.y - visualLeafBox(d.node).min.y) < Math.abs(a.max.y - visualLeafBox(d.node).min.y) ? b : a));
        const from = new THREE.Vector3(c.x + 1.0, cb.max.y, c.z);
        const hit = interactFrom(kos, sim, from, c.setY(cb.max.y + 1.2));
        if (hit !== d.node) doorBad.push(`pintu ${d.roomNumber} (${hit ? hit.name : 'kosong'})`);
    }
    out.push({ name: 'pintu kamar bisa ditarget E dari koridor', pass: doorBad.length === 0, detail: doorBad.length ? doorBad.join('; ') : 'semua' });

    kos.player.respawn();
    return out;
}

// bbox daun pintu saja (tanpa collider, pelat nomor, gagang/kenop yang menonjol), dunia
function visualLeafBox(node) {
    node.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    node.traverse((o) => {
        if (!o.isMesh || o.name.startsWith('col_') || o.userData.isCollider || o.userData.merged || /plate|knob|handle/.test(o.name)) return;
        // geometri mesh ini saja (setFromObject ikut menghitung anak, mis. kenop di bawah daun pintu)
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    });
    return box;
}

// ------------------------------------------------------------------ Fase D: tata letak prosedural
// Kotak collider perabot (col_gen_*) di ruang lokal grup kamar.
function furnitureBoxesLocal(rg) {
    const out = [];
    const inv = new THREE.Matrix4().copy(rg.group.matrixWorld).invert();
    const m = new THREE.Matrix4();
    rg.slotContainer.traverse((o) => {
        if (!o.isMesh || !o.name.startsWith('col_gen_')) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        m.multiplyMatrices(inv, o.matrixWorld);
        let root = o.parent;
        while (root && !root.userData.isFurniture) root = root.parent;
        out.push({ name: o.name.slice(8), root, box: o.geometry.boundingBox.clone().applyMatrix4(m) });
    });
    return out;
}

async function testLayout(kos) {
    const out = [];
    const { planRoom } = await import('../world/layoutPlanner.js');
    const w = kos.world, LC = CONFIG.LAYOUT;
    const rooms = w.roomGroups;
    const r3 = (v) => v.toFixed(3);

    // 1. rencana awal semua kamar sah (hard 0, akses penuh), bukan fallback
    const bad = rooms.filter((rg) => !rg.plan || rg.plan.preset || !rg.plan.valid || rg.plan.terms.hard > 1e-9 || rg.plan.terms.access > 1e-9);
    out.push({
        name: `${rooms.length} kamar direncanakan prosedural, hard = 0 & akses penuh`, pass: w.layoutMode === 'procedural' && bad.length === 0,
        detail: rooms.map((rg) => `${rg.def.number} ${rg.plan.type} total ${rg.plan.total.toFixed(2)} (${rg.plan.attempts}×)`).join('; '),
    });

    // 2. waktu planner per kamar (median 8 seed/kamar setelah pemanasan)
    const ms = [];
    for (const rg of rooms) planRoom(rg.features, w.dims, 99);
    for (const rg of rooms) for (let i = 0; i < 8; i++) ms.push(planRoom(rg.features, w.dims, 5000 + i * 31).ms);
    ms.sort((a, b) => a - b);
    const med = ms[Math.floor(ms.length / 2)], p90 = ms[Math.floor(ms.length * 0.9)];
    out.push({ name: `planner < ${LC.TARGET_MS} ms per kamar (median)`, pass: med < LC.TARGET_MS, detail: `median ${med.toFixed(1)} ms, p90 ${p90.toFixed(1)} ms, ${ms.length} rencana` });

    // 3. deterministik: seed sama → tata letak sama
    const a = planRoom(rooms[0].features, w.dims, 4242), b = planRoom(rooms[0].features, w.dims, 4242);
    const same = JSON.stringify(a.items.map((i) => [i.asset, i.x, i.z, i.rot])) === JSON.stringify(b.items.map((i) => [i.asset, i.x, i.z, i.rot]));
    out.push({ name: 'seed sama → tata letak sama', pass: same, detail: `${a.type}, ${a.items.length} perabot, total ${a.total.toFixed(3)} / ${b.total.toFixed(3)}` });

    // 4–5. 3D mengikuti rencana; collider perabot di dalam lantai & di luar zona pintu
    const check3D = () => {
        const mism = [], outB = [], inZone = [];
        for (const rg of rooms) {
            const boxes = furnitureBoxesLocal(rg);
            const f = rg.features;
            for (const it of rg.plan.items) {
                const fb = boxes.find((x) => x.root && x.root.userData.assetName === it.asset && Math.abs(x.root.position.x - it.x) < 1e-6 && Math.abs(x.root.position.z - it.z) < 1e-6);
                if (!fb) { mism.push(`${rg.def.number} ${it.asset}: tidak ada collider`); continue; }
                const c = fb.box.getCenter(new THREE.Vector3()), sz = fb.box.getSize(new THREE.Vector3());
                const e = Math.max(Math.abs(c.x - it.cx), Math.abs(c.z - it.cz), Math.abs(sz.x / 2 - it.hx), Math.abs(sz.z / 2 - it.hz));
                if (e > 0.03) mism.push(`${rg.def.number} ${it.asset} selisih ${(e * 100).toFixed(1)} cm`);
            }
            for (const fb of boxes) {
                const bx = fb.box;
                if (bx.min.x < f.bounds.minX - 0.02 || bx.max.x > f.bounds.maxX + 0.02 || bx.min.z < f.bounds.minZ - 0.02 || bx.max.z > f.bounds.maxZ + 0.02) {
                    // perlengkapan KM ada di luar lantai kamar: hanya perabot kamar (yang ada di rencana) yang dicek
                    if (rg.plan.items.some((it) => it.asset === fb.name)) outB.push(`${rg.def.number} ${fb.name}`);
                }
                for (const z of f.zones) {
                    if (z.kind !== 'door_swing' && z.kind !== 'door_clear') continue;
                    const ox = Math.min(bx.max.x, z.maxX) - Math.max(bx.min.x, z.minX);
                    const oz = Math.min(bx.max.z, z.maxZ) - Math.max(bx.min.z, z.minZ);
                    const oy = Math.min(bx.max.y, z.y1) - Math.max(bx.min.y, z.y0);
                    if (ox > 0.005 && oz > 0.005 && oy > 0) inZone.push(`${rg.def.number} ${fb.name} di ${z.label}`);
                }
            }
        }
        return { mism, outB, inZone };
    };
    let c = check3D();
    out.push({ name: '3D mengikuti rencana (pusat & ukuran collider ≤ 3 cm)', pass: c.mism.length === 0, detail: c.mism.length ? c.mism.slice(0, 6).join('; ') : 'semua cocok' });
    out.push({ name: 'collider perabot di dalam kamar & tidak di zona pintu', pass: c.outB.length === 0 && c.inZone.length === 0, detail: [...c.outB.map((x) => 'keluar: ' + x), ...c.inZone].slice(0, 6).join('; ') || 'bersih' });

    // 6. R: acak ulang → rencana baru, collider perabot dibangun ulang, tetap bersih
    const before = rooms.map((rg) => rg.plan.seedUsed);
    const tR = performance.now();
    await kos.reshuffle();
    const msR = performance.now() - tR;
    const changed = rooms.filter((rg, i) => rg.plan.seedUsed !== before[i]).length;
    const nCol = rooms.reduce((n, rg) => n + furnitureBoxesLocal(rg).length, 0);
    c = check3D();
    const valid2 = rooms.every((rg) => rg.plan.valid && !rg.plan.fallback);
    out.push({
        name: 'R: acak ulang + collider perabot dibangun ulang', pass: changed === rooms.length && valid2 && kos.collision.stats.furnitureMeshes === nCol && c.mism.length + c.outB.length + c.inZone.length === 0,
        detail: `${changed}/${rooms.length} kamar berubah, ${msR.toFixed(0)} ms, collider ${kos.collision.stats.furnitureMeshes}/${nCol}, octree ${kos.collision.stats.furnitureBuildMs.toFixed(1)} ms`,
    });

    // 7. mode preset (fallback) memakai slot kit, lalu kembali ke prosedural
    await kos.setLayoutMode('preset');
    const presetOk = rooms.every((rg) => rg.plan.preset && rg.plan.items.length > 0 && rg.slotContainer.children.length > rg.plan.items.length);
    const presetHard = rooms.map((rg) => `${rg.def.number} hard ${r3(rg.plan.terms.hard)}`).join(', ');
    await kos.setLayoutMode('procedural');
    out.push({ name: "LAYOUT_MODE 'preset' memasang slot kit, kembali ke 'procedural'", pass: presetOk && rooms.every((rg) => !rg.plan.preset), detail: presetHard });

    // 8. overlay L tergambar
    const ov = kos.layoutOverlay;
    ov.toggle(true);
    const px = ov.canvas.getContext('2d').getImageData(0, 0, ov.canvas.width, ov.canvas.height).data;
    let lit = 0;
    for (let i = 0; i < px.length; i += 4 * 97) if (px[i] + px[i + 1] + px[i + 2] > 120) lit++;
    ov.toggle(false);
    out.push({ name: 'overlay L tergambar', pass: lit > 50, detail: `${lit} sampel piksel terang` });
    return out;
}

// ------------------------------------------------------------------ Fase E: lantai 2 & tangga
// Ikuti titik-titik [x, z] dengan kecepatan jalan; gagal bila macet, jatuh, atau tenggelam di tangga.
function walkPath(kos, sim, points, { maxTime = 40, run = false, check = null } = {}) {
    let i = 0, lastP = sim.center(), lastT = 0, done = false;
    const err = sim.simulate(maxTime, (t) => {
        const c = sim.center();
        while (i < points.length && Math.hypot(points[i][0] - c.x, points[i][1] - c.z) < 0.2) i++;
        if (i >= points.length) { done = true; return; }
        kos.player.setLook(yawToward(points[i][0] - c.x, points[i][1] - c.z), 0);
        sim.keys.KeyW = true;
        sim.keys.ShiftLeft = run;
        if (t - lastT >= 2) {
            if (c.distanceTo(lastP) < 0.15) done = `macet di ${fmt(sim.feet())} menuju titik ${i}`;
            lastP = c; lastT = t;
        }
    }, (t) => (done === true ? 'SELESAI' : typeof done === 'string' ? done : (check ? check(t) : null)));
    sim.clearKeys();
    if (err === 'SELESAI') return null;
    return err || `tidak sampai titik ${i}/${points.length} dalam ${maxTime} s (di ${fmt(sim.feet())})`;
}

function testFloors(kos, sim) {
    const out = [];
    const w = kos.world, st = w.stairs, H = CONFIG.FLOORS.HEIGHT;
    const rooms = w.roomGroups;
    const upper = rooms.filter((rg) => rg.def.floor === 2);
    // 1. kamar lantai 2
    const okRooms = upper.length === 4 && upper.every((rg) => {
        const below = rooms.find((r) => r.def.number === rg.def.below);
        return Math.abs(rg.group.position.y - H) < 1e-6 && below && rg.def.seed === below.def.seed + CONFIG.FLOORS.SEED_OFFSET && !rg.def.has_exit;
    });
    const spawns = findAll(w.root, (o) => o.name === 'spawn_player').length;
    const extras = findAll(w.root, (o) => /^r01_extras/.test(o.name)).length;
    out.push({ name: 'kamar 05–08 di y = 4,1, seed +100, tanpa r01_extras/spawn ganda', pass: okRooms && spawns === 1 && extras === 1, detail: `${upper.map((r) => `${r.def.number}←${r.def.below} seed ${r.def.seed}`).join(', ')} · spawn ${spawns} · r01_extras ${extras}` });

    const ax = (st.laneA[0] + st.laneA[1]) / 2, bx = (st.laneB[0] + st.laneB[1]) / 2;
    const hallZ = (st.zHall + st.zEnd) / 2, landZ = (st.zLand + st.zBack) / 2;
    const corrX = (st.laneA[0] + 3.24) / 2 - 0.05;
    // tidak boleh tenggelam di bawah bidang tangga / jatuh di bawah lantai 1
    let sink = 0;
    const stairCheck = () => {
        const f = sim.feet(), c = sim.center();
        if (f.y < st.y0 - 0.05) return `jatuh di bawah lantai 1 (${fmt(f)})`;
        if (c.z < st.zHall && c.z > st.zLand) {
            const lane = c.x < st.laneA[1] ? 'A' : c.x > st.laneB[0] ? 'B' : null;
            if (lane) sink = Math.max(sink, st.rampY(lane, c.z) - f.y);
        }
        return sink > 0.15 ? `tenggelam ${(sink * 100).toFixed(0)} cm di tangga (${fmt(f)})` : null;
    };
    // 2. naik
    closeAllDoors(kos);
    sim.place(corrX, st.y0, st.zEnd + 1.0, yawToward(0, -1));
    let t0 = performance.now();
    let err = walkPath(kos, sim, [[ax, hallZ], [ax, landZ], [bx, landZ], [bx, hallZ], [corrX, st.zEnd + 1.0]], { check: stairCheck });
    let fy = sim.feet().y;
    if (!err && Math.abs(fy - st.y2) > 0.06) err = `berakhir di y=${fy.toFixed(2)}, bukan ${st.y2.toFixed(2)}`;
    out.push({ name: 'naik tangga U lantai 1 → lantai 2 tanpa tersangkut', pass: !err, detail: err || `sampai koridor lantai 2 (y=${fy.toFixed(3)}), tenggelam maks ${(sink * 100).toFixed(1)} cm` });
    // 3. turun (berlari)
    sink = 0;
    sim.place(corrX, st.y2, st.zEnd + 1.0, yawToward(0, -1));
    err = walkPath(kos, sim, [[corrX, hallZ], [bx, hallZ], [bx, landZ], [ax, landZ], [ax, hallZ], [corrX, st.zEnd + 1.0]], { run: true, check: stairCheck });
    fy = sim.feet().y;
    if (!err && Math.abs(fy - st.y0) > 0.06) err = `berakhir di y=${fy.toFixed(2)}, bukan ${st.y0.toFixed(2)}`;
    out.push({ name: 'turun tangga (berlari) lantai 2 → lantai 1', pass: !err, detail: err || `sampai koridor lantai 1 (y=${fy.toFixed(3)}), tenggelam maks ${(sink * 100).toFixed(1)} cm` });

    // 4. kamar 05–08 bisa dimasuki dari koridor lantai 2
    const bad = [];
    for (const rg of upper) {
        const d = w.doors.find((x) => x.kind === 'room' && x.roomNumber === rg.def.number);
        const info = doorInfo(kos, d);
        const fb = worldBox(findAll(rg.group, (o) => o.isMesh && o.name === 'room_floor')[0]);
        closeAllDoors(kos);
        kos.interaction.setDoorOpen(d, true);
        sim.place(corrX, st.y2, st.zEnd + 1.0, yawToward(0, 1));
        const inside = [info.box.min.x - 0.9, info.center.z];
        const e = walkPath(kos, sim, [[corrX, info.center.z], inside], { maxTime: 40 });
        const f = sim.feet();
        if (e) bad.push(`${rg.def.number}: ${e}`);
        else if (!insideXZ(f, fb, -0.05) || Math.abs(f.y - fb.max.y) > 0.06) bad.push(`${rg.def.number}: berakhir di ${fmt(f)}`);
    }
    closeAllDoors(kos);
    out.push({ name: 'kamar 05–08 bisa dimasuki dari koridor lantai 2', pass: bad.length === 0, detail: bad.length ? bad.join('; ') : `${upper.length}/${upper.length} kamar` });

    // 5. tidak bisa jatuh dari koridor lantai 2 / hall lantai 2 (pagar)
    const c2 = worldBox(findAll(w.upper.corridor, (o) => o.isMesh && o.name === 'corr_floor')[0]);
    let seed = 99;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    let minY = Infinity;
    sim.place((c2.min.x + c2.max.x) / 2, c2.max.y, c2.max.z - 2, 0);
    err = sim.simulate(25, (t) => {
        if (t === 0 || rnd() < 0.03) {
            const p = sim.center();
            // sasaran di luar pagar timur atau selatan
            const tgt = rnd() < 0.6 ? [c2.max.x + 3, c2.min.z + rnd() * (c2.max.z - c2.min.z)] : [c2.min.x + rnd() * (c2.max.x - c2.min.x), c2.max.z + 3];
            kos.player.setLook(yawToward(tgt[0] - p.x, tgt[1] - p.z), 0);
        }
        sim.keys.KeyW = true; sim.keys.ShiftLeft = true; sim.keys.Space = rnd() < 0.05;
    }, () => { const y = sim.feet().y; minY = Math.min(minY, y); return y < c2.max.y - 0.1 ? `jatuh dari koridor lantai 2 di ${fmt(sim.feet())}` : null; });
    if (!err) {
        sim.place(ax, st.y2, hallZ, yawToward(0, -1));
        err = sim.simulate(4, () => { sim.keys.KeyW = true; sim.keys.ShiftLeft = true; sim.keys.Space = true; },
            () => (sim.feet().y < st.y2 - 0.1 ? `jatuh dari hall lantai 2 ke lubang tangga (${fmt(sim.feet())})` : null));
    }
    out.push({ name: 'pagar: lari + lompat 25 s di koridor lt 2, 4 s di hall lt 2 → tidak jatuh', pass: !err, detail: err || `y minimum ${minY.toFixed(3)}` });

    // 6. kolong flight 2 di lantai 1 tertutup
    sim.place(bx, st.y0, hallZ, yawToward(0, -1));
    sim.simulate(3, () => { sim.keys.KeyW = true; });
    const zc = sim.center().z;
    out.push({ name: 'kolong flight 2 (lantai 1) tertutup', pass: zc > st.zHall - 0.05, detail: `berhenti di z=${zc.toFixed(2)} (muka flight ${st.zHall.toFixed(2)})` });

    // 7. ruang kepala ≥ 2,1 m di sepanjang jalur tangga (raycast ke atas ke mesh visual & collider di sekitar tangga)
    const targets = [];
    for (const g of [st.group, w.upper.group, w.upper.corridor]) g.traverse((o) => { if (o.isMesh && !o.userData.isRamp) targets.push(o); });
    const ray = new THREE.Raycaster();
    ray.far = 10;
    let minHead = Infinity, where = '';
    const sample = (x, z, y) => {
        ray.set(new THREE.Vector3(x, y + 0.02, z), new THREE.Vector3(0, 1, 0));
        const hit = ray.intersectObjects(targets, false)[0];
        const dist = hit ? hit.distance + 0.02 : Infinity;
        if (dist < minHead) { minHead = dist; where = `${fmt(new THREE.Vector3(x, y, z))} → ${hit ? hit.object.name : '-'}`; }
    };
    for (let z = st.zHall + 0.9; z > st.zLand; z -= 0.1) {
        for (const lane of ['A', 'B']) {
            const [x0, x1] = lane === 'A' ? st.laneA : st.laneB;
            for (const x of [x0 + 0.35, (x0 + x1) / 2, x1 - 0.35]) {
                const y = z > st.zHall ? (lane === 'A' ? st.y0 : st.y2) : st.rampY(lane, z);
                sample(x, z, y);
            }
        }
    }
    for (let z = st.zLand - 0.1; z > st.zBack; z -= 0.2) for (let x = st.laneA[0] + 0.35; x < st.laneB[1] - 0.3; x += 0.3) sample(x, z, st.yL);
    out.push({ name: `ruang kepala tangga ≥ ${CONFIG.STAIRS.HEADROOM_MIN} m`, pass: minHead >= CONFIG.STAIRS.HEADROOM_MIN, detail: `minimum ${minHead.toFixed(2)} m di ${where}` });

    kos.player.respawn();
    return out;
}

// ------------------------------------------------------------------ Fase F: performa
function testPerf(kos, sim) {
    const out = [];
    const w = kos.world, r = kos.renderer, q = kos.quality, z = kos.zones;
    const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

    // 1. penggabungan mesh statis
    const merged = findAll(w.root, (o) => o.isMesh && o.userData.merged);
    let triBad = 0, colBad = 0;
    for (const m of merged) {
        const srcTris = findAll(w.root, (o) => o.isMesh && o.userData.mergedInto === m).reduce((a, o) => a + tri(o.geometry), 0);
        if (Math.abs(srcTris - tri(m.geometry)) > 0.5) triBad++;
        if (isStaticColliderMesh(m)) colBad++;
    }
    const rep = w.mergeReport;
    out.push({ name: 'mesh statis digabung per material, segitiga sama, tidak masuk collider', pass: merged.length > 0 && triBad === 0 && colBad === 0 && rep.after * 3 < rep.before,
        detail: `${rep.before} → ${rep.after} mesh · segitiga beda ${triBad} · ikut collider ${colBad}` });
    // isi pintu boleh digabung, tapi hanya ke mesh gabungan DI DALAM node pintunya sendiri (ikut berputar)
    const under = (o, anc) => { for (let q = o; q; q = q.parent) if (q === anc) return true; return false; };
    let doorParts = 0, doorBad = 0;
    for (const dd of w.doors) {
        dd.node.traverse((o) => { if (o.userData.mergedInto) { doorParts++; if (!under(o.userData.mergedInto, dd.node)) doorBad++; } });
    }
    const swBad = w.switches.filter((sw) => sw.mesh && sw.mesh.userData.mergedInto).length;
    const furnBad = w.roomGroups.reduce((a, rg) => a + findAll(rg.slotContainer, (o) => o.userData.mergedInto).length, 0);
    out.push({ name: 'pintu digabung hanya di dalam node pintunya; saklar & perabot tidak digabung', pass: doorBad === 0 && swBad === 0 && furnBad === 0,
        detail: `${doorParts} bagian pintu digabung di node pintu (salah tempat ${doorBad}) · saklar ${swBad} · perabot ${furnBad}` });

    // 2. bayangan sesuai permintaan
    const n0 = kos.shadowRequests();
    closeAllDoors(kos);
    const n1 = kos.shadowRequests();
    sim.place(2.7, 0, 0, 0);
    sim.simulate(1.0, () => {});
    const n2 = kos.shadowRequests();
    const d = w.doors.find((x) => x.kind === 'room');
    kos.interaction.toggleDoor(d);
    for (let i = 0; i < 6; i++) kos.interaction.updateDoors(1 / 60);
    const n3 = kos.shadowRequests();
    kos.interaction.setDoorOpen(d, false);
    out.push({ name: 'peta bayangan matahari tidak auto-update; dirender ulang saat pintu bergerak saja', pass: r.shadowMap.autoUpdate === false && n2 === n1 && n3 > n2,
        detail: `autoUpdate ${r.shadowMap.autoUpdate} · diam 1 s: +${n2 - n1} · pintu bergerak 6 frame: +${n3 - n2} (tutup semua pintu: +${n1 - n0})` });

    // 3. pemain: tanpa bayangan dinamis, blob shadow di bawah kaki
    const blob = kos.scene.getObjectByName('player_blob_shadow');
    let casters = 0;
    kos.scene.traverse((o) => { if (o.isSkinnedMesh && o.castShadow) casters++; });
    sim.place(2.7, 0, -3, 0);
    sim.simulate(0.2, () => {});
    const f = sim.feet();
    const blobOk = blob && blob.visible && Math.hypot(blob.position.x - f.x, blob.position.z - f.z) < 0.01 && Math.abs(blob.position.y - f.y - CONFIG.BLOB_SHADOW.LIFT) < 0.02;
    out.push({ name: 'Soldier tidak meng-cast bayangan; blob shadow di bawah kaki', pass: casters === 0 && !!blobOk,
        detail: `caster skinned ${casters} · blob ${blob ? fmt(blob.position) : 'tidak ada'} · kaki ${fmt(f)}` });

    // 4. culling per zona
    const nums = (p) => { z.update(p, p); return z.visibleRooms.slice().sort().join(','); };
    const rb = roomBoxes(kos);
    const c02 = rb.find((x) => x.number === '02').floor.getCenter(new THREE.Vector3()).setY(1.5);
    // Step 4 (F9): koridor/tangga mengikuti preset.corridorRadius (Rendah 8 m) — harapan disaring jarak XZ ke kotak zona
    const corR = q.preset.corridorRadius;
    const xz = new THREE.Vector3();
    const near = (want, p) => (corR === Infinity ? want : want.split(',').filter((n) => {
        const zr = z.rooms.find((x) => x.rg.def.number === n); xz.set(p.x, (zr.box.min.y + zr.box.max.y) / 2, p.z);
        return zr.box.distanceToPoint(xz) <= corR; }).join(','));
    const pK1 = new THREE.Vector3(2.7, 1.5, -8), pK2 = new THREE.Vector3(2.7, 5.6, -8), pHall = new THREE.Vector3(2.6, 5.6, -20.1);
    const cases = [
        ['kamar 02', c02, '02'],
        ['koridor lt 1', pK1, near('01,02,03,04', pK1)],
        ['koridor lt 2', pK2, near('05,06,07,08', pK2)],
        ['hall tangga lt 2', pHall, near('05,06,07,08', pHall)],
        ['halaman depan', new THREE.Vector3(1.0, 1.5, 6.0), null],
    ];
    const bad = [];
    let front = '';
    for (const [label, p, want] of cases) {
        const got = nums(p);
        if (want !== null && got !== want) bad.push(`${label}: ${got} (harus ${want})`);
        if (want === null) { front = got; if (!got.includes('01') || /0[5-8]/.test(got)) bad.push(`${label}: ${got} (harus memuat 01, tanpa lt 2)`); }
    }
    const furnitureHidden = w.roomGroups.filter((rg) => !rg.slotContainer.visible).length;
    z.setEnabled(false);
    const allVisible = w.roomGroups.every((rg) => rg.slotContainer.visible);
    z.setEnabled(true);
    out.push({ name: 'culling zona: perabot hanya kamar yang bisa terlihat', pass: bad.length === 0 && allVisible,
        detail: bad.length ? bad.join('; ') : `kamar 02 → 02 · koridor lt1 → ${cases[1][2]} · lt2 → ${cases[2][2]} · hall tangga lt2 → ${cases[3][2]}${corR === Infinity ? '' : ` (radius koridor ${corR} m)`} · halaman depan → ${front} (tersembunyi ${furnitureHidden}/8) · nonaktif → semua tampil` });

    // 5. preset kualitas
    const saved = q.name;
    q.apply('rendah', { persist: false });
    const low = { lights: w.lightPool.lights.length, shadows: r.shadowMap.enabled, pr: r.getPixelRatio(), cap: q.preset.dprCap };   // F9: cap efektif (override sentuh: 1)
    q.apply('tinggi', { persist: false });
    let furnCast = 0;
    for (const rg of w.roomGroups) rg.slotContainer.traverse((o) => { if (o.isMesh && o.castShadow) furnCast++; });
    const high = { lights: w.lightPool.lights.length, shadows: r.shadowMap.enabled, map: kos.scene.children.find((o) => o.isDirectionalLight).shadow.mapSize.x, furnCast };
    q.apply(saved, { persist: false });
    const P = CONFIG.QUALITY.PRESETS;
    const dpr = window.devicePixelRatio || 1;
    const presetOk = low.lights === P.rendah.pointLights && !low.shadows && Math.abs(low.pr - Math.min(dpr, low.cap) * q.scale) < 1e-6
        && high.lights === P.tinggi.pointLights && high.shadows && high.map === P.tinggi.shadowMapSize && high.furnCast > 0
        && w.lightPool.lights.length === P[saved].pointLights;
    out.push({ name: 'preset Rendah/Sedang/Tinggi mengubah lampu, bayangan, pixel ratio', pass: presetOk,
        detail: `rendah: ${low.lights} lampu, bayangan ${low.shadows}, pr ${low.pr.toFixed(2)} · tinggi: ${high.lights} lampu, peta ${high.map}, perabot cast ${high.furnCast} · kembali ke ${saved}` });

    // 6. resolusi dinamis
    const DR = CONFIG.RENDER.DYNAMIC_RES;
    q.setDynamic(false); q.setDynamic(true);
    const s0 = q.scale;
    for (let t = 0; t < DR.LOW_TIME + 0.6; t += 1 / 30) q.update(1 / 30);
    const s1 = q.scale;
    for (let t = 0; t < 30; t += 1 / 30) q.update(1 / 30);
    const sMin = q.scale;
    for (let t = 0; t < 60; t += 1 / 70) q.update(1 / 70);
    const s2 = q.scale;
    q.setDynamic(false); q.setDynamic(true);
    const minWant = P[q.name].dynMin;
    out.push({ name: 'resolusi dinamis: fps < 40 selama 3 s → −0,1 (min preset), fps > 58 → naik lagi', pass: Math.abs(s0 - 1) < 1e-6 && Math.abs(s1 - (1 - DR.STEP)) < 1e-6 && Math.abs(sMin - minWant) < 1e-6 && Math.abs(s2 - 1) < 1e-6,
        detail: `skala ${s0} → ${s1} (3,6 s di 30 fps) → ${sMin} (min ${minWant}) → ${s2} (70 fps)` });

    // 7. Lambert untuk permukaan polos
    const wall = findAll(w.root, (o) => o.isMesh && o.name === 'room_wall_N')[0];
    const ceil = findAll(w.root, (o) => o.isMesh && o.name === 'room_ceiling')[0];
    const ground = findAll(w.root, (o) => o.isMesh && o.name === 'ext_ground')[0];
    const typ = (o) => (o ? (o.userData.mergedInto ? o.userData.mergedInto.material : o.material).type : '-');
    const lam = [wall, ceil, ground].every((o) => o && typ(o) === 'MeshLambertMaterial');
    out.push({ name: 'dinding, plafon, tanah memakai MeshLambertMaterial', pass: lam, detail: `dinding ${typ(wall)}, plafon ${typ(ceil)}, tanah ${typ(ground)}` });

    kos.player.respawn();
    return out;
}

// ------------------------------------------------------------------ Fase G: kamera
function testCamera(kos, sim) {
    const out = [];
    const w = kos.world, rig = kos.rig, cam = kos.camera, P = kos.player;
    const T = CONFIG.CAMERA.TPS, F = CONFIG.CAMERA.FPS;
    const prevView = P.getState().viewMode;
    const s0 = { ...getSettings() };
    const model = () => { let g = null; kos.scene.traverse((o) => { if (!g && o.isSkinnedMesh) g = o; }); while (g && g.parent && g.parent !== kos.scene) g = g.parent; return g; };
    const headOf = (f) => new THREE.Vector3(f.x, f.y + T.PIVOT_HEIGHT, f.z);
    closeAllDoors(kos);
    P.setViewMode('third');

    // 1. geometri spring arm di ruang terbuka (halaman)
    let geo = null;
    for (const [x, z, yaw] of [[4.6, 6.0, -Math.PI / 2], [1.0, 6.5, Math.PI], [-2.0, 6.0, Math.PI / 2], [4.6, 0.0, Math.PI]]) {
        kos.setPose({ x, y: 0, z, yaw, pitch: T.PITCH_DEFAULT });
        if (rig.lastHit !== null) continue;
        const f = sim.feet();
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const wantPivot = headOf(f).addScaledVector(right, T.RIGHT);
        geo = { pivotErr: rig.pivotOf().distanceTo(wantPivot), arm: cam.position.distanceTo(rig.pivotOf()), at: fmt(f) };
        break;
    }
    out.push({ name: `spring arm: bahu ${T.PIVOT_HEIGHT} m, kanan ${T.RIGHT} m, lengan ${T.DISTANCE} m`, pass: !!geo && geo.pivotErr < 1e-6 && Math.abs(geo.arm - T.DISTANCE) < 1e-3,
        detail: geo ? `di ${geo.at}: selisih pivot ${(geo.pivotErr * 1000).toFixed(2)} mm, lengan ${geo.arm.toFixed(3)} m` : 'tidak ada pose bebas halangan' });

    // 2. kisi pose: koridor lt 1 & 2 (1,35 m), KM, kamar, tangga — semua yaw × 5 pitch
    const pts = [];
    for (const cf of findAll(w.root, (o) => o.isMesh && o.name === 'corr_floor').map(worldBox)) {
        for (let z = cf.min.z + 0.6; z < cf.max.z - 0.4; z += 1.7) for (const x of [cf.min.x + 0.33, (cf.min.x + cf.max.x) / 2, cf.max.x - 0.33]) pts.push(['koridor', x, cf.max.y, z]);
    }
    for (const rb of roomBoxes(kos)) {
        const b = rb.bath;
        if (b) for (const [u, v] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
            pts.push([`KM ${rb.number}`, THREE.MathUtils.lerp(b.min.x + 0.32, b.max.x - 0.32, u), b.max.y, THREE.MathUtils.lerp(b.min.z + 0.32, b.max.z - 0.32, v)]);
        }
        const fb = rb.floor;
        for (const [u, v] of [[0.85, 0.5], [0.85, 0.12], [0.85, 0.88]]) pts.push([`kamar ${rb.number}`, THREE.MathUtils.lerp(fb.min.x, fb.max.x, u), fb.max.y, THREE.MathUtils.lerp(fb.min.z, fb.max.z, v)]);
    }
    const st = w.stairs;
    for (const [x, y, z] of [[(st.laneA[0] + st.laneA[1]) / 2, st.y0, (st.zHall + st.zEnd) / 2], [(st.laneA[0] + st.laneB[1]) / 2, st.yL, (st.zLand + st.zBack) / 2],
        [(st.laneB[0] + st.laneB[1]) / 2, st.y2, (st.zHall + st.zEnd) / 2]]) pts.push(['tangga', x, y, z]);
    const pitches = [T.PITCH_MIN, -0.6, T.PITCH_DEFAULT, 0.3, T.PITCH_MAX];
    let n = 0, bad = 0, minClear = Infinity, worst = '', hidden = 0;
    const fails = [];
    for (const [label, x, y, z] of pts) {
        for (let k = 0; k < 12; k++) {
            for (const pitch of pitches) {
                const yaw = k * Math.PI / 6;
                kos.setPose({ x, y, z, yaw, pitch });
                n++;
                const f = sim.feet(), h = headOf(f), pv = rig.pivotOf(), c = cam.position.clone();
                const clear = rig.clearanceAt(c, 0.5);
                if (clear < minClear) { minClear = clear; worst = `${label} ${fmt(f)} yaw ${(yaw * 180 / Math.PI).toFixed(0)}° pitch ${pitch.toFixed(2)}`; }
                if (rig.distance < T.HIDE_BELOW) hidden++;
                if (rig.segmentBlocked(h, pv) || rig.segmentBlocked(pv, c) || clear < 0.1) {
                    bad++;
                    if (fails.length < 3) fails.push(`${label} ${fmt(f)} yaw ${(yaw * 180 / Math.PI).toFixed(0)}° pitch ${pitch.toFixed(2)}: jarak ${clear.toFixed(3)}`);
                }
            }
        }
    }
    out.push({ name: 'kamera tidak menembus dinding (koridor 1,35 m, KM, kamar, tangga; 12 yaw × 5 pitch)', pass: bad === 0,
        detail: bad ? `${bad}/${n} gagal: ${fails.join('; ')}` : `${n} pose, jarak min ke dinding ${minClear.toFixed(3)} m (${worst}); lengan < ${T.HIDE_BELOW} m di ${hidden} pose` });

    // 3. dinamis: jalan sambil memutar kamera di koridor lt 1 & lt 2
    let dynBad = null, frames = 0, dynMin = Infinity;
    for (const y of [0, CONFIG.FLOORS.HEIGHT]) {
        kos.setPose({ x: 2.7, y, z: 2.0, yaw: 0, pitch: T.PITCH_DEFAULT });
        let yaw = 0, pitch = T.PITCH_DEFAULT;
        sim.simulate(9, (t) => {
            yaw += 2.2 / 60; pitch = T.PITCH_DEFAULT + 0.7 * Math.sin(t * 1.3);
            P.setLook(yaw, pitch);
            sim.keys.KeyW = Math.sin(t * 0.9) > -0.3; sim.keys.ShiftLeft = true;
            rig.update(1 / 60);
            frames++;
            if (dynBad) return;
            const f = sim.feet(), c = cam.position.clone(), pv = rig.pivotOf();
            const clear = rig.clearanceAt(c, 0.5);
            dynMin = Math.min(dynMin, clear);
            if (rig.segmentBlocked(headOf(f), pv) || rig.segmentBlocked(pv, c) || clear < 0.1) dynBad = `${fmt(f)} t=${t.toFixed(2)} jarak ${clear.toFixed(3)}`;
        });
    }
    out.push({ name: 'dinamis: lari + putar kamera 2 × 9 s di koridor lt 1/lt 2', pass: !dynBad, detail: dynBad || `${frames} frame, jarak min ${dynMin.toFixed(3)} m` });

    // 4. lengan: memendek seketika, memanjang pelan; Soldier disembunyikan bila lengan < 0,6 m
    kos.setPose({ x: 2.36, y: 0, z: -8, yaw: -Math.PI / 2, pitch: 0 });       // menghadap keluar: lengan ke dinding kamar
    const dWall = rig.distance, hidWall = model() ? !model().visible : null;
    P.setLook(Math.PI, 0);                                                     // lengan sepanjang koridor (−z): bebas
    rig.update(1 / 60);
    const d1 = rig.distance;
    for (let i = 0; i < 179; i++) rig.update(1 / 60);
    const d2 = rig.distance, visFar = model() ? model().visible : null;
    P.setLook(-Math.PI / 2, 0);
    rig.update(1 / 60);
    const d3 = rig.distance;
    out.push({ name: 'lengan memendek seketika, memanjang pelan; Soldier tersembunyi bila < 0,6 m', pass: dWall < T.HIDE_BELOW && hidWall === true && d1 < dWall + 0.2 && d2 > T.DISTANCE - 0.05 && visFar === true && d3 <= dWall + 1e-6,
        detail: `ke dinding ${dWall.toFixed(2)} m (tersembunyi ${hidWall}) → 1 frame ${d1.toFixed(2)} → 3 s ${d2.toFixed(2)} (tampil ${visFar}) → balik 1 frame ${d3.toFixed(2)}` });

    // 5. V: transisi 0,3 s ke first person; mata 1,6 m; head-bob
    kos.setPose({ x: 2.7, y: 0, z: -8, yaw: 0, pitch: 0 });
    const tpsPos = cam.position.clone();
    P.setViewMode('first');
    rig.update(CONFIG.CAMERA.SWITCH_TIME / 2);
    const mid = cam.position.clone();
    rig.update(CONFIG.CAMERA.SWITCH_TIME / 2);
    const f0 = sim.feet();
    const eyeErr = cam.position.distanceTo(new THREE.Vector3(f0.x, f0.y + F.EYE, f0.z));
    const fpsPos = cam.position.clone();
    const midOk = mid.distanceTo(tpsPos) > 0.3 && mid.distanceTo(fpsPos) > 0.3;
    const bobRange = (on) => {
        updateSettings({ headBob: on });
        kos.setPose({ x: 2.7, y: 0, z: 2.0, yaw: 0, pitch: 0 });
        let lo = Infinity, hi = -Infinity;
        sim.simulate(2.5, () => { sim.keys.KeyW = true; rig.update(1 / 60); const d = cam.position.y - sim.feet().y; lo = Math.min(lo, d); hi = Math.max(hi, d); });
        return hi - lo;
    };
    const bobOn = bobRange(true), bobOff = bobRange(false);
    updateSettings({ headBob: s0.headBob });
    const hiddenFps = model() ? !model().visible : null;
    out.push({ name: 'V: transisi 0,3 s; first person di mata 1,6 m; head-bob bisa dimatikan', pass: midOk && eyeErr < 1e-6 && bobOn > 0.02 && bobOff < 0.002 && hiddenFps === true,
        detail: `tengah transisi ${mid.distanceTo(tpsPos).toFixed(2)} m dari pose 3rd · mata selisih ${(eyeErr * 1000).toFixed(2)} mm · bob ${(bobOn * 100).toFixed(1)} cm / mati ${(bobOff * 1000).toFixed(2)} mm · Soldier tersembunyi ${hiddenFps}` });
    P.setViewMode('third');
    rig.snap();

    // 6. FOV & sensitivitas dari Pengaturan
    updateSettings({ fov: 90 });
    const fov90 = cam.fov;
    updateSettings({ fov: s0.fov });
    P.setLook(0, 0);
    updateSettings({ sensitivity: 2 });
    P.applyLookDelta(100, 0);
    const yaw2 = P.getState().yaw;
    updateSettings({ sensitivity: s0.sensitivity });
    const wantYaw = -100 * CONFIG.CAMERA.MOUSE_SENSITIVITY * 2;
    out.push({ name: 'FOV & sensitivitas mouse dari Pengaturan', pass: fov90 === 90 && cam.fov === s0.fov && Math.abs(yaw2 - wantYaw) < 1e-9,
        detail: `fov 90 → ${fov90}, kembali ${cam.fov} · 100 px × sensitivitas 2 → yaw ${yaw2.toFixed(3)} rad` });

    P.setViewMode(prevView);
    kos.player.respawn();
    return out;
}

// ------------------------------------------------------------------ Fase H: kustomisasi kamar
// Warna rata-rata (linear) di tengah render dari kamera sementara → dipakai membandingkan sisi dinding bersama.
function renderProbe(kos, from, to, size = 32) {
    const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 50);
    cam.position.copy(from);
    cam.lookAt(to);
    cam.updateMatrixWorld(true);
    const rt = new THREE.WebGLRenderTarget(size, size);
    const r = kos.renderer;
    const prev = r.getRenderTarget();
    r.setRenderTarget(rt);
    r.render(kos.scene, cam);
    const buf = new Uint8Array(size * size * 4);
    r.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    r.setRenderTarget(prev);
    rt.dispose();
    let R = 0, G = 0, B = 0, n = 0;
    for (let y = size / 4; y < size * 3 / 4; y++) for (let x = size / 4; x < size * 3 / 4; x++) {
        const i = (y * size + x) * 4; R += buf[i]; G += buf[i + 1]; B += buf[i + 2]; n++;
    }
    return { r: R / n, g: G / n, b: B / n, rb: (R / n) / Math.max(1, B / n) };
}

function pressKey(code) {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code, key: code.replace(/^(Digit|Key)/, ''), bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));
}

async function testCustom(kos, sim) {
    const out = [];
    const cu = kos.customizer, panel = kos.customPanel, w = kos.world;
    const CU = CONFIG.CUSTOM;
    if (!cu) return [{ name: 'customizer ada', pass: false, detail: 'kos.customizer kosong' }];
    let saved = null;
    try { saved = localStorage.getItem(CU.STORAGE_KEY); } catch (e) { /* abaikan */ }
    cu.resetAll({ persist: false });
    closeAllDoors(kos);

    // material bersama sebelum kustomisasi
    const wallBase = findAll(w.root, (o) => o.isMesh && o.name === 'room_wall_N')[0];
    const baseWallMat = wallBase.userData.origMaterial || wallBase.material;
    const before = { color: baseWallMat.color.getHex(), map: baseWallMat.map && baseWallMat.map.uuid, side: baseWallMat.side };
    const sheetMeshesOf = (n) => findAll(cu.room(n).slotContainer, (o) => o.isMesh && CU.SHEET_MATERIALS[(o.userData.sheetOrig || o.material).name]);
    const kitSheet = sheetMeshesOf('01')[0].material;
    const kitBefore = { uuid: kitSheet.uuid, map: kitSheet.map && kitSheet.map.uuid, normal: kitSheet.normalMap && kitSheet.normalMap.uuid, color: kitSheet.color.getHex() };

    // 1. lapisan cat: normal ke dalam, di bidang batas kamar, luas ≈ keliling × tinggi − bukaan
    let geoBad = [], areaInfo = [];
    for (const [n, rg] of cu.rooms) {
        const c = rg.custom, b = c.inner, m = c.paintMesh;
        m.updateMatrixWorld(true);
        const P = m.geometry.attributes.position, N = m.geometry.attributes.normal;
        const ctr = b.getCenter(new THREE.Vector3());
        const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
        let area = 0, bad = 0;
        const v = [0, 1, 2].map(() => new THREE.Vector3());
        for (let i = 0; i < P.count; i += 3) {
            for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, i + k).applyMatrix4(m.matrixWorld);
            const nn = new THREE.Vector3().fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
            const geomN = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0]));
            area += geomN.length() / 2;
            if (geomN.dot(nn) <= 0) bad++;                                   // winding sesuai normal (FrontSide)
            if (nn.dot(ctr.clone().sub(v[0])) <= 0) bad++;                   // menghadap ke dalam
            for (const p of v) {
                const onSide = Math.min(Math.abs(p.x - b.min.x), Math.abs(p.x - b.max.x), Math.abs(p.z - b.min.z), Math.abs(p.z - b.max.z));
                if (onSide > 0.02 || p.y < b.min.y - 0.01 || p.y > b.max.y + 0.01) bad++;
            }
        }
        const sz = b.getSize(new THREE.Vector3());
        const full = 2 * (sz.x + sz.z) * sz.y;
        const ratio = area / full;
        if (bad || ratio < 0.85 || ratio > 1.0001) geoBad.push(`${n}: ${bad} salah, luas ${ratio.toFixed(3)}`);
        areaInfo.push(`${n} ${area.toFixed(1)} m² (${(ratio * 100).toFixed(1)} %)`);
    }
    out.push({ name: 'lapisan cat 8 kamar: normal ke dalam, di bidang dinding, luas = dinding − bukaan', pass: geoBad.length === 0,
        detail: geoBad.length ? geoBad.join('; ') : `${areaInfo.slice(0, 2).join(', ')} … (bukaan: pintu, pintu KM, jendela, boven, pintu keluar 01)` });

    // 2. dinding bersama: cat kamar 02 hanya terlihat dari kamar 02
    kos.zones.setEnabled(false);
    const zWall = cu.room('02').custom.inner.max.z;              // dinding selatan 02 = dinding utara 01
    const y = 1.5;
    const from02 = new THREE.Vector3(-0.5, y, zWall - 2.2), at02 = new THREE.Vector3(-0.5, y, zWall);
    const from01 = new THREE.Vector3(-0.5, y, zWall + 2.2), at01 = new THREE.Vector3(-0.5, y, zWall);
    const before02 = renderProbe(kos, from02, at02), before01 = renderProbe(kos, from01, at01);
    cu.setWall('02', 'peach', { persist: false });
    const after02 = renderProbe(kos, from02, at02), after01 = renderProbe(kos, from01, at01);
    // bidang dinding padat di antara jendela koridor (z −7,16…−6,35) dan pintu (z −4,05…−2,9): sejak Step 3 L3 jendela
    // koridor berlubang nyata, jadi probe yang diarahkan ke jendela memang melihat cat di dalam kamar
    const fromCorr = new THREE.Vector3(2.9, y, -5.2), atCorr = new THREE.Vector3(2.0, y, -5.2);
    const corrPeach = renderProbe(kos, fromCorr, atCorr);
    cu.setWall('02', null, { persist: false });
    const corrDefault = renderProbe(kos, fromCorr, atCorr);
    const d01 = Math.abs(after01.rb - before01.rb), dCorr = Math.abs(corrPeach.rb - corrDefault.rb);
    out.push({ name: 'dinding bersama 01|02: cat peach kamar 02 tidak tembus ke kamar 01 maupun koridor', pass: after02.rb > before02.rb + 0.4 && d01 < 0.02 && dCorr < 0.02,
        detail: `R/B dari 02: ${before02.rb.toFixed(2)} → ${after02.rb.toFixed(2)} · dari 01: ${before01.rb.toFixed(2)} → ${after01.rb.toFixed(2)} · koridor: ${corrDefault.rb.toFixed(2)} / ${corrPeach.rb.toFixed(2)}` });

    // 3. seprai per kamar (twin 07: 2 kasur satu clone), material kit & dinding bersama tidak berubah
    cu.setWall('03', 'wp_bunga', { persist: false });
    cu.setSheet('07', 'abu_polos', { persist: false });
    cu.setSheet('02', 'daun_kuning', { persist: false });
    const m07 = sheetMeshesOf('07'), m01 = sheetMeshesOf('01');
    const clones07 = new Set(m07.map((m) => m.material));
    const c07 = [...clones07][0];
    const okSheet = m07.length >= 2 && clones07.size === 1 && c07 !== kitSheet && c07.map && c07.map.image && cu.room('07').custom.sheetMats.length === 1
        && c07.normalMap === null && m01.every((m) => m.material === kitSheet);
    out.push({ name: 'seprai: clone per kamar (07 twin: 2 kasur, 1 clone), kamar lain tetap material kit', pass: okSheet,
        detail: `07: ${m07.length} mesh seprai, ${clones07.size} material "${c07 && c07.name}", 01 tetap kit: ${m01.every((m) => m.material === kitSheet)}` });
    const after = { color: baseWallMat.color.getHex(), map: baseWallMat.map && baseWallMat.map.uuid, side: baseWallMat.side };
    const kitAfter = { uuid: kitSheet.uuid, map: kitSheet.map && kitSheet.map.uuid, normal: kitSheet.normalMap && kitSheet.normalMap.uuid, color: kitSheet.color.getHex() };
    out.push({ name: 'material bersama (wallDefault, kain kasur kit) tidak berubah', pass: JSON.stringify(before) === JSON.stringify(after) && JSON.stringify(kitBefore) === JSON.stringify(kitAfter),
        detail: `wallDefault #${after.color.toString(16)} side ${after.side}; kain kit map ${String(kitAfter.map).slice(0, 8)} normal ${String(kitAfter.normal).slice(0, 8)}` });

    // 4. tekstur: CanvasTexture prosedural, RepeatWrapping, sRGB, cache, kanvas berisi
    const texs = [...CU.WALL_OPTIONS.filter((o) => o.type === 'wallpaper').map((o) => wallpaperTexture(o)), ...CU.SHEET_OPTIONS.map((o) => sheetTexture(o))];
    let texBad = [];
    for (const t of texs) {
        const img = t.image, g = img.getContext('2d');
        const d = g.getImageData(0, 0, img.width, img.height).data;
        let lo = 255, hi = 0;
        for (let i = 0; i < d.length; i += 4 * 97) { const l = d[i] + d[i + 1] + d[i + 2]; lo = Math.min(lo, l); hi = Math.max(hi, l); }
        if (!t.isCanvasTexture || t.wrapS !== THREE.RepeatWrapping || t.wrapT !== THREE.RepeatWrapping || t.colorSpace !== THREE.SRGBColorSpace || hi - lo < 10) texBad.push(t.name);
    }
    cu.setWall('05', 'wp_bunga', { persist: false });
    const cached = cu.room('05').custom.wallMat.map === cu.room('03').custom.wallMat.map && c07.map === sheetTexture(CU.SHEET_OPTIONS[1]);
    out.push({ name: 'tekstur prosedural (3 wallpaper + 4 seprai): RepeatWrapping, sRGB, di-cache, kanvas berisi', pass: texBad.length === 0 && cached,
        detail: texBad.length ? `bermasalah: ${texBad.join(', ')}` : `${texs.length} tekstur ${texs[0].image.width} px; wallpaper sama di kamar 03 & 05 = satu objek: ${cached}` });

    // 5. acak ulang perabot (R) → clone seprai dipasang ulang ke kasur baru
    // seed 777 menaruh bed_double (kain "Pink Linen Fabric", UV kanal 1): ikut mendapat clone per kamar sendiri
    const plan777 = await kos.replanRoom('07', 777);
    const m07b = sheetMeshesOf('07');
    const mats07 = cu.room('07').custom.sheetMats;
    const reOk = m07b.length >= 1 && m07b.every((m) => m.material !== m.userData.sheetOrig && mats07.includes(m.material)
        && m.material.userData.srcUuid === m.userData.sheetOrig.uuid && m.material.map && m.material.map.name === 'sheet_abu_polos');
    out.push({ name: 'perabot dibangun ulang (R): kasur baru di kamar 07 tetap memakai seprai pilihan', pass: reOk,
        detail: `kasur: ${plan777.items.filter((i) => /^bed_/.test(i.asset)).map((i) => i.asset).join(', ')} → ${m07b.map((m) => `"${m.material.name}" (kanal UV ${m.material.map && m.material.map.channel})`).join(', ')}` });
    await kos.replanRoom('07', w.roomGroups.find((r) => r.def.number === '07').def.seed);

    // 6. simpan/muat localStorage + data rusak
    cu.setWall('06', 'krem');
    cu.setSheet('06', 'kotak_coklat');
    const stored = JSON.parse(localStorage.getItem(CU.STORAGE_KEY) || '{}');
    cu.resetAll({ persist: false });
    cu.load();
    const restored = cu.get('06');
    let threw = false;
    try { localStorage.setItem(CU.STORAGE_KEY, '{rusak'); cu.load(); } catch (e) { threw = true; }
    const afterCorrupt = cu.get('06');
    out.push({ name: 'localStorage: simpan, muat ulang, data rusak diabaikan (try/catch)', pass: stored.rooms && stored.rooms['06'] && restored.wall === 'krem' && restored.sheet === 'kotak_coklat' && !threw && afterCorrupt.wall === null,
        detail: `tersimpan ${JSON.stringify(stored.rooms && stored.rooms['06'])} → dimuat ${JSON.stringify(restored)} · data rusak: lempar ${threw}, kembali bawaan ${afterCorrupt.wall === null}` });

    // 7. interaksi: E ke dinding (dari dalam) / kasur → panel; tombol 1–4, Tab, E; WASD tidak bocor
    cu.resetAll({ persist: false });
    const rg02 = cu.room('02');
    const zc = (rg02.custom.inner.min.z + rg02.custom.inner.max.z) / 2;
    // titik bidik 2,6 m: di atas perabot yang menempel dinding (panel kepala ranjang kamar 01, lemari, rak)
    const kind = (h) => !h ? 'tidak ada' : h.userData.isRoomWall ? `dinding kamar ${h.userData.roomNumber}` : (h.userData.assetName || h.name || 'objek');
    const hitWall02 = interactFrom(kos, sim, new THREE.Vector3(-0.6, 0, zWall - 1.2), new THREE.Vector3(-0.6, 2.6, zWall));
    const hitWall01 = interactFrom(kos, sim, new THREE.Vector3(-0.6, 0, zWall + 1.2), new THREE.Vector3(-0.6, 2.6, zWall));
    const hitCorr = interactFrom(kos, sim, new THREE.Vector3(2.75, 0, -6.6), new THREE.Vector3(1.9, 2.0, -6.6));
    const bedProxy = findAll(rg02.slotContainer, (o) => o.isMesh && /^col_gen_bed/.test(o.name))[0];
    const bc = worldBox(bedProxy).getCenter(new THREE.Vector3());
    const fromBed = new THREE.Vector3(bc.x + 1.2 * Math.sign(-bc.x || 1), 0, bc.z);
    const hitBed = interactFrom(kos, sim, fromBed, new THREE.Vector3(bc.x, 0.5, bc.z));
    const wallOk = hitWall02 && hitWall02.userData.isRoomWall && hitWall02.userData.roomNumber === '02'
        && hitWall01 && hitWall01.userData.isRoomWall && hitWall01.userData.roomNumber === '01' && !(hitCorr && hitCorr.userData.isRoomWall);
    const bedOk = hitBed && hitBed.userData.isFurniture && /^bed_/.test(hitBed.userData.assetName);
    out.push({ name: 'E: dinding kamar dari dalam (02 dan 01 pada bidang yang sama), tidak dari koridor; kasur', pass: !!(wallOk && bedOk),
        detail: `dari dalam 02 → ${kind(hitWall02)}, dari dalam 01 → ${kind(hitWall01)}, dari koridor → ${kind(hitCorr)} · kasur → ${hitBed && hitBed.userData.assetName} · petunjuk "${hitBed ? kos.interaction.hintText(hitBed) : ''}"` });

    kos.interaction.activate(hitBed);
    const openedSheet = panel.isOpen && panel.tab === 'sheet' && panel.room === '02';
    pressKey('Digit2');
    const s1 = cu.get('02').sheet;
    pressKey('KeyW');
    const leaked = !!kos.player.keyStates.KeyW;
    pressKey('Tab');
    pressKey('Digit3');
    const s2 = cu.get('02').wall;
    pressKey('Digit0');
    const s3 = cu.get('02').wall;
    pressKey('KeyE');
    const closed = !panel.isOpen;
    kos.interaction.activate(hitWall02);
    const openedWall = panel.isOpen && panel.tab === 'wall';
    pressKey('Escape');
    out.push({ name: 'panel: E kasur → tab Seprai; 2 → Abu Polos; Tab+3 → Cat Putih; 0 → bawaan; E/Esc tutup; W tidak menggerakkan pemain', pass: openedSheet && s1 === CU.SHEET_OPTIONS[1].id && s2 === CU.WALL_OPTIONS[2].id && s3 === null && closed && openedWall && !panel.isOpen && !leaked,
        detail: `buka ${openedSheet}, seprai ${s1}, dinding ${s2} → ${s3}, tutup ${closed}, E dinding → tab ${openedWall ? 'Dinding' : '?'}, W bocor ${leaked}` });

    // 8. culling zona ikut lapisan cat; biaya draw call
    kos.zones.setEnabled(true);
    cu.setWall('02', 'peach', { persist: false });
    kos.zones.update(new THREE.Vector3(0, 1.5, -16.2), new THREE.Vector3(0, 1.5, -16.2));     // di dalam kamar 04
    const hiddenFar = rg02.customContainer.visible === false;
    kos.zones.update(new THREE.Vector3(0, 1.5, zc), new THREE.Vector3(0, 1.5, zc));
    const shownIn = rg02.customContainer.visible === true;
    const r = kos.renderer;
    const camSave = { p: kos.camera.position.clone(), q: kos.camera.quaternion.clone() };
    kos.camera.position.set(1.2, 1.6, zc + 1.8); kos.camera.lookAt(-1.5, 1.4, zc - 1.5); kos.camera.updateMatrixWorld(true);
    r.render(kos.scene, kos.camera);
    const callsOn = r.info.render.calls;
    cu.setWall('02', null, { persist: false });
    r.render(kos.scene, kos.camera);
    const callsOff = r.info.render.calls;
    kos.camera.position.copy(camSave.p); kos.camera.quaternion.copy(camSave.q); kos.camera.updateMatrixWorld(true);
    out.push({ name: 'lapisan cat ikut culling zona; biaya +1 draw call per kamar yang dicat', pass: hiddenFar && shownIn && callsOn - callsOff === 1,
        detail: `dari kamar 04 tersembunyi ${hiddenFar}, dari kamar 02 tampil ${shownIn}; draw call ${callsOff} → ${callsOn}` });

    // pulihkan
    try { if (saved === null) localStorage.removeItem(CU.STORAGE_KEY); else localStorage.setItem(CU.STORAGE_KEY, saved); } catch (e) { /* abaikan */ }
    cu.load();
    kos.player.respawn();
    return out;
}

// ------------------------------------------------------------------ Fase I: menu, denah 3D, pengaturan
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const btnLabels = (root, screen) => [...root.querySelectorAll(`[data-screen="${screen}"] .mn-buttons button`)].map((b) => b.textContent.trim());
// Step 4: tombol menu tambahan (bisa dimatikan lewat CONFIG.FEATURES) diabaikan oleh uji urutan menu Step 2
const STEP4_MENU = new Set(['Daftar Kamar', 'Beri Penilaian', 'Tur Sinematik', 'Rekam Tur', 'Mode Foto Asli']);
const clickAction = (root, screen, action) => root.querySelector(`[data-screen="${screen}"] button[data-action="${action}"]`).click();

// titik layar (px) dari posisi dunia, terhadap kamera utama
function toScreen(kos, p) {
    const v = p.clone().project(kos.camera);
    const rect = kos.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (v.x + 1) / 2 * rect.width, y: rect.top + (1 - v.y) / 2 * rect.height };
}
function roomPoint(kos, n, dy = 0.8) {
    const r = kos.zones.rooms.find((x) => x.rg.def.number === n);
    const c = r.box.getCenter(new THREE.Vector3());
    c.y = r.box.min.y + 0.3 + dy;
    return c;
}
function pointer(kos, type, x, y, buttons = 1) {
    kos.renderer.domElement.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, buttons, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
}

async function testMenus(kos) {
    const out = [];
    const m = kos.menus, dn = kos.denah, root = m.root, P = kos.player;
    if (!m) return [{ name: 'menu ada', pass: false, detail: 'kos.menus kosong' }];
    const S0 = { ...getSettings() };
    const qStart = kos.quality.name;   // F9: di mode sentuh preset aktif berasal dari touchQuality, bukan S0.quality
    let rawSettings = null;
    try { rawSettings = localStorage.getItem('kos.settings.v1'); } catch (e) { /* abaikan */ }
    const feet = () => P.getState().feet;
    const C = CONFIG.CAMERA, D = CONFIG.DENAH, H = CONFIG.FLOORS.HEIGHT;
    const hemiBase = kos.lighting.hemi.intensity;
    closeAllDoors(kos);

    // 1. layar muat: progres LoadingManager + nama berkas
    const L = kos.loading, files = L.files;
    const need = ['Soldier.glb', 'rooms.json', 'shell_room.glb', 'corridor.glb', 'single_bed.glb'];
    const ls = document.getElementById('loading-screen');
    out.push({ name: 'layar muat: progres LoadingManager (GLB, JSON, gambar tertanam) + nama berkas, lalu disembunyikan',
        pass: L.maxTotal >= 20 && L.maxLoaded === L.maxTotal && need.every((f) => files.includes(f)) && ls.classList.contains('fade-out')
            && getComputedStyle(ls).pointerEvents === 'none' && !!ls.querySelector('.loading-file').textContent,
        detail: `${L.maxLoaded}/${L.maxTotal} item, ${files.length} berkas bernama (${files.slice(0, 4).join(', ')}, …), berkas terakhir "${ls.querySelector('.loading-file').textContent}", memudar ${ls.classList.contains('fade-out')}` });

    // 2. menu utama di atas scene yang berputar
    m.openMain();
    await wait(100);                    // frame pertama memindah kamera ke orbit
    const a0 = m.orbitAngle, p0 = kos.camera.position.clone();
    await wait(400);
    const moved = kos.camera.position.distanceTo(p0);
    const mainBtns = btnLabels(root, 'menu');
    const hints = [...root.querySelectorAll('[data-screen="menu"] .mn-hints kbd')].map((k) => k.textContent);
    const cross = document.getElementById('crosshair');
    out.push({ name: 'menu utama: 4 tombol, petunjuk kontrol, scene berputar pelan, simulasi & input pemain berhenti',
        pass: m.screen === 'menu' && currentModal() === 'menu' && m.mode === 'orbit' && !m.simulate
            && JSON.stringify(mainBtns.filter((b) => !STEP4_MENU.has(b))) === JSON.stringify(['Mulai Tur', 'Denah 3D', 'Pengaturan', 'Kredit'])
            && ['E', 'R', 'V', 'L', 'F3 / F4', 'Esc'].every((k) => hints.includes(k))
            && m.orbitAngle > a0 && moved > 0.05 && moved < 2 && getComputedStyle(cross).display === 'none',
        detail: `tombol [${mainBtns.join(' · ')}], petunjuk ${hints.length}, sudut +${(m.orbitAngle - a0).toFixed(3)} rad dalam 0,4 s, kamera geser ${moved.toFixed(2)} m, crosshair ${getComputedStyle(cross).display}` });

    // 3. Mulai Tur → spawn, lensa tur
    clickAction(root, 'menu', 'start');
    const sp = feet(), spawnD = Math.hypot(sp.x - kos.world.spawn.x, sp.z - kos.world.spawn.z);
    out.push({ name: 'Mulai Tur: menu tertutup, pemain di spawn, FOV/near/filmOffset kembali ke nilai tur',
        pass: m.mode === 'play' && m.screen === null && currentModal() === null && spawnD < 0.05
            && kos.camera.fov === getSettings().fov && kos.camera.near === C.NEAR && kos.camera.filmOffset === 0,
        detail: `mode ${m.mode}, jarak ke spawn ${spawnD.toFixed(3)} m, fov ${kos.camera.fov}, near ${kos.camera.near}, filmOffset ${kos.camera.filmOffset}` });

    // 4. jeda: simulasi berhenti, Lanjut menjalankan lagi
    const air = { x: kos.world.spawn.x, y: kos.world.spawn.y + 0.8, z: kos.world.spawn.z, yaw: 0 };   // puncak kapsul 2,5 m < plafon
    P.respawn();
    kos.setPose(air);
    m.openPause();
    const pauseBtns = btnLabels(root, 'pause');
    const y0 = feet().y;
    await wait(300);
    const yPaused = feet().y;
    clickAction(root, 'pause', 'resume');
    await wait(400);
    const yRun = feet().y;
    out.push({ name: 'menu jeda: 5 tombol; pemain melayang tidak jatuh selama jeda, jatuh lagi setelah Lanjut',
        pass: JSON.stringify(pauseBtns.filter((b) => !STEP4_MENU.has(b))) === JSON.stringify(['Lanjut', 'Kustomisasi Kamar', 'Pengaturan', 'Denah 3D', 'Menu Utama'])
            && Math.abs(yPaused - y0) < 1e-6 && yRun < y0 - 0.3 && m.screen === null,
        detail: `tombol [${pauseBtns.join(' · ')}], y ${y0.toFixed(2)} → jeda 0,3 s ${yPaused.toFixed(2)} → lanjut 0,4 s ${yRun.toFixed(2)}` });

    // 5. Esc: bermain tanpa pointer lock → jeda; Esc lagi → lanjut (Esc pelepas lock diabaikan 0,3 s)
    P.respawn();
    pressKey('Escape');
    const escOpen = m.screen === 'pause';
    pressKey('Escape');
    const debounced = m.screen === 'pause';
    await wait(CONFIG.MENU.ESC_DEBOUNCE * 1000 + 50);
    pressKey('Escape');
    const escClose = m.screen === null && currentModal() === null;
    out.push({ name: 'Esc membuka menu jeda; Esc kedua dalam 0,3 s diabaikan; Esc berikutnya melanjutkan',
        pass: escOpen && debounced && escClose, detail: `buka ${escOpen}, tetap terbuka ${debounced}, lanjut ${escClose}` });

    // 6. pengaturan → settings.js (localStorage) dan efeknya
    m.openPause();
    clickAction(root, 'pause', 'settings');
    const inScreen = m.screen === 'settings' && m.parent === 'pause';
    const el = (k) => root.querySelector(`[data-set="${k}"]`);
    const fire = (e, type) => e.dispatchEvent(new Event(type, { bubbles: true }));
    el('fov').value = 82; fire(el('fov'), 'input');
    const fovOk = getSettings().fov === 82 && kos.camera.fov === 82 && root.querySelector('[data-out="fov"]').textContent === '82°';
    el('sensitivity').value = 1.5; fire(el('sensitivity'), 'input');
    const yawA = P.getState().yaw;
    P.applyLookDelta(100, 0);
    const dYaw = Math.abs(P.getState().yaw - yawA);
    const sensOk = getSettings().sensitivity === 1.5 && Math.abs(dYaw - 100 * C.MOUSE_SENSITIVITY * 1.5) < 1e-6
        && root.querySelector('[data-out="sensitivity"]').textContent === '1,50×';
    el('headBob').checked = false; fire(el('headBob'), 'change');
    const bobOk = getSettings().headBob === false;
    el('showFps').checked = true; fire(el('showFps'), 'change');
    const fpsShown = kos.renderer && document.querySelector('#stats-container > div').style.display === '';
    el('showFps').checked = false; fire(el('showFps'), 'change');
    const fpsHidden = document.querySelector('#stats-container > div').style.display === 'none';
    const q0 = kos.quality.name;
    // F9: di mode sentuh pilihan kualitas tersimpan di touchQuality dan bawaannya CONFIG.TOUCH.PRESET
    const touchNow = isTouchMode(), qKey = touchNow ? 'touchQuality' : 'quality';
    const qDefault = touchNow ? CONFIG.TOUCH.PRESET : CONFIG.QUALITY.DEFAULT;
    el('quality').value = 'rendah'; fire(el('quality'), 'change');
    const qOk = kos.quality.name === 'rendah' && getSettings()[qKey] === 'rendah';
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem('kos.settings.v1') || '{}'); } catch (e) { /* abaikan */ }
    const storedOk = stored.fov === 82 && stored.sensitivity === 1.5 && stored.headBob === false && stored[qKey] === 'rendah';
    clickAction(root, 'settings', 'defaults');
    const d = getSettings();
    const defOk = d.fov === C.FOV && d.sensitivity === 1 && d.headBob === true && d.showFps === false && kos.quality.name === qDefault && d[qKey] === qDefault;
    if (kos.quality.name !== q0) kos.quality.apply(q0);
    clickAction(root, 'settings', 'back');
    out.push({ name: 'Pengaturan: kualitas, FOV, sensitivitas, head-bob, tampilan FPS → settings.js + localStorage; bawaan; Kembali ke jeda',
        pass: inScreen && fovOk && sensOk && bobOk && fpsShown && fpsHidden && qOk && storedOk && defOk && m.screen === 'pause',
        detail: `layar ${inScreen}, FOV ${fovOk}, sensitivitas ${sensOk} (Δyaw ${dYaw.toFixed(3)}), head-bob ${bobOk}, FPS ${fpsShown}/${fpsHidden}, kualitas ${qOk}, localStorage ${storedOk}, bawaan ${defOk}, kembali → ${m.screen}` });

    // 7. kredit (hanya di menu utama)
    m.openMain();
    clickAction(root, 'menu', 'credits');
    const credParent = m.parent;
    const txt = root.querySelector('[data-screen="credits"]').textContent;
    const mustHave = ['Gusde', 'Jorrel', 'Andra', 'Ami', '[isi peran]', 'three.js', 'MIT', 'lil-gui', 'stats.js', '10.1145/2010324.1964981', 'Merrell',
        '2312.09067', '2406.11824', 'WaveFunctionCollapse', 'games_fps', 'misc_controls_pointerlock', 'characterMovement', 'SpringArm3D',
        'Discover three.js', 'Codrops', 'World of Level Design', 'asisten AI'];
    const missing = mustHave.filter((k) => !txt.includes(k));
    await wait(CONFIG.MENU.ESC_DEBOUNCE * 1000 + 50);
    pressKey('Escape');
    out.push({ name: 'Kredit (menu utama): tim, aset + lisensi, pustaka, referensi algoritma, ringkasan AI; Esc kembali ke menu utama',
        pass: missing.length === 0 && credParent === 'menu' && m.screen === 'menu',
        detail: missing.length ? `tidak ada: ${missing.join(', ')}` : `${mustHave.length} kata kunci ada, Esc → ${m.screen}` });
    clickAction(root, 'menu', 'start');

    // 8. denah 3D dari jeda: bidang potong, zona mati, semua kamar tampil
    P.respawn();
    m.openPause();
    clickAction(root, 'pause', 'denah');
    await wait(100);
    const enterOk = m.mode === 'denah' && currentModal() === 'denah' && kos.renderer.clippingPlanes.length === 1
        && Math.abs(dn.plane.constant - D.CUT_ABOVE) < 1e-6 && !kos.zones.enabled && kos.zones.visibleRooms.length === 8
        && !dn.hud.hidden && dn.controls.enabled && kos.camera.fov === D.FOV && kos.camera.near === D.NEAR
        && Math.abs(kos.lighting.hemi.intensity - hemiBase * D.HEMI_BOOST) < 1e-6;
    // plafon/atap hilang: render dari atas kamar 02 (lurus ke bawah) — tanpa potong = atap, dengan potong = lantai kamar
    const top = roomPoint(kos, '02', 10), floorPt = roomPoint(kos, '02', 0);
    const withCut = renderProbe(kos, top, floorPt);
    kos.renderer.clippingPlanes = [];
    const noCut = renderProbe(kos, top, floorPt);
    kos.renderer.clippingPlanes = [dn.plane];
    out.push({ name: 'Denah 3D: bidang potong 2,6 m (plafon/atap/lantai 2 hilang), zona culling mati, 8 kamar tampil, OrbitControls aktif',
        pass: enterOk && withCut.rb < 1.3 && noCut.rb > withCut.rb * 1.3,
        detail: `masuk ${enterOk}, potong y=${dn.plane.constant.toFixed(2)}, kamar tampil ${kos.zones.visibleRooms.length}, hemi ×${(kos.lighting.hemi.intensity / hemiBase).toFixed(1)}; `
            + `dari atas kamar 02 R/B tanpa potong ${noCut.rb.toFixed(2)} (atap) → dengan potong ${withCut.rb.toFixed(2)} (lantai)` });

    // 9. hover: nomor, tipe, harga dari rooms_info.js
    dn.setFloor(1);
    await wait(60);
    const s3 = toScreen(kos, roomPoint(kos, '03'));
    const hv3 = dn.hover(s3.x, s3.y);
    const tip3 = dn.tip.textContent;
    await wait(60);                     // label "hot" diperbarui per frame
    const hot3 = [...dn.hud.querySelectorAll('.dn-label.hot')].map((e) => e.textContent);
    dn.setFloor(2);
    await wait(60);
    const s7 = toScreen(kos, roomPoint(kos, '07'));
    const hv7 = dn.hover(s7.x, s7.y);
    const tip7 = dn.tip.textContent;
    const labels2 = [...dn.hud.querySelectorAll('.dn-label')].filter((e) => !e.hidden).map((e) => e.textContent).sort();
    out.push({ name: 'Denah hover: sorotan + info kamar (nomor, tipe, harga & status F2); pilih lantai mengganti bidang potong dan label',
        // Step 4 (F2): harga contoh dihapus → harga dari rooms_info.json (placeholder "[ISI HARGA]") + status
        pass: hv3 === '03' && /Kamar 03/.test(tip3) && /Double/.test(tip3) && (kos.roomCard ? /\[ISI HARGA\]|Rp\d/.test(tip3) && /Tersedia|Dipesan|Terisi/.test(tip3) : true)
            && dn.highlight.visible && hot3.join() === '03'
            && hv7 === '07' && /Kamar 07/.test(tip7) && Math.abs(dn.plane.constant - (H + D.CUT_ABOVE)) < 1e-6 && labels2.join() === '05,06,07,08',
        detail: `lantai 1: hover ${hv3} "${tip3.slice(0, 40)}…"; lantai 2: potong y=${dn.plane.constant.toFixed(2)}, hover ${hv7}, label [${labels2.join(', ')}]` });

    // 10. seret ≠ klik; klik kamar 07 → tur di depan pintunya (pointer event sintetis, OrbitControls dimatikan sementara
    //     supaya tidak memanggil setPointerCapture untuk pointer palsu)
    dn.controls.enabled = false;
    pointer(kos, 'pointerdown', s7.x, s7.y);
    pointer(kos, 'pointerup', s7.x + 20, s7.y, 0);
    const dragStays = m.mode === 'denah';
    pointer(kos, 'pointerdown', s7.x, s7.y);
    pointer(kos, 'pointerup', s7.x + 2, s7.y + 1, 0);
    // Step 4 (F2): klik membuka kartu detail kamar; tombol "Masuk tur di depan pintu" melakukan langkah lama
    const card7 = kos.roomCard ? kos.roomCard.detailRoom : '07';
    if (kos.roomCard) kos.roomCard.modal.querySelector('[data-rm="tour"]').click();
    const door7 = kos.world.doors.find((x) => x.kind === 'room' && x.roomNumber === '07');
    const pose = dn.doorPose('07');
    const f7 = feet();
    const exitOk = m.mode === 'play' && currentModal() === null && kos.renderer.clippingPlanes.length === 0 && kos.zones.enabled
        && dn.hud.hidden && !dn.controls.enabled && kos.camera.fov === getSettings().fov && kos.camera.near === C.NEAR
        && Math.abs(kos.lighting.hemi.intensity - hemiBase) < 1e-9;
    const dp = new THREE.Vector3(); door7.node.getWorldPosition(dp);
    await wait(500);                    // fisika jalan: tidak jatuh, tidak tersangkut
    const f7b = feet();
    kos.rig.update(0);
    const it = kos.interaction.raycast();
    out.push({ name: 'Denah klik: seret tidak dihitung klik; klik kamar 07 → kartu kamar (F2) → "Masuk tur" → berdiri di depan pintu 07 menghadap pintu, denah dimatikan bersih',
        pass: dragStays && card7 === '07' && exitOk && Math.hypot(f7.x - pose.x, f7.z - pose.z) < 0.01 && Math.abs(P.getState().yaw - Math.PI / 2) < 1e-6
            && Math.abs(f7b.y - H) < 0.05 && Math.hypot(f7b.x - f7.x, f7b.z - f7.z) < 0.05 && f7.x > dp.x + 0.5
            && !!it && it.userData.isDoor && it.userData.roomNumber === '07',
        detail: `seret → ${dragStays ? 'tetap di denah' : m.mode}; kartu ${card7}; kaki (${f7.x.toFixed(2)}, ${f7.y.toFixed(2)}, ${f7.z.toFixed(2)}), pintu x ${dp.x.toFixed(2)}, `
            + `yaw ${P.getState().yaw.toFixed(3)}; 0,5 s kemudian y ${f7b.y.toFixed(2)}; sasaran E: ${it ? (it.userData.isDoor ? 'pintu ' + it.userData.roomNumber : it.name) : '-'}; bersih ${exitOk}` });

    // 11. denah dari menu utama; Esc kembali ke menu utama
    m.openMain();
    clickAction(root, 'menu', 'denah');
    const fromMain = m.mode === 'denah' && m.parent === 'menu' && dn.floor === 1;
    pressKey('Escape');
    out.push({ name: 'Denah dari menu utama (lantai 1); Esc kembali ke menu utama',
        pass: fromMain && m.mode === 'orbit' && m.screen === 'menu' && kos.renderer.clippingPlanes.length === 0,
        detail: `masuk ${fromMain}, Esc → mode ${m.mode}, layar ${m.screen}` });

    // 12. Kustomisasi Kamar dari jeda → panel kamar tempat pemain berada; tutup → kembali ke jeda
    clickAction(root, 'menu', 'start');
    const c02 = roomPoint(kos, '02', 0);
    kos.setPose({ x: c02.x + 0.6, y: c02.y, z: c02.z, yaw: 0 });
    m.openPause();
    clickAction(root, 'pause', 'custom');
    const panelOpen = kos.customPanel.isOpen && kos.customPanel.room === '02' && currentModal() === 'custom' && m.screen === null;
    pressKey('Escape');
    out.push({ name: 'Kustomisasi Kamar dari jeda: panel kamar 02 (posisi pemain); Esc menutup panel lalu kembali ke jeda',
        pass: panelOpen && !kos.customPanel.isOpen && m.screen === 'pause' && currentModal() === 'pause',
        detail: `panel ${panelOpen}, setelah Esc: panel ${kos.customPanel.isOpen ? 'terbuka' : 'tertutup'}, layar ${m.screen}` });

    // 13. Menu Utama dari jeda; penghalang pointer lock
    clickAction(root, 'pause', 'main');
    const toMain = m.mode === 'orbit' && m.screen === 'menu';
    clickAction(root, 'menu', 'start');
    m.setTestMode(false);
    m.frame(0);
    // F9: mode sentuh tanpa pointer lock → penghalang tidak pernah tampil
    const touchUi = isTouchMode();
    const blockShown = !m.blocker.hidden;
    m.blocker.click();                    // requestPointerLock ditolak (bukan gesture asli) → tidak terjebak di penghalang
    await wait(100);
    m.frame(0);
    const blockGone = m.blocker.hidden;
    m.openPause();
    m.frame(0);
    const hiddenInPause = m.blocker.hidden;
    m.resume();
    m.setTestMode(true);
    m.frame(0);
    out.push({ name: 'Menu Utama dari jeda; penghalang "klik untuk melanjutkan" muncul saat bermain tanpa pointer lock, hilang setelah diklik',
        pass: toMain && blockShown === !touchUi && blockGone && hiddenInPause && m.blocker.hidden && m.mode === 'play',
        detail: `menu utama ${toMain}, penghalang tampil ${blockShown}${touchUi ? ' (mode sentuh: harus tidak)' : ''}, setelah klik ${blockGone ? 'hilang' : 'tetap'}, saat jeda tersembunyi ${hiddenInPause}` });

    // pulihkan pengaturan
    updateSettings({ fov: S0.fov, sensitivity: S0.sensitivity, headBob: S0.headBob, showFps: S0.showFps });
    if (kos.quality.name !== qStart) kos.quality.apply(qStart, { persist: false });
    try { if (rawSettings === null) localStorage.removeItem('kos.settings.v1'); else localStorage.setItem('kos.settings.v1', rawSettings); } catch (e) { /* abaikan */ }
    closeAllDoors(kos);
    P.respawn();
    return out;
}

// Step 3 (L1): uji murni sistem waktu (js/lighting/__tests__.js, juga di test.html) + jam di halaman yang berjalan
async function testTime(kos) {
    const { runTimeTests, runSkyMathTests } = await import('../lighting/__tests__.js');
    const out = [...runTimeTests(), ...(await runSkyMathTests())];
    const t = kos.time;
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    t.set({ minutes: 600, speed: 10, paused: false });
    const m0 = t.minutes;
    const ev0 = t.events;
    await new Promise((r) => setTimeout(r, 1000));
    const adv = t.minutes - m0;                       // 10×: ±10 menit game per detik nyata
    const evs = t.events - ev0;
    t.set({ speed: 0 });
    const m1 = t.minutes;
    await new Promise((r) => setTimeout(r, 300));
    const still = t.minutes === m1;
    t.set(saved);
    out.push({ name: 'Jam di halaman berjalan: 10× ≈ 10 menit game per detik, 0× berhenti, event timechange terkirim',
        pass: adv > 7 && adv < 13 && still && evs >= 10, detail: `+${adv.toFixed(2)} menit dalam 1 s, ${evs} event, 0× diam ${still}` });
    return out;
}

// Step 3 (L2): langit, satu DirectionalLight matahari/bulan, env map tanpa kompilasi ulang, adaptasi mata
const nextFrames = (n = 2) => new Promise((res) => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
function countLights(scene) {
    const c = {};
    scene.traverse((o) => { if (o.isLight) c[o.type] = (c[o.type] || 0) + 1; });
    return c;
}
async function testSky(kos) {
    const out = [];
    const L = CONFIG.LIGHTING;
    const sys = kos.lightingSys, sky = sys.sky, t = kos.time, r = kos.renderer, scene = kos.scene;
    const sun = kos.lighting.sun;
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    const DEG = 180 / Math.PI;
    const menus = kos.menus;
    if (menus.mode !== 'play') menus.startTour();
    kos.player.respawn();
    await nextFrames(3);

    // 1. jumlah lampu konstan & program shader tidak bertambah selama 24 jam (tiap 30 menit, tanggal bulan purnama)
    t.set({ date: { y: 2026, m: 12, d: 23 }, minutes: 0, speed: 0 });
    sys.settle();
    await nextFrames(3);
    const lights0 = JSON.stringify(countLights(scene));
    const prog0 = r.info.programs.length;
    let lightsSame = true, progMax = prog0, dirCount = 0;
    for (let m = 0; m < 1440; m += 30) {
        t.set({ minutes: m });
        sys.settle();
        await nextFrames(2);
        if (JSON.stringify(countLights(scene)) !== lights0) lightsSame = false;
        progMax = Math.max(progMax, r.info.programs.length);
    }
    scene.traverse((o) => { if (o.isDirectionalLight) dirCount++; });
    out.push({ name: 'Jumlah lampu tetap & tidak ada program shader baru selama 24 jam (48 langkah, langit/bintang/bulan/env map)',
        pass: lightsSame && progMax === prog0 && dirCount === 1,
        detail: `lampu ${lights0}, DirectionalLight ${dirCount}, program ${prog0} → maks ${progMax}` });

    // 2. satu DirectionalLight: siang mengikuti matahari (warna ±5964 K), malam mengikuti bulan purnama (dingin)
    t.set({ minutes: 720 }); sky.update(0);
    const dSun = sky.lightDir.angleTo(t.sun.direction) * DEG, sunI = sun.intensity, sunCol = sun.color.clone(), noonIsSun = sky.state.isSun;
    t.set({ minutes: 1320 }); sky.update(0);
    const moonAlt = t.moon.altitude * DEG;
    const dMoon = sky.lightDir.angleTo(t.moon.direction) * DEG, moonI = sun.intensity, moonCol = sun.color.clone(), nightIsSun = sky.state.isSun;
    const warm = (c) => c.b / c.r;
    out.push({ name: 'Satu DirectionalLight: 12:00 = matahari (arah sama, terang, hangat-putih); 22:00 malam purnama = bulan (arah bulan, redup, kebiruan)',
        pass: noonIsSun && dSun < 0.01 && sunI > 2 && !nightIsSun && moonAlt > 10 && dMoon < 0.01 && moonI > 0.15 && moonI < 0.5 && warm(moonCol) > warm(sunCol) && moonCol.b > moonCol.r,
        detail: `siang Δ${dSun.toFixed(3)}° I ${sunI.toFixed(2)} b/r ${warm(sunCol).toFixed(2)}; malam bulan alt ${moonAlt.toFixed(1)}° Δ${dMoon.toFixed(3)}° I ${moonI.toFixed(2)} b/r ${warm(moonCol).toFixed(2)}, iluminasi ${t.moon.fraction.toFixed(2)}` });

    // 3. transisi mulus: langkah 1 menit 05:00–21:00 (setara 10× pada 6 s/jam) tanpa lompatan; ganti arah saat intensitas ≈ 0
    {
        let prev = null, maxI = 0, maxH = 0, maxX = 0, switchI = Infinity, switches = 0;
        for (let m = 300; m <= 1260; m++) {
            t.set({ minutes: m }); sky.update(0);
            const st = sky.state;
            const cur = { I: st.intensity, H: sky.hemiBase, X: st.exposureTarget, isSun: st.isSun };
            if (prev) {
                maxI = Math.max(maxI, Math.abs(cur.I - prev.I));
                maxH = Math.max(maxH, Math.abs(cur.H - prev.H));
                maxX = Math.max(maxX, Math.abs(cur.X - prev.X));
                if (cur.isSun !== prev.isSun) { switches++; switchI = Math.min(switchI, Math.max(cur.I, prev.I)); }
            }
            prev = cur;
        }
        out.push({ name: 'Kurva mulus 05:00–21:00 (langkah 1 menit): tanpa lompatan intensitas/hemisphere/exposure; matahari → bulan di intensitas ≈ 0',
            pass: maxI < 0.08 && maxH < 0.025 && maxX < 0.05 && switches >= 1 && switchI < 0.05,
            detail: `Δ maks/menit: matahari ${maxI.toFixed(3)}, hemisphere ${maxH.toFixed(4)}, exposure ${maxX.toFixed(4)}; ${switches} pergantian, intensitas saat ganti ${switchI.toFixed(3)}` });
    }

    // 4. env map: tekstur scene.environment tidak pernah berganti; regenerasi hanya bila bergeser > 2° dan ≥ 1 s
    {
        t.set({ date: { y: 2026, m: 12, d: 21 }, minutes: 480 });
        sys.settle();
        const tex = scene.environment, n0 = sky.envUpdates;
        await sleepMs(1100);
        t.set({ minutes: 484 }); sky.update(0.016);                 // ±1° → belum
        const n1 = sky.envUpdates;
        t.set({ minutes: 496 }); sky.update(0.016);                 // ±4° & > 1 s → ya
        const n2 = sky.envUpdates;
        t.set({ minutes: 512 }); sky.update(0.016);                 // ±4° lagi tapi < 1 s → belum
        const n3 = sky.envUpdates;
        await sleepMs(1100);
        sky.update(0.016);                                           // sekarang boleh
        const n4 = sky.envUpdates;
        const same = scene.environment === tex && tex === sky.envTexture && !!tex;
        out.push({ name: 'Env map: regenerasi bila matahari bergeser > 2° dan paling cepat 1×/s; tekstur scene.environment tetap objek yang sama',
            pass: same && n1 === n0 && n2 === n0 + 1 && n3 === n2 && n4 === n3 + 1,
            detail: `update ${n0}→${n1}→${n2}→${n3}→${n4}, tekstur sama ${same}, biaya terakhir ${sky.lastEnvMs.toFixed(2)} ms CPU` });
    }

    // 5. langit digambar terakhir di antara objek opak, tanpa tulis kedalaman; bintang/bulan sesudahnya.
    //    Step 4 (F7): lapisan langit lain di far plane (userData.skyLayer, mis. kubah awan) digambar SESUDAH langit.
    {
        let maxOther = -Infinity;
        const layers = [];
        scene.traverse((o) => {
            if (!(o.isMesh || o.isPoints) || o === sky.sky || o === sky.stars || o === sky.moon || !o.material || o.material.transparent) return;
            if (o.userData.skyLayer) layers.push(o); else maxOther = Math.max(maxOther, o.renderOrder);
        });
        const layersOk = layers.every((o) => o.renderOrder > sky.sky.renderOrder && o.material.depthWrite === false);
        const pass = sky.sky.renderOrder > maxOther && sky.sky.material.depthWrite === false && sky.stars.renderOrder > sky.sky.renderOrder && sky.moon.renderOrder > sky.stars.renderOrder && layersOk;
        out.push({ name: 'Langit (z = far plane) digambar terakhir di antara objek opak, tanpa depthWrite; bintang & bulan sesudahnya; lapisan langit (awan) sesudah langit', pass,
            detail: `renderOrder langit ${sky.sky.renderOrder}, opak lain maks ${maxOther}${layers.length ? `; lapisan langit ${layers.map((o) => `${o.name} ${o.renderOrder}`).join(', ')}` : ''}` });
    }

    // 6. adaptasi mata: dari halaman masuk kamar siang → exposure naik ke target dalam ±1 s; keluar → turun
    //    (Step 3 L4: koridor lantai 1 tertutup sudah beradaptasi hampir seperti di dalam, jadi mulai dari halaman)
    {
        t.set({ minutes: 600 });
        kos.setPose({ x: 2.0, y: 0, z: 9.5, yaw: 0 });
        await nextFrames(3);
        sys.settle();
        const rg = kos.world.roomGroups[0];
        const floor = rg.group.getObjectByName('room_floor');
        const c = worldBox(floor).getCenter(new THREE.Vector3());
        kos.setPose({ x: c.x, y: c.y + 0.05, z: c.z, yaw: 0 });
        await nextFrames(2);
        const outT = sky.state.exposure;
        const t0 = performance.now();
        let reached = null;
        while (performance.now() - t0 < 2000) {
            await nextFrames(1);
            const st = sky.state;
            if (reached === null && Math.abs(st.exposure - st.exposureTarget) / st.exposureTarget < 0.05) reached = performance.now() - t0;
            if (reached !== null) break;
        }
        const inside = { exp: sky.state.exposure, target: sky.state.exposureTarget, zone: kos.zones.here.kind };
        kos.player.respawn();
        await nextFrames(3);
        out.push({ name: 'Adaptasi mata: masuk kamar siang → exposure naik ke target dalam ≤ 1 s',
            pass: inside.zone === 'kamar' && inside.target > outT * 1.2 && reached !== null && reached <= 1100,
            detail: `luar ${outT.toFixed(2)} → target dalam ${inside.target.toFixed(2)}, 95 % tercapai dalam ${reached === null ? '—' : reached.toFixed(0) + ' ms'} (zona ${inside.zone})` });
    }

    t.set(saved);
    sys.settle();
    return out;
}

// Step 3 (L3): bukaan nyata, kaca tanpa bayangan, penghalang per zona (sisi depan, layer 1), frustum per zona,
// kebijakan render ulang peta bayangan, sudut kamar tanpa bocor (dibaca langsung dari peta bayangan)
function shadowDepthAt(kos, p) {
    const sh = kos.lighting.sun.shadow, map = sh.map;
    if (!map) return null;
    const v = new THREE.Vector4(p.x, p.y, p.z, 1).applyMatrix4(sh.matrix);
    if (v.x < 0 || v.x > 1 || v.y < 0 || v.y > 1) return null;
    const buf = new Uint8Array(4);
    kos.renderer.readRenderTargetPixels(map, Math.floor(v.x * map.width), Math.floor(v.y * map.height), 1, 1, buf);
    const stored = (255 / 256) * (buf[0] / 255 / 16777216 + buf[1] / 255 / 65536 + buf[2] / 255 / 256 + buf[3] / 255);
    const range = sh.camera.far - sh.camera.near;
    return { recv: v.z, stored, frontM: (v.z - stored) * range };
}
async function testShadows(kos) {
    const out = [];
    const { shadowRequestCount } = await import('../render/shadows.js');
    const S = CONFIG.LIGHTING.SHADOW;
    const sys = kos.lightingSys, sh = sys.shadows, t = kos.time, sun = kos.lighting.sun, scene = kos.scene, r = kos.renderer;
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    if (kos.menus.mode !== 'play') kos.menus.startTour();
    t.set({ date: { y: 2026, m: 12, d: 12 }, minutes: 420, speed: 0 });
    const ray = new THREE.Raycaster();
    const ops = kos.world.openings || [];

    // 1. daftar bukaan + lubang nyata: sinar lewat pusat tiap panel kaca tidak mengenai dinding/kusen aslinya
    const byRoom = {};
    for (const o of ops) (byRoom[o.room] = byRoom[o.room] || []).push(o.kind);
    const regOk = Object.keys(byRoom).length === 8 && Object.values(byRoom).every((k) => ['bovenlight', 'jendela-barat', 'jendela-koridor', 'roster'].every((x) => k.includes(x)))
        && (byRoom['01'] || []).includes('jendela-selatan') && ops.every((o) => Math.abs(o.normal.length() - 1) < 1e-6 && o.halfU > 0.05 && o.halfV > 0.05);
    const blockers = [];
    kos.world.root.traverse((o) => { if (o.isMesh && /^(room_wall_W_b|bath_wall_back|corr_window_\d+_frame|door_vent_\d+_frame|r01_wall_S|room_wall_E_[abc])$/.test(o.name)) blockers.push(o); });
    let rays = 0, blocked = 0;
    const firstBlock = [];
    for (const o of ops) {
        const pts = o.glass.length ? o.glass.map((g) => new THREE.Box3().setFromObject(g, true).getCenter(new THREE.Vector3())) : [o.center.clone()];
        for (const p of pts) {
            ray.set(p.clone().addScaledVector(o.normal, -0.5), o.normal); ray.far = 1.0;
            rays++;
            const hit = ray.intersectObjects(blockers, false)[0];
            if (hit) { blocked++; if (firstBlock.length < 3) firstBlock.push(`${o.id}:${hit.object.name}`); }
        }
    }
    out.push({ name: 'Bukaan: 33 terdaftar (8 kamar × 4 + jendela selatan 01) dan berlubang nyata di dinding & kusen',
        pass: regOk && ops.length === 33 && blocked === 0 && rays === ops.reduce((n, o) => n + Math.max(1, o.glass.length), 0) && rays >= 150,
        detail: `${ops.length} bukaan, ${rays} sinar lewat pusat panel kaca, terhalang ${blocked}${firstBlock.length ? ' (' + firstBlock.join(', ') + ')' : ''}` });

    // 2. kaca tidak memberi bayangan; gorden kamar 01 terbuka (tidak menutupi kaca)
    let glassCast = 0, glassN = 0;
    scene.traverse((o) => { if (o.isMesh && o.userData.isGlass) { glassN++; if (o.castShadow || (o.userData.mergedInto && o.userData.mergedInto.castShadow)) glassCast++; } });
    let curtainOk = false, curtainInfo = '—';
    const cu = kos.world.root.getObjectByName('r01_curtain');
    const op01 = ops.find((o) => o.id === '01-jendela-selatan');
    if (cu && op01) {
        const cb = new THREE.Box3().setFromObject(cu, true);
        const overlap = Math.max(0, Math.min(cb.max.x, op01.glassBox.max.x) - Math.max(cb.min.x, op01.glassBox.min.x));
        const gw = op01.glassBox.max.x - op01.glassBox.min.x;
        curtainOk = overlap / gw < 0.15;
        curtainInfo = `lebar ${(cb.max.x - cb.min.x).toFixed(2)} m, menutupi kaca ${(100 * overlap / gw).toFixed(0)} %`;
    }
    out.push({ name: 'Kaca castShadow = false (termasuk mesh gabungannya); gorden kamar 01 dikumpulkan ke tepi',
        pass: glassN > 100 && glassCast === 0 && curtainOk, detail: `${glassN} mesh kaca, memberi bayangan ${glassCast}; gorden ${curtainInfo}` });

    // 3. penghalang per zona: lintasan layer terpasang, 11 zona, sisi depan; tepat satu set aktif per zona; luar: tidak ada
    const nSets = sh.buildAll();
    const setsOk = nSets === sh.keys.length && nSets === 11 && [...sh.sets.values()].every((m) => m.userData.report.boxes > 0 && m.layers.mask === (1 << S.CASTER_LAYER))
        && sh.material.shadowSide === THREE.FrontSide && !!(r.shadowMap.userData && r.shadowMap.userData.layerPass === S.CASTER_LAYER);
    const prog0 = r.info.programs.length, lights0 = JSON.stringify(countLights(scene));
    const poseIn = async (pose) => { kos.setPose(pose); await nextFrames(4); sys.update(0); await nextFrames(2); };
    const center = (n) => { const z = kos.zones.rooms.find((x) => x.rg.def.number === n).box; return { x: (z.min.x + z.max.x) / 2, y: z.min.y + 0.35, z: (z.min.z + z.max.z) / 2 + 1.0 }; };
    const visKeys = () => [...sh.sets].filter(([, m]) => m.visible).map(([k]) => k).join(',') || '—';
    const seen = [];
    await poseIn({ ...center('05'), yaw: -0.5, pitch: 0.1 }); seen.push(['kamar:05', visKeys(), sh.regionKey]);
    await poseIn({ ...center('02'), yaw: 0, pitch: 0 }); seen.push(['kamar:02', visKeys(), sh.regionKey]);
    await poseIn({ x: 2.7, y: 0, z: -6, yaw: 0, pitch: 0 }); seen.push(['koridor:1', visKeys(), sh.regionKey]);
    await poseIn({ x: 2.0, y: 0, z: 9.5, yaw: 0, pitch: 0 }); seen.push(['—', visKeys(), sh.regionKey]);
    const zoneOk = seen.every(([want, vis, reg]) => vis === want && (want === '—' ? reg === 'luar' : reg === want));
    out.push({ name: 'Penghalang tebal per zona (layer 1, dirender sisi depan): 11 set, hanya zona pemain yang aktif, tanpa program/lampu baru',
        pass: setsOk && zoneOk && r.info.programs.length === prog0 && JSON.stringify(countLights(scene)) === lights0,
        detail: `${nSets} set (${Object.entries(sh.report).map(([k, x]) => k.replace('kamar:', 'k') + ':' + x.boxes).join(' ')}), ` +
            seen.map(([w, v, g]) => `${w}→${v}/${g}`).join('; ') + `, program ${prog0}→${r.info.programs.length}` });

    // 4. sudut kamar rapat: kedalaman tersimpan di depan titik sudut ≥ setengah tebal penghalang (bias tak menentukan)
    const corner = async (n, minutes, px, pz, label) => {
        t.set({ minutes }); const c = center(n);
        await poseIn({ ...c, yaw: 0, pitch: 0 });
        sys.settle(); await nextFrames(3);
        const z = kos.zones.rooms.find((x) => x.rg.def.number === n).box;
        const P = new THREE.Vector3(px, z.min.y + 0.3 + 1.67, (z.min.z + z.max.z) / 2 + pz);
        return { label, d: shadowDepthAt(kos, P) };
    };
    const cs = [await corner('05', 420, 2.01, -2.67, 'k05 TL 07:00'), await corner('06', 990, -2.01, -2.67, 'k06 BL 16:30'), await corner('02', 990, -2.01, -2.67, 'k02 BL 16:30')];
    out.push({ name: 'Sudut kamar tanpa garis terang: penghalang tercatat ≥ 6 cm di depan titik sudut (bias −0,0002 ≈ 1,4 cm)',
        pass: cs.every((x) => x.d && x.d.frontM >= S.CASTER_THICK / 2 - 0.01), detail: cs.map((x) => `${x.label}: ${x.d ? (x.d.frontM * 100).toFixed(1) + ' cm' : '—'}`).join(', ') });

    // 5. frustum ortho memuat kotak zona + margin; sumber cahaya = arah matahari terkini
    const cam = sun.shadow.camera, box = sh.region;
    const view = new THREE.Matrix4().lookAt(sun.position, sun.target.position, cam.up);
    const inv = new THREE.Matrix4().compose(sun.position, new THREE.Quaternion().setFromRotationMatrix(view), new THREE.Vector3(1, 1, 1)).invert();
    let inside = true;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
        if (v.x < cam.left - 1e-3 || v.x > cam.right + 1e-3 || v.y < cam.bottom - 1e-3 || v.y > cam.top + 1e-3 || -v.z < cam.near || -v.z > cam.far) inside = false;
    }
    const dirErr = new THREE.Vector3().subVectors(sun.position, sun.target.position).normalize().angleTo(sys.sky.lightDir) * 180 / Math.PI;
    out.push({ name: 'Frustum bayangan dipas ke zona pemain + 1 m (ortho memuat 8 sudut), bias −0,0002 / normalBias 0,03',
        pass: inside && dirErr <= CONFIG.LIGHTING.SHADOW_MIN_DEG + 1e-6 && sun.shadow.bias === S.BIAS && sun.shadow.normalBias === S.NORMAL_BIAS,
        detail: `zona ${sh.regionKey}, ${(cam.right - cam.left).toFixed(1)} × ${(cam.top - cam.bottom).toFixed(1)} m, kedalaman ${(cam.far - cam.near).toFixed(1)} m, arah ±${dirErr.toFixed(3)}°` });

    // 6. render ulang peta bayangan hanya bila perlu: diam → 0; geser 0,5 menit (0,13°) → 0; 3 menit (0,75°) → 1
    t.set({ minutes: 600 }); sys.settle(); await nextFrames(3);
    const c0 = shadowRequestCount(); await nextFrames(30);
    const still = shadowRequestCount() - c0;
    t.set({ minutes: 600.5 }); await nextFrames(3);
    const small = shadowRequestCount() - c0 - still;
    t.set({ minutes: 603 }); await nextFrames(3);
    const big = shadowRequestCount() - c0 - still - small;
    out.push({ name: 'Peta bayangan dirender ulang hanya bila matahari bergeser > 0,25° (atau zona/pintu/tata letak berubah)',
        pass: still === 0 && small === 0 && big === 1, detail: `diam 30 frame: ${still}, +0,5 menit: ${small}, +3 menit: ${big}` });

    // 7. penghalang tidak menambah draw call di layar (hanya di lintasan bayangan)
    await nextFrames(2);
    const calls = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(r.info.render.calls))));
    const withC = await calls();
    sh.casters.visible = false; const withoutC = await calls(); sh.casters.visible = true;
    out.push({ name: 'Penghalang tidak digambar di layar (draw call sama dengan/tanpa penghalang)', pass: withC === withoutC, detail: `${withC} vs ${withoutC} draw call` });

    t.set(saved);
    kos.player.respawn();
    sys.settle();
    return out;
}

// Step 3 (L4): isi cahaya jendela, kembaran Standard, lampu malam otomatis + saklar, kaca menyala, kriteria terang.
// Kecerahan TAMPIL (setelah exposure + ACES + sRGB) dibaca dari kanvas tepat setelah render dengan kamera sementara.
function screenLuma(kos, from, yaw, pitch = 0) {
    const r = kos.renderer, el = r.domElement;
    const cam = new THREE.PerspectiveCamera(75, el.width / el.height, 0.05, 120);
    cam.position.copy(from); cam.rotation.set(pitch, yaw, 0, 'YXZ'); cam.updateMatrixWorld();
    r.setRenderTarget(null);
    r.render(kos.scene, cam);
    const c2 = document.createElement('canvas'); c2.width = 64; c2.height = 36;
    const g = c2.getContext('2d', { willReadFrequently: true });
    g.drawImage(el, 0, 0, 64, 36);
    const d = g.getImageData(0, 0, 64, 36).data;
    let R = 0, G = 0, B = 0;
    for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
    const n = d.length / 4;
    return { luma: (0.2126 * R + 0.7152 * G + 0.0722 * B) / n, rb: R / Math.max(1, B) };
}
async function testInterior(kos) {
    const out = [];
    const L = CONFIG.LIGHTING, I = L.INTERIOR;
    const sys = kos.lightingSys, it = sys.interior, t = kos.time, r = kos.renderer, scene = kos.scene, w = kos.world;
    const props = await import('../world/props.js');
    const { kelvinColor } = await import('../lighting/kelvin.js');
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    if (kos.menus.mode !== 'play') kos.menus.startTour();
    t.set({ date: { y: 2026, m: 12, d: 12 }, minutes: 720, speed: 0 });
    const zoneOf = (n) => kos.zones.rooms.find((x) => x.rg.def.number === n).box;
    const center = (n) => { const z = zoneOf(n); return { x: (z.min.x + z.max.x) / 2, y: z.min.y + 0.35, z: (z.min.z + z.max.z) / 2 + 1.0 }; };
    const poseIn = async (pose, minutes) => { if (minutes !== undefined) t.set({ minutes }); kos.setPose(pose); await nextFrames(4); sys.settle(); await nextFrames(3); };
    const corrPose = { x: 2.7, y: 4.1, z: -6, yaw: 0, pitch: 0 };
    const prog0 = r.info.programs.length, lights0 = JSON.stringify(countLights(scene));

    // 1. isi cahaya jendela: 2 RectAreaLight tetap, kamar aktif saja, di muka dalam kusen menghadap ke dalam
    await poseIn({ ...center('05'), yaw: 0, pitch: 0 }, 720);
    const ch = it.choices.get('05') || [];
    const fillOk = it.fills.length === I.FILL_COUNT && it.fills.every((l, i) => {
        const c = ch[i]; if (!c || !l.parent || !(l.intensity > 0) || l.userData.opening !== c.op.id) return false;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(l.quaternion);
        const gs = (c.op.glass.length ? c.op.glassBox : c.op.frameBox).getSize(new THREE.Vector3());
        const wantW = Math.abs(c.op.normal.x) > 0.5 ? gs.z : gs.x;
        return dir.dot(c.op.normal) < -0.999 && Math.abs(l.width - wantW) < 0.01 && Math.abs(l.height - gs.y) < 0.01
            && c.op.frameBox.clone().expandByScalar(I.FILL_INSET + 0.01).containsPoint(l.position);
    });
    const noonI = it.fills.map((l) => l.intensity.toFixed(2)).join(' / ');
    await poseIn(corrPose, 720);
    const corrZero = it.fills.every((l) => l.intensity === 0) && it.activeRoom === null;
    await poseIn({ ...center('05'), yaw: 0, pitch: 0 }, 1200);
    const nightZero = it.fills.every((l) => l.intensity === 0);
    const views = [...it.skyViews].map(([id, v]) => `${id.replace('jendela-', '')} ${v.toFixed(2)}`);
    const f1 = ['01', '02', '03', '04'].map((n) => it.skyViews.get(`${n}-jendela-koridor`)), f2 = ['05', '06', '07', '08'].map((n) => it.skyViews.get(`${n}-jendela-koridor`));
    out.push({ name: 'Isi cahaya jendela: 2 RectAreaLight tetap, hanya kamar aktif (muka dalam kusen, menghadap ke dalam, seukuran kaca); koridor & malam = 0',
        pass: fillOk && corrZero && nightZero && Math.max(...f1) < 0.05 && Math.min(...f2) > 0.3,
        detail: `kamar 05 12:00: ${ch.map((c) => c.op.kind).join(' + ')} I ${noonI}; koridor ${corrZero ? '0' : 'BUKAN 0'}; 20:00 ${nightZero ? '0' : 'BUKAN 0'}; pandang langit jendela koridor lt1 maks ${Math.max(...f1).toFixed(2)}, lt2 min ${Math.min(...f2).toFixed(2)} (${views.length} jendela)` });

    // 2. kembaran Standard: permukaan Lambert kamar aktif ditukar, kamar lain tetap; keluar → Lambert lagi
    const lamberts = (n) => w.roomGroups.find((g) => g.def.number === n).group.children.filter((o) => o.userData.merged && o.material.isMeshLambertMaterial).length;
    const stds = (n) => w.roomGroups.find((g) => g.def.number === n).group.children.filter((o) => o.userData.merged && /_std$/.test(o.material.name || '')).length;
    await poseIn(corrPose, 720);
    const before = { l05: lamberts('05'), l02: lamberts('02') };
    await poseIn({ ...center('02'), yaw: 0, pitch: 0 }, 720);
    const inside = { s02: stds('02'), l02: lamberts('02'), l05: lamberts('05') };
    await poseIn(corrPose, 720);
    const after = { s02: stds('02'), l02: lamberts('02') };
    out.push({ name: 'Kembaran Standard untuk dinding/plafon kamar aktif (RectAreaLight hanya mengenai Standard); keluar kamar → Lambert lagi',
        pass: inside.s02 > 0 && inside.l02 === 0 && inside.l05 === before.l05 && after.s02 === 0 && after.l02 === before.l02 && before.l02 > 0,
        detail: `kamar 02: Lambert ${before.l02} → di dalam Standard ${inside.s02}/Lambert ${inside.l02} → keluar Lambert ${after.l02}; kamar 05 tetap Lambert ${inside.l05}` });

    // 3. lampu malam otomatis < −2°, warna 2700–3000 K (dengan adaptasi putih), bohlam ikut
    await poseIn(corrPose, 720);
    await nextFrames(3);
    const day = { on: w.lights.filter((x) => x.on).length, pool: w.lightPool.lights.filter((p) => p.intensity > 0).length, bulbs: w.lights.filter((x) => x.bulbMat.emissiveIntensity > 0).length };
    // cari menit malam saat matahari melewati −2°
    let mCross = null;
    for (let m = 1020; m <= 1170; m++) { t.set({ minutes: m }); sys.sky.update(0); if (sys.sky.state.sunAlt < I.LAMPS_AUTO_BELOW) { mCross = m; break; } }
    t.set({ minutes: mCross - 1 }); sys.update(0); const offBefore = w.lights.every((x) => !x.on);
    t.set({ minutes: mCross }); sys.update(0); const onAfter = w.lights.every((x) => x.on); const altCross = sys.sky.state.sunAlt;
    await poseIn(corrPose, 1200);
    await nextFrames(3);
    const night = { on: w.lights.filter((x) => x.on).length, pool: w.lightPool.lights.filter((p) => p.intensity > 0).length, bulbs: w.lights.filter((x) => x.bulbMat.emissiveIntensity > 0).length };
    const kOk = Object.values(L.POINT).every((P) => P.kelvin >= 2700 && P.kelvin <= 3000);
    const want = kelvinColor(L.POINT.corr.kelvin, new THREE.Color(), { desaturate: L.LAMP_WHITE_BALANCE });
    const lit = w.lightPool.lights.find((p) => p.intensity === L.POINT.corr.intensity);
    const colOk = !!lit && Math.abs(lit.color.r - want.r) + Math.abs(lit.color.g - want.g) + Math.abs(lit.color.b - want.b) < 1e-6 && lit.color.r > lit.color.b * 1.5;
    out.push({ name: 'Lampu malam otomatis: menyala saat matahari < −2° (kamar, KM, koridor; bohlam emissive), mati siang; warna 2700–3000 K',
        pass: day.on === 0 && day.pool === 0 && day.bulbs === 0 && offBefore && onAfter && night.on === w.lights.length && night.pool === w.lightPool.lights.length && night.bulbs === w.lights.length && kOk && colOk,
        detail: `12:00: ${day.on} lampu/${day.pool} pool/${day.bulbs} bohlam; ambang menit ${mCross} (alt ${altCross.toFixed(2)}°) mati→nyala ${offBefore && onAfter}; 20:00: ${night.on}/${w.lights.length} lampu, pool ${night.pool}, bohlam ${night.bulbs}; Kelvin ${Object.entries(L.POINT).map(([k, P]) => k + ' ' + P.kelvin).join(', ')}, b/r ${(lit ? lit.color.b / lit.color.r : 0).toFixed(2)}` });

    // 4. saklar menimpa sampai pergantian siang ↔ malam
    const sw = w.switches.find((x) => x.roomNumber === '05');
    const seq = [];
    const step = async (minutes, act) => { t.set({ minutes }); if (act) props.toggleSwitch(sw); sys.update(0); seq.push(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}${act ? '*' : ''}=${sw.on ? 'ON' : 'off'}`); return sw.on; };
    const sOk = [
        await step(1200, true) === false,    // malam: saklar → mati
        await step(1260) === false,          // 1 jam kemudian tetap mati
        await step(480) === false,           // pagi: kembali otomatis (mati)
        await step(1200) === true,           // malam berikutnya: otomatis nyala
        await step(720) === false,           // siang: otomatis mati
        await step(720, true) === true,      // siang: dinyalakan manual
        await step(780) === true,            // tetap nyala
        await step(1200) === true,           // malam: otomatis (nyala)
        await step(480) === false,           // pagi: mati
    ].every(Boolean);
    out.push({ name: 'Saklar kamar menimpa lampu otomatis sampai pergantian siang ↔ malam berikutnya', pass: sOk, detail: seq.join(' · ') });

    // 5. kaca menyala dari luar bila lampu kamar hidup (malam); dari dalam kamar itu tipis; siang 0
    await poseIn(corrPose, 1200);
    const g05on = it.state.glow['05'];
    props.toggleSwitch(sw); sys.update(0); const g05off = it.state.glow['05'];
    props.toggleSwitch(sw); sys.update(0);
    await poseIn({ ...center('05'), yaw: 0, pitch: 0 }, 1200);
    const g05in = it.state.glow['05'], g06out = it.state.glow['06'];
    await poseIn(corrPose, 720);
    const gDay = Math.max(...Object.values(it.state.glow));
    const glassMats = [...(w.roomGlass || new Map()).values()];
    const perRoom = glassMats.length === 8 && glassMats.every((m) => m.emissive.r > m.emissive.b);
    out.push({ name: 'Kaca kamar yang lampunya hidup menyala hangat saat malam (dari luar penuh, dari dalam tipis); saklar mati / siang → 0',
        pass: perRoom && g05on === I.GLOW && g05off === 0 && Math.abs(g05in - I.GLOW * I.GLOW_INSIDE) < 1e-9 && g06out === I.GLOW && gDay === 0,
        detail: `20:00 dari koridor ${g05on}, saklar mati ${g05off}, dari dalam kamar 05 ${g05in.toFixed(2)} (kamar 06 ${g06out}); 12:00 maks ${gDay}; ${glassMats.length} material kaca per kamar` });

    // 6. kriteria L4: siang cukup terang tanpa sinar langsung; malam gelap di luar, hangat di dalam (kecerahan tampil)
    const meter = async (n, minutes) => {
        const z = zoneOf(n); const c = new THREE.Vector3((z.min.x + z.max.x) / 2, z.min.y + 0.3 + 1.2, (z.min.z + z.max.z) / 2);
        await poseIn({ x: c.x, y: z.min.y + 0.05, z: c.z + 0.6, yaw: 0, pitch: 0 }, minutes);
        let luma = 0, rb = 0;
        for (let k = 0; k < 4; k++) { const v = screenLuma(kos, c, k * Math.PI / 2); luma += v.luma / 4; rb += v.rb / 4; }
        return { luma, rb };
    };
    const noon02 = await meter('02', 720), noon06 = await meter('06', 720), night06 = await meter('06', 1200);
    await poseIn({ x: 9, y: 0, z: 8, yaw: 0.6, pitch: 0.15 }, 1200);
    const outside = screenLuma(kos, new THREE.Vector3(9, 1.6, 8), 0.6, 0.15);
    out.push({ name: 'Kriteria L4: 12:00 kamar cukup terang tanpa lampu (luma tampil ≥ 110); 20:00 di dalam hangat (R/B ≥ 1,3) dan lebih terang dari luar yang gelap',
        pass: noon02.luma >= 110 && noon06.luma >= 110 && night06.rb >= 1.3 && night06.luma > outside.luma * 1.5 && outside.luma < 60,
        detail: `12:00 kamar 02 ${noon02.luma.toFixed(0)}, kamar 06 ${noon06.luma.toFixed(0)}; 20:00 kamar 06 ${night06.luma.toFixed(0)} R/B ${night06.rb.toFixed(2)}, luar ${outside.luma.toFixed(0)}` });

    // 7. jumlah lampu & program tetap (masuk/keluar kamar, saklar, siang/malam), Rendah mematikan isi cahaya jendela
    const progNow = r.info.programs.length, lightsNow = JSON.stringify(countLights(scene));
    const q = kos.quality, qName = q.name;
    q.apply('rendah', { persist: false }); await nextFrames(3);
    const low = { enabled: it.fillEnabled, vis: it.fills.every((l) => !l.visible) };
    await poseIn({ ...center('02'), yaw: 0, pitch: 0 }, 720);
    const lowStd = stds('02');
    q.apply(qName, { persist: false }); await nextFrames(3);
    const back = { enabled: it.fillEnabled, vis: it.fills.every((l) => l.visible) };
    out.push({ name: 'Tidak ada lampu ditambah/dihapus saat runtime (RectAreaLight ×2 + pool PointLight); program shader tetap; Rendah: isi cahaya jendela mati',
        pass: progNow === prog0 && lightsNow === lights0 && !low.enabled && low.vis && lowStd === 0 && back.enabled && back.vis,
        detail: `lampu ${lights0}, program ${prog0} → ${progNow}; Rendah: isi ${low.enabled ? 'aktif' : 'mati'}, kembaran ${lowStd}; kembali ${qName}: ${back.enabled ? 'aktif' : 'mati'}` });

    t.set(saved);
    kos.player.respawn();
    sys.settle();
    return out;
}

// Step 3 (L5): berkas cahaya geometri — hanya kamar aktif & jendela tersinari, prisma searah sinar, material aditif,
// opacity pagi/sore > siang, bangun ulang hanya > 0,5° / ganti kamar, toggle & Rendah, debu di dalam prisma
async function testShafts(kos) {
    const out = [];
    const S = CONFIG.LIGHTING.SHAFTS;
    const sys = kos.lightingSys, sh = sys.shafts, t = kos.time, r = kos.renderer, scene = kos.scene;
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    if (kos.menus.mode !== 'play') kos.menus.startTour();
    t.set({ date: { y: 2026, m: 12, d: 12 }, minutes: 420, speed: 0 });
    const zoneOf = (n) => kos.zones.rooms.find((x) => x.rg.def.number === n).box;
    const center = (n) => { const z = zoneOf(n); return { x: (z.min.x + z.max.x) / 2, y: z.min.y + 0.35, z: (z.min.z + z.max.z) / 2 + 1.0, yaw: 0, pitch: 0 }; };
    const poseIn = async (pose, minutes) => { if (minutes !== undefined) t.set({ minutes }); kos.setPose(pose); await nextFrames(4); sys.settle(); await nextFrames(3); };
    const ids = () => sh.state.shafts.map((x) => x.id).join(',') || '—';
    const prog0 = r.info.programs.length, lights0 = JSON.stringify(countLights(scene));

    // 1. berkas hanya untuk jendela kamar aktif yang tersinari langsung
    const cases = [];
    await poseIn(center('05'), 420); cases.push(['k05 07:00', ids(), sh.mesh.visible, ids().includes('05-jendela-koridor')]);
    await poseIn(center('06'), 990); cases.push(['k06 16:30', ids(), sh.mesh.visible, ids().includes('06-jendela-barat') && !ids().includes('koridor')]);
    await poseIn(center('01'), 570); cases.push(['k01 09:30', ids(), sh.mesh.visible, ids().includes('01-jendela-selatan')]);
    await poseIn(center('02'), 420); cases.push(['k02 07:00 (koridor lt1 tertutup)', ids(), sh.mesh.visible, sh.state.shafts.length === 0 && !sh.mesh.visible]);
    await poseIn(center('05'), 1200); cases.push(['k05 20:00', ids(), sh.mesh.visible, sh.state.shafts.length === 0 && !sh.mesh.visible]);
    await poseIn({ x: 2.7, y: 4.1, z: -6, yaw: 0, pitch: 0 }, 420); cases.push(['koridor lt2 07:00', ids(), sh.mesh.visible, sh.state.shafts.length === 0 && !sh.mesh.visible]);
    out.push({ name: 'Berkas cahaya hanya dari jendela kamar aktif yang kena sinar langsung (pagi koridor lt2, sore barat, malam/koridor tidak ada)',
        pass: cases.every((c) => c[3]) && cases.slice(0, 3).every((c) => c[2]), detail: cases.map((c) => `${c[0]}: ${c[1]}`).join(' · ') });

    // 2. prisma: sudut kaca di muka dalam kusen, ujung searah sinar matahari, petak di dalam kamar
    await poseIn(center('06'), 990);
    const light = t.sun.direction.clone().normalize().negate();
    const box = zoneOf('06').clone().expandByScalar(0.25);
    const geoOk = [];
    const built = sh.debugBuilt ? sh.debugBuilt() : [];
    for (const b of built) {
        const op = kos.world.openings.find((o) => o.id === b.id);
        const nearWin = b.W.every((w) => op.frameBox.clone().expandByScalar(0.06).containsPoint(w));
        const along = b.W.every((w, i) => { const d = b.P[i].clone().sub(w); return d.length() > 0.3 && d.normalize().dot(light) > 0.9999; });
        const inside = b.P.every((pp) => box.containsPoint(pp));
        geoOk.push([b.id, nearWin, along, inside]);
    }
    const m = sh.material;
    const matOk = m.isMeshBasicMaterial && m.blending === THREE.AdditiveBlending && m.depthWrite === false && m.side === THREE.DoubleSide && m.transparent && m.map && m.map.isCanvasTexture
        && !sh.mesh.castShadow && sh.mesh.raycast.length === 0;
    out.push({ name: 'Prisma dari sudut kaca searah sinar matahari sampai lantai/dinding kamar; MeshBasic aditif, depthWrite false, DoubleSide, tekstur gradien',
        pass: built.length > 0 && geoOk.every((g) => g[1] && g[2] && g[3]) && matOk,
        detail: geoOk.map((g) => `${g[0]} kusen ${g[1]} searah ${g[2]} dalam kamar ${g[3]}`).join('; ') + `, panjang ${sh.state.shafts.map((x) => x.len).join('/')} m, material ${matOk ? 'ok' : 'SALAH'}` });

    // 3. opacity = f(ketinggian): pagi (kamar 05, 07:00) & sore (kamar 06, 16:30) lebih tebal dari siang (kamar 01, 12:00)
    await poseIn(center('05'), 420); const opMorning = sh.state.opacity, altM = sys.sky.state.sunAlt;
    await poseIn(center('06'), 990); const opEve = sh.state.opacity, altE = sys.sky.state.sunAlt;
    await poseIn(center('01'), 720); const opNoon = sh.state.opacity, altN = sys.sky.state.sunAlt;
    out.push({ name: 'Opacity berkas = f(ketinggian matahari): pagi & sore lebih tebal dari siang',
        pass: opMorning > opNoon * 2 && opEve > opNoon * 2 && opNoon > 0,
        detail: `07:00 alt ${altM.toFixed(1)}° → ${opMorning.toFixed(3)}; 16:30 alt ${altE.toFixed(1)}° → ${opEve.toFixed(3)}; 12:00 alt ${altN.toFixed(1)}° → ${opNoon.toFixed(3)}` });

    // 4. bangun ulang hanya bila matahari bergeser > 0,5° atau kamar berganti
    await poseIn(center('06'), 990);
    const r0 = sh.state.rebuilds; await nextFrames(30); const still = sh.state.rebuilds - r0;
    t.set({ minutes: 990.5 }); await nextFrames(3); const small = sh.state.rebuilds - r0 - still;
    t.set({ minutes: 993 }); await nextFrames(3); const big = sh.state.rebuilds - r0 - still - small;
    kos.setPose(center('05')); await nextFrames(5); const roomCh = sh.state.rebuilds - r0 - still - small - big;
    out.push({ name: 'Geometri dibangun ulang hanya bila matahari bergeser > 0,5° atau kamar aktif berganti',
        pass: still === 0 && small === 0 && big === 1 && roomCh === 1, detail: `diam 30 frame ${still}, +0,5 menit ${small}, +3 menit (0,75°) ${big}, pindah kamar ${roomCh}; bangun ${sh.state.lastBuildMs.toFixed(2)} ms` });

    // 5. debu: 150 titik di dalam prisma
    await poseIn(center('06'), 990); await nextFrames(10);
    const dp = sh.dust.geometry.attributes.position.array;
    const hull = built.length ? built : (sh.debugBuilt ? sh.debugBuilt() : []);
    const boxes = (sh.debugBuilt ? sh.debugBuilt() : []).map((b) => new THREE.Box3().setFromPoints([...b.W, ...b.P]).expandByScalar(0.02));
    let inPrism = 0;
    for (let i = 0; i < dp.length; i += 3) { const v = new THREE.Vector3(dp[i], dp[i + 1], dp[i + 2]); if (boxes.some((b) => b.containsPoint(v))) inPrism++; }
    out.push({ name: 'Partikel debu (±150) melayang di dalam prisma berkas', pass: sh.dust.visible && dp.length / 3 === S.DUST && inPrism === S.DUST && hull.length > 0,
        detail: `${inPrism}/${dp.length / 3} titik di dalam prisma, opacity ${sh.dust.material.opacity.toFixed(2)}` });

    // 6. toggle Pengaturan & preset Rendah; jumlah lampu/program tetap
    sh.setEnabled(false); await nextFrames(3); const offVis = sh.mesh.visible || sh.dust.visible;
    sh.setEnabled(true); await nextFrames(3); const onVis = sh.mesh.visible;
    const progNow = r.info.programs.length, lightsNow = JSON.stringify(countLights(scene));   // sebelum ganti preset (yang memang mengompilasi ulang)
    const q = kos.quality, qName = q.name;
    q.apply('rendah', { persist: false }); await nextFrames(4); const lowVis = sh.mesh.visible, lowEn = sh.enabled;
    q.apply(qName, { persist: false }); await nextFrames(4); const backVis = sh.mesh.visible;
    out.push({ name: 'Toggle berkas cahaya (Pengaturan) & preset Rendah mematikannya; tanpa lampu/program baru',
        pass: !offVis && onVis && !lowVis && !lowEn && backVis && lightsNow === lights0 && progNow === prog0,
        detail: `mati ${!offVis}, nyala lagi ${onVis}, Rendah ${lowEn ? 'aktif' : 'mati'}, kembali ${qName} ${backVis}; program ${prog0} → ${progNow}` });

    t.set(saved);
    kos.player.respawn();
    sys.settle();
    return out;
}

// Step 3 (L6): profil cahaya kamar — jam sinar langsung (raycast tiap 6 menit) + pengukur terang (indeks relatif) +
// teks rekomendasi. Kriteria lolos: arah jendela berbeda → profil berbeda; 21 Juni ≠ 21 Desember.
async function testProfile(kos) {
    const out = [];
    const L = CONFIG.LIGHTING, A = L.SUN_ANALYSIS, MT = L.METER;
    const sys = kos.lightingSys, an = sys.analysis, meter = sys.meter, t = kos.time, r = kos.renderer, scene = kos.scene;
    const JUN = { y: 2026, m: 6, d: 21 }, DES = { y: 2026, m: 12, d: 21 };
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    if (kos.menus.mode !== 'play') kos.menus.startTour();
    t.set({ speed: 0 });

    // 1. waktu hitung & cache per tanggal
    an.clear();
    const c1 = an.analyze(DES);
    const again = an.analyze(DES);
    const nRooms = c1.rooms.size, nSamples = c1.samples;
    out.push({ name: 'Jam sinar langsung: 8 kamar dihitung < 300 ms (3×3 titik per kaca, 05:30–18:30 tiap 6 menit), di-cache per tanggal',
        pass: nRooms === 8 && nSamples === Math.round((A.TO - A.FROM) / A.STEP) + 1 && c1.ms < 300 && again === c1 && an.cacheKeys().length === 1,
        detail: `${nRooms} kamar, ${nSamples} sampel waktu, ${c1.rays} sinar, ${c1.ms.toFixed(1)} ms; panggilan kedua dari cache ${again === c1}` });

    // 2. aturan lewati: matahari ≤ 0° atau di belakang jendela → tidak ada sinar
    const viol = [];
    for (const [n, res] of c1.rooms) {
        res.samples.forEach((sm) => { if (sm.alt <= 0 && sm.frac > 0) viol.push(`${n} ${sm.min} alt ${sm.alt}`); });
        for (const w of res.windows) {
            const op = an.byRoom.get(n).find((o) => o.id === w.id);
            for (const iv of w.intervals) for (let m = iv.from; m <= iv.to; m += A.STEP) {
                const sm = res.samples.find((x) => x.min === m);
                if (sm.alt <= 0 || op.normal.dot(getSunDirOf(t, DES, m)) <= 0) viol.push(`${w.id} ${m}`);
            }
        }
    }
    const west = c1.rooms.get('02').windows.find((w) => w.kind === 'jendela-barat');
    const east = c1.rooms.get('06').windows.find((w) => w.kind === 'jendela-koridor');
    const corr1 = ['01', '02', '03', '04'].map((n) => c1.rooms.get(n).windows.find((w) => w.kind === 'jendela-koridor'));
    out.push({ name: 'Sampel dilewati bila matahari ≤ 0° atau sinar dari belakang jendela; jendela barat hanya siang–sore, timur hanya pagi; koridor lt 1 tertutup',
        pass: viol.length === 0 && west.intervals.every((iv) => iv.from >= 690) && east.intervals.every((iv) => iv.to <= 720) && corr1.every((w) => w.hours === 0),
        detail: `pelanggaran ${viol.length}${viol.length ? ' (' + viol.slice(0, 3).join(', ') + ')' : ''}; barat 02: ${west.text}; koridor 06 (timur): ${east.text}; koridor lt1 jam: ${corr1.map((w) => w.hours).join('/')}` });

    // 3. kriteria: arah jendela berbeda → profil berbeda
    const prof = (n, c) => { const x = c.rooms.get(n); return `${x.label} | ${x.text}`; };
    const p01 = prof('01', c1), p02 = prof('02', c1), p06 = prof('06', c1);
    out.push({ name: 'Kriteria L6: kamar dengan jendela menghadap arah berbeda menghasilkan profil berbeda (21 Des)',
        pass: new Set([p01, p02, p06]).size === 3 && c1.rooms.get('02').main === 'sore' && c1.rooms.get('06').main === 'pagi',
        detail: `01 (selatan+barat): ${p01} · 02 (barat): ${p02} · 06 (timur+barat): ${p06}` });

    // 4. kriteria: 21 Juni ≠ 21 Desember (matahari di utara vs selatan)
    const cJ = an.analyze(JUN);
    const s01J = cJ.rooms.get('01').windows.find((w) => w.kind === 'jendela-selatan'), s01D = c1.rooms.get('01').windows.find((w) => w.kind === 'jendela-selatan');
    const w02J = cJ.rooms.get('02').text, w02D = c1.rooms.get('02').text;
    out.push({ name: 'Kriteria L6: ganti tanggal (21 Jun vs 21 Des) mengubah hasil — jendela selatan kamar 01 hanya kena sinar Desember',
        pass: s01J.hours === 0 && s01D.hours > 4 && w02J !== w02D && prof('01', cJ) !== p01 && an.cacheKeys().length === 2,
        detail: `selatan 01: Jun ${s01J.hours} j, Des ${s01D.hours} j (${s01D.text}); kamar 02: Jun ${w02J} vs Des ${w02D}; kamar 01: Jun "${prof('01', cJ)}" vs Des "${p01}"` });

    // 5. konsisten dengan berkas cahaya L5 (uji sinar yang sama)
    t.set({ date: DES, minutes: 990 });
    const zoneOf = (n) => kos.zones.rooms.find((x) => x.rg.def.number === n).box;
    const center = (n) => { const z = zoneOf(n); return { x: (z.min.x + z.max.x) / 2, y: z.min.y + 0.35, z: (z.min.z + z.max.z) / 2 + 1.0, yaw: 0, pitch: 0 }; };
    kos.setPose(center('06')); await nextFrames(4); sys.settle(); await nextFrames(3);
    const shaftIds = sys.shafts.state.shafts.map((x) => x.id);
    const w06 = c1.rooms.get('06').windows;
    const litAt = (w, m) => w.intervals.some((iv) => m >= iv.from && m <= iv.to);
    const agree = w06.every((w) => litAt(w, 990) === shaftIds.includes(w.id) || (!litAt(w, 990) && !shaftIds.includes(w.id)));
    out.push({ name: 'Berkas cahaya L5 memakai uji sinar yang sama: jendela berkas = jendela tersinari menurut analisis',
        pass: agree && shaftIds.length > 0, detail: `kamar 06 16:30: berkas ${shaftIds.join(',') || '—'}; analisis ${w06.filter((w) => litAt(w, 990)).map((w) => w.id).join(',') || '—'}` });

    // 6. pengukur terang: 4 jam, indeks 0–100, label dari ambang config, lampu otomatis; tanpa program/lampu baru
    const prog0 = r.info.programs.length, lights0 = JSON.stringify(countLights(scene));
    meter.clear();
    const m02 = await meter.measure('02', { date: DES, sync: true });
    const m06 = await meter.measure('06', { date: DES, sync: true });
    const okVals = (m) => m.values.length === 4 && m.values.every((v, i) => v.min === MT.TIMES[i] && v.index >= 0 && v.index <= 100 && v.label === meter.labelOf(v.index));
    const lampsOk = (m) => m.values.every((v) => (v.min === 1200 ? v.lampsOn === kos.world.lights.length : v.lampsOn === 0));
    const fmt = (m) => m.values.map((v) => `${v.clock} ${v.index} ${v.label}`).join(' · ');
    out.push({ name: 'Pengukur terang: render 4 arah 64×64 dari tengah kamar (1,2 m) di 07:00/12:00/16:30/20:00, lampu otomatis → indeks 0–100 + label',
        pass: okVals(m02) && okVals(m06) && lampsOk(m02) && lampsOk(m06) && r.info.programs.length === prog0 && JSON.stringify(countLights(scene)) === lights0
            && meter.renderTarget.width === MT.SIZE && m02.ms < 400,
        detail: `02: ${fmt(m02)} (${m02.ms} ms); 06: ${fmt(m06)}; program ${prog0} → ${r.info.programs.length}` });

    // 7. pengukuran tidak mengubah apa pun yang dilihat pemain
    kos.player.respawn(); t.set({ date: DES, minutes: 1230 }); await nextFrames(4); sys.settle(); await nextFrames(3);
    const sw = kos.world.switches.find((x) => x.roomNumber === '03') || kos.world.switches[0];
    const wasOn = sw.on;
    toggleSwitchEntry(sw); await nextFrames(2);                 // pemain mematikan/menyalakan lampu kamar 03 (override)
    const before = { min: t.minutes, date: JSON.stringify(t.date), exp: sys.sky.state.exposure, region: sys.shadows.regionKey, sw: [sw.on, sw.override], zone: kos.zones.here.kind, lamps: sys.interior.state.lampsOn, pool: kos.lighting.pool.assigned.join(',') };
    const eye = kos.camera.position.clone(), yaw0 = 0.3;
    const l0 = screenLuma(kos, eye, yaw0);
    meter.clear();
    await meter.measure('03', { date: DES, sync: true });
    await nextFrames(2);
    const after = { min: t.minutes, date: JSON.stringify(t.date), exp: sys.sky.state.exposure, region: sys.shadows.regionKey, sw: [sw.on, sw.override], zone: kos.zones.here.kind, lamps: sys.interior.state.lampsOn, pool: kos.lighting.pool.assigned.join(',') };
    const l1 = screenLuma(kos, eye, yaw0);
    const same = before.min === after.min && before.date === after.date && Math.abs(before.exp - after.exp) < 1e-6 && before.region === after.region
        && before.sw[0] === after.sw[0] && before.sw[1] === after.sw[1] && before.zone === after.zone && before.lamps === after.lamps && before.pool === after.pool;
    toggleSwitchEntry(sw); if (sw.on !== wasOn) toggleSwitchEntry(sw); sw.override = null;
    out.push({ name: 'Pengukuran tidak mengubah tampilan pemain: jam, exposure, saklar (override), lampu, zona & bayangan, pool lampu, piksel layar',
        pass: same && Math.abs(l0.luma - l1.luma) < 0.5 && !sys.measuring && !sys.interior.measuring,
        detail: `jam ${before.min}→${after.min}, exposure ${before.exp.toFixed(3)}→${after.exp.toFixed(3)}, saklar 03 ${before.sw}→${after.sw}, lampu ${before.lamps}→${after.lamps}, bayangan ${before.region}→${after.region}, luma layar ${l0.luma.toFixed(2)}→${l1.luma.toFixed(2)}` });

    // 8. dari denah: hasil sama (tanpa bidang potong & penguat hemisphere denah), status denah kembali
    kos.menus.openDenah(); await nextFrames(4);
    const modeD = kos.menus.mode;
    const clip0 = r.clippingPlanes.length, boost0 = kos.lighting.hemi.userData.boost;
    meter.clear();
    const m02d = await meter.measure('02', { date: DES, sync: true });
    const clip1 = r.clippingPlanes.length, boost1 = kos.lighting.hemi.userData.boost;
    kos.menus.exitDenah(); if (kos.menus.mode !== 'play') kos.menus.resume(); await nextFrames(3);
    const diff = Math.max(...m02d.values.map((v, i) => Math.abs(v.index - m02.values[i].index)));
    out.push({ name: 'Diukur dari Denah 3D: hasil sama dengan dari dalam game; bidang potong & penguat denah dikembalikan',
        pass: modeD === 'denah' && diff <= 1 && clip0 === clip1 && clip0 > 0 && boost0 === boost1,
        detail: `mode ${modeD}; selisih indeks maks ${diff}; bidang potong ${clip0}→${clip1}; penguat hemisphere ${boost0}→${boost1}` });

    // 9. on-demand: cache per tanggal + preset; async tersebar 1 jam ukur per frame
    const steps0 = meter.state.steps;
    const cached = await meter.measure('02', { date: DES });
    const stepsCached = meter.state.steps - steps0;
    const cachedSame = cached === meter.get('02', DES);
    meter.clear();
    let frames = 0, counting = true;
    const tick = () => { if (!counting) return; frames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const asyncRes = await meter.measure('05', { date: DES });
    counting = false;
    out.push({ name: 'Pengukur on-demand: hasil di-cache per kamar/tanggal/preset; tanpa sync tersebar 1 jam ukur per frame',
        pass: stepsCached === 0 && cachedSame && asyncRes.values.length === 4 && frames >= 4 && meter.get('05', DES) === asyncRes && meter.cacheKeys().every((k) => k.includes(kos.quality.name)),
        detail: `cache: ${stepsCached} langkah baru; async: ${frames} frame, ${asyncRes.ms} ms kerja / ${asyncRes.wallMs} ms total; kunci ${meter.cacheKeys().join(', ')}` });

    // 10. teks rekomendasi (js/data/lightCopy.js)
    await meter.measure('02', { date: DES, sync: true });
    const pr02 = sys.profile('02', DES), pr06 = sys.profile('06', DES);
    const { buildLightCopy, LIGHT_COPY } = await import('../data/lightCopy.js');
    const fake = { main: null, keys: [], label: 'Tidak kena sinar langsung', intervals: [], windows: [] };
    const fakeMeter = { values: [{ min: 720, clock: '12:00', index: 30, label: 'Redup' }] };
    const none = buildLightCopy(fake, fakeMeter, { periods: A.PERIODS, meterLabels: MT.LABELS });
    out.push({ name: 'Teks rekomendasi dari jam sinar + indeks terang (aturan di js/data/lightCopy.js); keterangan "bukan lux"',
        pass: /^Kena matahari sore \d\d:\d\d–\d\d:\d\d → siang hari cenderung lebih hangat/.test(pr02.copy.headline) && /^Kena matahari pagi/.test(pr06.copy.headline)
            && none.headline === 'Tidak kena sinar langsung → sejuk, butuh lampu di siang hari.' && /bukan lux/.test(LIGHT_COPY.disclaimer) && pr02.copy.meterLine.split(' · ').length === 4,
        detail: `02: "${pr02.copy.headline}" ${pr02.copy.lines.join(' ')} [${pr02.copy.meterLine}] · 06: "${pr06.copy.headline}" ${pr06.copy.lines.join(' ')} · tanpa sinar: "${none.headline}"` });

    t.set(saved);
    kos.player.respawn();
    sys.settle();
    return out;
}

function getSunDirOf(t, date, minutes) {
    return getSunPosition(localToDate(date.y, date.m, date.d, minutes, t.tz), { lat: t.lat, lon: t.lon, rotationDeg: t.rotationDeg, adapter: t.adapter }).direction;
}
function toggleSwitchEntry(sw) { toggleSwitch(sw); }

// Step 3 (L7): UI waktu & integrasi — HUD jam, panel waktu (T), [ / ], kartu profil cahaya di tur, denah (bilah waktu +
// profil di tooltip), Pengaturan pencahayaan, kredit. Semua lewat DOM/tombol keyboard seperti pemain.
async function testTimeUI(kos) {
    const out = [];
    const ui = kos.timeUI, t = kos.time, sys = kos.lightingSys, menus = kos.menus, r = kos.renderer, scene = kos.scene;
    const saved = { minutes: t.minutes, speed: t.speed, paused: t.paused, date: t.date };
    const savedSettings = { ...getSettings() };
    if (menus.mode !== 'play') menus.startTour();
    if (menus.screen) menus.resume();
    t.set({ date: { y: 2026, m: 12, d: 21 }, minutes: 600, speed: 0 });
    await nextFrames(3);
    const prog0 = r.info.programs.length, lights0 = JSON.stringify(countLights(scene));
    const q = (root, sel) => root.querySelector(sel);
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // 1. HUD jam
    const hud = ui.hud;
    const day = { vis: !hud.hidden, time: q(hud, '.th-time').textContent, zone: q(hud, '.th-zone').textContent, date: q(hud, '.th-date').textContent, night: hud.classList.contains('night'), speed: q(hud, '.th-speed').textContent };
    t.set({ minutes: 1260 }); await nextFrames(2);
    const night = { time: q(hud, '.th-time').textContent, night: hud.classList.contains('night'), svg: !!q(hud, '.th-icon svg') };
    t.set({ minutes: 600 }); await nextFrames(2);
    const rect = hud.getBoundingClientRect();
    out.push({ name: 'HUD jam pojok kanan atas: jam WIB, ikon matahari/bulan, tanggal, kecepatan',
        pass: day.vis && day.time === '10:00' && day.zone === 'WIB' && day.date === '21 Desember 2026' && !day.night && night.time === '21:00' && night.night && night.svg
            && rect.right > window.innerWidth - 40 && rect.top < 40 && day.speed === '0×',
        detail: `${day.time} ${day.zone} · ${day.date} · ${day.speed} · malam: ${night.time} ikon bulan ${night.night}; posisi kanan ${Math.round(window.innerWidth - rect.right)} px, atas ${Math.round(rect.top)} px` });

    // 2. panel waktu (T): slider, lompat, kecepatan, jeda, tanggal; T/Esc menutup tanpa membuka menu jeda
    pressKey('KeyT'); await nextFrames(2);
    const opened = ui.panelOpen && !ui.panel.hidden && currentModal() === 'waktu';
    const slider = q(ui.panel, '[data-tp="slider"]');
    slider.value = '845'; slider.dispatchEvent(new Event('input', { bubbles: true })); slider.dispatchEvent(new Event('change', { bubbles: true }));
    const afterSlide = t.minutes;
    const jumps = [];
    for (const b of ui.panel.querySelectorAll('[data-min]')) { click(b); jumps.push(t.minutes); }
    const speeds = [];
    for (const b of ui.panel.querySelectorAll('[data-speed]')) { click(b); speeds.push(t.speed); }
    click(q(ui.panel, '[data-tp="pause"]')); const paused = t.paused;
    click(q(ui.panel, '[data-tp="pause"]')); const resumed = !t.paused;
    click(q(ui.panel, '[data-speed="0"]'));
    const dates = [];
    click(q(ui.panel, '[data-date="6-21"]')); dates.push(`${t.date.d}/${t.date.m}`);
    click(q(ui.panel, '[data-date="12-21"]')); dates.push(`${t.date.d}/${t.date.m}`);
    click(q(ui.panel, '[data-date="today"]')); dates.push(t.isToday ? 'hari ini' : 'salah');
    click(q(ui.panel, '[data-date="12-21"]'));
    pressKey('KeyT'); await nextFrames(2);
    const closedT = !ui.panelOpen && ui.panel.hidden && currentModal() === null;
    pressKey('KeyT'); await nextFrames(2);
    pressKey('Escape'); await nextFrames(2);
    const closedEsc = !ui.panelOpen && menus.screen === null && currentModal() === null;
    out.push({ name: 'Panel waktu (T): slider 00:00–24:00, Pagi/Siang/Sore/Malam, kecepatan 0×/1×/10× + jeda, tanggal Hari ini/21 Juni/21 Desember',
        pass: opened && afterSlide === 845 && jumps.join(',') === '420,720,990,1200' && speeds.join(',') === '0,1,10' && paused && resumed
            && dates.join(',') === '21/6,21/12,hari ini' && closedT && closedEsc && slider.min === '0' && +slider.max >= 1439,
        detail: `buka ${opened}; slider → ${afterSlide}; lompat ${jumps.join('/')}; kecepatan ${speeds.join('/')}; jeda ${paused}/${resumed}; tanggal ${dates.join(', ')}; tutup T ${closedT}, Esc ${closedEsc} (menu jeda ${menus.screen || 'tidak'})` });

    // 3. pintasan [ / ] ±30 menit (tur, panel terbuka, denah); tidak di menu utama
    t.set({ minutes: 600 });
    pressKey('BracketRight'); const s1 = t.minutes;
    pressKey('BracketLeft'); pressKey('BracketLeft'); const s2 = t.minutes;
    pressKey('KeyT'); await nextFrames(1); pressKey('BracketRight'); const s3 = t.minutes; pressKey('KeyT'); await nextFrames(1);
    menus.openDenah(); await nextFrames(2); pressKey('BracketRight'); const s4 = t.minutes; menus.exitDenah(); if (menus.mode !== 'play') menus.resume(); await nextFrames(2);
    menus.openMain(); await nextFrames(1); pressKey('BracketRight'); const s5 = t.minutes; menus.startTour(); await nextFrames(3);
    out.push({ name: 'Pintasan [ / ]: mundur/maju 30 menit di tur, di panel waktu, dan di denah (tidak di menu utama)',
        pass: s1 === 630 && s2 === 570 && s3 === 600 && s4 === 630 && s5 === 630, detail: `10:00 → ] ${t.label(s1)} → [[ ${t.label(s2)} → panel ] ${t.label(s3)} → denah ] ${t.label(s4)} → menu utama ] ${t.label(s5)}` });

    // 4. kartu profil cahaya: sekali per kamar per tur, isi = profil + tombol lompat jam (1–4)
    ui.setAutoCard(true);
    sys.meter.clear();
    const zoneOf = (n) => kos.zones.rooms.find((x) => x.rg.def.number === n).box;
    const center = (n) => { const z = zoneOf(n); return { x: (z.min.x + z.max.x) / 2, y: z.min.y + 0.35, z: (z.min.z + z.max.z) / 2 + 1.0, yaw: 0, pitch: 0 }; };
    t.set({ minutes: 600 });
    kos.setPose(center('03')); await nextFrames(3);
    const shownTitle = ui.card.hidden ? '' : q(ui.card, '.lc-title').textContent;
    for (let i = 0; i < 40 && !sys.meter.get('03'); i++) await nextFrames(1);
    await nextFrames(2);
    const bars = [...ui.card.querySelectorAll('.lp-val')].map((e) => e.textContent);
    const copyTxt = q(ui.card, '.lp-copy') ? q(ui.card, '.lp-copy').textContent : '';
    pressKey('Digit2'); const j2 = t.minutes;
    click(ui.card.querySelectorAll('.lc-jumps [data-min]')[3]); const j4 = t.minutes;
    kos.setPose({ x: 2.7, y: 0, z: -6, yaw: 0, pitch: 0 }); await nextFrames(3);
    const hiddenOut = ui.card.hidden && ui.cardRoom === null;
    kos.setPose(center('03')); await nextFrames(3);
    const again = !ui.card.hidden;
    menus.startTour(); kos.setPose(center('03')); await nextFrames(3);
    const newTour = !ui.card.hidden && ui.cardRoom === '03';
    pressKey('KeyX'); await nextFrames(1);
    const closedX = ui.card.hidden;
    out.push({ name: 'Kartu "Profil Cahaya Kamar 0X" sekali saat masuk kamar di tur: label, jam sinar, 4 bar indeks, rekomendasi, tombol lompat jam',
        pass: shownTitle === 'Profil Cahaya Kamar 03' && bars.length === 4 && bars.every((b) => /^\d+$/.test(b)) && /^Kena matahari|^Tidak kena/.test(copyTxt)
            && j2 === 720 && j4 === 1200 && hiddenOut && !again && newTour && closedX,
        detail: `"${shownTitle}" bar ${bars.join('/')}; "${copyTxt.slice(0, 60)}…"; tombol 2 → ${t.label(j2)}, tombol 20:00 → ${t.label(j4)}; keluar kamar sembunyi ${hiddenOut}; masuk lagi tampil ${again}; tur baru tampil ${newTour}; X tutup ${closedX}` });
    ui.setAutoCard(false);

    // 5. denah: bilah waktu + profil di tooltip hover
    t.set({ minutes: 600 });
    menus.openDenah(); await nextFrames(3);
    const bar = ui.denahBar;
    const dsl = q(bar, '[data-dn="slider"]');
    dsl.value = '1000'; dsl.dispatchEvent(new Event('input', { bubbles: true })); dsl.dispatchEvent(new Event('change', { bubbles: true }));
    const dSlide = t.minutes;
    click(bar.querySelectorAll('[data-min]')[0]); const dJump = t.minutes;
    const sel = q(bar, '[data-dn="date"]'); sel.value = '6-21'; sel.dispatchEvent(new Event('change', { bubbles: true })); const dDate = `${t.date.d}/${t.date.m}`;
    sel.value = '12-21'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    kos.denah.setFloor(1); await nextFrames(2);
    const rc = zoneOf('02').getCenter(new THREE.Vector3()); rc.y = zoneOf('02').min.y + 0.5;
    const pr = rc.clone().project(kos.camera), el = r.domElement.getBoundingClientRect();
    const sx = (pr.x + 1) / 2 * el.width + el.left, sy = (1 - pr.y) / 2 * el.height + el.top;
    const hov = kos.denah.hover(sx, sy);
    for (let i = 0; i < 40 && !sys.meter.get('02'); i++) await nextFrames(1);
    await nextFrames(2);
    const tipBars = [...kos.denah.tip.querySelectorAll('.dt-light .lp-val')].map((e) => e.textContent);
    const tipLabel = q(kos.denah.tip, '.dt-light .lp-label') ? q(kos.denah.tip, '.dt-light .lp-label').textContent : '';
    const tipSun = q(kos.denah.tip, '.dt-light .lp-sun') ? q(kos.denah.tip, '.dt-light .lp-sun').textContent : '';
    menus.exitDenah(); if (menus.mode !== 'play') menus.resume(); await nextFrames(2);
    out.push({ name: 'Denah 3D: bilah waktu (slider, lompat, tanggal) + hover kamar menampilkan label, jam sinar langsung, 4 bar indeks terang',
        pass: !bar.hidden && dSlide === 1000 && dJump === 420 && dDate === '21/6' && hov === '02' && tipLabel === 'Sore' && /Sinar langsung \d\d:\d\d–\d\d:\d\d/.test(tipSun) && tipBars.length === 4 && tipBars.every((b) => /^\d+$/.test(b)),
        detail: `slider → ${t.label(dSlide)}, tombol → ${t.label(dJump)}, tanggal → ${dDate}; hover ${hov}: ${tipLabel} · ${tipSun} · bar ${tipBars.join('/')}` });

    // 6. Pengaturan: berkas cahaya, env map, kualitas bayangan, kecepatan waktu awal; Rendah mengunci
    menus.openPause(); menus.act('settings'); await nextFrames(1);
    const root = menus.root, $s = (k) => q(root, `[data-set="${k}"]`);
    const change = (el, v) => { if (el.type === 'checkbox') el.checked = v; else el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    change($s('shafts'), false); const shOff = !sys.shafts.enabled;
    change($s('shafts'), true); const shOn = sys.shafts.enabled;
    change($s('envMap'), false); await nextFrames(1); const envOff = !sys.sky.envActive && scene.environmentIntensity === 0;
    change($s('envMap'), true); await nextFrames(1); const envOn = sys.sky.envActive;
    change($s('shadowMap'), 2048); menus.resume(); kos.player.respawn(); await nextFrames(3); const map2048 = kos.lighting.sun.shadow.mapSize.x;
    menus.openPause(); menus.act('settings'); change($s('shadowMap'), 0); menus.resume(); await nextFrames(3); const mapBack = kos.lighting.sun.shadow.mapSize.x;
    menus.openPause(); menus.act('settings');
    change($s('timeSpeed'), 10); const sp10 = t.speed, stored = getSettings().timeSpeed;
    change($s('timeSpeed'), 0);
    const progMid = r.info.programs.length;
    const qName = kos.quality.name;
    change($s('quality'), 'rendah'); await nextFrames(2);
    const low = { shDis: $s('shafts').disabled && !$s('shafts').checked, envDis: $s('envMap').disabled && !$s('envMap').checked, note: !q(root, '[data-note="lighting"]').hidden,
        shafts: sys.shafts.enabled, env: sys.sky.envActive, fill: sys.interior.fillEnabled };
    change($s('quality'), qName); await nextFrames(2);
    menus.resume(); await nextFrames(2);
    out.push({ name: 'Pengaturan: berkas cahaya on/off, env map on/off, kualitas bayangan 1024/2048, kecepatan waktu awal; Rendah mematikan berkas, env map, isi jendela',
        pass: shOff && shOn && envOff && envOn && map2048 === 2048 && mapBack === kos.quality.preset.shadowMapSize && sp10 === 10 && stored === 10 && low.shDis && low.envDis && low.note && !low.shafts && !low.env && !low.fill,
        detail: `berkas ${shOff}/${shOn}, env ${envOff}/${envOn}, bayangan 2048 → ${map2048}, ikut preset → ${mapBack}, kecepatan → ${sp10} (tersimpan ${stored}); Rendah: berkas ${low.shafts}, env ${low.env}, isi jendela ${low.fill}, kotak terkunci ${low.shDis && low.envDis}` });

    // 7. kredit & petunjuk kontrol
    const crd = q(root, '.mn-credits').textContent, hints = q(root, '.mn-hints').textContent;
    const must = ['SunCalc', 'BSD-2', 'Preetham', 'Tanner Helland', '66430', 'building-sunlight-simulator', 'sunform', 'RadVR', 'three-bvh-csg', '48043', '62402', 'Discover three.js'];
    const missing = must.filter((m) => !crd.includes(m));
    out.push({ name: 'Kredit: SunCalc (BSD-2), langit Preetham (three Sky), Kelvin Tanner Helland + referensi Step 3; petunjuk kontrol T dan [ / ]',
        pass: missing.length === 0 && /panel waktu/.test(hints) && hints.includes('[ / ]'), detail: missing.length ? `kurang: ${missing.join(', ')}` : `${must.length} butir ada; petunjuk T & [ / ] ada` });

    // 8. UI tidak menambah lampu/program (sebelum ganti preset)
    out.push({ name: 'UI waktu tidak menambah lampu maupun program shader', pass: JSON.stringify(countLights(scene)) === lights0 && progMid === prog0,
        detail: `lampu ${JSON.stringify(countLights(scene))}; program ${prog0} → ${progMid}` });

    updateSettings({ shafts: savedSettings.shafts, envMap: savedSettings.envMap, shadowMap: savedSettings.shadowMap, timeSpeed: savedSettings.timeSpeed });
    t.set(saved);
    kos.player.respawn();
    sys.settle();
    return out;
}

export const TESTS = {
    waktu: (kos) => testTime(kos),
    langit: (kos) => testSky(kos),
    bayangan: (kos) => testShadows(kos),
    interior: (kos) => testInterior(kos),
    berkas: (kos) => testShafts(kos),
    profil: (kos) => testProfile(kos),
    waktuUI: (kos) => testTimeUI(kos),
    arch: (kos, sim) => testArchScale(kos, sim),
    floors: (kos, sim) => testFloors(kos, sim),
    perf: (kos, sim) => testPerf(kos, sim),
    camera: (kos, sim) => testCamera(kos, sim),
    custom: (kos, sim) => testCustom(kos, sim),
    menus: (kos) => testMenus(kos),
    layout: (kos) => testLayout(kos),
    collision: (kos, sim) => [
        ...testWallStress(kos, sim),
        ...testBathAndCorridorStress(kos, sim),
        ...testCorridorFloor(kos, sim),
        ...testDoors(kos, sim),
        ...testYard(kos, sim),
        ...testOutOfBounds(kos, sim),
    ],
    // Step 4
    ...TESTS4,
};

export async function runAll(kos, groups = Object.keys(TESTS)) {
    const sim = makeSim(kos);
    const results = [];
    const t0 = performance.now();
    // Step 3: jam dunia dijeda selama uji Step 2 supaya cahaya (hemisphere, exposure) deterministik
    const clock = kos.time ? { minutes: kos.time.minutes, speed: kos.time.speed, paused: kos.time.paused, date: kos.time.date } : null;
    if (kos.time) kos.time.set({ speed: 0 });
    for (const g of groups) {
        for (const r of await TESTS[g](kos, sim)) results.push({ group: g, ...r });
        if (kos.time) kos.time.set({ speed: 0 });
    }
    if (clock) kos.time.set(clock);
    closeAllDoors(kos);
    kos.player.respawn();
    return { ms: Math.round(performance.now() - t0), passed: results.filter((r) => r.pass).length, total: results.length, results };
}

export { makeSim, yawToward, worldBox, findAll, toScreen, roomPoint, pointer, closeAllDoors, pressKey };
