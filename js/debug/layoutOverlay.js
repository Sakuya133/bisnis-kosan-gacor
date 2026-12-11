import { CONFIG } from '../config.js';
import { labelFor } from '../interact/labels.js';

// Overlay denah 2D (tombol L) untuk kamar tempat pemain berada (atau kamar terdekat): footprint perabot, zona
// terlarang, pita clearance, peta BFS aksesibilitas, titik akses, dan tabel suku biaya planner.
// Utara (z kecil) di atas, koridor (timur) di kanan.

const COLORS = {
    bed: '#e9a96b', nightstand: '#b98c5f', headboard: '#7b5236', wardrobe: '#8d6e63', desk: '#c9a06e',
    chair: '#b0bec5', shelf: '#795548', ac: '#90caf9',
};
const ZONE_STYLE = {
    door_swing: ['rgba(229,57,53,0.30)', '#ef5350'],
    door_clear: ['rgba(255,152,0,0.28)', '#ffa726'],
    opening: ['rgba(236,64,122,0.14)', '#ec407a'],
    window: ['rgba(30,136,229,0.22)', '#42a5f5'],
    window_opening: ['rgba(3,169,244,0.16)', '#29b6f6'],
    obstacle: ['rgba(171,71,188,0.35)', '#ba68c8'],
};
const TERM_LABEL = {
    hard: 'hard (tabrakan, batas, zona)', clearance: 'clearance', wall: 'tempel dinding',
    relation: 'relasi', access: 'aksesibilitas (BFS)', balance: 'keseimbangan',
};
const KIND_LABEL = {
    door_swing: 'ayunan pintu', door_clear: 'depan pintu', opening: 'bukaan', window: 'jendela',
    window_opening: 'jendela', obstacle: '',
};

