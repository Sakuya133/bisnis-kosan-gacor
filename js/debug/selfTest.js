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

export const TESTS = {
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
