#!/usr/bin/env python3
"""PLY Gaussian splat (3DGS / Scaniverse "Export Model → PLY") → .splat 32 byte per splat.

Step 4 (F6b). Hanya butuh numpy. Hasilnya byte-per-byte sama dengan convert.py antimatter15/splat (MIT,
https://github.com/antimatter15/splat), tetapi tervektorisasi (convert.py memproses satu splat per iterasi Python).

Layout .splat (little-endian, tanpa header), diverifikasi terhadap convert.py dan main.js antimatter15:
  byte  0–11  posisi x, y, z            float32 × 3
  byte 12–23  skala sx, sy, sz          float32 × 3   (= exp(scale_i) dari PLY; PLY menyimpan log-skala)
  byte 24–27  warna r, g, b, a          uint8 × 4     (rgb = 0,5 + SH_C0 · f_dc_i; a = sigmoid(opacity); × 255, clip, potong)
  byte 28–31  rotasi w, x, y, z         uint8 × 4     (kuaternion PLY rot_0..3 = w, x, y, z, dinormalisasi, × 128 + 128)
Urutan splat: menurun menurut exp(scale_0 + scale_1 + scale_2) · sigmoid(opacity) (volume × opasitas), seperti
convert.py, sehingga memotong N splat pertama (batas preset kualitas) membuang splat yang paling tidak berpengaruh.
Koefisien SH tingkat tinggi (f_rest_*) tidak dipakai format .splat (warna tidak bergantung arah pandang).

Pemakaian:
  python3 tools/ply_to_splat.py scan.ply -o assets/splat/kamar01.splat
  python3 tools/ply_to_splat.py scan.ply -o out.splat --max 600000        # simpan 600 rb splat terpenting saja
  python3 tools/ply_to_splat.py --info scan.ply                            # hanya ringkasan header & statistik
"""
import argparse
import sys

import numpy as np

SH_C0 = 0.28209479177387814
ROW = 32
PLY_TYPES = {
    'char': 'i1', 'int8': 'i1', 'uchar': 'u1', 'uint8': 'u1', 'short': 'i2', 'int16': 'i2', 'ushort': 'u2',
    'uint16': 'u2', 'int': 'i4', 'int32': 'i4', 'uint': 'u4', 'uint32': 'u4', 'float': 'f4', 'float32': 'f4',
    'double': 'f8', 'float64': 'f8',
}
REQUIRED = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2',
            'rot_0', 'rot_1', 'rot_2', 'rot_3']


def read_ply_vertices(path):
    """Baca elemen 'vertex' PLY biner menjadi array terstruktur numpy (elemen lain sebelum vertex ikut dilewati)."""
    with open(path, 'rb') as f:
        if f.readline().strip() != b'ply':
            raise ValueError(f'{path}: bukan berkas PLY')
        fmt = None
        elements = []          # [(nama, jumlah, [(prop, dtype)])]
        while True:
            line = f.readline()
            if not line:
                raise ValueError(f'{path}: header PLY tidak diakhiri end_header')
            parts = line.decode('ascii', 'replace').split()
            if not parts or parts[0] in ('comment', 'obj_info'):
                continue
            if parts[0] == 'format':
                fmt = parts[1]
            elif parts[0] == 'element':
                elements.append((parts[1], int(parts[2]), []))
            elif parts[0] == 'property':
                if parts[1] == 'list':
                    raise ValueError(f'{path}: properti list ({parts[-1]}) tidak didukung; splat 3DGS tidak memakainya')
                elements[-1][2].append((parts[2], PLY_TYPES[parts[1]]))
            elif parts[0] == 'end_header':
                break
        if fmt not in ('binary_little_endian', 'binary_big_endian'):
            raise ValueError(f'{path}: format {fmt} tidak didukung (hanya PLY biner, seperti ekspor 3DGS/Scaniverse)')
        end = '<' if fmt == 'binary_little_endian' else '>'
        for name, count, props in elements:
            dt = np.dtype([(p, end + t) for p, t in props])
            if name == 'vertex':
                data = np.fromfile(f, dtype=dt, count=count)
                if data.shape[0] != count:
                    raise ValueError(f'{path}: berkas terpotong ({data.shape[0]} dari {count} vertex)')
                return data
            f.seek(dt.itemsize * count, 1)
    raise ValueError(f'{path}: tidak ada elemen vertex')


