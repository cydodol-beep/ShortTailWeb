import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Badan hewan dibentuk dengan kode; tidak ada berkas model atau tekstur yang diunduh.
export const U = 1 / 60;
/** Kode jenis dari pet_wall: sebutannya dan warna standarnya. */
export const KIND: Record<string, [string, string]> = {
  cat: ['Kucing', 'orange'], dog: ['Anjing', 'brown'], horse: ['Kuda', 'darkbrown'], bird: ['Burung', 'green'], rabbit: ['Kelinci', 'white'],
  hamster: ['Hamster', 'cream'], glider: ['Sugar Glider', 'gray'], reptile: ['Reptil', 'green'], other: ['', 'cream'],
};
/** Warna badan dan warna gelapnya. Kodenya harus sama dengan COATS di Backend/src/lib/petTags.ts. */
const COAT: Record<string, [string, string]> = {
  black: ['#3A3634', '#171413'], gray: ['#9A9CA3', '#585A61'], white: ['#F6F2EA', '#C4B8A6'], cream: ['#E8CFA4', '#B08A55'], orange: ['#E2904A', '#8A451B'],
  brown: ['#A9713F', '#5B3621'], darkbrown: ['#6A4128', '#2C1A12'], yellow: ['#F2CB4E', '#B07F1E'], green: ['#7DAA58', '#3E6330'], blue: ['#6FA8D6', '#2F5F8E'],
};

