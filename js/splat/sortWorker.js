// Step 4 (F6c): Web Worker pengurut splat (counting sort 16-bit, js/splat/splatMath.js › sortBackToFront).
// Pesan masuk:
//   { type: 'init', gen, positions: Float32Array(3n), count }      posisi disalin sekali per data/batas preset
//   { type: 'sort', gen, id, row: [m2, m6, m10, m14], near }        baris z matriks model-view
//   { type: 'recycle', gen, order }                                  buffer urutan dikembalikan (tanpa alokasi ulang)
// Pesan keluar: { type: 'sorted', gen, id, order: Uint32Array(n) (transfer), count, ms }
import { sortBackToFront, SORT_BITS } from './splatMath.js';

let gen = -1, pos = null, n = 0, depth = null, keys = null, pool = [];
const counts = new Uint32Array(1 << SORT_BITS);

self.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'init') {
        gen = m.gen; pos = m.positions; n = m.count;
        depth = new Float32Array(n); keys = new Uint16Array(n); pool = [];
    } else if (m.type === 'recycle') {
        if (m.gen === gen && m.order && m.order.length === n) pool.push(m.order);
    } else if (m.type === 'sort') {
        if (m.gen !== gen || !pos) return;
        const t0 = performance.now();
        const out = pool.pop() || new Uint32Array(n);
        const count = sortBackToFront(pos, n, m.row, m.near, out, depth, keys, counts);
        self.postMessage({ type: 'sorted', gen, id: m.id, order: out, count, ms: performance.now() - t0 }, [out.buffer]);
    }
};