def to_splat(v, max_count=None):
    """Array vertex PLY → bytes .splat (32 byte per splat), urutan & pembulatan sama dengan convert.py."""
    missing = [k for k in REQUIRED if k not in v.dtype.names]
    if missing:
        raise ValueError('bukan PLY Gaussian splat: kolom hilang ' + ', '.join(missing)
                         + ' (ekspor point cloud biasa tidak bisa dipakai; pilih ekspor splat)')
    f32 = lambda k: np.ascontiguousarray(v[k], dtype=np.float32)
    s0, s1, s2, op = f32('scale_0'), f32('scale_1'), f32('scale_2'), f32('opacity')
    order = np.argsort(-np.exp(s0 + s1 + s2) / (1 + np.exp(-op)))
    if max_count is not None:
        order = order[:max_count]
    n = order.shape[0]
    out = np.empty((n, ROW), dtype=np.uint8)
    pos = np.stack([f32('x'), f32('y'), f32('z')], axis=1)[order]
    scl = np.exp(np.stack([s0, s1, s2], axis=1)[order])
    out[:, 0:12] = pos.view(np.uint8).reshape(n, 12)
    out[:, 12:24] = scl.astype(np.float32).view(np.uint8).reshape(n, 12)
    # warna: convert.py menghitung per splat dengan skalar numpy (float64 di numpy 1.x); di sini float64 juga,
    # supaya pembulatan ke uint8 identik
    dc = np.stack([v['f_dc_0'], v['f_dc_1'], v['f_dc_2']], axis=1)[order].astype(np.float32).astype(np.float64)
    rgb = 0.5 + SH_C0 * dc
    alpha = 1 / (1 + np.exp(-op[order].astype(np.float64)))
    color = np.concatenate([rgb, alpha[:, None]], axis=1)
    out[:, 24:28] = (color * 255).clip(0, 255).astype(np.uint8)
    rot = np.stack([f32('rot_0'), f32('rot_1'), f32('rot_2'), f32('rot_3')], axis=1)[order]
    norm = np.linalg.norm(rot, axis=1, keepdims=True).astype(np.float32)
    out[:, 28:32] = ((rot / norm) * 128 + 128).clip(0, 255).astype(np.uint8)
    return out.tobytes()


def info(v):
    p = np.stack([v['x'], v['y'], v['z']], axis=1)
    lines = [f'{v.shape[0]:,} splat · kolom: {", ".join(v.dtype.names[:12])}{" …" if len(v.dtype.names) > 12 else ""}'
             f' ({len(v.dtype.names)} kolom)']
    lines.append(f'kotak batas min {np.round(p.min(0), 3).tolist()} max {np.round(p.max(0), 3).tolist()}')
    if 'scale_0' in v.dtype.names:
        s = np.exp(np.stack([v['scale_0'], v['scale_1'], v['scale_2']], axis=1).astype(np.float64)).max(1)
        a = 1 / (1 + np.exp(-v['opacity'].astype(np.float64)))
        lines.append(f'skala terbesar per splat: median {np.median(s):.4f}, p99 {np.percentile(s, 99):.4f}; '
                     f'opasitas median {np.median(a):.2f}')
    return '\n'.join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description='PLY Gaussian splat → .splat (32 byte/splat, format antimatter15)')
    ap.add_argument('ply')
    ap.add_argument('-o', '--output', help='berkas .splat keluaran')
    ap.add_argument('--max', type=int, default=None, help='simpan hanya N splat terpenting (volume × opasitas)')
    ap.add_argument('--info', action='store_true', help='cetak ringkasan saja')
    a = ap.parse_args(argv)
    v = read_ply_vertices(a.ply)
    print(info(v))
    if a.info:
        return 0
    if not a.output:
        ap.error('butuh -o/--output (atau --info)')
    data = to_splat(v, a.max)
    with open(a.output, 'wb') as f:
        f.write(data)
    print(f'→ {a.output}: {len(data) // ROW:,} splat, {len(data) / 1e6:.1f} MB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
