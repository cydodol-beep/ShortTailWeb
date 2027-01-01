import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, normalOf, tex } from './pets';
import { extrude, plan } from './plan';

// Ukuran dibaca dari Sample reference/2027/Denah-FloorPlan.jpeg. Pojok belakang di (0, 0); x ke kanan-depan, z ke kiri-depan.
export const X = 5.5, Z = 6, H = 3.1;
const LILAC = '#c4a6e2', PURPLE = '#a287cf', BEIGE = '#ecd6ac', FRAME = '#a3a6bf', CAP = '#e2e3e6', NEON = [.14, 1, .34];
type P3 = [number, number, number];

/** Seluruh bangunan denah toko. Alat dan ruang kucing ada di sini, ruangan lainnya di plan.ts. Bila berkas ini atau plan.ts berubah, hitung lagi cahayanya: contoh-denah/cahaya/hitung.mjs. */
export function createShop(hook: any, phone: boolean) {
  const N = 256, soil = noise(N, 5, 3), hair = noise(N, 4, 9, 2, 12), grit = noise(N, 3, 21, 14, 14), std = (o) => hook(new T.MeshStandardMaterial({ vertexColors: true, ...o }));
  const gray = (fn) => tex(N, (x, y, i) => { const v = Math.min(255, fn(x, y, i)); return [v, v, v]; }, true);
  const rope = new Float32Array(N * N).map((_, i) => .5 + .5 * Math.sin(((i / N | 0) / N * 16 + (i % N) / N) * 6.283) * .85 + (hair[i] - .5) * .2);
  const m: Record<string, any> = {
    paint: std({ roughness: .7, map: gray((x, y, i) => 244 + (grit[i] - .5) * 14) }),
    carpet: std({ roughness: .95, map: gray((x, y, i) => 222 + (grit[i] - .5) * 44 + (soil[i] - .5) * 26), normalMap: normalOf(grit, N, .7) }),
    plush: std({ roughness: .92, map: gray((x, y, i) => 222 + (grit[i] - .5) * 60), normalMap: normalOf(grit, N, .6) }),
    wood: std({ roughness: .6, map: gray((x, y, i) => 224 + (hair[i] - .5) * 52) }),
    rope: std({ roughness: .9, map: gray((x, y, i) => 196 + rope[i] * 58), normalMap: normalOf(rope, N, 1.3) }),
    beton: std({ roughness: .8, map: gray((x, y, i) => 240 + (soil[i] - .5) * 16 + (grit[i] - .5) * 12) }),
    papan: std({ roughness: .65, map: gray((x, y, i) => { const k = x / N * 6 | 0, e = x / N * 6 - k < .05; return e ? 110 : 196 + Math.abs(Math.sin(k * 78.2 + 1) * 43758.5 % 1) * 44 + (hair[(x % N) * N + y] - .5) * 60; }) }),
    rumput: std({ roughness: 1, map: gray((x, y, i) => 178 + grit[i] * 70 + (soil[i] - .5) * 50), normalMap: normalOf(grit, N, 2) }),
    pasir: std({ roughness: 1, map: gray((x, y, i) => 222 + (soil[i] - .5) * 60 + (grit[i] - .5) * 30), normalMap: normalOf(soil, N, 5) }),
    jerami: std({ roughness: 1, map: gray((x, y, i) => 160 + hair[i] * 110 + (grit[i] - .5) * 60), normalMap: normalOf(hair, N, 4) }),
    batu: std({ roughness: .9, map: gray((x, y, i) => { const b = y / 32 | 0, u = (x + (b % 2) * 32) % 64, e = u < 2 || y % 32 < 2; return e ? 150 : 200 + Math.abs(Math.sin(b * 31.7 + ((x + (b % 2) * 32) % N / 64 | 0) * 57.3) * 43758.5 % 1) * 36 + (grit[i] - .5) * 24; }) }),
    plastic: std({ roughness: .32 }), metal: std({ roughness: .35, metalness: .25 }), floor: std({ roughness: .3, envMapIntensity: .55 }),
    led: new T.MeshBasicMaterial({ color: '#c9ffd6', toneMapped: false }),
    glass: new T.MeshStandardMaterial({ color: '#dff3ee', roughness: .04, transparent: true, opacity: .13, depthWrite: false, side: T.DoubleSide }),
    tube: new T.MeshStandardMaterial({ color: '#e8f0ff', roughness: .05, metalness: .1, transparent: true, opacity: .26, depthWrite: false, side: T.DoubleSide }),
    pane: new T.MeshBasicMaterial({ color: '#eaf4fa' }),
  };
  // Pinggir tabung lebih pekat daripada tengahnya, seperti akrilik bening.
  m.tube.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = mix( .12, .8, pow( 1. - abs( dot( normalize( vViewPosition ), normal ) ), 2. ) );\n#include <opaque_fragment>'); };
  const scale: Record<string, number> = { paint: .35, carpet: 2.6, plush: 3.2, wood: 2.2, beton: .3, papan: .9, rumput: .7, pasir: .28, jerami: 1.3, batu: .55 };
  for (const k in m) if (m[k].map) m[k].map.anisotropy = 8;
  let zona = 'kucing'; const bag: Record<string, T.BufferGeometry[]> = {}, lamps: any[] = [], F = new T.Matrix4(), M = new T.Matrix4(), C = new T.Color();

  /** Titik yang sama disatukan. sin/cos tiap browser berbeda sedikit sekali, jadi dibandingkan sesudah dibulatkan; batas pembulatannya digeser supaya tidak jatuh di angka bulat. Tanpa ini jumlah titiknya berbeda di Safari dan cahayanya tidak terpasang. */
  function padat(g: T.BufferGeometry) {
    const p = g.attributes.position, q = g.attributes.normal, u = g.attributes.uv, tahu = new Map<string, { i: number; k: number[]; n: number }>();
    const semua = Array.from({ length: p.count }, (_, i) => { const k = [p.getX(i), p.getY(i), p.getZ(i), q.getX(i), q.getY(i), q.getZ(i)].map((v) => Math.round(v * 2000 + .137)), s = k.join(); let t = tahu.get(s); if (!t) tahu.set(s, (t = { i, k, n: 0 })); return t; });
    // Diurutkan menurut letak: urutan segitiganya bisa berbeda di browser lain.
    const unik = [...tahu.values()].sort((a, b) => { const c = a.k.findIndex((v, i) => v !== b.k[i]); return a.k[c] - b.k[c]; }); unik.forEach((t, n) => { t.n = n; });
    const o = new T.BufferGeometry(), isi = (fn: (i: number) => number[], n: number) => new T.Float32BufferAttribute(unik.flatMap((t) => fn(t.i)), n);
    o.setAttribute('position', isi((i) => [p.getX(i), p.getY(i), p.getZ(i)], 3)); o.setAttribute('normal', isi((i) => [q.getX(i), q.getY(i), q.getZ(i)], 3)); o.setAttribute('uv', isi((i) => (u ? [u.getX(i), u.getY(i)] : [0, 0]), 2)); o.setIndex(semua.map((t) => t.n)); return o;
  }
  /** `c`: satu warna, atau fungsi warna menurut letak. */
  function put(mat: string, g: T.BufferGeometry, at: P3 = [0, 0, 0], c: any = '#ffffff', rot: P3 = [0, 0, 0]) {
    if (!g.index) g = padat(g);
    g.applyMatrix4(M.compose(new T.Vector3(...at), new T.Quaternion().setFromEuler(new T.Euler(...rot)), new T.Vector3(1, 1, 1))).applyMatrix4(F);
    const p = g.attributes.position, q = g.attributes.normal, n = p.count, s = scale[mat], col = new Float32Array(n * 3); 
    for (let i = 0; i < n; i++) C.set(typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i)) : c).toArray(col, i * 3); g.setAttribute('color', new T.BufferAttribute(col, 3));
    if (s) { const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = Math.abs(q.getX(i)), b = Math.abs(q.getY(i)), d = Math.abs(q.getZ(i)), t = b >= a && b >= d ? [p.getX(i), p.getZ(i)] : a > d ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[i * 2] = t[0] * s; uv[i * 2 + 1] = t[1] * s; } g.setAttribute('uv', new T.BufferAttribute(uv, 2)); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); (bag[zona + '|' + mat] ??= []).push(g);
  }
  const seg = (v, s = .2) => Math.max(1, Math.round(v / s)), grid = (w, h, d, s = .2) => new T.BoxGeometry(w, h, d, seg(w, s), seg(h, s), seg(d, s)), rbox = (w, h, d, r = .03, s = Math.max(w, h, d) > .25 ? 5 : 3) => { const g = new T.BoxGeometry(1, 1, 1, s, s, s), p = g.attributes.position, q = g.attributes.normal, v = new T.Vector3(), R = Math.min(r, w / 2.01, h / 2.01, d / 2.01), a = [w / 2 - R, h / 2 - R, d / 2 - R]; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const e = [Math.sign(v.x), Math.sign(v.y), Math.sign(v.z)]; v.normalize(); p.setXYZ(i, a[0] * e[0] + v.x * R, a[1] * e[1] + v.y * R, a[2] * e[2] + v.z * R); q.setXYZ(i, v.x, v.y, v.z); } return g; }, cyl = (r, h, n = 24, r2 = r) => new T.CylinderGeometry(r2, r, h, n, seg(h));
  const V3 = (p: P3) => new T.Vector3(...p), along = (g, a: P3, b: P3) => { const A = V3(a), B = V3(b); return g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize())).translate(...(A.add(B).multiplyScalar(.5).toArray() as P3)); }, len = (a: P3, b: P3) => V3(a).distanceTo(V3(b));
  const rod = (mat, a: P3, b: P3, r: number, c, n = 12) => put(mat, along(cyl(r, len(a, b), n), a, b), [0, 0, 0], c);

  // ---------- garis neon: batang menyala, sumber cahaya untuk dihitung, dan pendar di bidang `n`
  const glow: number[] = [], glowI: number[] = [], glowQ: number[] = [], glowL: number[] = [];
  function neon(pts: P3[], n: P3, k = 1) { for (let i = 1; i < pts.length; i++) { const a = V3(pts[i - 1]), b = V3(pts[i]), L = a.distanceTo(b), d = b.clone().sub(a).divideScalar(L), w = V3(n).cross(d).normalize(), R = .3, o = glow.length / 3;
    put('led', along(new T.CylinderGeometry(.014, .014, L, 6), pts[i - 1], pts[i])); put('led', new T.SphereGeometry(.014, 6, 4), pts[i]);
    for (const [u, v] of [[-R, -R], [L + R, -R], [L + R, R], [-R, R]]) { glow.push(...a.clone().addScaledVector(d, u).addScaledVector(w, v).addScaledVector(V3(n), .012).toArray()); glowQ.push(u, v); glowL.push(L); } glowI.push(o, o + 1, o + 2, o, o + 2, o + 3);
    for (let j = 0, c = Math.max(1, Math.round(L / .3)); j < c; j++) lamps.push({ p: a.clone().lerp(b, (j + .5) / c).addScaledVector(V3(n), .05).toArray(), c: NEON, k: .085 * k * L / c / .3 }); } }

  /** Tembok di sepanjang x (`z` tetap, menghadap +z) atau z (`x` tetap, menghadap +x), dengan lubang [dari, sampai, bawah, atas]. Tebalnya ke belakang. */
  function tembok(sumbu: 'x' | 'z', tetap: number, a: number, b: number, h: number, c: any, lubang: number[][] = [], mat = 'paint', t = .22, luar: any = c, s = .25) {
    F.copy(sumbu === 'x' ? new T.Matrix4().makeTranslation(a, 0, tetap) : new T.Matrix4().makeTranslation(tetap, 0, b).multiply(new T.Matrix4().makeRotationY(Math.PI / 2)));
    const L = b - a, H = lubang.map(([p, q, y0, y1]) => sumbu === 'x' ? [p - a, q - a, y0, y1] : [b - q, b - p, y0, y1]), us = [...new Set([0, L, ...H.flatMap((q) => [q[0], q[1]])])].sort((p, q) => p - q), ys = [...new Set([0, h, ...H.flatMap((q) => [q[2], q[3]])])].sort((p, q) => p - q);
    for (let i = 1; i < us.length; i++) for (let j = 1; j < ys.length; j++) { const u = (us[i] + us[i - 1]) / 2, y = (ys[j] + ys[j - 1]) / 2, w = us[i] - us[i - 1], v = ys[j] - ys[j - 1]; if (H.some((q) => u > q[0] && u < q[1] && y > q[2] && y < q[3])) continue; put(mat, new T.PlaneGeometry(w, v, seg(w, s), seg(v, s)), [u, y, 0], c); put(mat, new T.PlaneGeometry(w, v, seg(w, s * 1.6), seg(v, s * 1.6)).rotateY(Math.PI), [u, y, -t], luar); }
    const sisi = (w, d: P3, rot: P3, k = c) => put(mat, new T.PlaneGeometry(w, t, seg(w), 1), d, k, rot); sisi(L, [L / 2, h, -t / 2], [-Math.PI / 2, 0, 0]); for (const [p, q, y0, y1] of H) { sisi(q - p, [(p + q) / 2, y0, -t / 2], [-Math.PI / 2, 0, 0]); sisi(q - p, [(p + q) / 2, y1, -t / 2], [Math.PI / 2, 0, 0]); for (const [u, k] of [[p, 1], [q, -1]]) put(mat, new T.PlaneGeometry(t, y1 - y0, 1, seg(y1 - y0)), [u, (y0 + y1) / 2, -t / 2], c, [0, k * Math.PI / 2, 0]); }
    for (const [u, k] of [[0, -1], [L, 1]]) put(mat, new T.PlaneGeometry(t, h, 1, seg(h, s)), [u, h / 2, -t / 2], c, [0, k * Math.PI / 2, 0]); F.identity();
  }
  /** Jendela di lubang yang sama: bingkai, sekat, dan kaca bening atau buram. */
  function jendela(sumbu: 'x' | 'z', tetap: number, [a, b, y0, y1]: number[], sekat: number, bening: boolean, c = FRAME, t = .22) {
    const q = (u, y, d = -t / 2): P3 => sumbu === 'x' ? [u, y, tetap + d] : [tetap + d, y, u], kotak = (w, h, d) => sumbu === 'x' ? rbox(w, h, d, .012) : rbox(d, h, w, .012), e = bening ? .07 : .05; for (const y of [y0 + e / 2, y1 - e / 2]) put('metal', kotak(b - a, e, .1), q((a + b) / 2, y), c); for (let i = 0; i <= sekat; i++) put('metal', kotak(e, y1 - y0, .1), q(a + e / 2 + (b - a - e) * i / sekat, (y0 + y1) / 2), c);
    const g = new T.PlaneGeometry(b - a, y1 - y0); if (sumbu === 'z') g.rotateY(Math.PI / 2); put(bening ? 'glass' : 'pane', g, q((a + b) / 2, (y0 + y1) / 2));
  }

  // ---------- lantai dan dinding
  { const g = new T.PlaneGeometry(X, Z, 34, 36).rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const dx = p.getX(i) - X / 2 + 1, dz = p.getZ(i) - Z / 2 + 1, l = Math.hypot(dx, dz); if (dx > 0 && dz > 0 && l > 1) { p.setX(i, X / 2 - 1 + dx / l); p.setZ(i, Z / 2 - 1 + dz / l); } } /* ikut sudut bulat */ put('carpet', g, [X / 2, .012, Z / 2], (x, y, z) => '#' + new T.Color('#33907c').lerp(new T.Color('#4aa072'), Math.min(1, z / 6)).lerp(new T.Color('#37858f'), Math.max(0, x / 5.5 - .5)).getHexString()); }
  const ungu = (a, b) => (x, y, z) => '#' + new T.Color(a).lerp(new T.Color(b), T.MathUtils.clamp(1 - y / H, 0, 1)).getHexString(), KIRI = ungu('#b79cdc', '#a587d2'), KANAN = ungu('#8f7ac4', '#7a67b2');
  // Jendela kecil di atas mengikuti referensi; kaca besar di bawahnya dan di sudut supaya isi ruangan terlihat dari belakang.
  const kecil = [[1.05, 2.85, 2.22, 2.78], [3.4, 5.2, 2.22, 2.78]], besarL = [[1.6, 5.65, .92, 1.84], [.12, .74, .3, 2.2]], besarR = [[1.72, 4.2, .94, 2.22], [.12, .74, .3, 2.2]], KULIT = '#d7d8dc';
  tembok('z', 0, 0, Z, H, KIRI, [...kecil, ...besarL], 'paint', .22, KULIT, .16); tembok('x', 0, 0, X, H, KANAN, besarR, 'paint', .22, KULIT, .16); put('paint', grid(.22, H, .22), [-.11, H / 2, -.11], KULIT);
  for (const q of kecil) { jendela('z', 0, q, 2, false); put('paint', rbox(.16, .035, q[1] - q[0] + .1, .015), [-.03, q[2] - .005, (q[0] + q[1]) / 2], '#cbbfe0'); } for (const [i, q] of besarL.entries()) jendela('z', 0, q, i ? 1 : 3, true, '#b9a3dc'); for (const [i, q] of besarR.entries()) jendela('x', 0, q, i ? 1 : 2, true, '#a892cf');
  put('paint', rbox(.34, .08, Z + .55, .03), [-.13, H + .03, Z / 2 - .06], CAP); put('paint', rbox(X + .5, .08, .34, .03), [X / 2 + .05, H + .03, -.13], CAP);
  // ujung dinding
  const ujung = ungu('#4f9c86', '#2c6f74'); put('paint', grid(.34, H - .25, .3, .16), [-.05, (H - .25) / 2, Z + .12], ujung); put('paint', rbox(.4, .07, .36, .025), [-.05, H - .22, Z + .12], CAP); put('paint', grid(.3, H - .25, .34, .16), [X + .12, (H - .25) / 2, -.05], ungu('#5b6fa0', '#3f5d86')); put('paint', rbox(.36, .07, .4, .025), [X + .12, H - .22, -.05], CAP);

  // ---------- dinding rendah bergelombang, kaca, dan pintu; s = jarak di sepanjang tepi depan
  const R = 1, S1 = X - R, S2 = S1 + Math.PI / 2 * R, S3 = S2 + Z - R, ease = T.MathUtils.smootherstep;
  const at = (s) => s < S1 ? [s, Z, 0, 1] : s < S2 ? (() => { const a = (s - S1) / R; return [S1 + Math.sin(a) * R, Z - R + Math.cos(a) * R, Math.sin(a), Math.cos(a)]; })() : [X, Z - R - (s - S2), 1, 0];
  const hi = (s) => .5 + .5 * (1 - ease(s, .35, .95)) + .5 * ease(s, S3 - .95, S3 - .35) + .36 * ease(s, 4.15, 4.65) * (1 - ease(s, S2 + .35, S2 + .85));
  const D = [[2.8, 3.8], [S2 + 1.5, S2 + 2.5]], parts = [[0, D[0][0]], [D[0][1], D[1][0]], [D[1][1], S3]], tw = .075, RAIL = 2.4;
  for (const [a, b] of parts) { const n = Math.ceil((b - a) / .07), pos = [], nor = [], ix = [], row = (f) => { const o = pos.length / 3; for (let i = 0; i <= n; i++) f(a + (b - a) * i / n); return o; };
    const face = (sd) => { const o = pos.length / 3, J = 4; for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, [x, z, nx, nz] = at(s); for (let j = 0; j <= J; j++) { pos.push(x + nx * tw * sd, hi(s) * j / J, z + nz * tw * sd); nor.push(nx * sd, 0, nz * sd); } } for (let i = 0; i < n; i++) for (let j = 0; j < J; j++) { const p = o + i * (J + 1) + j, q = p + J + 1; sd > 0 ? ix.push(p, q, p + 1, q, q + 1, p + 1) : ix.push(p, p + 1, q, q, p + 1, q + 1); } }; face(1); face(-1);
    const o = pos.length / 3; for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, [x, z, nx, nz] = at(s); for (const sd of [1, -1]) { pos.push(x + nx * tw * sd, hi(s), z + nz * tw * sd); nor.push(0, 1, 0); } } for (let i = 0; i < n; i++) { const p = o + i * 2; ix.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
    for (const s of [a, b]) { const [x, z, nx, nz] = at(s), q = pos.length / 3, e = s === a ? -1 : 1; for (const [sd, y] of [[1, 0], [-1, 0], [1, hi(s)], [-1, hi(s)]]) { pos.push(x + nx * tw * sd, y, z + nz * tw * sd); nor.push(nz * e, 0, -nx * e); } ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); if (e < 0) { const t = ix.splice(-6); ix.push(t[0], t[2], t[1], t[3], t[5], t[4]); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(ix); put('paint', g, [0, 0, 0], (x, y, z) => '#' + new T.Color(x - z < -2.2 ? '#4f7f92' : '#9a78cc').lerp(new T.Color(z > 5.9 && x < 4 ? '#3c6f86' : '#8a68bd'), 1 - y).getHexString());
    // kaca di atasnya dan neon di bibirnya
    const gp = [], gi = [], ln: P3[] = []; for (let i = 0; i <= n; i++) { const s = a + (b - a) * i / n, [x, z, nx, nz] = at(s); gp.push(x, hi(s), z, x, RAIL, z); if (i < n) gi.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); ln.push([x - nx * .03, hi(s) + .02, z - nz * .03]); }
    const gl = new T.BufferGeometry(); gl.setAttribute('position', new T.Float32BufferAttribute(gp, 3)); gl.setIndex(gi); gl.computeVertexNormals(); put('glass', gl);
    if (a === 0) ln.unshift([.07, RAIL - .05, Z]); if (b === S3) ln.push([X, RAIL - .05, .07]);
    for (let i = 1; i < ln.length; i++) { const d = Math.hypot(ln[i][0] - ln[i - 1][0], ln[i][1] - ln[i - 1][1], ln[i][2] - ln[i - 1][2]); if (d < .28 && i < ln.length - 1) { ln.splice(i, 1); i--; } }
    for (let i = 1; i < ln.length; i++) { const [, , nx, nz] = at(a + (b - a) * (i - .5) / (ln.length - 1)); neon([ln[i - 1], ln[i]], [nx, 0, nz], .9); } }
  // pegangan atas mengikuti sudut bulat
  { class Tepi extends T.Curve<T.Vector3> { getPoint(t, o = new T.Vector3()) { const [x, z] = at(t * S3); return o.set(x, RAIL, z); } } put('plastic', new T.TubeGeometry(new (Tepi as any)(), 130, .05, 10), [0, 0, 0], '#a884da'); }
  for (const s of D.flat()) { const [x, z] = at(s), c = s < 5 ? FRAME : '#9473c8'; put('metal', rbox(.09, RAIL, .09, .02), [x, RAIL / 2, z], c); }
  for (const [a, b] of D) { const A = at(a), B = at(b), c = a < 5 ? FRAME : '#9473c8', t = (y, h) => put('metal', rbox(Math.abs(B[0] - A[0]) || .07, h, Math.abs(B[1] - A[1]) || .07, .015), [(A[0] + B[0]) / 2, y, (A[1] + B[1]) / 2], c); t(2.14, .07); t(.05, .1); put('glass', new T.PlaneGeometry(b - a, 2).rotateY(a < 5 ? 0 : Math.PI / 2), [(A[0] + B[0]) / 2, 1.1, (A[1] + B[1]) / 2]); rod('metal', [A[0] * .1 + B[0] * .9, .85, A[1] * .1 + B[1] * .9 + .06], [A[0] * .1 + B[0] * .9, 1.3, A[1] * .1 + B[1] * .9 + .06], .018, '#e6e6ee'); }
  for (const [x, z] of [[.06, Z], [X, .06]]) put('metal', rbox(.08, RAIL, .08, .02), [x, RAIL / 2, z], '#8f73bd');

  // ---------- neon di dinding, sama dengan alurnya di referensi
  const kiri = (q) => q.map(([z, y]) => [.02, y, z] as P3), kanan = (q) => q.map(([x, y]) => [x, y, .02] as P3);
  neon(kiri([[0.02, 2.38], [.8, 2.38], [1.45, .76], [2.6, .76], [3.1, .3], [5.3, .3]]), [1, 0, 0]); neon(kiri([[.98, 1.95], [5.85, 1.95]]), [1, 0, 0]);
  neon(kanan([[.02, 2.38], [.86, 2.38], [1.56, .78], [2.7, .78], [3.1, .55], [5.2, .55]]), [0, 0, 1]); neon(kanan([[4.45, 2.72], [4.95, 2.72], [5.35, 2.35]]), [0, 0, 1]);

  const papanNama: any[] = [];
  /** Papan nama bercahaya; `ry` arah hadapnya. */
  function papan(teks: string, w: number, h: number, p: P3, ry = 0, { bg = '#1f9a74', tepi = '#8dffb8', nyala = '#22f07a', fg = '#fff', ls = 0 } = {}) { const c = document.createElement('canvas'), s = phone ? 200 : 300; c.width = (w + .3) * s; c.height = (h + .3) * s; const g = c.getContext('2d'); g.scale(s, s); g.translate(.15, .15); g.shadowColor = nyala || 'transparent'; g.shadowBlur = nyala ? s * .12 : 0; g.fillStyle = bg; g.strokeStyle = tepi; g.lineWidth = .026; g.beginPath(); g.roundRect(0, 0, w, h, Math.min(.1, h / 4)); g.fill(); if (tepi) { g.stroke(); g.shadowBlur = 0; g.stroke(); } g.shadowBlur = 0; let u = h * .66; g.letterSpacing = ls + 'px'; do g.font = `800 ${(u -= .01)}px "Plus Jakarta Sans", system-ui, sans-serif`; while (g.measureText(teks).width > w * .92); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(teks, w / 2, h / 2 + u * .04);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const e = new T.Mesh(new T.PlaneGeometry(w + .3, h + .3), new T.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); e.position.set(...p); e.rotation.y = ry; papanNama.push(e); e.userData.zona = zona; if (nyala) for (let i = -1.5; i < 2; i++) lamps.push({ p: [p[0] + Math.cos(ry) * i * w / 4 + Math.sin(ry) * .1, p[1], p[2] - Math.sin(ry) * i * w / 4 + Math.cos(ry) * .1], c: NEON, k: .05 }); }
  papan('CAT PLAY ZONE', 2.75, .5, [2.68, 2.68, .03]);

  // ---------- perabot
  const plat = (w, d, x, y, z, c = BEIGE, mat = 'plush', r = .09, ry = 0, th = .07) => { const s = new T.Shape(), a = w / 2, b = d / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); put(mat, extrude(s, { depth: th - .03, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 3, curveSegments: 5 }).rotateX(-Math.PI / 2), [x, y - th + .015, z], c, [0, ry, 0]); };
  const hexa = (r, x, y, z, c = BEIGE, ry = 0) => { const s = new T.Shape(); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, b = (i + 1) / 6 * 6.283, p = (t, k) => [Math.cos(t) * r * k, Math.sin(t) * r * k] as [number, number], A = p(a, 1), B = p(b, 1), q = (u) => [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u] as [number, number]; i ? s.lineTo(...q(.15)) : s.moveTo(...q(.15)); s.lineTo(...q(.85)); const nx = p((i + 2) / 6 * 6.283, 1); s.quadraticCurveTo(B[0], B[1], B[0] + (nx[0] - B[0]) * .15, B[1] + (nx[1] - B[1]) * .15); } put('wood', extrude(s, { depth: .04, bevelEnabled: true, bevelThickness: .015, bevelSize: .015, bevelSegments: 3, curveSegments: 4 }).rotateX(-Math.PI / 2), [x, y - .055, z], c, [0, ry, 0]); };
  const tiang = (x, z, a, b, r = .075, c = '#e6cf9f') => { const g = cyl(r, b - a, 20), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i), u.getY(i) * (b - a) * 3); put('rope', g, [x, (a + b) / 2, z], c); };
  /** Papan titian dengan bilah. */
  function titian(a: P3, b: P3, w = .36) { const L = len(a, b), dx = b[0] - a[0], dz = b[2] - a[2], yaw = Math.atan2(-dz, dx), tilt = Math.atan2(b[1] - a[1], Math.hypot(dx, dz)), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; const q = new T.Matrix4().makeTranslation(...(c as P3)).multiply(new T.Matrix4().makeRotationY(yaw)).multiply(new T.Matrix4().makeRotationZ(tilt)); F.copy(q); put('wood', rbox(L, .035, w, .012), [0, 0, 0], BEIGE); const n = Math.round(L / .16); for (let i = 0; i < n; i++) put('wood', rbox(.028, .022, w * .96, .008), [(i + .5) / n * L - L / 2, .026, 0], '#b98d58'); F.identity(); }
  /** Tong berongga rebah; `ax` arah mulutnya. */
  function tong(x, y, z, r, L, ax: 'x' | 'z', c, rim = BEIGE, inn = '#5b3f8c') { const e = .05, p = [[r - e, -L / 2 + .06], [r - e, L / 2 - .02], [r - e + .012, L / 2], [r - .02, L / 2], [r, L / 2 - .03], [r, -L / 2 + .05], [r - .05, -L / 2], [.001, -L / 2]].map(([a, b]) => new T.Vector2(a, b)), rot: P3 = ax === 'x' ? [0, 0, -Math.PI / 2] : [Math.PI / 2, 0, 0];
    put('plastic', new T.LatheGeometry(p.slice(3).reverse(), 44), [x, y, z], c, rot); const g = new T.CylinderGeometry(r - e, r - e, L - .08, 36, 5, true); g.index.array.reverse(); g.attributes.normal.array.forEach((v, i, a) => (a[i] = -v)); put('plush', g, [x, y, z], inn, rot); const d: P3 = ax === 'x' ? [-L / 2 + .05, 0, 0] : [0, 0, -L / 2 + .05]; put('plush', new T.CircleGeometry(r - e, 32).rotateX(-Math.PI / 2), [x + d[0], y, z + d[2]], inn, rot);
    const o = L / 2; put('wood', new T.TorusGeometry(r - .028, .034, 10, 44), [x + (ax === 'x' ? o : 0), y, z + (ax === 'z' ? o : 0)], rim, ax === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]); }
  const gelang = (p: P3, r, ax: 'x' | 'z', c = '#c39ae0', t = .035) => put('plastic', new T.TorusGeometry(r, t, 12, 36).scale(1, 1, 1.5), p, c, ax === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]);

  // menara pojok dengan rumah bulat-berlubang
  { const x = .72, z = .72; plat(.95, .95, x, .1, z, PURPLE, 'plush', .08); plat(.8, .8, x, .84, z, LILAC, 'plush', .1); plat(.52, .52, x, 1.42, z, LILAC, 'plush', .1); tiang(x, z, .08, 1.95, .085); for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) tiang(x + a * .3, z + b * .3, .08, .78, .055);
    const w = .72, y0 = 1.9, h = .6, r = .2, side = (ry, hole) => { const s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); if (hole) { const q = new T.Path(); q.absarc(0, h / 2, r, 0, 6.2832, true); s.holes.push(q); } const g = extrude(s, { depth: .05, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, w / 2 - .05); put('plastic', g, [x, y0, z], '#dff2e6', [0, ry, 0]); if (hole) put('led', new T.TorusGeometry(r, .016, 8, 44), [x + Math.sin(ry) * (w / 2 + .005), y0 + h / 2, z + Math.cos(ry) * (w / 2 + .005)], '#fff', [0, ry, 0]); };
    side(0, 1); side(Math.PI / 2, 1); side(Math.PI, 0); side(-Math.PI / 2, 0); put('plush', rbox(w - .1, .03, w - .1, .01), [x, y0 + .03, z], '#4e7f72'); plat(w + .05, w + .05, x, y0 + h + .05, z, LILAC, 'plastic', .05); plat(w + .05, w + .05, x, y0 + .03, z, '#cfe5d8', 'plastic', .05); for (const q of [[x + .5, y0 + .3, z], [x, y0 + .3, z + .5], [x, y0 + .3, z]]) lamps.push({ p: q, c: NEON, k: .05 });
    titian([x - .05, 1.42, z + .3], [x, .84, z + 1.25], .34);
    // ayunan di kanan menara
    const ax = x + .75, az = z - .1; rod('rope', [ax - .05, 1.95, az], [ax - .05, 1.5, az], .01, '#e9dfc8', 6); put('wood', rbox(.22, .05, .12, .02), [ax - .05, 1.5, az], BEIGE, [0, .3, .2]); rod('rope', [ax - .1, 1.48, az], [ax + .1, .95, az + .05], .008, '#e9dfc8', 6); rod('rope', [ax, 1.5, az], [ax + .22, .95, az + .05], .008, '#e9dfc8', 6); put('wood', cyl(.17, .045, 28), [ax + .15, .93, az + .05], BEIGE); }
  // tabung bening kiri dan kanan
  { const c = new T.CatmullRomCurve3([[.72, 2.2, 1.1], [.68, 2.16, 1.6], [.62, 2.05, 2.2], [.6, 1.88, 2.68], [.6, 1.58, 3], [.6, 1.3, 3.1]].map((p) => V3(p as P3)), false, 'catmullrom', .5); put('tube', new T.TubeGeometry(c, 48, .2, 28)); const u = c.getPointAt(.5); gelang(u.toArray() as P3, .212, 'z'); gelang([.72, 2.2, 1.12], .21, 'z', '#dff2e6', .022); put('plastic', new T.TorusGeometry(.212, .03, 12, 36).rotateX(Math.PI / 2), [.6, 1.3, 3.1], '#c39ae0');
    put('tube', new T.CylinderGeometry(.2, .2, 2, 28, 8, true).rotateZ(Math.PI / 2), [2.08, 2.1, .6]); put('plastic', new T.TorusGeometry(.21, .022, 12, 36), [1.1, 2.2, .72], '#dff2e6', [0, Math.PI / 2, 0]); gelang([2.25, 2.1, .6], .212, 'x'); gelang([3.08, 2.1, .6], .212, 'x'); }
  // pohon tengah-kiri: susunan alas ungu-krem, lalu titian ke lantai
  { const x = .6, z = 3.1; for (const [y, w, c] of [[1.28, .46, BEIGE], [1.19, .5, LILAC], [1.1, .46, BEIGE], [1.01, .52, LILAC]] as any) plat(w, w, x, y, z, c, 'plush', .08, .1); tiang(x, z, 0, .96, .11); plat(.6, .6, x, .07, z, BEIGE); hexa(.4, x + .55, .8, z - .1, BEIGE, .3); tiang(x + .55, z - .1, 0, .74, .06); titian([x + .75, .79, z], [2.5, .02, 3.55], .44); }
  // pohon kiri
  { const x = .72, z = 4.75; plat(.66, .6, x, .07, z, BEIGE); tiang(x, z, .05, .98, .1); hexa(.56, x, 1.04, z, BEIGE); tiang(x - .05, z - .25, 1.02, 1.5, .09); plat(.5, .46, x - .05, 1.56, z - .25, BEIGE, 'wood', .08); for (const [a, b] of [[-.2, .18], [.14, .18]]) { tiang(x - .05 + a, z - .25 + b, 1.55, 1.74, .025); put('plush', new T.SphereGeometry(.045, 14, 10), [x - .05 + a, 1.78, z - .25 + b], '#c8a06c'); } titian([x + .42, 1.03, z - .1], [2.15, .02, 4.75], .42);
    const s = new T.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(-.02, .3, .22, .42); s.lineTo(.14, .5); s.quadraticCurveTo(-.2, .4, -.14, 0); put('wood', extrude(s, { depth: .05, bevelEnabled: true, bevelThickness: .012, bevelSize: .012, bevelSegments: 2, curveSegments: 14 }), [x + .05, 1.02, z + .42], BEIGE, [0, Math.PI / 2, 0]);
    tong(x + .55, .24, z + .55, .24, .42, 'x', PURPLE, LILAC); }
  { // kotak segi enam
    const s = new T.Shape(), q = new T.Path(); for (let i = 0; i <= 6; i++) { const a = i / 6 * 6.283; i ? s.lineTo(Math.cos(a) * .27, Math.sin(a) * .27) : s.moveTo(.27, 0); } for (let i = 6; i >= 0; i--) { const a = i / 6 * 6.283; i < 6 ? q.lineTo(Math.cos(a) * .22, Math.sin(a) * .22) : q.moveTo(.22, 0); } s.holes.push(q); put('wood', extrude(s, { depth: .4, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 2 }), [1.25, .245, 4.0], BEIGE, [0, Math.PI / 2, 0]); }
  tong(.62, .39, 1.98, .38, .78, 'x', LILAC, '#efe2cc'); tong(2.05, .39, .5, .38, .78, 'z', '#e9e6dc', '#efe2cc', '#8a63b8'); put('plastic', new T.CylinderGeometry(.386, .386, .3, 30, 2, true, 2.3, 1.7), [2.05, .39, .32], '#3fa489', [Math.PI / 2, 0, 0]);
  // pohon kanan
  { const x = 3.75, z = .58; plat(.6, .6, x, .07, z, BEIGE); tiang(x, z, .05, 1.84, .1); hexa(.42, x, 1, z + .1, BEIGE, .2); plat(.68, .62, x, 1.9, z, BEIGE, 'plush', .1); titian([x + .02, .99, z + .3], [x - .05, .02, z + 1.5], .42); hexa(.22, x + .5, .78, z - .1, LILAC); }
  tong(4.62, 2.1, .44, .36, .74, 'z', LILAC, '#efe2cc'); put('wood', rbox(.5, .05, .4, .015), [4.62, 1.72, .22], BEIGE); tong(4.25, .29, 1.05, .28, .5, 'z', PURPLE, LILAC);
  { const x = 4.85, z = .55; plat(.6, .58, x, .1, z, PURPLE); tiang(x, z, .06, 1.5, .085); plat(.6, .56, x, .82, z, LILAC); plat(.52, .5, x, 1.5, z, LILAC); }
  // pohon depan
  { const x = 4.55, z = 4.75, w = '#dcb79d'; plat(.64, .64, x, .1, z, PURPLE); plat(.58, .58, x, .48, z, w); plat(.58, .58, x, .86, z, w); tiang(x, z, .05, 1.34, .075, '#dfc0a4'); for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { tiang(x + a * .22, z + b * .22, .08, .44, .035, '#dfc0a4'); rod('rope', [x + a * .25, .48, z + b * .25], [x + a * .25, .8, z + b * .25], .008, '#efe2cc', 6); } put('plush', new T.CylinderGeometry(.27, .2, .07, 36), [x, 1.36, z], w); put('plush', new T.TorusGeometry(.25, .04, 12, 40).rotateX(Math.PI / 2), [x, 1.41, z], w); }
  // kasur bulat dan mainan
  put('plush', new T.TorusGeometry(.24, .095, 16, 44).rotateX(Math.PI / 2).scale(1, .8, 1), [3.62, .085, 2.55], '#b083dc'); put('plush', new T.CylinderGeometry(.22, .24, .06, 32), [3.62, .05, 2.55], '#c9a4ea'); put('wood', new T.TorusGeometry(.16, .032, 10, 36).rotateX(Math.PI / 2), [3.72, .045, 3.15], '#c98f4f');
  for (const [x, z, c] of [[2.9, 1.35, '#f0b53a'], [4.3, 2.35, '#e9e9ef'], [1.9, 2.9, '#e5688f'], [3.1, 4.9, '#62c7c0']] as any) put('plastic', new T.SphereGeometry(.055, 18, 12), [x, .065, z], c);
  for (const [x, z, r] of [[4.45, 3.5, .4], [4.5, 1.9, 1.5], [2.75, 5.1, 2.4]]) { const d: P3 = [Math.cos(r) * .1, 0, Math.sin(r) * .1]; rod('plastic', [x - d[0], .035, z - d[2]], [x + d[0], .035, z + d[2]], .02, '#e8eaf2', 10); for (const k of [-1, 1]) put('plastic', new T.SphereGeometry(.036, 12, 8), [x + d[0] * k, .036, z + d[2] * k], '#e8eaf2'); }

  const { extras, photos, signs } = plan({ T, m, put, grid, rbox, cyl, rod, seg, neon, lamps, tembok, jendela, papan, plat, tiang, tong, gelang, hook, std, N, CAP, FRAME, LILAC, BEIGE, zona: (z) => (zona = z) }, phone);

  // ---------- rangkai
  const root = new T.Group(), baked: any[] = [], gelap = ['led', 'glass', 'tube', 'pane'];
  for (const kz in bag) { const [z, k] = kz.split('|'), tirai = z.startsWith('tirai'), bahan = tirai ? m[k].clone() : m[k]; if (tirai) { bahan.transparent = true; gelap.includes(k) ? (bahan.onBeforeCompile = m[k].onBeforeCompile) : hook(bahan); } if (!m[k].map) bag[kz].forEach((g) => g.deleteAttribute('uv')); const e: any = new T.Mesh(mergeGeometries(bag[kz]), bahan); e.userData.k = k; e.userData.zona = z; if (!gelap.includes(k)) { e.castShadow = !['floor', 'rumput', 'pasir', 'batu'].includes(k); e.receiveShadow = true; baked.push(e); } else e.renderOrder = k === 'glass' ? 3 : k === 'tube' ? 2 : 0; if (tirai && !e.renderOrder) e.renderOrder = -1; root.add(e); }
  { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(glow, 3)); g.setAttribute('q', new T.Float32BufferAttribute(glowQ, 2)); g.setAttribute('l', new T.Float32BufferAttribute(glowL, 1)); g.setIndex(glowI);
    const e = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { k: { value: 1 } }, vertexShader: 'attribute vec2 q; attribute float l; varying vec2 v; varying float L; void main(){ v = q; L = l; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }', fragmentShader: 'varying vec2 v; varying float L; uniform float k; void main(){ float d = length( vec2( v.x - clamp( v.x, 0., L ), v.y ) ), a = pow( max( 0., 1. - d / .3 ), 3. ); gl_FragColor = vec4( mix( vec3( .2, .86, .45 ), vec3( .62, 1., .74 ), a * a ), a * .8 * k ); }' })); e.renderOrder = 4; e.userData.glow = true; root.add(e); }
  if (papanNama.length) root.add(...papanNama);
  const halo = root.children.find((e) => e.userData.glow) as any;
  return { root, baked, lamps, m, halo, boards: papanNama, extras, photos, signs };
}
