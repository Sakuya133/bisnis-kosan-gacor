import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CONFIG } from '../config.js';
import { kelvinColor, curve, smoothstep } from './kelvin.js';
import { directionFromAltAz } from './timeOfDay.js';
import { requestShadowUpdate } from '../render/shadows.js';

// Langit & cahaya luar (Step 3, Fase L2).
//   - Langit Preetham (three Sky) dengan material sendiri dari Sky.SkyShader. Tiga tambahan kecil (pola dicek,
//     berkas vendor tidak diubah): skyScale, warna langit malam (zenit + pendar kota di cakrawala), sunDisc.
//     Shader Sky menaruh kedalaman di far plane (z = w), jadi kotaknya digambar TERAKHIR di antara objek opak
//     (renderOrder besar): piksel yang tertutup gedung lolos uji kedalaman lebih dulu dan tidak dihitung.
//   - SATU DirectionalLight untuk matahari & bulan: di bawah −4° matahari menjadi cahaya bulan, transisi halus
//     −4°…+2° (intensitas lewat 0 di titik ganti arah, jadi tidak ada lompatan bayangan).
//   - HemisphereLight, kabut, latar: kurva terhadap ketinggian matahari (CONFIG.LIGHTING).
//   - Env map: CubeCamera 64 px atas scene langit kecil (langit tanpa cakram matahari + tanah), lalu PMREM ke
//     render target YANG SAMA (fromCubemap(cube, envRT)). Tekstur scene.environment tidak pernah berganti, jadi
//     tidak ada kompilasi ulang material. Diperbarui bila matahari/bulan bergeser > 2° dan paling cepat 1×/s.
//   - Bintang (Points, koordinat ekuatorial diputar waktu sideris) dan bulan (quad dengan fase dihitung di shader).
//   - toneMappingExposure: kurva luar/dalam ruangan + adaptasi mata (eksponensial, ±95 % dalam 1 s).
const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const SUN_DIST = 450000;            // Sky.js: vSunfade memakai sunPosition.y / 450000
const SKY_ORDER = 1e6;              // digambar terakhir di antara objek opak
const GROUND_ALBEDO = new THREE.Color(0x7c7266);   // warna ext_ground (Lambert)

function makeSkyMaterial(uniforms, sunDisc) {
    const S = Sky.SkyShader;
    let frag = S.fragmentShader;
    const patch = (from, to) => {
        if (!frag.includes(from)) throw new Error(`skySystem: pola shader Sky tidak ditemukan (Sky.js berubah?): ${from}`);
        frag = frag.replace(from, to);
    };
    patch('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;', 'L0 += ( vSunE * 19000.0 * Fex ) * sundisk * sunDisc;');
    // di bawah cakrawala (tepi halaman, tanah tidak sampai cakrawala) → warna kabut, bukan pantulan cakrawala Preetham
    patch('gl_FragColor = vec4( retColor, 1.0 );', `float kosHz = pow( 1.0 - clamp( direction.y, 0.0, 1.0 ), 4.0 );
			vec3 kosNight = mix( nightZenith, nightHorizon, kosHz ) * nightAmount;
			vec3 kosCol = retColor * skyScale + kosNight;
			vec3 kosBelow = mix( belowColor, groundColor, smoothstep( -0.05, -0.35, direction.y ) );
			kosCol = mix( kosCol, kosBelow, smoothstep( 0.0, -0.06, direction.y ) * belowAmount );
			gl_FragColor = vec4( kosCol, 1.0 );`);
    frag = 'uniform float skyScale;\nuniform float sunDisc;\nuniform vec3 nightZenith;\nuniform vec3 nightHorizon;\nuniform float nightAmount;\nuniform vec3 belowColor;\nuniform vec3 groundColor;\nuniform float belowAmount;\n' + frag;
    return new THREE.ShaderMaterial({
        name: sunDisc ? 'KosSky' : 'KosSkyEnv',
        // skyScale per material (Step 4 F7: cuaca meredupkan langit layar saja; env map tetap langit cerah)
        uniforms: { ...uniforms, sunDisc: { value: sunDisc }, belowAmount: { value: sunDisc }, skyScale: { value: uniforms.skyScale.value } },
        vertexShader: S.vertexShader,
        fragmentShader: frag,
        side: THREE.BackSide,
        depthWrite: false,
    });
}

