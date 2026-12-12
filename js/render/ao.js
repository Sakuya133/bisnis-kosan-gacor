import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { N8AOPass } from 'n8ao';
import { CONFIG } from '../config.js';
import { getSettings } from '../core/settings.js';

// Step 4 (F1): ambient occlusion layar (N8AO, github.com/N8python/n8ao) lewat core/postfx.js.
//
//   EffectComposer → N8AOPass(scene, camera, w, h)   merender scene sendiri ke target HalfFloat (menggantikan
//                                                     RenderPass; TIDAK ada RenderPass sebelumnya) lalu AO + denoise
//                  → OutputPass                      tone mapping ACES + exposure renderer + sRGB (satu kali)
//                  → FXAA (ShaderPass)               scene di render target → MSAA hardware hilang (README N8AO)
//
// gammaCorrection N8AO = false karena OutputPass sudah mengonversi ke sRGB (kalau true, gamma dobel → pucat).
// setQualityMode dipanggil SEKALI di sini; preset hanya mengubah halfRes (Sedang) / full (Tinggi) / mati (Rendah).
// Composer dibuat malas: preset Rendah / HP tidak pernah membuat render target AO.
// Lapisan khusus efek aditif yang disetel di ruang tampilan (berkas cahaya & debu Step 3 L5).
const OVERLAY_LAYER = 4;

// Berkas cahaya Step 3 adalah mesh aditif yang disetel saat blending terjadi di ruang tampilan (shader layar:
// tone mapping + sRGB per fragmen, lalu dijumlah). Di jalur AO scene dirender ke target linear HDR dan tone mapping
// baru terjadi di OutputPass, sehingga tambahan aditif yang sama hampir tidak terlihat. Pass ini menggambar objek
// lapisan OVERLAY_LAYER SETELAH OutputPass: kedalaman scene disalin dari target N8AO (berkas tetap tertutup dinding),
// lalu objek dirender dengan program layar (target ditandai isXRRenderTarget + sRGB, trik pengukur terang Step 3 L6),
// jadi hasilnya sama dengan tanpa AO dan tidak ada program shader baru.
class OverlayPass extends Pass {
    constructor(scene, camera, getDepth, hasWork) {
        super();
        this.scene = scene;
        this.camera = camera;
        this.getDepth = getDepth;
        this.hasWork = hasWork;
        this.needsSwap = false;
        this.depthQuad = new FullScreenQuad(new THREE.ShaderMaterial({
            uniforms: { tDepth: { value: null } },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
            fragmentShader: 'uniform sampler2D tDepth; varying vec2 vUv; void main() { gl_FragDepth = texture2D(tDepth, vUv).r; gl_FragColor = vec4(0.0); }',
            depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, colorWrite: false,
        }));
        this.copyQuad = new FullScreenQuad(new THREE.ShaderMaterial({
            uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
            vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader, depthTest: false, depthWrite: false,
        }));
    }
    render(renderer, writeBuffer, readBuffer) {
        if (this.hasWork()) {
            const cs = readBuffer.texture.colorSpace;
            readBuffer.texture.colorSpace = THREE.SRGBColorSpace;
            readBuffer.isXRRenderTarget = true;
            const ac = renderer.autoClear;
            renderer.autoClear = false;            // quad kedalaman & overlay tidak boleh menghapus warna hasil OutputPass
            renderer.setRenderTarget(readBuffer);
            this.depthQuad.material.uniforms.tDepth.value = this.getDepth();
            this.depthQuad.render(renderer);
            const mask = this.camera.layers.mask;
            const bg = this.scene.background;
            this.camera.layers.set(OVERLAY_LAYER);
            this.scene.background = null;          // background Color memaksa clear walau autoClear mati (WebGLBackground)
            renderer.render(this.scene, this.camera);
            this.scene.background = bg;
            renderer.autoClear = ac;
            this.camera.layers.mask = mask;
            readBuffer.isXRRenderTarget = false;
            readBuffer.texture.colorSpace = cs;
        }
        if (this.renderToScreen) {          // tanpa FXAA: pass ini yang terakhir
            this.copyQuad.material.uniforms.tDiffuse.value = readBuffer.texture;
            renderer.setRenderTarget(null);
            this.copyQuad.render(renderer);
        }
    }
}

