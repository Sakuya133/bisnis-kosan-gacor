import * as THREE from 'three';
import { buildSplatTexture, extractPositions, splatCount } from './splatMath.js';

// Step 4 (F6c): renderer Gaussian splat sendiri (tanpa pustaka).
//
// - Data: tekstur RGBA32UI 2 texel per splat (posisi + warna, kovarians 3D half float), lihat splatMath.js.
// - Geometri: SATU quad (4 vertex, ±2) di-instance n kali. Atribut instance `splatIndex` (uint) menunjuk baris tekstur;
//   isinya urutan belakang → depan hasil Web Worker (sortWorker.js), jadi mengurutkan = mengganti satu buffer uint32.
// - Vertex shader (EWA splatting, Zwicker dkk. 2002; rumus proyeksi 3DGS, Kerbl dkk. 2023):
//     kamera three.js menghadap −Z, Y ke atas. Titik t = (x, y, z) di ruang kamera, jarak d = −z.
//     Proyeksi piksel u = fx·x/d, v = fy·y/d (dari pusat layar, v ke atas), fx = P₀₀·W/2, fy = P₁₁·H/2.
//     Jacobian J = [[fx/d, 0, fx·x/d²], [0, fy/d, fy·y/d²]] (turunan u, v terhadap x, y, z).
//     Σ' = J·W·Σ·Wᵀ·Jᵀ (W = 3×3 model-view, jadi penyelarasan posisi/rotasi/skala ikut), + 0,3 px² di diagonal
//     (filter low-pass 3DGS, splat tidak pernah lebih kecil dari ±1 piksel).
//     Nilai eigen λ₁,₂ dan vektor eigen Σ' → sumbu elips; sudut quad = pusat + p·√(2λ)·sumbu, p ∈ [−2, 2].
// - Fragment: α = a·exp(−|p|²) (= Gaussian dengan σ piksel = √λ), dibuang bila |p|² > 4 atau α < 1/255.
//   Keluaran premultiplied, blending "over" (One, OneMinusSrcAlpha) berurutan belakang → depan, sehingga bisa
//   ditumpuk di atas render model 3D (mode Bandingkan) tanpa buffer alpha khusus.
// - Warna file .splat adalah nilai sRGB tampilan; shader menulisnya apa adanya (tanpa tone mapping / konversi).

const VERT = /* glsl */`
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D uTex;
uniform vec2 uFocal;
uniform vec2 uViewport;
uniform float uOpacity;
in uint splatIndex;
out vec4 vColor;
out vec2 vPos;

void main() {
    ivec2 c0 = ivec2(int((splatIndex & 1023u) << 1u), int(splatIndex >> 10u));
    uvec4 t0 = texelFetch(uTex, c0, 0);
    vec4 cam = modelViewMatrix * vec4(uintBitsToFloat(t0.xyz), 1.0);
    vec4 clip = projectionMatrix * cam;
    float lim = 1.2 * clip.w;
    if (cam.z > -1e-3 || clip.x < -lim || clip.x > lim || clip.y < -lim || clip.y > lim) {
        gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        return;
    }
    uvec4 t1 = texelFetch(uTex, c0 + ivec2(1, 0), 0);
    vec2 a = unpackHalf2x16(t1.x), b = unpackHalf2x16(t1.y), c = unpackHalf2x16(t1.z);
    mat3 V = mat3(a.x, a.y, b.x, a.y, b.y, c.x, b.x, c.x, c.y) * 0.25;   // disimpan × 4

    float d = -cam.z;
    mat3 J = mat3(uFocal.x / d, 0.0, 0.0,
                  0.0, uFocal.y / d, 0.0,
                  uFocal.x * cam.x / (d * d), uFocal.y * cam.y / (d * d), 0.0);
    mat3 T = J * mat3(modelViewMatrix);
    mat3 S = T * V * transpose(T);
    float sa = S[0][0] + 0.3, sb = S[0][1], sc = S[1][1] + 0.3;

    float mid = 0.5 * (sa + sc);
    float rad = length(vec2(0.5 * (sa - sc), sb));
    float l1 = mid + rad, l2 = mid - rad;
    if (l2 <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec2 dir = abs(sb) > 1e-9 ? normalize(vec2(sb, l1 - sa)) : (sa >= sc ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    vec2 major = min(sqrt(2.0 * l1), 2048.0) * dir;
    vec2 minor = min(sqrt(2.0 * l2), 2048.0) * vec2(-dir.y, dir.x);   // putar +90°: quad tidak tercermin

    vec4 col = vec4(t0.w & 0xffu, (t0.w >> 8u) & 0xffu, (t0.w >> 16u) & 0xffu, t0.w >> 24u) / 255.0;
    vColor = vec4(col.rgb, col.a * uOpacity);
    vPos = position.xy;
    vec2 ndc = clip.xy / clip.w + (position.x * major + position.y * minor) * 2.0 / uViewport;
    gl_Position = vec4(ndc, clip.z / clip.w, 1.0);
}`;

const FRAG = /* glsl */`
precision highp float;
in vec4 vColor;
in vec2 vPos;
out vec4 fragColor;              // GLSL3: three r163 tidak mendefinisikan gl_FragColor
void main() {
    float A = -dot(vPos, vPos);
    if (A < -4.0) discard;
    float B = exp(A) * vColor.a;
    if (B < 1.0 / 255.0) discard;
    fragColor = vec4(vColor.rgb * B, B);
}`;

const _mv = new THREE.Matrix4();
const _vp = new THREE.Vector4();