// ---------- tekstur dibuat di browser: warna, normal, roughness
export function noise(n, oct, seed, sx = 1, sy = 1) {
  const o = new Float32Array(n * n); let amp = 1, tot = 0, f = 4;
  const h = (x, y, k) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7 + seed) * 43758.5453; return v - Math.floor(v); };
  for (let k = 0; k < oct; k++) {
    const fx = f * sx, fy = f * sy;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n * fx, v = y / n * fy, i = u | 0, j = v | 0, a = u - i, b = v - j, A = a * a * (3 - 2 * a), B = b * b * (3 - 2 * b), i1 = (i + 1) % fx, j1 = (j + 1) % fy;
      o[y * n + x] += amp * ((h(i, j, k) * (1 - A) + h(i1, j, k) * A) * (1 - B) + (h(i, j1, k) * (1 - A) + h(i1, j1, k) * A) * B);
    }
    tot += amp; amp *= .55; f *= 2;
  }
  return o.map((v) => v / tot);
}
export function tex(n: number, fn: any, srgb = false, rep = [1, 1]) {
  const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const c = fn(i % n, i / n | 0, i); d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4;
  if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t;
}
export const normalOf = (h, n: number, k: number, rep?: number[]) => tex(n, (x, y) => { const dx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * k, dy = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * k, l = Math.hypot(dx, dy, 1); return [(-dx / l * .5 + .5) * 255, (-dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255]; }, false, rep);

/** Pembuat badan dan gerak hewan. `hook` menyambungkan bahannya ke cahaya ruangan, `sunCol` warna cahaya dari belakang. */
export function petMaker({ hook, phone, sunCol }: { hook: any; phone: boolean; sunCol: { value: T.Color } }) {
  const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646)(77);
  const N = 256, hair = noise(N, 4, 9, 2, 12), M = new T.Matrix4(), V = new T.Vector3(), SC = new T.Vector3();
  const TILE = 34;
  /** `style` membentuk otot dan mengatur bulu tiap titik: [dorongan keluar, panjang bulu, otot bahu, otot paha, napas]. `dir`: arah rebah bulu di sepanjang badan. */
  function loft(pts, seg = 26, rad = 16, style?: any, dir = 1) {
    const cv = (k) => { const P = pts.map((p) => p[k]), n = P.length - 1; return (t) => { const f = Math.min(t * n, n - 1e-6), i = f | 0, u = f - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(n, i + 2)]; return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); }; };
    const [X, Y, R, Z] = [0, 1, 2, 3].map(cv), pos = [], uv = [], ix = [], aF = [], aU = [], aM = []; const long = pts.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0), wrap = Math.max(1, Math.round(6.28 * Math.max(...pts.map((p) => p[2])) / TILE));
    for (let i = 0; i <= seg; i++) { const t = i / seg, dx = X(Math.min(1, t + .01)) - X(Math.max(0, t - .01)), dy = Y(Math.min(1, t + .01)) - Y(Math.max(0, t - .01)), l = Math.hypot(dx, dy) || 1, end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, 1 - Math.min(t, 1 - t) * seg / 2), 2))) || .001; for (let j = 0; j <= rad; j++) { const a = j / rad * 6.28318, r = Math.max(.2, R(t)) * end, z = Math.max(.2, Z(t)) * end; let x = X(t) - dy / l * Math.cos(a) * r, y = Y(t) + dx / l * Math.cos(a) * r, zz = Math.sin(a) * z;
        if (style) { const nx = -dy / l * Math.cos(a), ny = dx / l * Math.cos(a), nz = Math.sin(a), q = style(x, y, zz, ny, t); x += nx * q[0] * end; y += ny * q[0] * end; zz += nz * q[0] * end; const fy = dy / l * dir - .4 * Math.abs(nz), fx = dx / l * dir, fl = Math.hypot(fx, fy) || 1; aF.push(fx / fl, fy / fl, 0, q[1]); aU.push(t * long / TILE, j / rad * wrap); aM.push(q[2], q[3], q[4]); }
        pos.push(x * U, y * U, zz * U); uv.push(t, j / rad); } }
    for (let i = 0; i < seg; i++) for (let j = 0; j < rad; j++) { const a = i * (rad + 1) + j, b = a + rad + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); if (style) furAttr(g, aF, aU, aM);
    const n = g.attributes.normal; for (let i = 0; i <= seg; i++) { const a = i * (rad + 1), b = a + rad; V.fromBufferAttribute(n, a).add(SC.fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, V.x, V.y, V.z); n.setXYZ(b, V.x, V.y, V.z); }
    return g;
  }
  function furAttr(g, aF, aU, aM) { g.setAttribute('aF', new T.Float32BufferAttribute(aF, 4)); g.setAttribute('aU', new T.Float32BufferAttribute(aU, 2)); g.setAttribute('aM', new T.Float32BufferAttribute(aM, 3)); return g; }
  const toe = (...q: number[]) => { const g = ball(...(q as [number, number, number, number, number, number]), 8, 6), n = g.attributes.position.count, u = g.attributes.uv; return furAttr(g, Array.from({ length: n }, () => [.8, -.6, 0, .28]).flat(), Array.from({ length: n }, (_, i) => [u.getX(i), u.getY(i) * .5]).flat(), new Array(n * 3).fill(0)); };
  const lobe = (x, y, z, cx, cy, cz, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2 + (Math.abs(z) - cz) ** 2) / (r * r)), ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Bentuk badan tiap jenis: [x, y, z, jari-jari, tonjolan] untuk bahu, paha, dada depan, perut (mengecil), dan rusuk; lalu panjang bulu badan, dada, ekor, dan warna krem di dada.
  const FORM = {
    dog: { sh: [77, 41, 11, 11, 3.8], ha: [34, 41, 11, 12, 4.8], ch: [89, 42, 0, 10, 3], tu: [48, 26, 0, 13, 3.6], ri: [60, 38, 12, 11, 1.3], len: .6, ruff: 1.25, tail: [.9, 1.5], bib: .85, leg: 2 },
    cat: { sh: [76, 37, 9, 9, 2.4], ha: [35, 37, 9, 11, 3.6], ch: [87, 38, 0, 8, 1.2], tu: [52, 24, 0, 12, 2], ri: [60, 34, 10, 10, .8], len: .55, ruff: .7, tail: [.7, .3], bib: .6, leg: 1.5 },
    rabbit: { sh: [74, 28, 10, 9, 1.2], ha: [38, 27, 14, 13, 4], ch: [85, 31, 0, 8, 1.6], tu: [58, 12, 0, 9, 1], ri: [58, 28, 14, 10, .4], len: .8, ruff: .9, tail: [1, .7], bib: .6, leg: 2 },
    hamster: { sh: [72, 30, 16, 10, 1], ha: [42, 28, 18, 12, 1.6], ch: [84, 32, 0, 9, 1.6], tu: [58, 8, 0, 9, 0], ri: [58, 30, 20, 10, 0], len: .75, ruff: .5, tail: [1, 0], bib: .7, leg: 1 },
    glider: { sh: [74, 23, 12, 9, 1.2], ha: [38, 22, 13, 10, 1.8], ch: [88, 27, 0, 8, 1], tu: [56, 11, 0, 9, .6], ri: [56, 23, 16, 10, 0], len: .6, ruff: .6, tail: [1.1, 1.1], bib: .6, leg: 1 },
    other: { sh: [76, 36, 10, 10, 2.5], ha: [35, 36, 10, 11, 3.4], ch: [88, 39, 0, 9, 2], tu: [50, 22, 0, 12, 2.4], ri: [60, 34, 12, 10, .8], len: .75, ruff: .9, tail: [.9, .9], bib: .7, leg: 1.5 },
    horse: { sh: [80, 60, 11, 13, 2.8], ha: [37, 65, 12, 14, 3.6], ch: [92, 66, 0, 9, 2.4], tu: [52, 43, 0, 13, 3], ri: [62, 58, 14, 12, 1], len: .4, ruff: 0, tail: [0, 0], bib: 0, leg: 1 },
    bird: { sh: [70, 46, 10, 9, 1.2], ha: [48, 38, 10, 10, 1], ch: [73, 44, 0, 11, 2], tu: [40, 26, 0, 8, 0], ri: [58, 42, 14, 10, 0], len: .4, ruff: 0, tail: [0, 0], bib: 0, leg: 0 },
    reptile: { sh: [81, 22, 10, 8, 2], ha: [43, 21, 11, 9, 2.2], ch: [90, 25, 0, 7, .6], tu: [62, 12, 0, 9, .8], ri: [62, 22, 13, 9, .8], len: .4, ruff: 0, tail: [0, 0], bib: 0, leg: 0 } };
  const bump = (x, y, z, q) => lobe(x, y, z, q[0], q[1], q[2], q[3]);
  const bodyOf = (f, end) => (x, y, z, ny) => { const sh = bump(x, y, z, f.sh), ha = bump(x, y, z, f.ha), side = z < 0 ? -1 : 1, crease = (q, d) => lobe(x, y, z, q[0] + d, q[1] - 4, q[2] + 1, q[3] * .48) * q[4] * .48;
    return [f.sh[4] * sh + f.ha[4] * ha + f.ch[4] * bump(x, y, z, f.ch) - f.tu[4] * bump(x, y, z, f.tu) + f.ri[4] * bump(x, y, z, f.ri) - crease(f.sh, -10) - crease(f.ha, 12.5),
      (f.len + f.ruff * ease(f.ch[0] - 11, f.ch[0] + 1, x) * ease(.5, -.3, ny)) * (1 - .75 * ease(end - 6, end - 1, x)) + .5 * ease(0, -1, ny) + .6 * ease(f.ha[0] - 1, f.ha[0] - 9, x), sh * side, ha * side, bump(x, y, z, f.ri)]; };
  const tailOf = (f) => (x, y, z, ny, t) => [0, f.tail[0] + f.tail[1] * Math.sin(Math.min(1, t * 1.1) * 3.1), 0, 0, 0], legFur = (x) => [0, .5 + (x < 0 ? .45 : 0), 0, 0, 0];
  const ball = (x, y, z, rx, ry, rz, sw = 16, sh = 12) => { const g = new T.SphereGeometry(1, sw, sh); g.scale(rx * U, ry * U, rz * U); g.translate(x * U, y * U, z * U); return g; };
  const K = {
    horse: { s: 1.12, hd: [109, 92], hip: 48, L: 44, w: 6.2, x: [35, 38, 80, 83], z: 8, fur: 0, hoof: 1, v: 40, r: 21, body: [[23, 62, 3, 3], [27, 62, 13, 11], [40, 62, 17, 15], [56, 60, 17, 15], [72, 61, 17, 14], [84, 68, 16, 11], [93, 80, 12, 8], [101, 93, 9, 6.5], [106, 101, 6, 5]], tail: [[26, 73, 3, 3], [17, 71, 4, 4], [11, 58, 6, 5], [10, 40, 6, 5], [12, 26, 2, 2]], mane: [[70, 78, 3, 2.5], [79, 88, 6, 3], [88, 100, 7, 3], [97, 110, 6, 3], [102, 114, 3, 2]] },
    dog: { s: .98, hd: [97, 73], hip: 34, L: 31, w: 5.6, x: [34, 37, 74, 77], z: 7.5, fur: 1.9, v: 34, body: [[24, 41, 3, 3], [28, 41, 13, 11], [42, 40, 15, 13], [58, 39, 15, 13], [74, 41, 15, 12], [86, 50, 12, 10], [95, 60, 9, 8], [98, 65, 6, 6]], tail: [[29, 48, 4, 4], [19, 54, 4.5, 4.5], [13, 65, 4, 4], [15, 74, 2, 2]] },
    cat: { s: .9, hd: [96, 67], hip: 31, L: 29, w: 4.6, x: [34, 37, 74, 77], z: 6.5, fur: 1.7, v: 30, body: [[24, 38, 3, 3], [29, 37, 12, 9], [42, 36, 13, 11], [58, 35, 13, 11], [74, 37, 13, 10], [86, 45, 11, 9], [94, 54, 8, 7], [97, 58, 5, 5]], tail: [[29, 43, 3.6, 3.6], [17, 44, 4, 4], [12, 58, 3.8, 3.8], [13, 72, 3.6, 3.6], [6, 80, 2.4, 2.4]] },
    rabbit: { s: .84, hd: [90, 57], hip: 17, L: 15, w: 5.4, x: [38, 41, 74, 77], z: 8, fur: 2.6, hop: 1, v: 30, body: [[21, 24, 4, 4], [28, 26, 16, 13], [42, 28, 20, 16], [58, 27, 18, 14], [74, 28, 14, 12], [86, 36, 11, 10], [91, 44, 7, 7]], tail: [[25, 32, 5, 5], [19, 34, 7, 7], [14, 35, 4, 4]] },
    hamster: { s: .76, hd: [87, 48], hip: 13, L: 11, w: 5, x: [40, 43, 71, 74], z: 11, fur: 2.2, v: 22, body: [[21, 24, 4, 4], [30, 28, 18, 17], [46, 30, 23, 22], [62, 30, 23, 21], [76, 31, 19, 17], [87, 36, 11, 11]] },
    bird: { s: .8, hd: [83, 77], hip: 26, L: 25, w: 2.2, x: [55, 59], z: 5, fur: 0, bird: 1, v: 26, body: [[4, 27, 1.5, 6], [22, 32, 3.5, 8], [38, 38, 12, 12], [55, 42, 19, 16], [70, 50, 17, 14], [80, 62, 11, 10], [84, 70, 7, 7]] },
    glider: { s: .82, hd: [93, 46], hip: 14, L: 12, w: 4, x: [36, 39, 74, 77], z: 11, fur: 2, v: 28, body: [[23, 20, 4, 5], [32, 22, 10, 14], [48, 23, 12, 18], [64, 23, 12, 17], [80, 25, 11, 12], [92, 32, 9, 9]], tail: [[29, 24, 5, 5], [16, 25, 7, 7], [7, 36, 8, 8], [7, 50, 7, 7], [1, 60, 3, 3]] },
    reptile: { s: .92, hd: [105, 45], hip: 17, L: 15, w: 4.6, x: [42, 45, 80, 83], z: 11, fur: 0, v: 18, body: [[29, 20, 5, 6], [44, 22, 10, 13], [60, 22, 11, 14], [78, 22, 10, 12], [92, 26, 8, 9], [102, 33, 6, 7]], tail: [[38, 21, 8, 10], [22, 17, 6, 7], [8, 12, 4, 4], [-6, 8, 2, 2], [-14, 8, .8, .8]] },
    other: { s: .88, hd: [95, 64], hip: 28, L: 26, w: 5.6, x: [35, 38, 74, 77], z: 8, fur: 2, v: 28, body: [[24, 36, 4, 4], [29, 35, 14, 12], [42, 35, 16, 14], [58, 34, 16, 14], [74, 36, 15, 12], [86, 44, 12, 10], [94, 53, 8, 8]], tail: [[29, 42, 5, 5], [20, 45, 5, 5], [15, 54, 3, 3]] } };
  const furN = normalOf(hair, N, 6, [2, 2]), scale = new Float32Array(N * N).map((_, i) => { const x = (i % N) / N * 20, y = (i / N | 0) / N * 14, o = (y | 0) % 2 * .5, a = (x + o) % 1 - .5, b = y % 1 - .5; return 1 - Math.min(1, Math.hypot(a, b) * 1.7); }), scaleN = normalOf(scale, N, 4), scaleM = tex(N, (x, y, i) => { const v = 120 + 135 * Math.min(1, scale[i] * 2); return [v, v, v]; }, true), rough = tex(N, (x, y, i) => [0, 150 + hair[i] * 105, 0], false, [2, 2]);
  function paint(g, c, d, kind, belly) { // warna bulu + ambient occlusion di bawah badan
    const p = g.attributes.position, n = g.attributes.normal, out = [], A = new T.Color(c), B = new T.Color(d), W = new T.Color(c).lerp(new T.Color('#fff4e2'), .62), o = new T.Color(), f = FORM[kind];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / U, y = p.getY(i) / U, z = p.getZ(i) / U, ny = n.getY(i); o.copy(A).lerp(B, Math.max(0, ny) * .3); if (belly) o.lerp(W, Math.min(1, Math.max(0, -ny * 1.6 - .35)) * .75 * (kind === 'bird' ? 1 : 1 - Math.min(1, 1.5 * lobe(x, y, z, f.sh[0], f.sh[1] - 9, f.sh[2] + 1, f.sh[3] * .8) + 1.5 * lobe(x, y, z, f.ha[0], f.ha[1] - 9, f.ha[2] + 1, f.ha[3] * .85))));
      if (kind === 'cat' && ny > -.25) o.lerp(B, Math.pow(Math.max(0, Math.sin(x * .62 + Math.sin(ny * 3) * .5)), 3) * .8); if (kind === 'glider' && ny > .82) o.lerp(new T.Color('#2a2726'), .8); if (belly) o.lerp(W, ease(f.ch[0] - 13, f.ch[0] - 1, x) * ease(.35, -.25, ny) * ease(12, 5, Math.abs(z)) * f.bib); if (kind === 'dog' && belly) o.lerp(B, ease(.1, .8, ny + .22 * Math.sin(x * .31) + .14 * Math.sin(x * .83 + 2)) * ease(20, 34, x) * .75);
      const ao = .5 + .5 * Math.min(1, (ny + 1.05) * .95); out.push(o.r * ao, o.g * ao, o.b * ao); }
    g.setAttribute('color', new T.Float32BufferAttribute(out, 3)); return g; }
  const hook2 = (k, m, f) => { f.k = k; return hook(m, f); };
  const SH = phone ? 6 : 10;
  // Bulu bergumpal: rg = arah ke tengah gumpalan, b = nomor acak gumpalan, a = tinggi helai.
  const tuft = (() => { const n = 256, c = 15, d = new Uint8Array(n * n * 4), pt = Array.from({ length: c * c }, () => [rnd(), rnd(), rnd()]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * c, v = y / n * c; let m = 9, ox = 0, oy = 0, id = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const i = Math.floor(u) + a, j = Math.floor(v) + b, q = pt[(j + c) % c * c + (i + c) % c], dx = i + q[0] - u, dy = (j + q[1] - v), l = Math.hypot(dx * .5, dy * 1.1); if (l < m) { m = l; ox = dx; oy = dy; id = q[2]; } } const o = (y * n + x) * 4; d[o] = 127.5 + ox * 85; d[o + 1] = 127.5 + oy * 85; d[o + 2] = id * 255; d[o + 3] = rnd() * 255; }
    const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; })();
  const FLEX = 'transformed += normal * ( max( aM.x, 0. ) * uM.x + max( -aM.x, 0. ) * uM.y + max( aM.y, 0. ) * uM.z + max( -aM.y, 0. ) * uM.w + aM.z * uB );';
  const liveMat = (mat, muscle, len = 0, skin = '') => hook2(len ? 'gumpal' + len : 'otot' + skin, mat, (s) => { s.uniforms.uM = muscle.m; s.uniforms.uB = muscle.b; s.uniforms.ft = { value: tuft }; s.uniforms.uS = sunCol;
    s.vertexShader = 'attribute vec4 aF; attribute vec2 aU; attribute vec3 aM; uniform vec4 uM; uniform float uB; varying float vL; varying vec2 vU; varying vec3 vT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n ${FLEX} vU = aU; vL = 0.; vT = normalize( normalMatrix * aF.xyz );` + (len ? ` vL = float( gl_InstanceID + 1 ) / ${SH}.; float fl = aF.w * ${(len * U).toFixed(4)}; transformed += normal * fl * vL * ( 1. - .35 * vL ) + aF.xyz * fl * vL * vL * .95;` : ''));
    const head = 'varying float vL; varying vec2 vU; varying vec3 vT; uniform sampler2D ft; uniform vec3 uS;\n';
    s.fragmentShader = head + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float q = ${skin ? '.8' : 'vL'}; vec4 c0 = texture2D( ft, vU ); vec2 off = ( c0.rg - .5 ) * 3.; float far = length( off * vec2( .5, 1.1 ) );
      ${len ? 'float st = texture2D( ft, vU * 1.7 + off * vL * .06 ).a; float hi = ( .45 + .55 * st ) * ( 1. - .55 * smoothstep( .15, .8, far ) ); if ( hi < vL * .93 ) discard;' : ''}
      // melanin: pangkal lebih gelap dan pekat, ujung lebih terang; tiap gumpalan sedikit berbeda
      diffuseColor.rgb = pow( diffuseColor.rgb, vec3( mix( 1.5, .88, q ) + ( c0.b - .5 ) * ${skin === 'horse' ? '.0' : skin ? '.12' : '.3'} ) ) * mix( .6, 1.12, q );
      ${skin === 'bird' ? 'diffuseColor.rgb *= mix( 1.15, .55, smoothstep( .3, .7, far ) ) * mix( .85, 1.1, smoothstep( -.5, .5, off.x ) );' : skin === 'horse' ? 'diffuseColor.rgb *= mix( .93, 1.05, texture2D( ft, vU * vec2( 1.2, 3.6 ) ).a ) * 1.12;' : ''}`)
      .replace('#include <opaque_fragment>', `vec3 vd = normalize( vViewPosition ); float rim = pow( 1. - abs( dot( vd, normal ) ), 2.5 ); outgoingLight += diffuseColor.rgb * uS * rim * q * .9;
      #if NUM_DIR_LIGHTS > 0
      vec3 hv = normalize( vd + directionalLights[ 0 ].direction ); float th = dot( normalize( vT + normal * ( c0.b - .5 ) * .5 ), hv ); outgoingLight += ( diffuseColor.rgb * .7 + .06 ) * directionalLights[ 0 ].color * pow( max( 0., 1. - th * th ), 24. ) * max( 0., dot( normal, directionalLights[ 0 ].direction ) ) * q * ${skin === 'horse' ? '.34' : '.16'};
      #endif
      #include <opaque_fragment>`); });
  const ringM = hook(new T.MeshStandardMaterial({ color: '#f3ead6', metalness: .25, roughness: .3 })), blackM = hook(new T.MeshStandardMaterial({ color: '#1d1714', roughness: .35 }));
  const eyeM = hook(new T.MeshStandardMaterial({ color: '#120b07', roughness: .08 })), hiM = new T.MeshBasicMaterial({ color: '#ffffff' }), noseM = hook(new T.MeshStandardMaterial({ color: '#1a1412', roughness: .3 })), inM = hook(new T.MeshStandardMaterial({ color: '#d9a08c', roughness: .8 }));
  /** Kepala anjing atau kucing penghias. */
  function shaped(kind, nap, head, add, c, d) {
    const fur = (len) => () => [0, len, 0, 0, 0], cat = kind === 'cat', light = '#' + new T.Color(c).lerp(new T.Color('#fff4e4'), cat ? .7 : .5).getHexString();
    const one = (g, m, x = 0, y = 0, z = 0, to = head) => { const q = new T.Mesh(g, m); q.position.set(x * U, y * U, z * U); q.castShadow = true; to.add(q); };
    add(cat ? loft([[-10, 4, 3, 3], [-7, 5, 10, 10.5], [0, 6, 12, 12.5], [7, 4.5, 9.5, 10.5], [12, 2, 5, 6.5], [14, 1.5, 2.5, 3]], 22, 22, fur(.45), -1) : loft([[-12, 3, 3, 3], [-8, 5, 10.5, 9.5], [0, 7.5, 12.5, 11.8], [7, 6.2, 8.6, 9], [12, 2.2, 5.8, 6.2], [18, .8, 5.2, 5.6], [22, .8, 4, 4.4], [23.6, .8, 2, 2]], 26, 22, fur(.6), -1), head, true, c);
    add(loft(cat ? [[7, 0, 2, 2], [10, -.4, 4, 5.4], [13.5, 0, 3.4, 4.4], [15, .3, 1, 1.4]] : [[8, -1.4, 2, 3], [13, -1.4, 4.8, 5.6], [19, -1, 4.4, 5], [22.6, -.6, 2.4, 3], [23.6, -.4, 1, 1]], 12, 16, fur(.35), -1), head, true, light);
    one(ball(0, 0, 0, cat ? 1.5 : 2.6, cat ? 1.1 : 2, cat ? 1.7 : 2.6), noseM, cat ? 15.4 : 23.8, cat ? 2.2 : 3.2);
    for (const s of [-1, 1]) {
      if (!nap) { const x = cat ? 10.4 : 11, y = cat ? 8.2 : 9.4, z = cat ? 6 : 5.6; one(ball(0, 0, 0, 2.2, 2.6, 2.5), eyeM, x, y, s * z); one(ball(0, 0, 0, .7, .7, .7, 6, 5), hiM, x + 1.7, y + 1.2, s * (z - .3)); }
      const e = new T.Group(); head.add(e);
      if (cat) { e.position.set(-1 * U, 13 * U, s * 7 * U); e.rotation.x = s * .32; add(loft([[0, 0, 4.4, 4.6], [0, 4, 3.2, 3.4], [0, 8, 1.6, 1.8], [0, 10.5, .4, .4]], 8, 12, fur(.3)), e, true, d); one(new T.ConeGeometry(2.4 * U, 7 * U, 8).scale(.5, 1, 1), inM, 2, 4, 0, e); }
      else { e.position.set(-1.5 * U, 13 * U, s * 9.6 * U); e.rotation.x = -s * .24; add(loft([[0, 1, 3, 1.6], [0, -3, 5, 2.4], [-.4, -11, 6.2, 2.6], [0, -18, 4.6, 2.2], [.5, -21, 1.4, 1]], 12, 14, fur(.9)), e, true, d); }
    }
  }
  /** `own`: milik pelanggan yang login; null: hewan penghias dengan kepala tiga dimensi, `nap` bila tidur. */
  function make(pet: { kind?: string; coat?: string | null }, own: boolean | null, nap = false) {
    const kind = KIND[pet.kind] ? pet.kind : 'other', [c, d] = COAT[pet.coat] ?? COAT[KIND[kind][1]];
    const k = K[kind], root = new T.Group(), bd = new T.Group(); root.add(bd);
    const f = FORM[kind], furry = Boolean(k.fur), muscle = { m: { value: new T.Vector4() }, b: { value: 0 } }, end = k.body.at(-1)[0];
    const base = liveMat(new T.MeshStandardMaterial(furry ? { vertexColors: true, roughness: .95 } : { vertexColors: true, map: kind === 'reptile' ? scaleM : null, normalMap: kind === 'reptile' ? scaleN : null, normalScale: new T.Vector2(1.7, 1.7), roughnessMap: rough, roughness: kind === 'horse' ? .8 : kind === 'reptile' ? .5 : .85 }), muscle, 0, furry ? '' : kind);
    const fm = furry && liveMat(new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), muscle, k.fur * 1.6);
    const add = (g, to, fur = true, paintD = c, belly = false) => { if (!g.attributes.aF) { const n = g.attributes.position.count, u = g.attributes.uv; furAttr(g, Array.from({ length: n }, () => [0, -1, 0, .4]).flat(), Array.from({ length: n * 2 }, (_, i) => u.array[i]), new Array(n * 3).fill(0)); } paint(g, paintD, d, kind, belly); const m = new T.Mesh(g, base); m.castShadow = true; m.receiveShadow = true; to.add(m); if (fm && fur) { const f = new T.InstancedMesh(g, fm, SH); for (let q = 0; q < SH; q++) f.setMatrixAt(q, M.identity()); f.layers.set(1); f.frustumCulled = false; f.receiveShadow = true; to.add(f); } return m; };
    const O = -60 * U, mid = new T.Group(); mid.position.x = O; bd.add(mid);
    add(loft(k.body, phone ? 28 : 44, phone ? 20 : 30, bodyOf(f, end), -1), mid, true, c, kind !== 'horse');
    if (k.mane) { const m = add(loft(k.mane, 20, 12), mid, false, d); }
    let tail; if (k.tail) { const [tx, ty] = k.tail[0]; tail = new T.Group(); tail.position.set(tx * U, ty * U, 0); add(loft(k.tail.map(([x, y, r, z]) => [x - tx, y - ty, r, z]), 20, 12, tailOf(f)), tail, true, kind === 'horse' ? d : c); mid.add(tail); }
    if (kind === 'reptile') for (let q = 0; q < 9; q++) { const m = add(new T.ConeGeometry(2.6 * U, 6.5 * U, 6).translate((44 + q * 6) * U, (33.5 - Math.abs(q - 4) * .35) * U, 0), mid, false, d); }
    const wings = []; if (k.bird) for (const sd of [1, -1]) { const w = new T.Group(); w.position.set(68 * U, 50 * U, 11 * sd * U); add(loft([[2, 0, 7, 2], [-10, -2, 11, 2.6], [-26, -8, 9, 2.2], [-44, -17, 3, 1]], 16, 12), w, false, d); w.userData.sd = sd; mid.add(w); wings.push(w); }
    const legs = k.x.map((x, j) => { const sd = k.bird ? (j ? 1 : -1) : (j % 2 ? 1 : -1), h = k.L / 2, g = new T.Group(), kn = new T.Group(), w = k.w, col = k.bird ? '#d98a2b' : c; g.position.set(x * U, k.hip * U, (k.z + f.leg) * sd * U);
      if (furry || k.hoof) { const rear = j < 2, sock = '#' + new T.Color(c).lerp(new T.Color('#fff0dc'), .035).getHexString();
        add(rear ? loft([[-1, w * 2.1, w * 1.3, w * .5], [-.5, w * .9, w * 2.05, w * .95], [.6, -w * .6, w * 1.7, w], [.6, -h * .62, w * 1.02, w * .8], [0, -h - w * .3, w * .7, w * .64]], phone ? 8 : 14, phone ? 10 : 14, legFur) : loft([[0, w * 1.9, w * 1.05, w * .4], [0, w * .7, w * 1.5, w * .8], [0, -w * .4, w * 1.2, w * .9], [0, -h * .6, w * .82, w * .76], [0, -h - w * .3, w * .62, w * .6]], phone ? 8 : 14, phone ? 10 : 14, legFur), g);
        const shin = loft(rear ? [[0, w * .45, w * .68, w * .62], [-1.5, -h * .35, w * .52, w * .46], [-.9, -h * .72, w * .46, w * .42], [0, -h + 1.4, w * .56, w * .52]] : [[0, w * .45, w * .6, w * .58], [0, -h * .4, w * .5, w * .48], [0, -h + 1.4, w * .56, w * .54]], phone ? 7 : 12, phone ? 10 : 14, legFur);
        if (k.hoof) { add(shin, kn); const m = new T.Mesh(new T.CylinderGeometry(w * .62 * U, w * .92 * U, 6.5 * U, 14).translate(1 * U, (-h + 1) * U, 0), blackM); m.castShadow = true; kn.add(m); } else add(mergeGeometries([shin, toe(w * .38, -h + w * .42, 0, w * .85, w * .5, w * .72), ...[-1.5, -.5, .5, 1.5].map((q) => toe(w * (1.08 - q * q * .1), -h + w * .32, q * w * .37, w * .42, w * .36, w * .21))]), kn, true, sock);
        kn.position.y = -h * U; g.add(kn); mid.add(g); return { g, kn, j }; }
      add(loft([[0, w * 2, w * .9, w * .3], [0, w * .7, w * 1.45, w * .75], [0, -w * .4, w * 1.3, w * .95], [0, -h * .6, w * .95, w * .85], [0, -h - w * .4, w * .72, w * .7]], 12, 12), g, true, col); const lo = loft([[0, w * .45, w * .7, w * .68], [0, -h * .4, w * .62, w * .6], [0, -h + 1, w * .66, w * .62]], 10, 12);
      add(mergeGeometries([lo, ball(w * .45, -h + w * .35, 0, w * 1.15, w * .62, w * .85)]), kn, true, col);
      kn.position.y = -h * U; g.add(kn); mid.add(g); return { g, kn, j }; });
    // Kepala anabul pelanggan: fotonya dalam bingkai bulat. Kepala hewan penghias dibentuk dari kode.
    const R = (k.r || 21) * U, head = new T.Group(); bd.add(head); let face = null;
    if (own === null) shaped(kind, nap, head, add, c, d);
    else { face = new T.Mesh(new T.CircleGeometry(R, 40), new T.MeshBasicMaterial({ color: '#efe6d5', toneMapped: false })); const ring = new T.Mesh(mergeGeometries([new T.TorusGeometry(R * 1.04, R * .1, 10, 40), new T.CylinderGeometry(R * 1.05, R * 1.05, .05, 40).rotateX(Math.PI / 2).translate(0, 0, -.035)]), ringM); ring.castShadow = true; head.add(face, ring); }
    // Pose duduk: badan berputar di pangkal kaki belakang sampai pantatnya menyentuh lantai, kaki depan tetap berpijak.
    const [, [, by, br]] = k.body, px = (k.x[0] + k.x[1]) / 2, span = (k.x[2] ?? px) - px, pitch = k.bird ? 0 : Math.asin(Math.min(.72, Math.max(.2, (by - br) / span)));
    const p: any = { muscle, pet, own, nap: nap ? 1 : 0, px, span, pitch, kind, k, root, bd, mid, tail, wings, legs, head, face, R, x: 0, y: 0, z: 0, s: k.s, yaw: 0, sit: 0, amp: 0, ph: rnd() * 6 };
    if (own) for (const q of fm ? [base, fm] : [base]) q.color.setRGB(1.25, 1.2, 1.05);
    return p;
  }
  /** Pose badan menurut langkah (`amp`, `ph`), duduk (`sit`), dan tidur (`nap`). Letak dan arah akarnya diatur pemanggil. */
  function pose(p, t: number, i: number) {
    const { k } = p, a = p.amp, s = Math.sin(p.ph), S = p.sit, L = p.nap, tilt = p.pitch * S, cs = Math.cos(tilt), sn = Math.sin(tilt), happy = Math.sin(t * 15 + i), low = k.bird ? k.L * .38 * S : p.span * sn;
    p.root.position.set(p.x, p.y, p.z); p.root.rotation.y = p.yaw + (p.own ? happy * .05 * S : 0); p.root.scale.setScalar(p.s);
    p.bd.position.y = ((p.own ? Math.abs(Math.sin(t * 5 + i)) * .9 * S : 0) + (k.hop ? Math.abs(Math.sin(p.ph / 1.4)) * 13 * a : Math.abs(s) * 1.6 * a + (L ? 0 : Math.sin(t * 1.8 + i) * .4)) - L * (k.hip - 6)) * U;
    p.mid.rotation.z = tilt + (k.hop ? Math.cos(p.ph / .7) * .07 * a : 0); p.mid.position.set((p.px - 60 - p.px * cs + k.hip * sn) * U, (k.hip - p.px * sn - k.hip * cs - low) * U, 0);
    { const o = p.face ? 0 : 3, x = k.hd[0] - o - p.px, y = k.hd[1] - o - k.hip; p.head.position.set((p.px - 60 + x * cs - y * sn + (p.face ? 24 : 3) * S - 2 * L) * U, (k.hip + x * sn + y * cs - low - L * 22) * U, L * 6 * U); }
    p.legs.forEach(({ g, kn, j }) => { const q = p.ph + (k.bird ? j * Math.PI : k.hop ? (j > 1 ? 1.1 : 0) : [0, Math.PI, Math.PI * 1.5, Math.PI * .5][j]), rear = k.bird || j < 2; g.rotation.z = Math.sin(q) * .46 * a + (k.bird ? .9 * S : rear ? (1.9 - p.pitch) * S : -tilt) + L * (rear ? 1.5 : 1.35); g.rotation.x = !k.bird && rear ? (j % 2 ? -.35 : .35) * S : 0; kn.rotation.z = -Math.max(0, Math.cos(q)) * .75 * a * (k.bird ? .6 : 1) - (k.bird ? 1.8 : rear ? 2.5 : 0) * S - (L && rear ? 2.2 : 0); });
    // otot mengencang saat kaki menapak, dada bergerak saat bernapas
    { const q = p.muscle.m.value, z = 1.5 * U * a; q.set(Math.max(0, Math.cos(p.ph + Math.PI * .5)) * z, Math.max(0, Math.cos(p.ph + Math.PI * 1.5)) * z, Math.max(0, Math.cos(p.ph + Math.PI)) * z, Math.max(0, Math.cos(p.ph)) * z); p.muscle.b.value = (.5 + .5 * Math.sin(t * (L ? 1.5 : p.own ? 5.5 : 3.2) + i)) * (L ? 1.4 : .8) * U; }
    if (p.tail && p.own === null) { p.tail.rotation.y = L ? 1.1 : 1.5 + Math.sin(t * 1.4) * .15; p.tail.rotation.z = -tilt * 1.25 - L * .9 - (p.kind === 'cat' ? .5 : 0); }
    else if (p.tail) { p.tail.rotation.y = p.own ? happy * .75 : Math.sin(t * (p.kind === 'dog' ? 9 : 2.4) + i) * (p.kind === 'dog' ? .5 : .28); p.tail.rotation.z = Math.sin(t * 1.7 + i) * .06 - tilt * 1.25; p.tail.rotation.x = happy * 1.05 * S; }
    p.wings.forEach((w) => { w.rotation.x = -w.userData.sd * Math.max(0, p.own ? happy : Math.sin(t * 3 + i)) * .3 * (1 + a + S * 2); });
    if (!p.face) p.head.rotation.set(L * .25, L ? .5 : Math.sin(t * .6 + i * 2) * .28, L ? -.12 : Math.sin(t * .9 + i) * .05);
  }
  function dispose(p) { p.face?.material.map?.dispose(); p.root.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && ![ringM, blackM].includes(o.material)) o.material.dispose(); }); }
  return { make, pose, dispose };
}
