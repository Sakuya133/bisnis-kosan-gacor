import Stats from 'three/addons/libs/stats.module.js';
import { CONFIG } from '../config.js';

// Probe performa: tiap CONFIG.DEBUG.PERF_INTERVAL detik mencatat fps rata-rata, draw call,
// segitiga, jumlah PointLight aktif, dan rincian waktu CPU per bagian (fisika, interaksi, render…).
// Panel ditampilkan/sembunyikan dengan F3. Riwayat bisa dibaca dari window.__kos.probe.
export function createPerfProbe(renderer, scene) {
    const interval = CONFIG.DEBUG.PERF_INTERVAL;
    const history = [];
    let frames = 0;
    let elapsed = 0;
    let worstFrame = 0;
    const marks = new Map();
    let last = null;

    const panel = document.createElement('div');
    panel.id = 'perf-panel';
    panel.hidden = true;
    const text = document.createElement('pre');
    text.className = 'perf-text';
    text.textContent = 'mengukur…';
    const stats = new Stats();
    stats.dom.style.position = 'relative';
    panel.append(stats.dom, text);
    document.body.appendChild(panel);

    function countLights() {
        let n = 0;
        scene.traverse((o) => { if (o.isPointLight && o.visible && o.intensity > 0) n++; });
        return n;
    }

    function render() {
        if (!last) return;
        const fmt = (n) => n.toLocaleString('id-ID');
        const breakdown = Object.entries(last.cpu).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ');
        text.textContent =
            `FPS ${last.fps.toFixed(1)}  (frame terburuk ${last.worstMs.toFixed(1)} ms)\n` +
            `draw call ${fmt(last.calls)}  ·  segitiga ${fmt(last.triangles)}\n` +
            `PointLight aktif ${last.pointLights}  ·  pixel ratio ${last.pixelRatio.toFixed(2)}\n` +
            `CPU ms/frame: ${breakdown || '-'}\n` +
            `geometri ${last.geometries}  ·  tekstur ${last.textures}  ·  program ${last.programs}`;
    }

    const probe = {
        history,
        panel,
        get visible() { return !panel.hidden; },
        toggle(force) {
            panel.hidden = force === undefined ? !panel.hidden : !force;
            return !panel.hidden;
        },
        // Tambahkan waktu (ms) untuk satu bagian pada frame ini.
        mark(name, ms) { marks.set(name, (marks.get(name) || 0) + ms); },
        // Panggil sekali per frame setelah render.
        frame(dt) {
            frames++;
            elapsed += dt;
            worstFrame = Math.max(worstFrame, dt);
            if (!panel.hidden) stats.update();
            if (elapsed < interval) return;
            const info = renderer.info;
            const cpu = {};
            for (const [k, v] of marks) cpu[k] = v / frames;
            last = {
                t: performance.now() / 1000,
                fps: frames / elapsed,
                worstMs: worstFrame * 1000,
                calls: info.render.calls,
                triangles: info.render.triangles,
                pointLights: countLights(),
                pixelRatio: renderer.getPixelRatio(),
                geometries: info.memory.geometries,
                textures: info.memory.textures,
                programs: info.programs ? info.programs.length : 0,
                cpu,
            };
            history.push(last);
            if (history.length > CONFIG.DEBUG.PERF_HISTORY) history.shift();
            frames = 0; elapsed = 0; worstFrame = 0; marks.clear();
            if (!panel.hidden) render();
        },
        snapshot() { return last; },
    };
    return probe;
}