export function createAO({ renderer, scene, camera, postfx, quality, getOverlayObjects = () => [] }) {
    const A = CONFIG.AO;
    let composer = null, n8ao = null, output = null, overlay = null, fxaa = null;
    let overlayOn = false;
    let debugOn = true;            // toggle F6 / lil-gui (tidak disimpan)
    let warmedPrograms = 0;
    const size = new THREE.Vector2();
    let lastW = 0, lastH = 0, lastPR = 0;

    const mode = () => (quality.preset.ao || 'off');
    const settingOn = () => getSettings().ao !== false;
    const enabled = () => CONFIG.FEATURES.ao && debugOn && settingOn() && mode() !== 'off';

    function build() {
        if (composer) return;
        renderer.getSize(size);
        composer = new EffectComposer(renderer);
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(size.x, size.y);
        n8ao = new N8AOPass(scene, camera, size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio());
        const c = n8ao.configuration;
        c.gammaCorrection = false;
        c.aoRadius = A.RADIUS;
        c.distanceFalloff = A.DISTANCE_FALLOFF;
        c.intensity = A.INTENSITY;
        n8ao.setQualityMode(A.QUALITY_MODE);
        // Deteksi transparansi otomatis N8AO menelusuri SELURUH scene tiap frame dan menyalakan transparencyAware
        // karena ada kaca. Mode itu merender ulang objek transparan ke 2 target tambahan (±20 draw call) dan
        // komposit-nya menghapus berkas cahaya aditif (Step 3 L5). Dimatikan: AO dihitung dari kedalaman opak saja.
        n8ao.autoDetectTransparency = false;
        c.transparencyAware = false;
        c.halfRes = mode() === 'half';
        output = new OutputPass();
        overlay = new OverlayPass(scene, camera, () => n8ao.beautyRenderTarget.depthTexture,
            () => getOverlayObjects().some((o) => o && o.visible));
        composer.addPass(n8ao);
        composer.addPass(output);
        composer.addPass(overlay);
        if (A.FXAA) {
            fxaa = new ShaderPass(FXAAShader);
            composer.addPass(fxaa);
        }
        lastW = lastH = lastPR = 0;
        syncSize();
        postfx.attach(composer, { name: 'ao', enabled, onFrame: () => { setOverlay(true); syncSize(); }, onDirect: () => setOverlay(false) });
    }

    // Objek overlay pindah ke lapisan OVERLAY_LAYER hanya selama jalur AO dipakai (tanpa AO: dirender biasa).
    function setOverlay(on) {
        if (on === overlayOn) return;
        overlayOn = on;
        for (const o of getOverlayObjects()) if (o) o.layers.set(on ? OVERLAY_LAYER : 0);
    }

    // ukuran ikut resize jendela + resolusi dinamis (renderer.setPixelRatio dari render/quality.js)
    function syncSize() {
        renderer.getSize(size);
        const pr = renderer.getPixelRatio();
        if (size.x === lastW && size.y === lastH && pr === lastPR) return;
        lastW = size.x; lastH = size.y; lastPR = pr;
        composer.setPixelRatio(pr);
        composer.setSize(size.x, size.y);        // memanggil n8ao.setSize(w·pr, h·pr) untuk semua pass
        if (fxaa) fxaa.material.uniforms.resolution.value.set(1 / (size.x * pr), 1 / (size.y * pr));
    }

    function applyPreset() {
        if (mode() === 'off' || !CONFIG.FEATURES.ao) return;
        build();
        const half = mode() === 'half';
        if (n8ao.configuration.halfRes !== half) n8ao.configuration.halfRes = half;
    }

    // Varian shader "render target" (tanpa tone mapping, keluaran linear) untuk semua material scene dikompilasi di
    // balik layar muat: render satu frame lewat composer, lalu compile() dengan target AO terpasang (objek yang belum
    // tampil, mis. perabot zona lain). Dipanggil lagi oleh denah.warmup() dengan bidang potong terpasang.
    function compileTarget() {
        if (!enabled()) return null;
        return n8ao.beautyRenderTarget;
    }
    function warmup() {
        if (!enabled()) return null;
        const t0 = performance.now();
        const before = renderer.info.programs.length;
        postfx.render(0);
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(n8ao.beautyRenderTarget);
        renderer.compile(scene, camera);
        renderer.setRenderTarget(prev);
        warmedPrograms = renderer.info.programs.length - before;
        return { ms: performance.now() - t0, programs: warmedPrograms };
    }

    applyPreset();
    quality.onChange(() => applyPreset());
    window.addEventListener('settings-change', (e) => { if ('ao' in e.detail.changed) applyPreset(); });

    return {
        get enabled() { return enabled(); },
        get mode() { return mode(); },
        get n8ao() { return n8ao; },
        get composer() { return composer; },
        get passes() { return composer ? composer.passes : []; },
        get overlayOn() { return overlayOn; },
        get warmedPrograms() { return warmedPrograms; },
        get debugOn() { return debugOn; },
        setDebug(v) { debugOn = !!v; if (debugOn) applyPreset(); },
        toggle() { this.setDebug(!debugOn); return debugOn; },
        setDisplayMode(m) { if (n8ao) n8ao.setDisplayMode(m); },
        warmup, compileTarget, applyPreset,
    };
}