// RNG deterministik: bintang sama di tiap muat
function mulberry32(seed) {
    return () => {
        seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function makeStars(count) {
    const rnd = mulberry32(20260621);
    const pos = new Float32Array(count * 3);
    const mag = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const z = 2 * rnd() - 1, phi = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z);
        pos[i * 3] = r * Math.cos(phi); pos[i * 3 + 1] = r * Math.sin(phi); pos[i * 3 + 2] = z;   // ekuatorial, z = kutub utara langit
        mag[i] = Math.pow(rnd(), 3.2);                                                             // banyak redup, sedikit terang
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    const m = new THREE.ShaderMaterial({
        name: 'KosStars',
        uniforms: { uOpacity: { value: 0 }, uSize: { value: CONFIG.LIGHTING.STARS.SIZE }, uPixelRatio: { value: 1 } },
        vertexShader: /* glsl */`
            attribute float aMag;
            uniform float uOpacity; uniform float uSize; uniform float uPixelRatio;
            varying float vAlpha;
            void main() {
                vec4 wp = modelMatrix * vec4( position, 1.0 );
                vec3 dir = normalize( wp.xyz - cameraPosition );
                gl_Position = projectionMatrix * viewMatrix * wp;
                gl_Position.z = gl_Position.w;                    // di far plane, seperti langit
                vAlpha = uOpacity * ( 0.25 + 0.75 * aMag ) * smoothstep( -0.02, 0.10, dir.y );
                gl_PointSize = uSize * uPixelRatio * ( 0.55 + 0.9 * aMag );
            }`,
        fragmentShader: /* glsl */`
            varying float vAlpha;
            void main() {
                vec2 c = gl_PointCoord - 0.5;
                float a = smoothstep( 0.25, 0.02, dot( c, c ) ) * vAlpha;
                gl_FragColor = vec4( vec3( 1.0, 0.96, 0.9 ) * a, a );
            }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, m);
    pts.name = 'langit_bintang';
    return pts;
}

function makeMoon() {
    const m = new THREE.ShaderMaterial({
        name: 'KosMoon',
        uniforms: { uLight: { value: new THREE.Vector3(0, 0, 1) }, uOpacity: { value: 0 }, uColor: { value: new THREE.Color(0.95, 0.93, 0.88) } },
        vertexShader: /* glsl */`
            varying vec2 vP;
            void main() {
                vP = uv * 2.0 - 1.0;
                gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
                gl_Position.z = gl_Position.w;
            }`,
        fragmentShader: /* glsl */`
            uniform vec3 uLight; uniform float uOpacity; uniform vec3 uColor;
            varying vec2 vP;
            float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
            float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
                return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
            void main() {
                float r2 = dot( vP, vP );
                if ( r2 > 1.0 ) discard;
                vec3 nn = vec3( vP, sqrt( 1.0 - r2 ) );
                float lit = smoothstep( -0.03, 0.08, dot( nn, uLight ) );
                float maria = 0.72 + 0.28 * n( vP * 2.6 + 3.1 ) * n( vP * 5.3 - 1.7 );
                float limb = 0.72 + 0.28 * nn.z;
                vec3 col = uColor * maria * limb * ( lit + 0.035 * ( 1.0 - lit ) );
                float edge = smoothstep( 1.0, 0.92, r2 );
                gl_FragColor = vec4( col, uOpacity * edge * clamp( lit + 0.12, 0.0, 1.0 ) );
            }`,
        transparent: true, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    q.name = 'langit_bulan';
    return q;
}

// Matriks ekuatorial → scene (utara −Z, timur +X, atas +Y) untuk lintang φ dan waktu sideris lokal θ (rad),
// lalu diputar orientasi gedung (sumbu Y). Dipakai bintang; diuji terhadap posisi matahari SunCalc.
export function equatorialToScene(latRad, lstRad, rotationDeg = 0, out = new THREE.Matrix4()) {
    const cp = Math.cos(latRad), sp = Math.sin(latRad), ct = Math.cos(lstRad), st = Math.sin(lstRad);
    out.set(
        -st, ct, 0, 0,
        cp * ct, cp * st, sp, 0,
        sp * ct, sp * st, -cp, 0,
        0, 0, 0, 1,
    );
    if (rotationDeg) out.premultiply(new THREE.Matrix4().makeRotationY(rotationDeg * RAD));
    return out;
}
// Waktu sideris lokal (rad): GMST Meeus 12.4, rumus yang SAMA dengan SunCalc v2 (siderealTime), jadi bintang
// konsisten dengan posisi matahari/bulan SunCalc. lon = bujur timur (°).
export function localSiderealTime(date, lonDeg) {
    const d = date.valueOf() / 86400000 - 0.5 + 2440588 - 2451545;
    return ((280.46061837 + 360.98564736629 * d + lonDeg) % 360) * RAD;
}

export function createSkySystem({ renderer, scene, camera, time, hemi, sun, getZoneKind, getMode }) {
    const L = CONFIG.LIGHTING;
    const SK = L.SKY, M = L.MOON, E = L.ENV, X = L.EXPOSURE, ST = L.STARS;

    // ---------------------------------------------------------------- langit
    const uniforms = THREE.UniformsUtils.clone(Sky.SkyShader.uniforms);
    uniforms.skyScale = { value: SK.SCALE };
    uniforms.nightZenith = { value: new THREE.Vector3(...SK.NIGHT_ZENITH) };
    uniforms.nightHorizon = { value: new THREE.Vector3(...SK.NIGHT_HORIZON) };
    uniforms.nightAmount = { value: 0 };
    uniforms.belowColor = { value: new THREE.Color() };          // = warna kabut (linear), dekat cakrawala
    uniforms.groundColor = { value: new THREE.Color() };         // tanah tersinari (linear), menunduk curam
    const skyMat = makeSkyMaterial(uniforms, 1);
    const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), skyMat);
    sky.name = 'langit';
    sky.frustumCulled = false;
    sky.renderOrder = SKY_ORDER;
    sky.onBeforeRender = (r, s, cam) => { sky.position.copy(cam.position); sky.updateMatrixWorld(); };

    const stars = makeStars(ST.COUNT);
    stars.frustumCulled = false;
    stars.matrixAutoUpdate = false;
    stars.renderOrder = SKY_ORDER + 1;
    const _eq = new THREE.Matrix4();
    const _scale = new THREE.Matrix4().makeScale(10, 10, 10);
    stars.onBeforeRender = (r, s, cam) => {
        stars.matrix.copy(_eq).premultiply(_t.makeTranslation(cam.position.x, cam.position.y, cam.position.z));
        stars.matrixWorld.copy(stars.matrix);
    };
    const _t = new THREE.Matrix4();

    const moon = makeMoon();
    moon.frustumCulled = false;
    moon.matrixAutoUpdate = false;
    moon.renderOrder = SKY_ORDER + 2;
    const _mBasis = new THREE.Matrix4();
    const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3();
    const MOON_R = 10;
    const moonSize = 2 * MOON_R * Math.tan((M.SIZE_DEG / 2) * RAD);
    moon.onBeforeRender = (r, s, cam) => {
        const f = time.moon.direction;
        _u.set(0, 1, 0).addScaledVector(f, -f.y);
        if (_u.lengthSq() < 1e-6) _u.set(0, 0, -1);
        _u.normalize();
        _r.crossVectors(f, _u).normalize();
        _n.copy(f).negate();
        _mBasis.makeBasis(_r, _u, _n).scale(_v.set(moonSize, moonSize, 1));
        _mBasis.setPosition(_v.copy(cam.position).addScaledVector(f, MOON_R));
        moon.matrix.copy(_mBasis);
        moon.matrixWorld.copy(_mBasis);
    };
    const _v = new THREE.Vector3();

    for (const o of [sky, stars, moon]) { o.raycast = () => {}; o.userData.noCollide = true; o.castShadow = false; o.receiveShadow = false; }
    const group = new THREE.Group();
    group.name = 'langit_sistem';
    group.add(sky, stars, moon);
    scene.add(group);

    // ---------------------------------------------------------------- env map (scene langit kecil → PMREM)
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), makeSkyMaterial(uniforms, 0));
    envSky.frustumCulled = false;
    const groundMat = new THREE.MeshBasicMaterial({ color: 0x333333 });
    const envGround = new THREE.Mesh(new THREE.CircleGeometry(40, 32).rotateX(-Math.PI / 2), groundMat);
    envGround.position.y = -0.6;
    envScene.add(envSky, envGround);
    const cubeRT = new THREE.WebGLCubeRenderTarget(E.SIZE, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cubeCam = new THREE.CubeCamera(0.1, 100, cubeRT);
    envScene.add(cubeCam);
    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT = null;
    let envOn = true;                    // pengaturan pengguna (intensitas 0 bila mati: tanpa kompilasi ulang)
    let envAllowed = true;               // preset (Rendah = scene.environment null; ganti preset memang mengompilasi ulang)
    let envDirty = true;
    let lastEnvT = -1e9;
    let envUpdates = 0, lastEnvMs = 0;
    const envSunDir = new THREE.Vector3(0, -1, 0), envMoonDir = new THREE.Vector3(0, -1, 0);

    function renderEnv() {
        const t0 = performance.now();
        const planes = renderer.clippingPlanes;
        renderer.clippingPlanes = [];               // denah: jangan buat varian shader terpotong untuk scene env
        cubeCam.update(renderer, envScene);
        if (!envRT) envRT = pmrem.fromCubemap(cubeRT.texture);
        else pmrem.fromCubemap(cubeRT.texture, envRT);
        renderer.clippingPlanes = planes;
        envSunDir.copy(time.sun.direction);
        envMoonDir.copy(time.moon.direction);
        lastEnvT = performance.now() / 1000;
        envDirty = false;
        envUpdates++;
        lastEnvMs = performance.now() - t0;
    }

    function updateEnv(force) {
        if (!envAllowed || !envOn) return false;
        const moved = envSunDir.angleTo(time.sun.direction) > E.MIN_DEG * RAD
            || (time.sun.altitude < 0 && envMoonDir.angleTo(time.moon.direction) > E.MIN_DEG * RAD);
        const now = performance.now() / 1000;
        if (!force && !envDirty && !moved) return false;
        if (!force && now - lastEnvT < E.MIN_INTERVAL) return false;
        renderEnv();
        return true;
    }

    // ---------------------------------------------------------------- status
    const lightDir = new THREE.Vector3(0, 1, 0);
    let exposure = 1, exposureTarget = 1, snapExposure = true;
    let hemiBase = hemi.intensity;
    let indoorSmooth = 0;
    const HI = L.HEMI_INDOOR;
    const unitLum = (c) => c.multiplyScalar(1 / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
    const _hiSkyTint = unitLum(new THREE.Color().setRGB(...HI.SKY_TINT, THREE.LinearSRGBColorSpace));
    const _hiGroundTint = unitLum(new THREE.Color().setRGB(...HI.GROUND_TINT, THREE.LinearSRGBColorSpace));
    const _hiSky = new THREE.Color(), _hiGround = new THREE.Color();
    const st = { sunAlt: 0, moonAlt: 0, isSun: true, intensity: 0, kelvin: 0, mix: 1, night: 0, starOpacity: 0, envIntensity: 0, exposure: 1, exposureTarget: 1, indoor: 0 };
    const _arr = [];
    const _c = new THREE.Color(), _c2 = new THREE.Color();

    function setRGB(color, rgb) { color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace); }

    function update(dt = 0) {
        const sunAlt = time.sun.altitude * DEG;
        const moonAlt = time.moon.altitude * DEG;
        const moonFrac = time.moon.fraction;
        const moonUp = smoothstep(M.ALT_FADE[0], M.ALT_FADE[1], moonAlt);
        st.sunAlt = sunAlt; st.moonAlt = moonAlt;

        // langit
        curve(SK.TABLE, sunAlt, _arr);
        uniforms.turbidity.value = _arr[0];
        uniforms.rayleigh.value = _arr[1];
        uniforms.mieCoefficient.value = _arr[2];
        uniforms.mieDirectionalG.value = _arr[3];
        uniforms.sunPosition.value.copy(time.sun.direction).multiplyScalar(SUN_DIST);
        const night = 1 - smoothstep(SK.NIGHT_FULL, SK.NIGHT_FROM, sunAlt);
        uniforms.nightAmount.value = night * (1 + SK.NIGHT_MOON * moonFrac * moonUp);
        st.night = night;

        // satu DirectionalLight: matahari ↔ bulan
        const mix = smoothstep(L.SWITCH.MOON_BELOW, L.SWITCH.SUN_ABOVE, sunAlt);    // 1 = matahari
        const isSun = mix >= 0.5;
        let src, I;
        if (isSun) {
            src = time.sun;
            I = curve(L.SUN_INTENSITY, sunAlt) * (mix < 1 ? 2 * mix - 1 : 1);
            st.kelvin = curve(L.SUN_KELVIN, sunAlt);
            kelvinColor(st.kelvin, sun.color);
        } else {
            src = time.moon;
            I = M.INTENSITY * moonFrac * moonUp * (1 - 2 * mix);
            st.kelvin = M.KELVIN;
            kelvinColor(M.KELVIN, sun.color, { desaturate: M.DESATURATE, tint: M.TINT });
        }
        sun.intensity = I;
        st.isSun = isSun; st.intensity = I; st.mix = mix;
        directionFromAltAz(Math.max(src.apparentAltitude, L.LIGHT_MIN_ALT * RAD), src.azimuth, time.rotationDeg, lightDir);
        // posisi & frustum cahaya diatur shadows.js (L3): dipas ke zona, diperbarui per 0,25°
        sun.position.copy(sun.target.position).addScaledVector(lightDir, L.LIGHT_DISTANCE);
        sun.updateMatrixWorld();

        // hemisphere (denah: × userData.boost)
        // cahaya bulan di hemisphere ikut kurva langit malam (+2°…−10°), bukan jendela ganti matahari↔bulan yang sempit
        hemiBase = curve(L.HEMI_INTENSITY, sunAlt) + L.HEMI_NIGHT_MOON * moonFrac * moonUp * night;
        hemi.intensity = hemiBase * (hemi.userData.boost || 1);
        setRGB(hemi.color, curve(L.HEMI_SKY, sunAlt, _arr));
        setRGB(hemi.groundColor, curve(L.HEMI_GROUND, sunAlt, _arr));

        // kabut & latar
        curve(L.FOG, sunAlt, _arr);
        if (scene.fog) setRGB(scene.fog.color, _arr);
        if (scene.background && scene.background.isColor) setRGB(scene.background, _arr);
        setRGB(uniforms.belowColor.value, _arr);

        // tanah tersinari (Lambert: albedo × irradiance / π): tanah scene env + langit di bawah cakrawala
        const sunOnGround = isSun ? I * Math.max(0, Math.sin(time.sun.apparentAltitude)) : I * Math.max(0, Math.sin(time.moon.apparentAltitude));
        _c.copy(hemi.color).multiplyScalar(hemiBase).add(_c2.copy(sun.color).multiplyScalar(sunOnGround)).multiply(GROUND_ALBEDO).multiplyScalar(1 / Math.PI);
        groundMat.color.copy(_c);
        uniforms.groundColor.value.copy(_c);

        // bintang & bulan
        const starVis = smoothstep(ST.SUN_VISIBLE, ST.SUN_FULL, sunAlt);
        st.starOpacity = starVis * (1 - ST.MOON_WASH * moonFrac * moonUp);
        stars.material.uniforms.uOpacity.value = st.starOpacity;
        stars.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
        stars.visible = st.starOpacity > 0.002;
        if (stars.visible) {
            const lst = localSiderealTime(time.dateValue, time.lon);
            equatorialToScene(time.lat * RAD, lst, time.rotationDeg, _eq).multiply(_scale);
        }
        const moonOpacity = moonUp * (0.3 + 0.7 * smoothstep(6, -6, sunAlt));
        moon.material.uniforms.uOpacity.value = moonOpacity;
        moon.visible = moonOpacity > 0.002 && moonFrac > 0.01;
        if (moon.visible) {
            const chi = time.moon.angle - time.moon.parallacticAngle;      // sudut zenit tepi terang (berlawanan jarum jam)
            const phi = time.moon.phase * 2 * Math.PI;
            const s = Math.abs(Math.sin(phi));
            moon.material.uniforms.uLight.value.set(-Math.sin(chi) * s, Math.cos(chi) * s, -Math.cos(phi)).normalize();
        }

        // env map
        const mode = getMode ? getMode() : 'play';
        const kind = mode === 'play' && getZoneKind ? getZoneKind() : 'luar';
        const indoor = X.FACTOR[kind] ?? 0;
        st.indoor = indoor;
        st.envIntensity = envAllowed && envOn ? curve(E.INTENSITY, sunAlt) * (1 - indoor * (1 - E.INDOOR)) : 0;
        scene.environmentIntensity = st.envIntensity;
        updateEnv(false);

        // pantulan dalam ruangan (L4): hemisphere dinetralkan + plafon menerima pantulan lantai, sesuai faktor dalam
        // ruangan yang dihaluskan (tanah halaman & env map di atas sudah dihitung dengan warna luar)
        if (snapExposure) indoorSmooth = indoor;
        else if (dt > 0) indoorSmooth += (indoor - indoorSmooth) * (1 - Math.exp(-dt / X.TAU));
        st.indoorSmooth = indoorSmooth;
        const mixK = indoorSmooth * HI.MIX;
        if (mixK > 0) {
            const ys = 0.2126 * hemi.color.r + 0.7152 * hemi.color.g + 0.0722 * hemi.color.b;
            hemi.color.lerp(_hiSky.copy(_hiSkyTint).multiplyScalar(ys * HI.LEVEL), mixK);
            hemi.groundColor.lerp(_hiGround.copy(_hiGroundTint).multiplyScalar(ys * HI.LEVEL * HI.FLOOR_BOUNCE), mixK);
        }

        // exposure + adaptasi mata
        exposureTarget = curve(X.OUTDOOR, sunAlt) * (1 - indoor) + curve(X.INDOOR, sunAlt) * indoor;
        if (snapExposure || !(dt > 0)) { if (snapExposure) exposure = exposureTarget; snapExposure = false; }
        else exposure += (exposureTarget - exposure) * (1 - Math.exp(-dt / X.TAU));
        renderer.toneMappingExposure = exposure;
        st.exposure = exposure; st.exposureTarget = exposureTarget;
    }

    // Konteks WebGL hilang → isi render target hilang: buat ulang env map & peta bayangan
    renderer.domElement.addEventListener('webglcontextrestored', () => { envDirty = true; lastEnvT = -1e9; requestShadowUpdate(); });

    function setEnvAllowed(on) {
        envAllowed = !!on;
        if (envAllowed) { if (!envRT) renderEnv(); scene.environment = envRT.texture; envDirty = true; }
        else scene.environment = null;
    }

    update(0);
    renderEnv();
    scene.environment = envRT.texture;

    return {
        sky, stars, moon, uniforms, envScene, cubeRT,
        get envTexture() { return envRT ? envRT.texture : null; },
        get hemiBase() { return hemiBase; },
        get exposure() { return exposure; },
        get state() { return st; },
        get envUpdates() { return envUpdates; },
        get lastEnvMs() { return lastEnvMs; },
        get envActive() { return envAllowed && envOn; },
        lightDir,
        update,
        // paksa env map & bayangan sekarang, exposure langsung ke target (screenshot, alat ukur)
        settle() { update(0); if (envAllowed && envOn) renderEnv(); snapExposure = true; update(0); requestShadowUpdate(); },
        // L6 pengukur terang: simpan/kembalikan adaptasi mata (exposure & faktor dalam ruangan yang dihaluskan), supaya
        // pengukuran sesaat tidak membuat exposure pemain melompat
        adaptState() { return { exposure, indoorSmooth }; },
        restoreAdapt(s) { exposure = s.exposure; indoorSmooth = s.indoorSmooth; snapExposure = false; update(0); },
        setEnvEnabled(on) { envOn = !!on; if (envOn) envDirty = true; },
        setEnvAllowed,
        renderEnv,
    };
}
