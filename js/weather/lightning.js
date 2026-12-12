import * as THREE from 'three';

// Step 4 (F7): kilat buatan sendiri, tanpa lampu tambahan dan tanpa update peta bayangan.
//   - Bentuk: midpoint displacement. Ruas a→b dibagi dua berulang (DEPTH kali → 2^DEPTH ruas); titik tengah digeser
//     tegak lurus ruas sejauh acak ± panjang × ROUGH, amplitudo menyusut setengah tiap tingkat. Cabang: dari titik
//     acak, ruas pendek miring ke bawah, dibagi dengan cara sama (lebih dangkal).
//   - Gambar: pita (2 segitiga per ruas) menghadap kamera saat sambaran, MeshBasicMaterial aditif tanpa kabut. Satu
//     draw call, buffer dialokasikan sekali.
//   - Kilatan: pola kedip 0–1 selama ±0,4 s; weather.js memakainya untuk menaikkan hemisphere (lampu yang SUDAH ada),
//     kubah awan, dan kecerahan langit. Peta bayangan tidak disentuh.

export function midpointDisplace(a, b, { depth, rough, rng }) {
    let pts = [a.clone(), b.clone()];
    let amp = a.distanceTo(b) * rough;
    const seg = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), alt = new THREE.Vector3(1, 0, 0);
    for (let d = 0; d < depth; d++) {
        const next = [pts[0]];
        for (let i = 0; i < pts.length - 1; i++) {
            const p = pts[i], q = pts[i + 1];
            const m = p.clone().add(q).multiplyScalar(0.5);
            seg.subVectors(q, p).normalize();
            side.crossVectors(seg, Math.abs(seg.y) > 0.95 ? alt : up).normalize();
            const side2 = new THREE.Vector3().crossVectors(seg, side).normalize();
            m.addScaledVector(side, (rng() * 2 - 1) * amp).addScaledVector(side2, (rng() * 2 - 1) * amp * 0.5);
            next.push(m, q);
        }
        pts = next;
        amp *= 0.5;
    }
    return pts;
}

// pola kedip (waktu sejak sambaran, s) → 0..1
export function flashCurve(t, dur) {
    if (t < 0 || t > dur) return 0;
    const k = t / dur;
    if (k < 0.12) return 1;
    if (k < 0.22) return 0.15;
    if (k < 0.36) return 0.85;
    if (k < 0.48) return 0.1;
    if (k < 0.62) return 0.6;
    return 0.6 * (1 - (k - 0.62) / 0.38);
}

export function createLightning({ depth, branches, branchDepth = 4 }) {
    const mainSeg = 2 ** depth, branchSeg = 2 ** branchDepth;
    const maxSeg = mainSeg + branches * branchSeg;
    const posArr = new Float32Array(maxSeg * 6 * 3);
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(posArr, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const mat = new THREE.MeshBasicMaterial({
        name: 'KosKilat', color: 0xe6eeff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'kilat';
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.userData.noCollide = true;
    mesh.castShadow = false; mesh.receiveShadow = false;

    const _s = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Vector3();
    function ribbon(pts, width, camPos, offset) {
        let k = offset;
        for (let i = 0; i < pts.length - 1; i++) {
            const p = pts[i], q = pts[i + 1];
            _c.addVectors(p, q).multiplyScalar(0.5);
            _v.subVectors(q, p);
            _s.subVectors(camPos, _c).cross(_v).normalize().multiplyScalar(width / 2);
            const w = width * (1 - 0.5 * i / pts.length);
            _s.setLength(w / 2);
            const quad = [p.x - _s.x, p.y - _s.y, p.z - _s.z, p.x + _s.x, p.y + _s.y, p.z + _s.z, q.x + _s.x, q.y + _s.y, q.z + _s.z,
                p.x - _s.x, p.y - _s.y, p.z - _s.z, q.x + _s.x, q.y + _s.y, q.z + _s.z, q.x - _s.x, q.y - _s.y, q.z - _s.z];
            posArr.set(quad, k * 18);
            k++;
        }
        return k;
    }

    let t = 1e9, dur = 0.4;
    const last = { points: null, branches: [], distance: 0, ground: null };
    // sambaran: dari (ground + TOP) ke ground; kamera menentukan arah pita
    function strike({ ground, top, rough, width, camPos, rng, duration }) {
        const a = new THREE.Vector3(ground.x + (rng() - 0.5) * top * 0.16, ground.y + top, ground.z + (rng() - 0.5) * top * 0.16);
        const pts = midpointDisplace(a, ground, { depth, rough, rng });
        let k = ribbon(pts, width, camPos, 0);
        const br = [];
        for (let b = 0; b < branches; b++) {
            const i0 = 1 + Math.floor(rng() * (pts.length * 0.6));
            const p0 = pts[i0];
            const len = top * (0.15 + 0.2 * rng());
            const dir = new THREE.Vector3(rng() - 0.5, -0.8 - rng() * 0.4, rng() - 0.5).normalize();
            const bp = midpointDisplace(p0, p0.clone().addScaledVector(dir, len), { depth: branchDepth, rough: rough * 1.2, rng });
            k = ribbon(bp, width * 0.5, camPos, k);
            br.push(bp);
        }
        attr.needsUpdate = true;
        geo.setDrawRange(0, k * 6);
        last.points = pts; last.branches = br; last.ground = ground.clone(); last.distance = camPos.distanceTo(ground);
        t = 0; dur = duration;
        mesh.visible = true;
        return last;
    }
    function update(dt) {
        if (t > dur) { if (mesh.visible) { mesh.visible = false; mat.opacity = 0; } return 0; }
        t += dt;
        const f = flashCurve(t, dur);
        mat.opacity = f;
        if (t > dur) { mesh.visible = false; mat.opacity = 0; }
        return f;
    }
    return { mesh, strike, update, get flash() { return flashCurve(t, dur); }, get active() { return t <= dur; }, last, maxSeg };
}
