// Uji & tolok ukur planner tata letak di Node (tanpa browser).
// Pemakaian: node tools/planner_bench.mjs [--fixture tools/fixtures/planner.json] [--seeds 200] [--room 02]
// Fixture = fitur kamar + dimensi aset, diekspor dari halaman (window.__kos.plannerFixture()).
import { readFileSync } from 'node:fs';
import { planRoom } from '../js/world/layoutPlanner.js';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const fx = JSON.parse(readFileSync(opt('--fixture', 'tools/fixtures/planner.json'), 'utf8'));
const N = +opt('--seeds', 200);
const rooms = fx.rooms || [{ number: fx.features.number, features: fx.features }];
const only = opt('--room', null);

let fail = 0;
for (const room of rooms) {
    if (only && room.number !== only) continue;
    const ms = [], types = {}, invalid = [], terms = { hard: 0, clearance: 0, wall: 0, relation: 0, access: 0, balance: 0 };
    let attempts = 0, unreach = 0, bfs = 0;
    for (let s = 0; s < N; s++) {
        const seed = 1000 + s * 7919;
        const p = planRoom(room.features, fx.catalog, seed);
        ms.push(p.ms);
        types[p.type] = (types[p.type] || 0) + 1;
        attempts += p.attempts;
        bfs += p.bfs;
        if (!p.valid) invalid.push(seed);
        if (p.terms.access > 0) unreach++;
        for (const k of Object.keys(terms)) terms[k] += p.terms[k] / N;
    }
    // determinisme: seed sama → hasil sama
    const a = planRoom(room.features, fx.catalog, 4242), b = planRoom(room.features, fx.catalog, 4242);
    const det = JSON.stringify(a.items) === JSON.stringify(b.items);
    ms.sort((x, y) => x - y);
    const med = ms[Math.floor(N / 2)], p95 = ms[Math.floor(N * 0.95)], max = ms[N - 1];
    console.log(`kamar ${room.number}: ${N} seed · valid ${N - invalid.length}/${N} · rata-rata percobaan ${(attempts / N).toFixed(2)} · ` +
        `ms median ${med.toFixed(1)} p95 ${p95.toFixed(1)} maks ${max.toFixed(1)} · BFS/run ${(bfs / N).toFixed(0)} · akses tak penuh ${unreach} · deterministik ${det}`);
    console.log(`  tipe ${JSON.stringify(types)} · suku rata-rata ${Object.entries(terms).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ')}`);
    if (invalid.length) console.log(`  tidak valid (fallback preset): ${invalid.slice(0, 10).join(', ')}`);
    if (!det || invalid.length > N * 0.02) fail++;
}
process.exit(fail ? 1 : 0);