export function createSplatMesh({ buffer, maxCount = Infinity, near = 0.02 } = {}) {
    const total = splatCount(buffer.byteLength);
    const st = { sorts: 0, sortMs: 0, lastSortMs: 0, visible: 0, builds: 0, buildMs: 0, pending: false };
    let count = 0, gen = 0, sortId = 0, texture = null, bounds = null, lastRow = null, dirty = true, disposed = false;
    const waiters = [];

    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-2, -2, 0, 2, -2, 0, 2, 2, 0, -2, 2, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.instanceCount = 0;

    const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
            uTex: { value: null },
            uFocal: { value: new THREE.Vector2(1, 1) },
            uViewport: { value: new THREE.Vector2(1, 1) },
            uOpacity: { value: 1 },
        },
        transparent: true,
        side: THREE.DoubleSide,          // quad di layar; urutan putarnya tidak bermakna
        depthWrite: false,
        depthTest: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        toneMapped: false,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'gaussian_splat';
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    // fokus & viewport dari kamera + target render yang sedang dipakai (kanvas atau render target uji)
    mesh.onBeforeRender = (renderer, scene, camera) => {
        renderer.getCurrentViewport(_vp);
        const u = material.uniforms;
        u.uViewport.value.set(_vp.z, _vp.w);
        const p = camera.projectionMatrix.elements;
        u.uFocal.value.set(p[0] * _vp.z * 0.5, p[5] * _vp.w * 0.5);
    };

    const worker = new Worker(new URL('./sortWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
        const m = e.data;
        if (m.type !== 'sorted' || disposed) return;
        st.pending = false;
        if (m.gen === gen) {
            const attr = geometry.getAttribute('splatIndex');
            attr.array.set(m.order.subarray(0, m.count));
            attr.clearUpdateRanges();
            attr.addUpdateRange(0, m.count);
            attr.needsUpdate = true;
            geometry.instanceCount = m.count;
            st.sorts++; st.lastSortMs = m.ms; st.sortMs += m.ms; st.visible = m.count;
            worker.postMessage({ type: 'recycle', gen, order: m.order }, [m.order.buffer]);
            for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].minId <= m.id) { waiters[i].res(); waiters.splice(i, 1); }
        }
        if (dirty && lastCamera) requestSort(lastCamera);
    };
    worker.onerror = (e) => { console.error('[splat] worker pengurut gagal:', e.message || e); };

    // Batas jumlah splat (preset kualitas). File sudah urut dari splat terpenting (volume × opasitas), jadi n pertama.
    function build(n) {
        const t0 = performance.now();
        count = Math.max(0, Math.min(total, Math.floor(n)));
        gen++;
        const tex = buildSplatTexture(buffer, count);
        if (texture) texture.dispose();
        texture = new THREE.DataTexture(tex.data, tex.width, tex.height, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
        texture.internalFormat = 'RGBA32UI';
        texture.minFilter = texture.magFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        material.uniforms.uTex.value = texture;
        const attr = new THREE.InstancedBufferAttribute(new Uint32Array(Math.max(1, count)), 1);
        attr.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('splatIndex', attr);
        geometry.instanceCount = 0;
        delete geometry._maxInstanceCount;     // three menyimpan batas instance dari atribut lama (WebGLBindingStates)
        const ex = extractPositions(buffer, count);
        bounds = { min: ex.min, max: ex.max, center: ex.center };
        worker.postMessage({ type: 'init', gen, positions: ex.positions, count }, [ex.positions.buffer]);
        lastRow = null; dirty = true; st.pending = false;
        st.builds++; st.buildMs = performance.now() - t0;
    }

    let lastCamera = null;
    function requestSort(camera) {
        if (st.pending || !count) return false;
        mesh.updateMatrixWorld();
        _mv.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
        const e = _mv.elements;
        lastRow = [e[2], e[6], e[10], e[14]];
        dirty = false;
        st.pending = true;
        worker.postMessage({ type: 'sort', gen, id: ++sortId, row: lastRow, near });
        return true;
    }

    // Per frame: urut ulang bila arah pandang / posisi kamera relatif splat berubah (pekerjaan di worker).
    function update(camera) {
        lastCamera = camera;
        mesh.updateMatrixWorld();
        _mv.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
        const e = _mv.elements;
        if (lastRow) {
            const dr = Math.abs(e[2] - lastRow[0]) + Math.abs(e[6] - lastRow[1]) + Math.abs(e[10] - lastRow[2]);
            if (dr > 2e-3 || Math.abs(e[14] - lastRow[3]) > 0.02) dirty = true;
        } else dirty = true;
        if (dirty && !st.pending) requestSort(camera);
    }

    build(maxCount);

    return {
        mesh, material, geometry,
        get total() { return total; },
        get count() { return count; },
        get texture() { return texture; },
        get bounds() { return bounds; },
        get stats() { return { ...st, count, total, instances: geometry.instanceCount }; },
        get disposed() { return disposed; },
        setMaxCount(n) { if (Math.min(total, Math.floor(n)) !== count) build(n); },
        setOpacity(v) { material.uniforms.uOpacity.value = Math.max(0, Math.min(1, v)); },
        setDepthTest(on) { material.depthTest = !!on; },
        update,
        // uji: tunggu satu hasil urut yang diterapkan untuk kamera ini
        sortNow(camera) {
            lastCamera = camera;
            dirty = true;
            let minId;
            if (!st.pending && requestSort(camera)) minId = sortId;
            else minId = sortId + 1;                   // urutan yang sedang jalan memakai kamera lama: tunggu berikutnya
            return new Promise((res) => waiters.push({ minId, res }));
        },
        dispose() {
            disposed = true;
            worker.terminate();
            geometry.dispose();
            material.dispose();
            if (texture) texture.dispose();
            while (waiters.length) waiters.shift().res();
        },
    };
}
