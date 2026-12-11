import * as THREE from 'three';
import { CONFIG } from '../config.js';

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
        if (insideZ && sim.feet().y < fb.max.y - 0.05) return `jatuh menembus lantai ${label}`;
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
    for (let i = 1; i < rooms.length; i++) gap = Math.max(gap, Math.abs(rooms[i].floor.max.z - rooms[i - 1].floor.min.z));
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
        const box = L.kind === 'room' ? r && r.floor : L.kind === 'bath' ? r && r.bath : corr.find((c) => insideXZ(p, c, 0.01));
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
        const from = new THREE.Vector3(c.x + 1.0, corr[0].max.y, c.z);
        const hit = interactFrom(kos, sim, from, c.setY(1.2));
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
        if (!o.isMesh || o.name.startsWith('col_') || o.userData.isCollider || /plate|knob|handle/.test(o.name)) return;
        // geometri mesh ini saja (setFromObject ikut menghitung anak, mis. kenop di bawah daun pintu)
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        box.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    });
    return box;
}

export const TESTS = {
    arch: (kos, sim) => testArchScale(kos, sim),
    collision: (kos, sim) => [
        ...testWallStress(kos, sim),
        ...testBathAndCorridorStress(kos, sim),
        ...testCorridorFloor(kos, sim),
        ...testDoors(kos, sim),
        ...testYard(kos, sim),
        ...testOutOfBounds(kos, sim),
    ],
};

export function runAll(kos, groups = Object.keys(TESTS)) {
    const sim = makeSim(kos);
    const results = [];
    const t0 = performance.now();
    for (const g of groups) {
        for (const r of TESTS[g](kos, sim)) results.push({ group: g, ...r });
    }
    closeAllDoors(kos);
    kos.player.respawn();
    return { ms: Math.round(performance.now() - t0), passed: results.filter((r) => r.pass).length, total: results.length, results };
}

export { makeSim, yawToward, worldBox, findAll };
