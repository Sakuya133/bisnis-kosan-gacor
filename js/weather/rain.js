import * as THREE from 'three';
import { mulberry32 } from './noise.js';

// Step 4 (F7): hujan GPU. Satu LineSegments (2 verteks per tetes), semua gerak di vertex shader:
//   posisi = pusat kotak + mod(posisi awal + arah jatuh × kecepatan × waktu − pojok kotak, ukuran kotak)
// → tetes terikat ke dunia (tidak ikut berlari bersama kamera) tetapi kotaknya selalu mengelilingi kamera.
// Tetes di dalam jejak gedung yang beratap (kamar, koridor, menara tangga) atau di bawah tanah diciutkan ke luar
// clip space, jadi hujan tidak pernah turun di dalam ruangan. Kepadatan = sebagian tetes (aRand < uAmount) tanpa
// mengubah buffer; jumlah maksimum per preset lewat drawRange. Satu draw call, tanpa CPU per tetes.

const VERT = /* glsl */`
attribute float aEnd;
attribute float aRand;
uniform float uTime;
uniform float uAmount;
uniform float uSpeed;
uniform float uLen;
uniform float uFade;
uniform vec3 uCenter;
uniform vec3 uBox;
uniform vec2 uWind;
uniform vec4 uMask[2];
uniform float uMaskTop[2];
varying float vAlpha;
void main() {
    float speed = uSpeed * (0.75 + 0.5 * aRand);
    vec3 dir = normalize(vec3(uWind.x, -1.0, uWind.y));
    vec3 base = uCenter - 0.5 * uBox;
    vec3 q = position * uBox + dir * speed * uTime;
    vec3 p = base + mod(q - base, uBox);
    bool hide = aRand > uAmount || p.y < 0.0;
    for (int i = 0; i < 2; i++) {
        if (p.y < uMaskTop[i] && p.x > uMask[i].x && p.x < uMask[i].z && p.z > uMask[i].y && p.z < uMask[i].w) hide = true;
    }
    vec3 w = p - dir * uLen * (0.7 + 0.6 * aRand) * aEnd;
    vec4 mv = viewMatrix * vec4(w, 1.0);
    gl_Position = hide ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
    vAlpha = (1.0 - 0.85 * aEnd) * (1.0 - smoothstep(uFade * 0.45, uFade, length(mv.xyz)));
}`;

const FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
void main() {
    gl_FragColor = vec4(uColor, uOpacity * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export function createRain({ maxDrops, seed = 11 }) {
    const n = maxDrops;
    const pos = new Float32Array(n * 6), end = new Float32Array(n * 2), rnd = new Float32Array(n * 2);
    const rng = mulberry32(seed);
    for (let i = 0; i < n; i++) {
        const x = rng(), y = rng(), z = rng(), r = rng();
        for (let k = 0; k < 2; k++) {
            const j = i * 2 + k;
            pos[j * 3] = x; pos[j * 3 + 1] = y; pos[j * 3 + 2] = z;
            end[j] = k; rnd[j] = r;
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);

    const uniforms = {
        uTime: { value: 0 }, uAmount: { value: 0 }, uSpeed: { value: 9 }, uLen: { value: 0.5 }, uFade: { value: 20 },
        uCenter: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(28, 18, 28) }, uWind: { value: new THREE.Vector2() },
        uMask: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uMaskTop: { value: [-1e9, -1e9] },
        uColor: { value: new THREE.Color(0.6, 0.65, 0.7) }, uOpacity: { value: 0.5 },
    };
    const mat = new THREE.ShaderMaterial({
        name: 'KosHujan', uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false,
    });
    const mesh = new THREE.LineSegments(geo, mat);
    mesh.name = 'hujan';
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.userData.noCollide = true;
    mesh.castShadow = false; mesh.receiveShadow = false;

    // CPU: rumus yang sama dengan shader (uji & pemeriksaan masker)
    function dropWorld(i, t, out = new THREE.Vector3()) {
        const u = uniforms;
        const r = rnd[i * 2];
        const speed = u.uSpeed.value * (0.75 + 0.5 * r);
        const d = new THREE.Vector3(u.uWind.value.x, -1, u.uWind.value.y).normalize();
        const box = u.uBox.value, c = u.uCenter.value;
        const m = (a, b) => a - b * Math.floor(a / b);
        const bx = c.x - box.x / 2, by = c.y - box.y / 2, bz = c.z - box.z / 2;
        out.set(
            bx + m(pos[i * 6] * box.x + d.x * speed * t - bx, box.x),
            by + m(pos[i * 6 + 1] * box.y + d.y * speed * t - by, box.y),
            bz + m(pos[i * 6 + 2] * box.z + d.z * speed * t - bz, box.z));
        return out;
    }
    function hidden(i, p) {
        const u = uniforms;
        if (rnd[i * 2] > u.uAmount.value || p.y < 0) return true;
        for (let k = 0; k < 2; k++) {
            const r = u.uMask.value[k];
            if (p.y < u.uMaskTop.value[k] && p.x > r.x && p.x < r.z && p.z > r.y && p.z < r.w) return true;
        }
        return false;
    }

    return {
        mesh, uniforms, maxDrops: n, dropWorld, hidden,
        setDrawCount(k) { geo.setDrawRange(0, Math.max(0, Math.min(n, k)) * 2); },
        get drawCount() { return geo.drawRange.count === Infinity ? n : geo.drawRange.count / 2; },
    };
}
