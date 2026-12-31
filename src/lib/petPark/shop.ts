import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { noise, tex, normalOf } from './pets';

export const WARM = [1, .77, .53], COLD = [.72, .92, 1];
const TEAL = '#4f9c9b', DARK = '#174a4d', CREAM = '#f0dcbd', OAK = '#c99b68', WHITE = '#e9e6e0';
export const INK = '#0f4a4c';

/** sin, cos, dan sejenisnya berbeda di angka terakhir antar-browser. Dibulatkan selama ruangan dibentuk, supaya titiknya sama persis dengan berkas cahaya. */
export function createShop(hook: any, phone: boolean) {
  const real = Object.fromEntries((['sin', 'cos', 'tan', 'acos', 'atan2', 'pow', 'exp', 'hypot'] as const).map((f) => [f, Math[f] as any]));
  for (const f in real) Math[f] = (...a: number[]) => { const v = real[f](...a); return Math.abs(v) < 1e3 ? Math.round(v * 2 ** 40) / 2 ** 40 : v; };
  try { return build(hook, phone); } finally { Object.assign(Math, real); }
}

/** Denah petshop. x ke kanan-belakang, z ke kanan-depan, pojok belakang di (12, 0). */
function build(hook: any, phone: boolean) {
  const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646)(41);
  const N = 256, soil = noise(N, 6, 3), hair = noise(N, 4, 9, 2, 12), grit = noise(N, 3, 21, 14, 14);
  const std = (o) => hook(new T.MeshStandardMaterial({ envMapIntensity: 1, ...o }));
  const plank = 512, pH = new Float32Array(plank * plank), cell = (x, y) => { const r = y / plank * 8 | 0, u = x / plank * 2 + (r * .37) % 1, k = Math.floor(u) % 2, a = u - Math.floor(u), b = y / plank * 8 - r; return { id: Math.abs(Math.sin((k * 57 + r * 131 + 3) * 12.9) * 43758.5 % 1), e: a < .004 || b < .03 }; };
  const h2 = (h, x, y) => h[(y % N) * N + x % N];
  for (let y = 0; y < plank; y++) for (let x = 0; x < plank; x++) pH[y * plank + x] = cell(x, y).e ? .3 : .6 + h2(hair, x, y * 2) * .12;
  const m = {
    paint: std({ vertexColors: true, roughness: .62 }),
    gloss: std({ vertexColors: true, roughness: .28 }),
    cloth: std({ vertexColors: true, roughness: .95, normalMap: normalOf(noise(N, 2, 5, 24, 24), N, .8) }),
    slab: std({ color: '#dcd9d3', roughness: .7, map: tex(N, (x, y, i) => { const v = 236 + (soil[i] - .5) * 50; return [v, v, v]; }, true), normalMap: normalOf(soil, N, 1.4) }),
    stone: std({ color: '#a9a49c', roughness: .85, map: tex(N, (x, y, i) => { const v = 220 + (soil[i] - .5) * 120 + (grit[i] - .5) * 30; return [v, v, v].map((q) => Math.min(255, q)); }, true), normalMap: normalOf(soil.map((v, i) => v + grit[i] * .15), N, 2.4) }),
    wood: std({ roughness: .5, map: tex(plank, (x, y) => { const c = cell(x, y), v = (c.e ? .62 : .86 + c.id * .2) * (.86 + h2(hair, x, y * 2) * .28); return [214 * v, 170 * v, 122 * v].map((q) => Math.min(255, q)); }, true), normalMap: normalOf(pH, plank, 2) }),
    oak: std({ color: '#ffffff', roughness: .55, map: tex(N, (x, y, i) => { const v = .84 + hair[i] * .3; return [212 * v, 166 * v, 116 * v].map((q) => Math.min(255, q)); }, true) }),
    tile: std({ roughness: .22, map: tex(N, (x, y) => { const e = x % 64 < 2 || y % 32 < 2, k = Math.abs(Math.sin((x >> 6) * 57 + (y >> 5) * 131) * 43758.5 % 1), v = e ? 1.25 : .88 + k * .2; return [70 * v, 134 * v, 134 * v]; }, true) }),
    floorTile: std({ roughness: .4, map: tex(N, (x, y, i) => { const e = x % 128 < 2 || y % 128 < 2, v = (e ? .8 : 1) * (.94 + soil[i] * .12); return [168 * v, 190 * v, 190 * v]; }, true) }),
    turf: std({ color: '#5a8a35', roughness: 1, map: tex(N, (x, y, i) => { const v = 150 + grit[i] * 90 + (soil[i] - .5) * 60; return [v, v, v]; }, true) }),
    metal: std({ vertexColors: true, roughness: .3, metalness: .85 }),
    glass: hook(new T.MeshStandardMaterial({ color: '#cfe6e4', roughness: .05, transparent: true, opacity: .16, depthWrite: false })),
    led: new T.MeshBasicMaterial({ color: '#ffe3b4', toneMapped: false }), ice: new T.MeshBasicMaterial({ color: '#d8f1ff', toneMapped: false }),
  };
  const textured: any = { slab: .3, stone: .28, wood: .25, oak: .5, tile: 1, floorTile: .5, turf: .5, cloth: 2.2 };
  for (const k in textured) for (const t of [m[k].map, m[k].normalMap]) if (t) t.anisotropy = 8;
  const bag: Record<string, any[]> = {}, F = new T.Matrix4(), M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), E = new T.Euler(), one = new T.Vector3(1, 1, 1), C = new T.Color();
  /** Titik lampu untuk dihitung: posisi, warna, kuat, arah (bila satu sisi). */
  const lamps: any[] = [];
  const at = (x, y, z, ry = 0) => F.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)), one);
  function put(mat: string, g, x = 0, y = 0, z = 0, o: any = {}) {
    g = g.index ? g.toNonIndexed() : g; const { rx = 0, ry = 0, rz = 0, c = WHITE, t = .5 } = o;
    g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), one)).applyMatrix4(F); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (t && mat !== 'led' && mat !== 'ice' && mat !== 'glass') g = new TessellateModifier(t * (phone ? 2 : 1.3), 7).modify(g);
    const n = g.attributes.position.count, p = g.attributes.position, q = g.attributes.normal, s = textured[mat];
    if (s) { const uv = []; for (let i = 0; i < n; i++) { const a = Math.abs(q.getX(i)), b = Math.abs(q.getY(i)), d = Math.abs(q.getZ(i)); uv.push(...(b > a && b > d ? [p.getX(i) * s, p.getZ(i) * s] : a > d ? [p.getZ(i) * s, p.getY(i) * s] : [p.getX(i) * s, p.getY(i) * s])); } g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); }
    if (m[mat].vertexColors) { C.set(c); const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.toArray(a, i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); if (!s) g.deleteAttribute('uv'); }
    (bag[mat] ??= []).push(g);
  }
  const box = (w, h, d) => new T.BoxGeometry(w, h, d), rbox = (w, h, d, r = .06, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), cyl = (a, b, h, s = 20) => new T.CylinderGeometry(a, b, h, s);
  /** Panel dengan sudut membulat [kiri bawah, kanan bawah, kanan atas, kiri atas]; tebalnya ke arah z negatif. */
  function shape(w, h, [a, b, c, d]) { const s = new T.Shape(); s.moveTo(a, 0); s.lineTo(w - b, 0); if (b) s.absarc(w - b, b, b, -Math.PI / 2, 0, false); s.lineTo(w, h - c); if (c) s.absarc(w - c, h - c, c, 0, Math.PI / 2, false); s.lineTo(d, h); if (d) s.absarc(d, h - d, d, Math.PI / 2, Math.PI, false); s.lineTo(0, a); if (a) s.absarc(a, a, a, Math.PI, Math.PI * 1.5, false); return s; }
  const ext = (s, d, bev = Math.min(.03, d / 4)) => new T.ExtrudeGeometry(s, { depth: d - bev * 2, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 12 }).translate(0, 0, -d + bev);
  const panel = (w, h, d, r: any = [0, 0, 0, 0]) => ext(shape(w, h, r), d);
  /** Garis lampu: bentuk menyala dan titik-titik sumber cahayanya. */
  function strip(a, b, k = 1, dir: any = null, r = .018, cold = false) { const A = new T.Vector3(...(a as [number, number, number])), B = new T.Vector3(...(b as [number, number, number])), L = A.distanceTo(B), g = cyl(r, r, L, 6); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize())); const c = A.clone().add(B).multiplyScalar(.5); put(cold ? 'ice' : 'led', g, c.x, c.y, c.z); const n = Math.max(2, Math.round(L / .3)); for (let i = 0; i < n; i++) lamps.push({ p: A.clone().lerp(B, (i + .5) / n).applyMatrix4(F).toArray(), k: k * L / n, c: cold ? COLD : null, d: dir && new T.Vector3(...(dir as [number, number, number])).transformDirection(F).toArray() }); }
  // ---------- tulisan dan gambar
  const decals: any[] = [];
  function decal(w, h, draw, x, y, z, { ry = 0, glow = false, px = 220 } = {}) { const c = document.createElement('canvas'); c.width = w * px; c.height = h * px; const g = c.getContext('2d'); g.scale(px, px); draw(g, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const e = new T.Mesh(new T.PlaneGeometry(w, h), glow ? new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }) : hook(new T.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .7 }))); e.receiveShadow = !glow; e.position.set(x, y, z); e.rotation.y = ry; e.updateMatrix(); e.applyMatrix4(F); e.userData.glow = glow; decals.push(e); return e; }
  const paw = (g, x, y, s, c, heart = '') => { g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = c; g.beginPath(); g.moveTo(0, -.12); g.bezierCurveTo(.3, -.12, .52, .2, .5, .42); g.bezierCurveTo(.48, .66, .22, .62, 0, .6); g.bezierCurveTo(-.22, .62, -.48, .66, -.5, .42); g.bezierCurveTo(-.52, .2, -.3, -.12, 0, -.12); g.fill(); for (const [a, b, r] of [[-.54, -.12, .35], [-.2, -.46, .12], [.2, -.46, -.12], [.54, -.12, -.35]]) { g.beginPath(); g.ellipse(a, b, .15, .22, -r, 0, 7); g.fill(); } if (heart) { g.fillStyle = heart; g.translate(0, .3); g.beginPath(); g.moveTo(0, .2); g.bezierCurveTo(-.34, -.04, -.16, -.26, 0, -.09); g.bezierCurveTo(.16, -.26, .34, -.04, 0, .2); g.fill(); } g.restore(); };
  const write = (g, s, x, y, size, c, w = 700, al = 'left', ls = 0) => { g.font = `${w} ${size}px "Plus Jakarta Sans", system-ui, sans-serif`; g.letterSpacing = ls + 'px'; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y); };

  // ---------- alas dan lantai
  F.identity();
  { const s = new T.Shape(), r = (x, z, q, a) => s.absarc(x, z, q, a, a + Math.PI / 2, false), H = Math.PI / 2; // x, z dilihat dari bawah
    s.moveTo(12.4, -.4); s.lineTo(12.4, 11); s.absarc(12, 11, .4, 0, H, false); s.lineTo(3.9, 11.4); s.absarc(3.9, 10.9, .5, H, Math.PI, false); s.lineTo(3.4, 8.2); s.absarc(2.8, 8.2, .6, 0, -H, true); s.lineTo(1.1, 7.6); s.absarc(1.1, 6.2, 1.4, H, Math.PI, false); s.lineTo(-.3, 2.4); s.absarc(.1, 2.4, .4, Math.PI, Math.PI * 1.5, false); s.lineTo(2.2, 2); s.lineTo(2.2, -.4); s.lineTo(12.4, -.4);
    const slab = (d, y, sc) => put('slab', new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: .05, bevelSize: .05 * sc, bevelOffset: -.05 + sc * 0, bevelSegments: 2, curveSegments: 16 }).rotateX(H), 0, y, 0, { t: .4 }); slab(.3, -.07, 1);
    const pts = s.getSpacedPoints(phone ? 90 : 150).filter((p) => p.y > 2.2 || p.x < 2); for (const p of pts) lamps.push({ p: [p.x * 1.004 - .02, -.5, p.y * 1.004 + .02], k: .05 }); }
  const floor = (mat, x0, x1, z0, z1, y = 0, t = .24) => put(mat, new T.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), (x0 + x1) / 2, y, (z0 + z1) / 2, { t });
  floor('wood', .15, 3.9, 3.3, 7.15); floor('wood', 3.9, 12, 2.9, 7.1); floor('wood', 4.3, 12, 7.1, 11.05); floor('floorTile', 3, 6.9, 0, 2.9, .004); floor('wood', 6.9, 9.7, 0, 2.9); floor('floorTile', 9.7, 12, 0, 3.3, .006);
  put('turf', rbox(5.9, .05, 4.9, .02), 7.35, .03, 4.55, { t: .24 });

  // ---------- dinding
  const WH = 3.1;
  put('paint', panel(4, WH, .22, [0, 0, 0, .5]), 2.9, 0, 0, { c: TEAL, t: .26 }); put('paint', panel(2.9, WH, .22), 6.9, 0, 0, { c: CREAM, t: .26 }); put('tile', panel(2.4, WH, .22), 9.8, 0, 0, { t: .26 });
  put('paint', box(9.55, .07, .3), 7.42, WH + .02, -.11, { c: WHITE }); put('paint', box(.34, .07, 9.3), 12.12, WH * 0 + 3.12, 1.4 + 0, { c: WHITE, t: .5 }); // topi dinding
  F.makeTranslation(12, 0, 0).multiply(M.clone().makeRotationY(-Math.PI / 2)); put('tile', panel(3.4, WH, .24), 0, 0, 0, { t: .26 }); put('paint', panel(5.9, 2.5, .24, [0, 0, .55, 0]), 3.4, 0, 0, { c: '#ead9bf', t: .3 }); F.identity();
  bag.paint.splice(bag.paint.length - 2, 1); put('paint', box(.34, .07, 3.5), 12.12, 3.12, 1.6, { c: WHITE });
  // sekat rak produk
  for (const x of [2.9, 6.9]) { F.makeTranslation(x, 0, 0).multiply(M.clone().makeRotationY(-Math.PI / 2)); put('paint', panel(2.3, WH, .2, [0, 0, .6, 0]), 0, 0, .1, { c: x < 5 ? WHITE : '#efe9de', t: .26 }); }
  F.identity(); put('paint', panel(3.8, WH - .3, .02, [0, 0, 0, 0]), 3, 0, .03, { c: TEAL, t: .22 });
  for (const [x, z] of [[2.9, -.1], [6.9, .125]]) { F.makeTranslation(x, 0, 0).multiply(M.clone().makeRotationY(-Math.PI / 2)); put('paint', panel(2.24, WH - .06, .022, [0, 0, .56, 0]), 0, 0, z, { c: TEAL, t: .16 }); } F.identity();

  // ---------- papan nama
  F.makeTranslation(-.1, 0, 3.3);
  put('stone', panel(2.9, 4.1, .75, [0, 0, .75, .75]), 0, 0, 0, { t: .24 }); put('paint', panel(3.05, 4.2, .12, [0, 0, .8, .8]), -.075, 0, -.7, { c: WHITE, t: .4 });
  put('gloss', new T.CylinderGeometry(.98, .98, .1, 56, 1, true).rotateX(Math.PI / 2), 1.45, 2.95, .09, { c: '#fbfaf6', t: 0 }); put('gloss', new T.RingGeometry(.001, .98, 56, 8), 1.45, 2.95, .14, { c: '#fbfaf6', t: 0 }); { const g = new T.TorusGeometry(1.0, .03, 8, 72); put('led', g, 1.45, 2.95, .05); for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; lamps.push({ p: new T.Vector3(1.45 + Math.cos(a) * 1.1, 2.95 + Math.sin(a) * 1.1, .1).applyMatrix4(F).toArray(), k: .11 }); } }
  // Tapak kaki di tiga papan ini diganti logo toko oleh scene.ts, bila logonya ada.
  const signs = [decal(1.6, 1.6, (g) => paw(g, .8, .82, .88, INK, '#ffffff'), 1.45, 2.95, .15, { px: 320 })];
  decal(2.4, 1.5, (g) => { write(g, 'ShortTail.id', 1.2, .2, .34, '#ffffff', 800, 'center'); ['Snack & Dental Treats', 'Food Topper', 'Perfume & Goods', 'Tag Anabul'].forEach((s, i) => { paw(g, .22, .6 + i * .27, .1, '#ffffff'); write(g, s, .45, .61 + i * .27, .165, '#ffffff', 600); }); }, 1.62, 1.18, .012, { px: 300, glow: true });

  // ---------- meja kasir
  F.makeTranslation(2.55, 0, 5.55);
  { const bean = (w, d, r) => { const s = new T.Shape(); s.moveTo(-w + .15, -d); s.lineTo(w - r, -d); s.absarc(w - r, 0, d, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-w + r, d); s.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-w, -d + .15); s.absarc(-w + .15, -d + .15, .15, Math.PI, Math.PI * 1.5, false); return s; };
    const up = (s, h, bev = .02) => new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 20 }).rotateX(Math.PI / 2);
    put('oak', up(bean(1.42, .5, .5), .82), 0, .98, 0, { t: .16 }); put('gloss', up(bean(1.52, .6, .6), .07, .03), 0, 1.08, 0, { c: '#f6f1e8', t: .2 }); put('paint', up(bean(1.34, .42, .42), .16), 0, .16, 0, { c: '#4a3c2e' });
    const q = bean(1.44, .52, .52).getSpacedPoints(60).filter((p) => p.y > -.3); q.forEach((p, i) => { for (const [y, k] of [[.1, .1], [.93, .028]]) lamps.push({ p: new T.Vector3(p.x * 1.05, y, p.y * 1.1).applyMatrix4(F).toArray(), k }); if (i) { const a = q[i - 1]; if (a.distanceTo(p) < .4) for (const y of [.12, .95]) put('led', cyl(.013, .013, a.distanceTo(p) + .01, 5).rotateX(Math.PI / 2).rotateY(Math.atan2(p.x - a.x, p.y - a.y)), (a.x + p.x) / 2, y, (a.y + p.y) / 2); } });
    decal(2, .6, (g) => { write(g, 'SELAMAT', .86, .18, .2, INK, 800, 'center', .02); write(g, 'DATANG', .86, .42, .2, INK, 800, 'center', .02); paw(g, 1.62, .28, .22, INK); }, -.05, .55, .528, { px: 300 });
    put('gloss', rbox(.72, .44, .04, .02), .15, 1.46, -.12, { c: '#191c1f', ry: .25 }); put('metal', cyl(.03, .03, .2, 8), .15, 1.18, -.15, { c: '#30343a' }); put('metal', cyl(.14, .15, .02, 20), .15, 1.125, -.15, { c: '#30343a' }); put('gloss', rbox(.5, .03, .17, .01), .1, 1.13, .16, { c: '#22262a', ry: .1 }); put('gloss', rbox(.3, .16, .24, .04), .95, 1.17, .05, { c: '#f3eee4' }); put('metal', cyl(.012, .012, .02, 8), 0, 1.1, 0, { c: '#30343a' }); }

  // ---------- rak produk
  const P1 = ['#d98a94', '#76b39d', '#e3b04b', '#5f8fb4', '#efe3cf', '#c9654b', '#8d79b5', '#f0a36b', '#3f7f7a'];
  const pick = () => P1[rnd() * P1.length | 0];
  const pouch = (x, y, z, s = 1, c = pick()) => { const g = rbox(.19 * s, .3 * s, .1 * s, .035 * s, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > .08 * s) p.setZ(i, p.getZ(i) * .45); g.computeVertexNormals(); put('gloss', g, x, y + .15 * s, z, { c, t: 0 }); put('paint', box(.13 * s, .12 * s, .012), x, y + .11 * s, z + .048 * s, { c: '#fbf5ea', t: 0 }); };
  const can = (x, y, z, s = 1, c = pick()) => { put('gloss', cyl(.075 * s, .075 * s, .17 * s, 14), x, y + .085 * s, z, { c, t: 0 }); put('metal', cyl(.077 * s, .077 * s, .012, 14), x, y + .172 * s, z, { c: '#d6d6d2', t: 0 }); put('paint', cyl(.0765 * s, .0765 * s, .06 * s, 14), x, y + .085 * s, z, { c: '#f7efe2', t: 0 }); };
  const bottle = (x, y, z, s = 1, c = pick()) => { put('gloss', cyl(.055 * s, .062 * s, .17 * s, 12), x, y + .085 * s, z, { c, t: 0 }); put('gloss', cyl(.02 * s, .05 * s, .04 * s, 10), x, y + .19 * s, z, { c, t: 0 }); put('paint', cyl(.024 * s, .024 * s, .05 * s, 8), x, y + .23 * s, z, { c: '#2b2b2b', t: 0 }); };
  const bed = (x, y, z, c) => { put('cloth', new T.TorusGeometry(.2, .075, 8, 20).rotateX(Math.PI / 2).scale(1, .9, .72), x, y + .07, z, { c, t: 0 }); put('cloth', cyl(.18, .18, .05, 16).scale(1, 1, .72), x, y + .05, z, { c: '#f1e7d6', t: 0 }); };
  const kinds = [pouch, can, bottle];
  /** Satu lemari rak menghadap +z; `fill` jenis barang tiap papan. */
  function rack(x, z, w, h, fill, title = '', arch = false) {
    const d = .5, keep = F.clone(); F.multiply(M.clone().makeTranslation(x, 0, z));
    put('oak', box(w, h, .04), 0, h / 2, -d / 2, { t: .16 }); for (const s of [-1, 1]) put('oak', box(.05, h, d), s * (w / 2 - .025), h / 2, 0, { t: .2 }); put('oak', box(w, .34, d), 0, h - .17, .012, { t: .2 }); put('oak', box(w, .5, d), 0, .25, 0, { t: .2 });
    if (arch) for (const s of [-1, 1]) { const a = new T.Shape(); a.moveTo(-.15, 0); a.lineTo(.15, 0); a.lineTo(.15, .2); a.absarc(0, .2, .15, 0, Math.PI, false); put('paint', new T.ShapeGeometry(a, 10), s * w / 4, .06, d / 2 + .006, { c: '#5b3f28', t: 0 }); }
    const n = fill.length, y0 = .5, st = (h - .34 - y0) / n; fill.forEach((k, i) => { const y = y0 + i * st; if (i) put('oak', box(w - .08, .035, d - .04), 0, y - .018, 0, { t: .2 }); strip([-w / 2 + .1, y + st - .05, d / 2 - .06], [w / 2 - .1, y + st - .05, d / 2 - .06], .24, null, .008); const gap = [.215, .175, .15, .5][k], cn = Math.max(1, Math.floor((w - .16) / gap)), col = pick(), col2 = pick(); for (let j = 0; j < cn; j++) { const X = (j - (cn - 1) / 2) * gap, c = j < cn / 2 ? col : col2; if (k === 3) bed(X, y, .02, c); else for (const zz of phone ? [.1] : [.1, -.07]) kinds[k](X, y, zz, k === 0 ? Math.min(1, st / .36) : 1, c); } });
    if (title) decal(w - .1, .26, (g, W, H) => write(g, title, W / 2, H / 2, title.length > 9 ? .068 : .1, '#5b3f28', 700, 'center', .006), 0, h - .17, d / 2 + .02, { px: 300 }); F.copy(keep); }
  F.identity(); rack(3.46, .32, .8, 2.55, [0, 0, 1], 'SNACK', true); rack(4.27, .32, .8, 2.55, [1, 0, 0], 'DENTAL TREATS', true); rack(5.08, .32, .8, 2.55, [2, 2, 1], 'TOPPER', true);
  // Showcase dua pintu, sejajar dan setinggi rak: kiri chiller, kanan freezer. Lampunya putih dingin, supaya terbaca sebagai pendingin.
  F.makeTranslation(6.12, 0, .33);
  { const w = 1.24, h = 2.55, d = .54, y0 = .36, y1 = 2.2, dk = '#1d3b40', cw = w / 2 - .05;
    for (const s of [-1, 1]) put('gloss', box(.05, h, d), s * (w / 2 - .025), h / 2, 0, { c: dk, t: .24 }); put('gloss', box(.04, y1 - y0, d - .06), 0, (y0 + y1) / 2, -.01, { c: '#eef4f5', t: .2 }); put('gloss', box(w, h - y1, d), 0, (h + y1) / 2, 0, { c: dk, t: .24 }); put('gloss', box(w, y0, d), 0, y0 / 2, 0, { c: dk, t: .24 });
    put('paint', box(w - .08, y1 - y0, .03), 0, (y0 + y1) / 2, -d / 2 + .02, { c: '#f3f8f9', t: .14 }); for (let i = 0; i < 6; i++) put('metal', box(w - .2, .014, .012), 0, .09 + i * .036, d / 2 + .004, { c: '#8d989b', t: 0 });
    for (const s of [-1, 1]) { const X = s * w / 4; for (const e of [-1, 1]) strip([X + e * (cw / 2 - .02), y0 + .06, d / 2 - .06], [X + e * (cw / 2 - .02), y1 - .06, d / 2 - .06], .2, null, .009, true);
      for (let i = 0; i < 4; i++) { const y = y0 + .03 + i * .455; put('metal', box(cw - .05, .012, d - .14), X, y, -.01, { c: '#cfd8da', t: 0 }); put('paint', box(cw - .05, .045, .008), X, y + .008, d / 2 - .075, { c: '#ffffff', t: 0 });
        const n = s < 0 ? [3, 3, 2, 3][i] : [3, 2, 3, 2][i], gap = (cw - .1) / n, c = (s < 0 ? ['#76b39d', '#e3b04b', '#d98a94', '#5f8fb4'] : ['#5f8fb4', '#c9654b', '#8d79b5', '#76b39d'])[i];
        for (let j = 0; j < n; j++) for (const z of phone ? [.06] : [.06, -.12]) { const x = X + (j - (n - 1) / 2) * gap; if (s < 0 && i % 3 === 0) bottle(x, y + .01, z, 1.15, c); else if (s < 0 ? i === 1 : i % 2 === 0) can(x, y + .01, z, .92, c); else pouch(x, y + .01, z, 1.05, c); } }
      for (const [a, b, x, y] of [[cw + .03, .035, X, y0 + .01], [cw + .03, .035, X, y1 - .01], [.03, y1 - y0, X - cw / 2, (y0 + y1) / 2], [.03, y1 - y0, X + cw / 2, (y0 + y1) / 2]]) put('metal', box(a, b, .035), x, y, d / 2 + .012, { c: '#6d7679', t: .4 });
      put('glass', box(cw - .02, y1 - y0 - .03, .012), X, (y0 + y1) / 2, d / 2 + .012); put('metal', cyl(.013, .013, .62, 8), s * .075, 1.3, d / 2 + .075, { c: '#d9dee0', t: 0 }); for (const q of [-.27, .27]) put('metal', box(.018, .018, .06), s * .075, 1.3 + q, d / 2 + .045, { c: '#d9dee0', t: 0 });
      decal(w / 2 - .06, .22, (g, W, H) => { write(g, s < 0 ? 'CHILLER' : 'FREEZER', W / 2, H / 2, .098, '#eafaff', 700, 'center', .012); }, X, (h + y1) / 2, d / 2 + .012, { px: 320, glow: true }); }
    decal(cw - .04, y1 - y0 - .06, (g, W, H) => { const e = (x, y, r, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(240,250,255,${a})`); q.addColorStop(1, 'rgba(240,250,255,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H); }; e(0, H, .5, .6); e(W, H, .42, .5); e(0, 0, .3, .4); e(W, 0, .36, .45); }, w / 4, (y0 + y1) / 2, d / 2 + .024, { px: 160, glow: true }); }
  F.identity();
  strip([3.15, 2.66, .5], [6.62, 2.62, .5], .4, null, .014);
  put('oak', cyl(.54, .48, .5, 32), 4.32, .25, 1.75, { t: .16 }); put('gloss', cyl(.62, .62, .06, 40), 4.32, .53, 1.75, { c: '#f3e6cf', t: .2 }); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; (i % 2 ? can : pouch)(4.32 + Math.cos(a) * .43, .56, 1.75 + Math.sin(a) * .43, 1, P1[i % P1.length]); } put('oak', cyl(.3, .3, .2, 24), 4.32, .66, 1.75, { t: .2 }); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; can(4.32 + Math.cos(a) * .19, .76, 1.75 + Math.sin(a) * .19, 1, '#c9654b'); } can(4.32, .76, 1.75, 1.2, '#76b39d');

  // ---------- dinding krem: jejak kaki dan rumah istirahat
  decal(2.5, 1.4, (g) => { paw(g, .62, .68, .72, '#3c7673'); paw(g, 1.42, 1.08, .34, '#3c7673'); paw(g, 2.0, .5, .46, '#3c7673'); }, 8.35, 2.25, .012);
  F.makeTranslation(7.75, 0, .62);
  { const a = new T.Shape(); a.absarc(0, .75, .72, 0, Math.PI, false); a.lineTo(-.72, 0); a.lineTo(-.58, 0); a.lineTo(-.58, .75); a.absarc(0, .75, .58, Math.PI, 0, true); a.lineTo(.58, 0); a.lineTo(.72, 0); put('oak', ext(a, .95), 0, 0, .48, { t: .16 }); put('oak', box(1.3, .22, .9), 0, .14, 0, { t: .2 }); put('paint', new T.CircleGeometry(.6, 28), 0, .75, -.42, { c: '#e5cda5', t: .16 }); put('cloth', rbox(1.1, .2, .8, .08, 3), 0, .33, .02, { c: '#86a04a', t: .16 }); for (const s of [-1, 1]) put('cloth', rbox(.46, .4, .16, .07, 3), s * .26, .58, -.26, { c: s < 0 ? '#76913c' : '#9db35f', rx: -.25, t: .14 }); }
  F.makeTranslation(9.15, 0, .55); put('cloth', rbox(1.25, .28, .8, .09, 3), 0, .36, .05, { c: '#5f9c8e', t: .16 }); put('cloth', rbox(1.25, .62, .2, .09, 3), 0, .7, -.32, { c: '#6aa697', t: .16 }); put('oak', box(1.2, .2, .72), 0, .12, .04, { t: .2 });

  // ---------- dinding foto (dinding kanan belakang)
  F.makeTranslation(12, 0, 0).multiply(M.clone().makeRotationY(-Math.PI / 2));
  decal(2.9, .34, (g, w, h) => write(g, 'KELUARGA SHORTTAIL', w / 2, h / 2, .2, '#ffffff', 800, 'center', .02), 1.7, 2.78, .02, { px: 260 });
  strip([.35, 2.55, .12], [3.05, 2.55, .12], 1.3, null, .012); put('metal', box(2.8, .03, .1), 1.7, 2.58, .07, { c: '#3a3328' });
  // Dua belas bingkai; fotonya satu kanvas bersama, diisi scene.ts.
  for (let i = 0; i < 12; i++) put('paint', rbox(.6, .6, .04, .012), .65 + i % 4 * .7, 2.13 - (i / 4 | 0) * .66, .03, { c: (i + (i / 4 | 0)) & 1 ? '#2b211a' : '#c89a62', t: 0 });
  const wall = decal(2.6, 1.82, (g) => { for (let i = 0; i < 12; i++) { g.fillStyle = '#efe6d5'; g.fillRect(i % 4 * .7, (i / 4 | 0) * .66, .5, .5); paw(g, .25 + i % 4 * .7, .25 + (i / 4 | 0) * .66, .24, '#b9ab97'); } }, 1.7, 1.47, .056, { px: 360 });
  put('oak', rbox(2.6, .1, .44, .03), 1.7, .5, .3, { t: .18 }); for (const s of [.6, 2.8]) put('oak', box(.1, .46, .36), s, .23, .3); put('cloth', rbox(.9, .1, .4, .04, 3), 1.2, .6, .3, { c: '#e8a13f', t: .16 });
  // pojok: lampu bundar dan meja
  F.identity(); put('led', new T.TorusGeometry(.36, .035, 8, 48), 10.75, 2.1, .06); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; lamps.push({ p: [10.75 + Math.cos(a) * .36, 2.1 + Math.sin(a) * .36, .16], k: .13 }); } put('gloss', cyl(.33, .33, .02, 36).rotateX(Math.PI / 2), 10.75, 2.1, .03, { c: '#eef3f1' }); signs.push(decal(.5, .5, (g) => paw(g, .25, .26, .3, INK), 10.75, 2.1, .06, { px: 512 }));
  put('oak', rbox(1.5, .7, .5, .03), 10.75, .35, .28, { t: .18 }); put('gloss', rbox(1.6, .05, .56, .02), 10.75, .73, .28, { c: '#f4efe6', t: .2 }); [10.2, 10.38, 10.55].forEach((x, i) => bottle(x, .755, .25, 1.3, ['#efe3cf', '#76b39d', '#e3b04b'][i]));

  // ---------- tiga ruang pajang di dinding kanan
  F.makeTranslation(12, 0, 3.55).multiply(M.clone().makeRotationY(-Math.PI / 2));
  for (let i = 0; i < 3; i++) { const x = i * 1.72, w = 1.66, h = 2.05, D = 1.35; const keep = F.clone(); F.multiply(M.clone().makeTranslation(x + w / 2, 0, 0));
    put('paint', box(w, .14, D), 0, .07, D / 2, { c: WHITE, t: .2 }); put('paint', box(w, .12, D), 0, h, D / 2, { c: WHITE, t: .3 }); put('paint', box(w - .1, h - .15, .03), 0, h / 2, .03, { c: '#f3d8ae', t: .15 });
    for (const s of i ? [1] : [-1, 1]) put('paint', panel(D, h + .05, .1, [0, 0, .25, 0]), s * w / 2 + (s > 0 ? 0 : 0), 0, 0, { c: '#f2e6d2', ry: -Math.PI / 2, t: .16 });
    decal(1.3, .8, (g) => { paw(g, .35, .5, .3, '#c99558'); paw(g, .95, .3, .22, '#c99558'); }, 0, 1.6, .05);
    strip([-w / 2 + .12, h - .09, .18], [w / 2 - .12, h - .09, .18], .9, null, .014); strip([-w / 2 + .12, h - .16, D - .06], [w / 2 - .12, h - .16, D - .06], .5, null, .01);
    put('oak', rbox(w - .2, .06, .5, .02), 0, 1.05, .3, { t: .16 }); put('oak', rbox(w - .2, .42, .8, .03), 0, .35, .48, { t: .16 });
    if (i === 0) { for (let j = 0; j < 6; j++) bottle((j - 2.5) * .21, 1.08, .32, 1.35, P1[j]); for (let j = 0; j < 5; j++) bottle((j - 2) * .25, .56, .55, 1.5, P1[(j + 3) % 9]); }
    if (i === 1) { bed(-.35, 1.08, .3, '#c9654b'); bed(.35, 1.08, .3, '#7f8f9c'); put('cloth', rbox(.6, .3, .42, .12, 3), -.35, .71, .5, { c: '#5f8fb4', t: .14 }); put('cloth', rbox(.5, .26, .42, .12, 3), .36, .69, .5, { c: '#e8a13f', t: .14 }); }
    if (i === 2) { for (let j = 0; j < 5; j++) { put('metal', cyl(.1, .1, .02, 24).rotateX(Math.PI / 2), (j - 2) * .25, 1.24, .3, { c: ['#d9b15c', '#c9cdd2', '#d99a86', '#d9b15c', '#c9cdd2'][j], t: 0 }); put('oak', box(.12, .05, .1), (j - 2) * .25, 1.1, .3, { t: 0 }); } for (let j = 0; j < 5; j++) pouch((j - 2) * .26, .56, .55, 1.15, P1[(j * 2 + 1) % 9]); }
    put('oak', box(w, .26, .05), 0, h - .07, D, { t: .2 }); decal(1.3, .2, (g, W, H) => write(g, ['PERFUME', 'GOODS', 'TAG ANABUL'][i], W / 2, H / 2, .13, '#5b3f28', 700, 'center', .02), 0, 1.98, D + .032, { px: 300 }); F.copy(keep); }

  // ---------- mainan di rumput
  F.compose(new T.Vector3(8.75, .05, 2.75), new T.Quaternion().setFromEuler(new T.Euler(0, .12, 0)), one);
  { const post = '#d99a4e'; for (const x of [-.35, .35]) for (const z of [-.35, .35]) put('oak', rbox(.09, 1.35, .09, .02), x, .67, z, { t: .3 }); put('oak', rbox(.84, .07, .84, .02), 0, .68, 0, { t: .2 });
    const a = new T.Shape(); a.absarc(0, 0, .46, 0, Math.PI, false); a.absarc(0, 0, .4, Math.PI, 0, true); put('gloss', ext(a, .9, .015), 0, 1.3, .45, { c: '#c8412f', t: .2 });
    const s = new T.CatmullRomCurve3([[-.42, .74, 0], [-.7, .6, 0], [-1.05, .36, 0], [-1.35, .2, 0], [-1.62, .16, 0]].map((p) => new T.Vector3(...p))), q = 18, pos = [], ix = []; for (let i = 0; i <= q; i++) { const p = s.getPoint(i / q); [[-.29, .17], [-.25, .17], [-.25, .0], [.25, .0], [.25, .17], [.29, .17], [.29, -.05], [-.29, -.05]].forEach(([z, y]) => pos.push(p.x, p.y + y, z)); } for (let i = 0; i < q; i++) for (let j = 0; j < 8; j++) { const A = i * 8 + j, B = i * 8 + (j + 1) % 8; ix.push(A, B, A + 8, B, B + 8, A + 8); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); g.setIndex(ix); const flat = g.toNonIndexed(); flat.computeVertexNormals(); put('gloss', flat, 0, 0, 0, { c: '#2378b8', t: .25 });
    put('gloss', new T.TorusGeometry(.33, .07, 10, 28).rotateY(Math.PI / 2), .46, .95, 0, { c: '#eab23c', t: .2 }); put('oak', new T.CylinderGeometry(.33, .33, .7, 26, 1, true).rotateZ(Math.PI / 2), .8, .95, 0, { t: .16 }); put('gloss', new T.TorusGeometry(.33, .07, 10, 28).rotateY(Math.PI / 2), 1.15, .95, 0, { c: '#eab23c', t: .2 }); put('gloss', new T.TorusGeometry(.33, .05, 10, 28).rotateY(Math.PI / 2), .8, .95, 0, { c: '#c8412f', t: .2 }); for (const z of [-.22, .22]) put('oak', rbox(.08, .66, .08, .02), 1.08, .33, z, { t: .3 }); put('paint', new T.CircleGeometry(.31, 24).rotateY(-Math.PI / 2), 1.12, .95, 0, { c: '#3a2413', t: 0 }); void post; }
  F.identity();
  // pagar kaca
  const fence = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 1.3), a = Math.atan2(z1 - z0, x1 - x0); for (let i = 0; i <= n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; put('metal', cyl(.025, .025, .82, 8), x, .41, z, { c: '#565d60', t: .4 }); put('metal', cyl(.06, .06, .02, 12), x, .02, z, { c: '#565d60', t: 0 }); if (i < n) put('glass', box(L / n - .12, .62, .015), x0 + (x1 - x0) * (k + .5 / n), .44, z0 + (z1 - z0) * (k + .5 / n), { ry: -a }); } };
  fence(4.25, 4.4, 4.25, 7.15); fence(4.25, 7.15, 10.4, 7.15);

  // ---------- sudut santai
  F.makeTranslation(7.6, 0, 7.85);
  put('cloth', rbox(3.1, .3, .95, .09, 3), 0, .36, .1, { c: '#d8c4a4', t: .16 }); put('cloth', rbox(3.1, .62, .24, .1, 3), 0, .66, -.36, { c: '#cfb996', t: .16 }); put('cloth', rbox(.24, .52, .98, .1, 3), 1.46, .5, .1, { c: '#cfb996', t: .16 }); for (const s of [-1, 0, 1]) put('cloth', rbox(.86, .16, .74, .07, 3), s * .9 - .1, .56, .16, { c: '#e2d0b2', t: .14 }); put('oak', box(2.9, .14, .8), 0, .13, .08, { t: .2 });
  put('cloth', rbox(.5, .46, .18, .085, 3), -.15, .84, -.1, { c: '#e08f2f', rx: -.22, ry: .12, t: .12 }); put('cloth', rbox(.46, .42, .18, .085, 3), .42, .82, -.08, { c: '#3f7f86', rx: -.22, ry: -.15, t: .12 });
  F.makeTranslation(8.1, 0, 9.75); put('cloth', new T.TorusGeometry(.72, .2, 14, 44).rotateX(Math.PI / 2), 0, .2, 0, { c: '#cdb491', t: .14 }); put('cloth', new T.SphereGeometry(.68, 28, 10).scale(1, .2, 1), 0, .14, 0, { c: '#eadcc3', t: .14 });
  F.makeTranslation(10.95, 0, 9.1); { const p = (x, z, h) => put('cloth', cyl(.085, .085, h, 14), x, h / 2 + .06, z, { c: '#c2a071', t: .16 }), sh = (x, y, z, r) => { put('cloth', cyl(r, r, .09, 26), x, y, z, { c: '#eadcc4', t: .14 }); }; put('cloth', rbox(1.2, .1, 1.1, .04), 0, .05, 0, { c: '#dcc8a8', t: .16 }); p(-.32, .2, .95); p(.3, -.25, 1.75); p(.3, .3, 1.35); sh(-.32, 1.05, .2, .38); sh(.3, 1.85, -.25, .36); sh(.32, 1.42, .32, .32); put('cloth', rbox(.62, .56, .56, .08), .22, .4, -.15, { c: '#d8c09a', t: .14 }); put('paint', new T.CircleGeometry(.17, 20), .22, .4, .135, { c: '#4a3626', t: 0 }); }
  F.identity(); put('oak', cyl(.42, .42, .05, 32), 5.35, .5, 9.2, { t: .18 }); put('metal', cyl(.03, .03, .48, 8), 5.35, .25, 9.2, { c: '#5a6064' }); put('metal', cyl(.22, .24, .02, 24), 5.35, .02, 9.2, { c: '#5a6064' }); put('gloss', cyl(.07, .055, .12, 16), 5.25, .585, 9.25, { c: '#ffffff', t: 0 });
  put('paint', new T.CylinderGeometry(1.5, 1.5, .014, 48).scale(1.25, 1, 1), 7.7, .008, 9.4, { c: '#e9dcc6', t: .22 });
  put('paint', panel(1.6, 1.35, .16, [0, 0, 0, .3]), 10.45, 0, 11.1, { c: WHITE, t: .24 }); put('paint', panel(1.9, 1.35, .16, [0, 0, 0, 0]), 12.16, 0, 11.1 - 0, { c: WHITE, ry: Math.PI / 2, t: .24 });
  signs.push(decal(.8, .8, (g) => { g.fillStyle = '#fbf7ee'; g.fillRect(.05, .05, .7, .7); g.strokeStyle = '#b98d58'; g.lineWidth = .04; g.strokeRect(.05, .05, .7, .7); paw(g, .4, .42, .36, '#3c7673'); }, 11.3, .78, 11.115, { px: 480 }));

  // ---------- papan depan dan pot panjang
  put('paint', rbox(.95, .34, 3.5, .05), 3.95, .15, 9.35, { c: '#5c4a3a', t: .24 });
  F.makeTranslation(3.42, 0, 9.3).multiply(M.clone().makeRotationY(-Math.PI / 2)); put('gloss', panel(2.5, .95, .3, [.12, .12, .3, .3]), -1.25, .5, 0, { c: '#17373c', t: .2 }); decal(2.4, .85, (g) => { paw(g, .42, .42, .5, '#fff3d8'); }, 0, .975, .012, { glow: true }); decal(2.4, .85, (g) => { write(g, 'HAPPY PETS.', .86, .29, .23, '#ffffff', 800); write(g, 'HAPPY YOU.', .86, .58, .23, '#ffffff', 800); }, 0, .975, .013, { px: 300, glow: true }); for (const y of [.8, 1.05]) lamps.push({ p: new T.Vector3(-.78, y, .2).applyMatrix4(F).toArray(), k: .16 });
  F.identity();
  // lampu langit-langit tak terlihat: memberi kolam cahaya lembut di tiap ruang
  for (const [x, y, z, k] of [[4.9, 3.0, 1.6, 2], [8.3, 3.6, 1.2, 2], [10.6, 3.4, 1.6, 1.8], [8, 3.6, 9, 2.4], [2.4, 3.4, 5.6, 2]]) for (const a of [0, 1, 2]) lamps.push({ p: [x + Math.cos(a * 2.1) * .3, y, z + Math.sin(a * 2.1) * .3], k: k / 3, d: [0, -1, 0] });

  // ---------- tanaman
  const long = [], leaf = [], col = (l) => l[rnd() * l.length | 0], G = ['#4c7f35', '#5f9440', '#3a6a2c', '#74a650'];
  const pot = (x, z, r, h, c = '#d9d4ca', y = 0) => { put('gloss', cyl(r, r * .78, h, 26), x, y + h / 2, z, { c, t: .18 }); put('paint', cyl(r * .88, r * .88, .02, 20), x, y + h - .005, z, { c: '#3a2a1c', t: 0 }); };
  const palm = (x, y, z, s, n, dr = 1) => { for (let i = 0; i < n; i++) { const k = i / n; long.push([x, y, z, i * 2.4, .25 + k * 1.05 * dr, s * (.75 + rnd() * .4) * (1 - k * .25), col(G)]); } };
  const shrub = (x, y, z, r, n) => { for (let i = 0; i < n * (phone ? .55 : 1); i++) { const u = rnd() * 1.25 - .25, a = rnd() * 6.283, q = Math.sqrt(Math.max(0, 1 - u * u)), k = r * (.72 + rnd() * .34); leaf.push([x + Math.cos(a) * q * k, y + u * k, z + Math.sin(a) * q * k, [Math.cos(a) * q, u + .3, Math.sin(a) * q], r * (.2 + rnd() * .12), col(G), .55 + .45 * (u + .25)]); } put('paint', new T.SphereGeometry(r * .78, 14, 10), x, y, z, { c: '#24421b', t: 0 }); };
  pot(7.02, 1.7 - .55 + .9, .2, .42); palm(7.02, .4, 2.05, .75, 18); pot(9.95 - .1, 1.15, .24, .5, '#8d918f'); palm(9.85, .5, 1.15, 1.15, 26, .8); pot(11.45, .62, .22, .5, '#d9d4ca'); palm(11.45, .5, .62, .85, 18);
  put('stone', rbox(.8, .5, .7, .04), .42, .25, 4.0, { t: .2 }); palm(.42, .48, 4.0, .72, 30); shrub(.42, .5, 4.0, .33, 120);
  pot(1.55, 5.3, .15, .24, '#efe9dd', 1.1); palm(1.55, 1.32, 5.3, .62, 20); pot(3.55, 5.35, .08, .12, '#efe9dd', 1.1); shrub(3.55, 1.27, 5.35, .11, 40);
  pot(10.15, 7.55, .2, .4); palm(10.15, .4, 7.55, .6, 16); palm(4.05, .36, 7.95, .95, 24); shrub(4.0, .4, 7.9, .36, 160);
  for (let i = 0; i < 9; i++) { shrub(3.62 + (i % 2) * .16, .3, 8.0 + i * .34, .24 + rnd() * .06, 130); shrub(4.2, .34, 8.1 + i * .34, .27, 90); }
  const bloom = []; for (let i = 0; i < 15; i++) bloom.push([3.42 + rnd() * .15, .38 + rnd() * .12, 7.95 + rnd() * 2.9]); bloom.forEach(([x, y, z], i) => { const c = ['#f29a7c', '#f6c3a4', '#f7e3b2'][i % 3]; for (let k = 0; k < 5; k++) { const a = k * 1.256; put('paint', new T.SphereGeometry(.032, 6, 5), x - .02, y + Math.sin(a) * .035, z + Math.cos(a) * .035, { c, t: 0 }); } put('paint', new T.SphereGeometry(.02, 6, 5), x - .045, y, z, { c: '#e2a52c', t: 0 }); });

  const root = new T.Group(), baked: any[] = [];
  for (const k in bag) { let g: any = mergeGeometries(bag[k]); if (!['led', 'ice', 'glass'].includes(k)) { g = mergeVertices(g, 1e-3); } const e = new T.Mesh(g, m[k]); e.castShadow = !['led', 'ice', 'glass', 'turf'].includes(k); e.receiveShadow = !['led', 'ice'].includes(k); if (k === 'glass') e.renderOrder = 2; e.userData.k = k; root.add(e); if (!['led', 'ice', 'glass'].includes(k)) baked.push(e); }
  decals.forEach((e) => { root.add(e); if (!e.userData.glow) { e.geometry = new T.PlaneGeometry(e.geometry.parameters.width, e.geometry.parameters.height, 8, 5); baked.push(e); } e.renderOrder = 1; });
  // Lantai di sekeliling denah, memudar ke tepi; menerima cahaya tetapi tidak menghalanginya.
  const groundM = hook(new T.MeshStandardMaterial({ roughness: .75, transparent: true })), c = document.createElement('canvas'); c.width = c.height = 256; { const g = c.getContext('2d'), a = g.createRadialGradient(128, 128, 40, 128, 128, 127); a.addColorStop(0, '#fff'); a.addColorStop(.45, '#fff'); a.addColorStop(1, '#000'); g.fillStyle = a; g.fillRect(0, 0, 256, 256); groundM.alphaMap = new T.CanvasTexture(c); }
  const ground = new T.Mesh(new T.PlaneGeometry(44, 44, 96, 96).rotateX(-Math.PI / 2).translate(6, -.46, 5.4), groundM); ground.receiveShadow = true; ground.renderOrder = -1; root.add(ground); baked.push(ground);
  return { root, baked, lamps, long, leaf, m, groundM, wall, signs, paw, write, turf: [4.45, 10.25, 2.15, 6.95] };
}
