import * as THREE from 'three';
import { fbm2D } from './noise.js';

// Step 4 (F7): kubah awan. Tekstur noise fbm dibuat sekali di CanvasTexture (bisa diulang di kedua sumbu), lalu
// dipetakan sebagai BIDANG awan: uv = arah.xz / arah.y × skala (dekat zenit awan besar, mendekati cakrawala mengecil &
// rapat seperti perspektif lapisan awan sungguhan; tanpa titik kusut di zenit seperti pemetaan azimut/elevasi).
// Seperti langit Step 3, kedalaman diletakkan di bidang jauh (gl_Position.z = w): awan hanya tampil di piksel langit.
// Material masuk daftar opak dengan blending kustom, digambar tepat setelah langit (renderOrder) dan sebelum objek
// transparan (bintang & bulan diredupkan weather.js sesuai tutupan awan).
// uCover 0–1 = tutupan (menggeser ambang noise; ≥ 0,9 mendung penuh). Warna = warna kabut/cakrawala Step 3 (ikut jam:
// siang abu-biru, senja jingga, malam gelap) × kecerahan, bagian tebal lebih gelap saat badai, menyala saat kilat.

const SKY_ORDER = 1e6;   // sama dengan skySystem.js (langit = objek opak terakhir)

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
    vDir = (modelMatrix * vec4(position, 0.0)).xyz;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
}`;

const FRAG = /* glsl */`
uniform sampler2D uNoise;
uniform float uCover;
uniform float uOpacity;
uniform float uScale;
uniform vec2 uDrift;
uniform float uDark;
uniform vec3 uLight;
varying vec3 vDir;
void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0) + 0.05;
    vec2 uv = d.xz / h * uScale;
    float n = texture2D(uNoise, uv + uDrift).r;
    float n2 = texture2D(uNoise, uv * 2.7 + uDrift * 1.9 + vec2(0.37, 0.11)).r;
    float dens = n * 0.72 + n2 * 0.28;
    float t = mix(0.74, 0.24, uCover);
    float a = smoothstep(t - 0.07, t + 0.16, dens);
    a = max(a, smoothstep(0.8, 0.95, uCover));
    a *= smoothstep(-0.04, 0.06, d.y);
    float thick = smoothstep(t, t + 0.35, dens);
    vec3 col = uLight * (1.05 - 0.3 * thick) * (1.0 - uDark * (0.4 + 0.6 * thick));
    gl_FragColor = vec4(col, a * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

export function makeCloudCanvas({ size, seed, octaves, period }) {
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const v = fbm2D(seed, (x / size) * period, (y / size) * period, octaves, period);
            const k = (y * size + x) * 4;
            const b = Math.max(0, Math.min(255, Math.round(v * 255)));
            img.data[k] = b; img.data[k + 1] = b; img.data[k + 2] = b; img.data[k + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    return c;
}

export function createClouds({ seed = 5, C }) {
    const canvas = makeCloudCanvas({ size: C.TEX, seed, octaves: C.OCTAVES, period: C.PERIOD });
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.NoColorSpace;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.anisotropy = 4;

    const uniforms = {
        uNoise: { value: map }, uCover: { value: 0 }, uOpacity: { value: 1 }, uScale: { value: C.SCALE },
        uDrift: { value: new THREE.Vector2() }, uDark: { value: 0 }, uLight: { value: new THREE.Color(1, 1, 1) },
    };
    const mat = new THREE.ShaderMaterial({
        name: 'KosAwan', uniforms, vertexShader: VERT, fragmentShader: FRAG,
        side: THREE.BackSide, depthWrite: false,
        transparent: false, blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2 + 0.15), mat);
    mesh.name = 'awan';
    mesh.renderOrder = SKY_ORDER + 3;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.raycast = () => {};
    mesh.userData.noCollide = true;
    mesh.userData.skyLayer = true;          // lapisan langit di far plane: digambar sesudah langit (uji Step 3 'langit')
    mesh.castShadow = false; mesh.receiveShadow = false;
    // ikut kamera (render utama, denah, AO): posisi diset tepat sebelum digambar
    mesh.onBeforeRender = (r, s, cam) => { mesh.position.setFromMatrixPosition(cam.matrixWorld); mesh.updateMatrixWorld(); };
    return { mesh, uniforms, canvas, map };
}
