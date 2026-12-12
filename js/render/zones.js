import * as THREE from 'three';
import { CONFIG } from '../config.js';

// Culling per zona (Fase F). Perabot (slotContainer) adalah ±99 % segitiga scene (model bertekstur 0,04–0,93 jt
// segitiga per kamar), sedangkan shell kamar ringan dan sekaligus menjadi fasad gedung, jadi yang di-cull hanya
// perabot. Zona dihitung dari posisi kamera DAN kepala pemain (gabungan), supaya kamera third-person yang
// menembus dinding tidak mengosongkan kamar tempat pemain berdiri.
//   - di dalam kamar k          → perabot kamar k saja (dinding kamar tanpa jendela antar-kamar)
//   - koridor / tangga lantai f → perabot kamar lantai f (terlihat lewat jendela & pintu ke koridor), dalam
//                                 preset.corridorRadius (Rendah: 8 m — kamar jauh hanya terlihat dari sudut sangat miring)
//   - di luar gedung            → perabot kamar lantai yang sama dalam radius preset.outsideRadius
export function createZones(world, { getPreset, onChange } = {}) {
    const Z = CONFIG.ZONES;
    const H = CONFIG.FLOORS.HEIGHT;
    const find = (root, name) => { let m = null; root.traverse((o) => { if (!m && o.isMesh && o.name === name) m = o; }); return m; };
    const box = (m) => new THREE.Box3().setFromObject(m);
    const floorOfY = (y) => Math.max(1, Math.min(CONFIG.FLOORS.COUNT, Math.floor((y + 0.3) / H) + 1));

    world.root.updateMatrixWorld(true);
    const rooms = world.roomGroups.map((rg) => {
        const b = new THREE.Box3();
        for (const n of ['room_floor', 'bath_floor']) { const m = find(rg.group, n); if (m) b.union(box(m)); }
        const fy = b.max.y;
        b.min.y = fy - 0.3;
        b.max.y = fy + H - 0.3;
        b.expandByVector(new THREE.Vector3(Z.ROOM_PAD, 0, Z.ROOM_PAD));
        return { rg, box: b, floor: rg.def.floor || 1 };
    });
    const corridors = [];
    world.root.traverse((o) => {
        if (!o.isMesh || o.name !== 'corr_floor') return;
        const b = box(o);
        const fy = b.max.y;
        b.min.y = fy - 0.3;
        b.max.y = fy + Z.CORR_HEIGHT;
        corridors.push({ box: b, floor: floorOfY(fy + 0.1) });
    });
    const stairsBox = world.stairs ? world.stairs.box.clone() : null;

    let enabled = true;
    let visible = new Set(rooms.map((r) => r.rg));
    const zoneNames = [];
    const _xz = new THREE.Vector3();

    function distXZ(b, p) {
        _xz.set(p.x, (b.min.y + b.max.y) / 2, p.z);
        return b.distanceToPoint(_xz);
    }

    function addFor(p, out, names) {
        const r = rooms.find((x) => x.box.containsPoint(p));
        if (r) { out.add(r.rg); names.push(`kamar ${r.rg.def.number}`); return; }
        const c = corridors.find((x) => x.box.containsPoint(p));
        const inStairs = !c && stairsBox && stairsBox.containsPoint(p);
        if (c || inStairs) {
            const f = c ? c.floor : floorOfY(p.y - 1.0);
            const rad = getPreset ? getPreset().corridorRadius : Infinity;
            for (const x of rooms) if (x.floor === f && (rad === Infinity || distXZ(x.box, p) <= rad)) out.add(x.rg);
            names.push(`${c ? 'koridor' : 'tangga'} lt ${f}`);
            return;
        }
        const rad = getPreset ? getPreset().outsideRadius : 12;
        const f = floorOfY(p.y - 1.0);
        for (const x of rooms) if (x.floor === f && distXZ(x.box, p) <= rad) out.add(x.rg);
        names.push(`luar lt ${f}`);
    }

    // Step 3: jenis zona satu titik tanpa mengubah culling. kind: 'kamar' | 'koridor' | 'tangga' | 'luar'.
    function classify(p) {
        const r = rooms.find((x) => x.box.containsPoint(p));
        if (r) return { kind: 'kamar', room: r.rg, number: r.rg.def.number, floor: r.floor };
        const c = corridors.find((x) => x.box.containsPoint(p));
        if (c) return { kind: 'koridor', room: null, number: null, floor: c.floor };
        if (stairsBox && stairsBox.containsPoint(p)) return { kind: 'tangga', room: null, number: null, floor: floorOfY(p.y - 1.0) };
        return { kind: 'luar', room: null, number: null, floor: floorOfY(p.y - 1.0) };
    }
    let here = { kind: 'luar', room: null, number: null, floor: 1 };

    function apply(set) {
        for (const r of rooms) {
            const v = set.has(r.rg);
            if (r.rg.slotContainer.visible !== v) r.rg.slotContainer.visible = v;
            if (r.rg.customContainer && r.rg.customContainer.visible !== v) r.rg.customContainer.visible = v;   // lapisan cat (Fase H)
        }
    }

    const zones = {
        get enabled() { return enabled; },
        get visibleRooms() { return [...visible].map((rg) => rg.def.number); },
        get zone() { return zoneNames.join(' + '); },
        rooms, corridors, stairsBox, classify,
        // zona kepala pemain (atau kamera bila tanpa kepala), diperbarui di update() selama zona aktif
        get here() { return here; },
        // slotContainer baru diisi (R): terapkan ulang himpunan yang berlaku
        refresh() { apply(visible); },
        setEnabled(on) {
            enabled = !!on;
            if (!enabled) { visible = new Set(rooms.map((r) => r.rg)); apply(visible); if (onChange) onChange(); }
        },
        // dipanggil tiap frame; mengembalikan true bila himpunan kamar terlihat berubah
        update(camPos, headPos) {
            if (!enabled) return false;
            here = classify(headPos || camPos);
            const next = new Set();
            zoneNames.length = 0;
            addFor(camPos, next, zoneNames);
            if (headPos) addFor(headPos, next, zoneNames);
            let same = next.size === visible.size;
            if (same) for (const rg of next) if (!visible.has(rg)) { same = false; break; }
            if (same) return false;
            visible = next;
            apply(visible);
            if (onChange) onChange();
            return true;
        },
    };
    return zones;
}