export function createLayoutOverlay(world, getPlayerPos) {
    const W = CONFIG.LAYOUT.WEIGHTS;
    const wrap = document.createElement('div');
    wrap.id = 'layout-overlay';
    wrap.hidden = true;
    const canvas = document.createElement('canvas');
    canvas.width = 440; canvas.height = 700;
    wrap.appendChild(canvas);
    document.body.appendChild(wrap);
    const g = canvas.getContext('2d');

    let visible = false, timer = 0, last = '';
    const playerPos = { x: 0, z: 0 };

    function roomAt(p) {
        let best = null, bestD = Infinity;
        for (const rg of world.roomGroups) {
            const f = rg.features;
            if (!f) continue;
            const lx = p.x - rg.group.position.x, lz = p.z - rg.group.position.z;
            const dx = Math.max(f.bounds.minX - lx, 0, lx - f.bounds.maxX);
            const dz = Math.max(f.bounds.minZ - lz, 0, lz - f.bounds.maxZ);
            const d = Math.hypot(dx, dz);
            if (d < bestD) { bestD = d; best = rg; }
        }
        return best;
    }

    function draw(rg, opts = {}) {
        const plan = rg && rg.plan;
        g.clearRect(0, 0, canvas.width, canvas.height);   // latar semi-transparan: tanpa clear, gambar lama membayang
        g.fillStyle = 'rgba(12,14,18,0.92)';
        g.fillRect(0, 0, canvas.width, canvas.height);
        if (!plan) { g.fillStyle = '#fff'; g.fillText('Belum ada rencana', 16, 24); return; }
        const b = plan.debug.bounds;
        const PW = canvas.width - 40, PH = 430;
        const k = Math.min(PW / (b.maxX - b.minX), PH / (b.maxZ - b.minZ));
        const ox = 20 + (PW - (b.maxX - b.minX) * k) / 2, oy = 40;
        const X = (x) => ox + (x - b.minX) * k, Z = (z) => oy + (z - b.minZ) * k;

        // judul
        g.fillStyle = '#fff';
        g.font = 'bold 15px system-ui, sans-serif';
        g.fillText(`Denah kamar ${rg.def.number} · ${plan.type}${plan.preset ? ' (preset)' : ''}`, 16, 24);

        // peta BFS
        const gr = plan.debug.grid;
        for (let kk = 0; kk < gr.nz; kk++) {
            for (let i = 0; i < gr.nx; i++) {
                const c = kk * gr.nx + i;
                if (gr.reach[c]) g.fillStyle = 'rgba(102,187,106,0.28)';
                else if (gr.cells[c]) g.fillStyle = 'rgba(255,255,255,0.07)';
                else continue;
                g.fillRect(X(gr.minX + i * gr.G), Z(gr.minZ + kk * gr.G), gr.G * k + 0.5, gr.G * k + 0.5);
            }
        }
        // zona
        g.font = '10px system-ui, sans-serif';
        for (const zn of plan.debug.zones) {
            const [fill, stroke] = ZONE_STYLE[zn.kind] || ['rgba(255,255,255,0.1)', '#fff'];
            g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 1;
            g.fillRect(X(zn.minX), Z(zn.minZ), (zn.maxX - zn.minX) * k, (zn.maxZ - zn.minZ) * k);
            g.strokeRect(X(zn.minX), Z(zn.minZ), (zn.maxX - zn.minX) * k, (zn.maxZ - zn.minZ) * k);
        }
        // pita clearance
        g.setLineDash([4, 3]);
        g.strokeStyle = '#fdd835';
        for (const it of plan.items) for (const s of it.strips || []) g.strokeRect(X(s[0]), Z(s[2]), (s[1] - s[0]) * k, (s[3] - s[2]) * k);
        g.setLineDash([]);
        // perabot (yang tempel tinggi digambar transparan)
        for (const it of plan.items) {
            const high = it.y > 1.0;
            const x0 = X(it.cx - it.hx), z0 = Z(it.cz - it.hz), w = it.hx * 2 * k, h = it.hz * 2 * k;
            g.globalAlpha = high ? 0.45 : 0.9;
            g.fillStyle = COLORS[it.cat] || '#ccc';
            g.fillRect(x0, z0, w, h);
            g.globalAlpha = 1;
            g.strokeStyle = high ? 'rgba(255,255,255,0.6)' : '#1b1b1b';
            g.setLineDash(high ? [3, 2] : []);
            g.strokeRect(x0, z0, w, h);
            g.setLineDash([]);
            // panah depan
            const a = (it.rot * Math.PI) / 180, fx = Math.sin(a), fz = Math.cos(a);
            const cx = X(it.cx), cz = Z(it.cz);
            const tipX = cx + fx * (Math.abs(fx) * it.hx + Math.abs(fz) * it.hz) * k * 0.85;
            const tipZ = cz + fz * (Math.abs(fx) * it.hx + Math.abs(fz) * it.hz) * k * 0.85;
            g.strokeStyle = '#111'; g.lineWidth = 2;
            g.beginPath(); g.moveTo(cx, cz); g.lineTo(tipX, tipZ); g.stroke();
            g.lineWidth = 1;
            g.fillStyle = '#111';
            g.font = '10px system-ui, sans-serif';
            const label = labelFor(it.asset).replace('Meja Belajar', 'Meja').replace('Panel Kepala Ranjang', 'Panel');
            g.fillText(label, x0 + 2, z0 + 11 > z0 + h ? z0 + h - 1 : z0 + 11);
        }
        // dinding
        g.strokeStyle = '#eceff1'; g.lineWidth = 3;
        g.strokeRect(X(b.minX), Z(b.minZ), (b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k);
        g.lineWidth = 1;
        g.fillStyle = '#b0bec5'; g.font = 'bold 11px system-ui, sans-serif';
        g.fillText('U', X((b.minX + b.maxX) / 2) - 3, Z(b.minZ) - 6);
        g.fillText('koridor →', X(b.maxX) - 58, Z(b.maxZ) + 14);
        // titik masuk & target akses
        const e = plan.debug.entry;
        g.fillStyle = '#66bb6a';
        g.beginPath(); g.arc(X(e[0]), Z(e[1]), 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.font = '10px system-ui, sans-serif';
        g.fillText('masuk', X(e[0]) - 34, Z(e[1]) + 3);
        for (const t of plan.debug.targets) {
            for (const p of t.pts) {
                g.fillStyle = t.reached ? '#43a047' : '#e53935';
                g.beginPath(); g.arc(X(p[0]), Z(p[1]), 3.5, 0, Math.PI * 2); g.fill();
            }
        }
        // pemain
        if (opts.player) {
            g.fillStyle = '#ffeb3b';
            g.beginPath(); g.arc(X(opts.player[0]), Z(opts.player[1]), 4, 0, Math.PI * 2); g.fill();
        }

        // tabel suku biaya
        let y = oy + (b.maxZ - b.minZ) * k + 34;
        g.font = 'bold 12px system-ui, sans-serif';
        g.fillStyle = '#fff';
        g.fillText('Suku biaya', 16, y); g.fillText('nilai', 230, y); g.fillText(`× bobot`, 290, y); g.fillText('= biaya', 360, y);
        g.font = '12px ui-monospace, monospace';
        for (const key of Object.keys(TERM_LABEL)) {
            y += 17;
            const raw = plan.terms[key] || 0, wv = plan.weighted[key] || 0;
            g.fillStyle = key === 'hard' && raw > 1e-9 ? '#ef5350' : '#cfd8dc';
            g.fillText(TERM_LABEL[key], 16, y);
            g.fillText(raw.toFixed(3), 230, y);
            g.fillText(`× ${W[key]}`, 290, y);
            g.fillText(wv.toFixed(2), 360, y);
        }
        y += 20;
        g.fillStyle = '#fff'; g.font = 'bold 12px ui-monospace, monospace';
        g.fillText('total', 16, y); g.fillText(plan.total.toFixed(2), 360, y);
        g.font = '11px system-ui, sans-serif'; g.fillStyle = '#b0bec5';
        y += 20;
        if (plan.preset) {
            g.fillText(plan.fallback ? `FALLBACK preset: planner gagal (seed ${plan.failedSeed}, hard ${plan.failedTerms.hard.toFixed(3)})` : 'Mode preset (slot dari layouts.json)', 16, y);
        } else {
            g.fillText(`seed ${plan.seed}${plan.seedUsed !== plan.seed ? ` → ${plan.seedUsed}` : ''} · percobaan ${plan.attempts} · ${plan.ms.toFixed(1)} ms`, 16, y);
            y += 15;
            g.fillText(`iterasi ${plan.iterations} · diterima ${plan.accepted} · BFS ${plan.bfs} · ditolak dini ${plan.earlyRejects}`, 16, y);
        }
        y += 15;
        const reached = plan.debug.targets.filter((t) => t.reached).length;
        g.fillText(`titik akses terjangkau ${reached}/${plan.debug.targets.length} · hijau = area terjangkau dari pintu`, 16, y);
    }

    function refresh(force = false) {
        if (!visible && !force) return;
        const p = getPlayerPos(playerPos);
        const rg = roomAt(p);
        if (!rg) return;
        const lx = p.x - rg.group.position.x, lz = p.z - rg.group.position.z;
        const key = `${rg.def.number}|${rg.plan && rg.plan.seedUsed}|${rg.plan && rg.plan.total}|${lx.toFixed(1)}|${lz.toFixed(1)}`;
        if (key === last && !force) return;
        last = key;
        draw(rg, { player: [lx, lz] });
    }

    return {
        canvas,
        draw,
        refresh,
        get visible() { return visible; },
        toggle(force) {
            visible = force === undefined ? !visible : !!force;
            wrap.hidden = !visible;
            if (visible) refresh(true);
            return visible;
        },
        update(dt) {
            if (!visible) return;
            timer += dt;
            if (timer >= 0.2) { timer = 0; refresh(); }
        },
    };
}
