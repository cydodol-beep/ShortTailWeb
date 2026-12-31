import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FADE, SKY, moodAt, petsFor, type Mood } from './mood';
import type { FamilyPet } from './familyPets';

// Badan dan halaman digambar dengan kode; tidak ada berkas model atau tekstur yang diunduh.
const U = 1 / 60;
const PET = 'absolute left-0 top-0 p-0 rounded-full overflow-hidden bg-[#EFE6D5] cursor-pointer focus-visible:outline-3 focus-visible:outline-emerald-700';
const BIG = ['ring-1', 'ring-white', 'shadow-lg'];
const NAME = 'absolute left-0 top-0 z-30 max-w-[110px] truncate rounded-lg px-2 text-[11px] leading-4 pointer-events-none';
const PAW = '<svg viewBox="0 0 24 24" fill="#9B9185" class="w-1/2 h-1/2 m-auto" aria-hidden="true"><circle cx="5.5" cy="10" r="2.2"/><circle cx="9.5" cy="5.5" r="2.2"/><circle cx="14.5" cy="5.5" r="2.2"/><circle cx="18.5" cy="10" r="2.2"/><path d="M12 11c-3 0-6 3.5-6 6 0 2 1.5 3 3 3 1.2 0 2-.5 3-.5s1.8.5 3 .5c1.5 0 3-1 3-3 0-2.5-3-6-6-6z"/></svg>';
/** Kode jenis dari pet_wall: sebutannya dan warna standarnya. */
const KIND: Record<string, [string, string]> = {
  cat: ['Kucing', 'orange'], dog: ['Anjing', 'brown'], horse: ['Kuda', 'darkbrown'], bird: ['Burung', 'green'], rabbit: ['Kelinci', 'white'],
  hamster: ['Hamster', 'cream'], glider: ['Sugar Glider', 'gray'], reptile: ['Reptil', 'green'], other: ['', 'cream'],
};
/** Warna badan dan warna gelapnya. Kodenya harus sama dengan COATS di Backend/src/lib/petTags.ts. */
const COAT: Record<string, [string, string]> = {
  black: ['#3A3634', '#171413'], gray: ['#9A9CA3', '#585A61'], white: ['#F6F2EA', '#C4B8A6'], cream: ['#E8CFA4', '#B08A55'], orange: ['#E2904A', '#8A451B'],
  brown: ['#A9713F', '#5B3621'], darkbrown: ['#6A4128', '#2C1A12'], yellow: ['#F2CB4E', '#B07F1E'], green: ['#7DAA58', '#3E6330'], blue: ['#6FA8D6', '#2F5F8E'],
};

// ---------- color grade: di dalam tone mapping, jadi tanpa render tambahan
// Satu taman dipakai sepanjang kunjungan, jadi aman di tingkat berkas. Bentuk warna produk 3D tidak terpengaruh: fungsi ini hanya dipakai CustomToneMapping.
const grade = { gLift: { value: new T.Color() }, gGain: { value: new T.Color(1, 1, 1) }, gSat: { value: 1 } };
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\([^}]*\}/, `
uniform vec3 gLift; uniform vec3 gGain; uniform float gSat;
vec3 CustomToneMapping( vec3 color ) { color = NeutralToneMapping( color ); color = pow( max( color, 0. ), vec3( 1.12 ) ) * gGain + gLift * ( 1. - color ); float l = dot( color, vec3( .2126, .7152, .0722 ) ); return clamp( mix( vec3( l ), color, gSat ), 0., 1. ); }`);

interface ParkUi { say: (text: string) => void; slow: () => void; failed: () => void }
export type PetPark = ReturnType<typeof createPark>;

/** Taman Keluarga ShortTail. `park` harus sudah terpasang di halaman dan punya ukuran. Melempar galat bila perangkat tidak mendukung WebGL. */
export function createPark(park: HTMLElement, ui: ParkUi) {
  const phone = matchMedia('(pointer:coarse)').matches || innerWidth < 640;
  const rnd = ((s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646)(77);
  const FPS = phone ? 30 : 60;
  const hook = (m: any, extra?: any) => { m.onBeforeCompile = (s) => { Object.assign(s.uniforms, grade); extra?.(s); }; const id = keys.size; if (extra) { if (!keys.has(extra)) keys.set(extra, id); } m.customProgramCacheKey = () => extra ? 'x' + (extra.k ?? keys.get(extra)) : 'polos'; return m; }; const keys = new Map();

  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.domElement.className = 'absolute inset-0 block opacity-0 transition-opacity duration-500 data-ready:opacity-100';
  renderer.domElement.addEventListener('webglcontextlost', fail);
  renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 1.75));
  renderer.toneMapping = T.CustomToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  park.prepend(renderer.domElement);
  const pxOf = { v: 1 }; let dustReady = false;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 2, .1, 80);
  cam.layers.enable(1);

  // ---------- tekstur dibuat di browser: warna, normal, roughness
  function noise(n, oct, seed, sx = 1, sy = 1) {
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
  function tex(n: number, fn: any, srgb = false, rep = [1, 1]) {
    const d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const c = fn(i % n, i / n | 0, i); d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
    const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4;
    if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t;
  }
  const normalOf = (h, n: number, k: number, rep?: number[]) => tex(n, (x, y) => { const dx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * k, dy = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * k, l = Math.hypot(dx, dy, 1); return [(-dx / l * .5 + .5) * 255, (-dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255]; }, false, rep);
  const N = 256, soil = noise(N, 6, 3), hair = noise(N, 4, 9, 2, 12), bark = noise(N, 5, 5, 8, 1);
  const mixc = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  // ---------- langit HDR: dipakai sebagai latar dan sumber cahaya pantul
  const sky = { uTop: { value: new T.Color() }, uLow: { value: new T.Color() }, uSun: { value: new T.Color() }, uDir: { value: new T.Vector3() }, ...grade };
  const skyMat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: sky, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 uTop,uLow,uSun,uDir; varying vec3 d;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ vec3 v=normalize(d); float y=max(v.y,0.); vec3 c=mix(uLow,uTop,pow(min(y*2.6,1.),.6)); float s=max(dot(v,uDir),0.);
    vec2 q=v.xz/(y+.22)*1.5; float cl=n(q)*.5+n(q*2.1)*.27+n(q*4.3)*.15+n(q*9.)*.08; c=mix(c,uLow*1.15+uSun*.05,smoothstep(.5,.78,cl)*smoothstep(.0,.12,y)*.8);
    c+=uSun*(pow(s,900.)*14.+pow(s,60.)*.55+pow(s,7.)*.2); gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const dome = new T.Mesh(new T.SphereGeometry(40, 32, 20), skyMat); dome.layers.enable(1); scene.add(dome);
  const envScene = new T.Scene(); envScene.add(new T.Mesh(dome.geometry, skyMat));
  const pmrem = new T.PMREMGenerator(renderer); let envRT;
  const sun = new T.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(1024); sun.shadow.radius = 5; sun.shadow.bias = -.002; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, phone ? { left: -6, right: 6, top: 5, bottom: -4, near: 1, far: 34 } : { left: -10, right: 10, top: 6, bottom: -5, near: 1, far: 34 }); sun.target.position.set(0, .5, -2.5); scene.add(sun, sun.target);

  // ---------- lingkungan: halaman country estate
  const time = { value: 0 }, sunCol = { value: new T.Color() };
  let W = park.clientWidth, H = park.clientHeight, low = 0, closed = false;
  const small = W < 480, GX = small ? -.75 : -2.3, BZ = -7, CX = small ? 2.35 : 5.2 + Math.max(0, W / (H - FADE - SKY) - 3.9) * 2.1; // di layar sangat lebar sayap kanan bergeser, supaya anabul tidak menembusnya
  const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), E = new T.Euler(), C = new T.Color(), SC = new T.Vector3();
  const lerp = (a, b, k) => a + (b - a) * k;
  // kerikil
  { const g = new T.PlaneGeometry(44, 26, 88, 52).rotateX(-Math.PI / 2).translate(0, 0, -6), p = g.attributes.position, c = [];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), lawn = z < BZ - 1.2 && Math.abs(x - GX - (BZ - z) * .12) > .75; const near = Math.min(1, Math.max(.6, .6 + (z - BZ) * .5)); const k = lawn ? [.42, .62, .2] : [near, near, near]; c.push(...k); }
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
    const grit = noise(N, 3, 21, 14, 14), h = grit.map((v, i) => v * .75 + soil[i] * .25), rp = [16, 9.5];
    const m = new T.Mesh(g, hook(new T.MeshStandardMaterial({ vertexColors: true, roughness: .96, normalMap: normalOf(h, N, 1.3, rp), map: tex(N, (x, y, i) => { const v = .95 + (grit[i] - .5) * .5 + (soil[i] - .5) * .3; return [214 * v, 190 * v, 168 * v].map((q) => Math.min(255, q)); }, true, rp) })));
    m.receiveShadow = true; scene.add(m); }
  // bata, genteng, papan
  const B2 = 512, cell = (x, y, nx, ny, gap, off = .5) => { const v = y / B2 * ny, r = v | 0, u = x / B2 * nx + (r % 2) * off, k = Math.floor(u) % nx, a = u - Math.floor(u), b = v - r; return { id: Math.sin((k * 57 + r * 131) * 12.9) * 43758.5 % 1, edge: a < gap || b < gap * nx / ny * 0 + .13, a, b }; };
  const at = (h, x, y) => h[(y % N) * N + x % N];
  const brickH = new Float32Array(B2 * B2), slateH = new Float32Array(B2 * B2);
  for (let y = 0; y < B2; y++) for (let x = 0; x < B2; x++) { const b = cell(x, y, 4, 12, .045), s = cell(x, y, 5, 7, .03); brickH[y * B2 + x] = (b.edge ? .2 : .75) + at(soil, x, y) * .3; slateH[y * B2 + x] = (s.edge ? .1 : 1 - s.b * .55) + at(soil, x, y) * .22; }
  const brickM = hook(new T.MeshStandardMaterial({ roughness: .92, normalMap: normalOf(brickH, B2, 2.4), map: tex(B2, (x, y) => { const b = cell(x, y, 4, 12, .045), n = at(soil, x * 2, y * 2) - .5; if (b.edge) return [196, 172, 148].map((v) => v * (1 + n * .5)); const k = Math.abs(b.id), c = mixc([140, 72, 52], [180, 106, 80], k); return (k > .86 ? [108, 58, 50] : c).map((v) => Math.min(255, v * (1.03 + n * .7))); }, true) }));
  [brickM.map, brickM.normalMap].forEach((t) => t.repeat.set(1.45, 1.45));
  const slateM = hook(new T.MeshStandardMaterial({ roughness: .72, normalMap: normalOf(slateH, B2, 2.2), map: tex(B2, (x, y) => { const s = cell(x, y, 5, 7, .03), n = at(soil, x, y) - .5, v = (s.edge ? .55 : .82 + Math.abs(s.id) * .34) * (1 + n * .5); return [100 * v, 103 * v, 110 * v]; }, true) }));
  const trimM = hook(new T.MeshStandardMaterial({ roughness: .88, normalMap: normalOf(soil, N, 3), map: tex(N, (x, y, i) => { const v = .86 + (soil[i] - .5) * .5; return [222 * v, 201 * v, 170 * v]; }, true) }));
  const whiteM = hook(new T.MeshStandardMaterial({ color: '#f4f1ea', roughness: .6 })), doorM = hook(new T.MeshStandardMaterial({ color: '#23262a', roughness: .5, normalMap: normalOf(bark, N, 5) })), darkM = hook(new T.MeshStandardMaterial({ color: '#0c0a09', roughness: 1, emissive: '#ff9d45', emissiveIntensity: 0 })), leadM = hook(new T.MeshStandardMaterial({ color: '#7d8790', roughness: .45, metalness: .35 })), goldM = hook(new T.MeshStandardMaterial({ color: '#d9a441', roughness: .28, metalness: .9 })), ironM = hook(new T.MeshStandardMaterial({ color: '#17191b', roughness: .45, metalness: .6 }));
  const glassM = hook(new T.MeshStandardMaterial({ color: '#5d7280', roughness: .08, metalness: .75, emissive: '#ffb765', emissiveIntensity: 0 }));
  const bulbM = hook(new T.MeshStandardMaterial({ color: '#fff1d0', emissive: '#ffb347', emissiveIntensity: 1 }));
  // semua bagian bangunan digabung per bahan supaya ringan
  const bag = new Map(), F = new T.Matrix4();
  const put = (mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), SC.set(1, 1, 1))).applyMatrix4(F); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); bag.has(mat) || bag.set(mat, []); bag.get(mat).push(g); };
  const box = (w, h, d) => { const g = new T.BoxGeometry(w, h, d), u = g.attributes.uv, D = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) { const [a, b] = D[i >> 2]; u.setXY(i, u.getX(i) * a, u.getY(i) * b); } return g; };
  const lampAt = [];
  function windowAt(x, y, w, h, z = 0, nx = 3, ny = 5) { put(trimM, box(w + .2, .13, .1), x, y + h / 2 + .09, z + .03); put(trimM, box(w + .16, .07, .13), x, y - h / 2 - .05, z + .04); put(glassM, box(w, h, .02), x, y, z + .015); for (const s of [-1, 1]) { put(whiteM, box(.045, h, .05), x + s * w / 2, y, z + .035); put(whiteM, box(w, .045, .05), x, y + s * h / 2, z + .035); } for (let i = 1; i < nx; i++) put(whiteM, box(.016, h, .03), x - w / 2 + w * i / nx, y, z + .03); for (let i = 1; i < ny; i++) put(whiteM, box(w, i === (ny + 1 >> 1) ? .035 : .016, .03), x, y - h / 2 + h * i / ny, z + .03); }
  function lantern(x, y, z) { put(ironM, box(.025, .025, .16), x, y + .16, z + .08); put(ironM, new T.ConeGeometry(.085, .08, 4), x, y + .13, z + .17, 0, Math.PI / 4); put(bulbM, box(.075, .14, .075), x, y + .02, z + .17); for (const a of [-1, 1]) for (const b of [-1, 1]) put(ironM, box(.012, .16, .012), x + a * .045, y + .02, z + .17 + b * .045); put(ironM, box(.1, .02, .1), x, y - .065, z + .17); lampAt.push(V.set(x, y + .02, z + .24).applyMatrix4(F).clone()); }
  function roof(len, x, y, up, back, z = 0) { const a = Math.atan2(up, back + .16), s = Math.hypot(up, back + .16); put(slateM, box(len, .05, s), x, y + up / 2, z + (.16 - back) / 2, a); put(leadM, box(len, .05, .1), x, y + up + .02, z - back); put(trimM, box(len, .1, .12), x, y - .07, z + .05); put(ironM, box(len, .045, .06), x, y + .01, z + .17); }
  const WH = 1.95;
  // sayap utama
  F.makeTranslation(0, 0, BZ);
  { const L0 = -13, L1 = GX - 1.2, R0 = GX + 1.2, R1 = CX + .5; put(brickM, box(L1 - L0, WH, .3), (L0 + L1) / 2, WH / 2, -.15); put(brickM, box(R1 - R0, WH, .3), (R0 + R1) / 2, WH / 2, -.15); put(trimM, box(L1 - L0, .16, .05), (L0 + L1) / 2, .08, .02); put(trimM, box(R1 - R0, .16, .05), (R0 + R1) / 2, .08, .02);
    roof(R1 - L0 + 1, (L0 + R1) / 2 + .4, WH, .85, 1.35); for (let x = L1 - .75; x > L0; x -= 1.75) windowAt(x, 1.0, .58, 1.12); for (let x = R0 + .85; x < R1 - .5; x += 1.6) windowAt(x, 1.0, .58, 1.12);
    put(brickM, box(.42, .95, .42), CX - .75, WH + .95, -1.1); put(trimM, box(.5, .07, .5), CX - .75, WH + 1.44, -1.1); put(brickM, new T.CylinderGeometry(.08, .1, .2, 10), CX - .75, WH + 1.56, -1.1); lantern(L1 - .22, 1.35, 0); lantern(R0 + .22, 1.35, 0); }
  // gerbang lengkung
  F.makeTranslation(GX, 0, BZ + .22);
  { const w = 1.2, sp = 1.0, r = .66, s = new T.Shape([[-w, 0], [-w, 2.0], [0, 2.52], [w, 2.0], [w, 0], [r, 0], [r, sp]].map((p) => new T.Vector2(...p))); s.absarc(0, sp, r, 0, Math.PI, false); s.lineTo(-r, 0); put(brickM, new T.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: false, curveSegments: 20 }), 0, 0, -1.7);
    const a = new T.Shape(); a.absarc(0, sp, r + .15, 0, Math.PI, false); a.absarc(0, sp, r - .01, Math.PI, 0, true); put(trimM, new T.ExtrudeGeometry(a, { depth: .07, bevelEnabled: false, curveSegments: 20 }), 0, 0, -.01); for (const q of [-1, 1]) { put(trimM, box(.17, sp, .09), q * (r + .07), sp / 2, .02); put(trimM, box(.24, .07, .13), q * (r + .07), sp, .03); for (let i = 0; i < 6; i++) put(trimM, box(i % 2 ? .24 : .16, .17, .06), q * (w - (i % 2 ? .11 : .07)), .95 + i * .19, .01); const L = Math.hypot(w + .12, .56), an = Math.atan2(.52, w); put(trimM, box(L, .1, .16), q * (w + .1) / 2, 2.27, .04, 0, 0, -q * an); put(slateM, box(L + .06, .04, 1.9), q * (w + .1) / 2, 2.33, -.82, 0, 0, -q * an); }
    put(trimM, box(.13, .24, .11), 0, sp + r + .1, .03); put(trimM, box(2 * w, .06, .08), 0, 1.86, .02);
    const fan = (r2, m, z, c = 22) => put(m, new T.CircleGeometry(r2, c, 0, Math.PI), 0, 1.93, z); fan(.42, trimM, .012); fan(.35, whiteM, .018); fan(.32, glassM, .024); for (let i = 1; i < 6; i++) { const t = i * Math.PI / 6; put(whiteM, box(.32, .014, .01), Math.cos(t) * .16, 1.93 + Math.sin(t) * .16, .03, 0, 0, t); } put(whiteM, new T.RingGeometry(.15, .165, 18, 1, 0, Math.PI), 0, 1.93, .034); }
  // menara jam
  F.makeTranslation(GX, 2.7, BZ - .55);
  put(whiteM, box(.92, .78, .92), 0, .35, 0); put(whiteM, box(1.04, .07, 1.04), 0, .77, 0); put(whiteM, box(.7, .1, .7), 0, .85, 0);
  for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4; put(whiteM, new T.CylinderGeometry(.036, .04, .36, 8), Math.cos(a) * .29, 1.07, Math.sin(a) * .29); }
  put(darkM, new T.CylinderGeometry(.13, .13, .34, 8), 0, 1.06, 0); put(whiteM, new T.CylinderGeometry(.37, .35, .07, 24), 0, 1.28, 0); put(leadM, new T.SphereGeometry(.335, 24, 10, 0, 6.2832, 0, 1.5708), 0, 1.31, 0); put(goldM, new T.SphereGeometry(.05, 12, 10), 0, 1.68, 0); put(ironM, new T.CylinderGeometry(.009, .009, .34, 6), 0, 1.84, 0); put(goldM, box(.3, .018, .012), 0, 1.94, 0); put(goldM, new T.ConeGeometry(.035, .08, 4), .18, 1.94, 0, 0, 0, -1.5708); put(goldM, box(.07, .06, .012), -.15, 1.94, 0);
  const clock = new T.Group(); clock.position.set(GX, 3.07, BZ - .55 + .47); scene.add(clock);
  { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#d9a441'; x.arc(64, 64, 64, 0, 7); x.fill(); x.fillStyle = '#16181b'; x.beginPath(); x.arc(64, 64, 59, 0, 7); x.fill(); x.fillStyle = '#e8bd63'; x.font = 'bold 17px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle'; 'XII I II III IV V VI VII VIII IX X XI'.split(' ').forEach((n, i) => { x.save(); x.translate(64, 64); x.rotate(i * Math.PI / 6); x.fillText(n, 0, -46); x.restore(); }); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; clock.add(new T.Mesh(new T.CircleGeometry(.31, 32), hook(new T.MeshStandardMaterial({ map: t, roughness: .5 })))); }
  const hand = (w, l) => { const m = new T.Mesh(new T.PlaneGeometry(w, l).translate(0, l * .38, .01), goldM); clock.add(m); return m; }, hHour = hand(.026, .17), hMin = hand(.018, .25);
  const setClock = () => { const d = new Date(), m = d.getMinutes(); hMin.rotation.z = -m * Math.PI / 30; hHour.rotation.z = -(d.getHours() % 12 + m / 60) * Math.PI / 6; }; 
  // sayap kandang di kanan
  const WL = 9, th = -1.1; F.makeRotationY(th).setPosition(CX, 0, BZ - .1);
  const potAt = [];
  put(brickM, box(WL, WH, .3), WL / 2, WH / 2, -.15); put(trimM, box(WL, .16, .05), WL / 2, .08, .02); roof(WL + .5, WL / 2 - .1, WH, .95, 1.5);
  for (let i = 0; i < 4; i++) { const x = 1.15 + i * 2.1; put(trimM, box(.98, .22, .09), x, 1.66, .02); put(darkM, box(.78, .82, .04), x, 1.16, .0); put(doorM, box(.8, .78, .07), x, .42, .03); put(ironM, box(.012, .78, .08), x, .42, .035); for (const s of [-1, 1]) { put(trimM, box(.09, 1.56, .07), x + s * .44, .78, .02); put(doorM, box(.045, .82, .07), x + s * .38, 1.16, .03); put(ironM, box(.03, .8, .02), x + s * .2, .42, .072, 0, 0, s * .42); } put(doorM, box(.8, .05, .1), x, .82, .035); windowAt(x + .98, 1.08, .36, .72, 0, 3, 4); if (i < 3) lantern(x + .62, 1.52, 0); potAt.push(V.set(x + 1.02, 0, .42).applyMatrix4(F).clone()); }
  // pot dan guci batu
  const lathe = (p, s = 1) => { const g = new T.LatheGeometry(p.map(([x, y]) => new T.Vector2(x * s, y * s)), 20); return g; };
  const URN = [[0, 0], [.2, 0], [.2, .05], [.1, .1], [.07, .18], [.14, .25], [.25, .33], [.28, .44], [.26, .5], [.31, .54], [.31, .57], [.24, .57], [0, .52]];
  const POT = [[0, 0], [.21, 0], [.22, .05], [.19, .08], [.24, .34], [.28, .36], [.28, .42], [.22, .42], [0, .38]];
  F.identity(); const HX = small ? .35 : .5, HZ = -2.7, HR = small ? 1 : 1.3;
  put(trimM, lathe(URN, 1.05), HX, 0, HZ); potAt.forEach((p) => put(trimM, box(.36, .34, .36), p.x, .17, p.z, 0, th));
  const hw = (z) => Math.tan(cam.fov * Math.PI / 360) * cam.aspect * (cam.position.z - z);
  size(); const FX = -hw(1.9) * (small ? .93 : .95), FZ = 1.9; put(trimM, lathe(POT, small ? 1 : 1.25), FX, 0, FZ);
  for (const [m, l] of bag) { const o = new T.Mesh(mergeGeometries(l), m); o.castShadow = ![glassM, bulbM, darkM].includes(m); o.receiveShadow = m !== bulbM; scene.add(o); }

  // ---------- tanaman: inti gelap dan ribuan helai daun
  const cores: any = [], greens = [], petals = [], many = phone ? .5 : 1;
  const G1 = ['#4f7a2c', '#5d8a34', '#3f6826', '#6b9a3e'], G2 = ['#5e7f35', '#7a9a3f', '#4d7231', '#93a94a'], G3 = ['#35602a', '#43702f', '#2d5426'];
  const leafy = (n, fn, pal, sz) => { for (let i = 0; i < n * many; i++) { const [x, y, z] = fn(); greens.push([x, y, z, pal[rnd() * pal.length | 0], sz * (.7 + rnd() * .7) * (phone ? 1.3 : 1)]); } };
  const shell = (x, y, z, rx, ry, rz, lo = -1) => () => { const u = lerp(lo, 1, rnd()), a = rnd() * 6.2832, q = Math.sqrt(1 - u * u), k = .95 + rnd() * .1; return [x + Math.cos(a) * q * rx * k, y + u * ry * k, z + Math.sin(a) * q * rz * k]; };
  const bush = (x, y, z, r, n, pal = G1, sz = .05, ry = r) => { cores.push(new T.SphereGeometry(1, 14, 10).scale(r * .93, ry * .93, r * .93).translate(x, y, z)); leafy(n, shell(x, y, z, r, ry, r, -.6), pal, sz); };
  const slab = (x, y, z, w, h, d, n, pal = G3) => { cores.push(new T.BoxGeometry(w * .985, h * .97, d * .92).translate(x, y, z)); leafy(n, () => { const f = rnd(), top = f < .45; return [x + (rnd() - .5) * w, top ? y + h / 2 : y + (rnd() - .5) * h, top ? z + (rnd() - .5) * d : z + d / 2]; }, pal, .045); };
  // pagar tanaman melingkar
  cores.push(new T.LatheGeometry([[HR - .3, 0], [HR - .3, .38], [HR - .02, .38], [HR - .02, 0]].map((p) => new T.Vector2(...p)), 40).translate(HX, 0, HZ));
  leafy(2600, () => { const a = rnd() * 6.2832, t = rnd(); let r, y; if (t < .5) { r = HR; y = rnd() * .4; } else if (t < .85) { r = HR - rnd() * .3; y = .4; } else { r = HR - .3; y = .15 + rnd() * .25; } return [HX + Math.cos(a) * r, y, HZ + Math.sin(a) * r]; }, G1, .042);
  { const L0 = -9, L1 = GX - .95, R0 = GX + .95, R1 = CX - .3; slab((L0 + L1) / 2, .17, BZ + .62, L1 - L0, .34, .3, small ? 300 : 900); slab((R0 + R1) / 2, .17, BZ + .62, R1 - R0, .34, .3, small ? 500 : 900); }
  for (const [x, r] of [[GX - 1.35, .42], [GX + 1.35, .42], [GX - 2.5, .26], [GX + 2.6, .28], [GX - 3.6, .34], [GX + 3.9, .36]]) if (x < CX - .3) bush(x, r * .95 + .1, BZ + .42, r, 420 * r * 2, G3, .05);
  potAt.forEach((p) => bush(p.x, .53, p.z, .27, 260, G1, .042));
  leafy(small ? 420 : 760, () => { const s = rnd() < .5 ? -1 : 1, y = rnd() * 1.75; return [GX + s * (1.5 + rnd() * .45 * (1.25 - y * .4)) + Math.sin(y * 5) * .08, y, BZ + .06 + rnd() * .1]; }, G3, .06); // tanaman rambat
  // pohon di belakang atap dan jalan di balik gerbang
  const tree = (x, y, z, s, n, pal, trunk = true) => { if (trunk) cores.trunks.push(new T.CylinderGeometry(.07 * s, .13 * s, y, 8).translate(x, y / 2, z)); for (const [a, b, c, r] of [[0, 0, 0, .8], [-.75, -.2, .1, .58], [.78, -.12, 0, .6], [-.3, .55, .1, .55], [.4, .5, -.1, .52]]) { cores.push(new T.IcosahedronGeometry(r * s * .3, 1).translate(x + a * s, y + b * s, z + c * s)); leafy(n / 2.5, () => { const [p, q, w] = shell(0, 0, 0, r * s, r * s * .86, r * s, -.9)(), k = .3 + .75 * Math.sqrt(rnd()); return [x + a * s + p * k, y + b * s + q * k, z + c * s + w * k]; }, pal, .07); } };
  cores.trunks = [];
  if (small) { tree(GX - 2.3, 3.5, BZ - 3.4, 1.2, 900, G2); tree(GX + 2.4, 3.7, BZ - 3.4, 1.35, 1100, G2); } else { tree(GX - 3.6, 3.5, BZ - 3.4, 1.35, 1300, G2); tree(GX + 3.4, 3.8, BZ - 3.6, 1.7, 1900, G2); tree(GX - 7.6, 3.4, BZ - 3, 1.5, 1100, G1); tree(CX + 1.8, 3.6, BZ - 2.5, 1.5, 1200, G1); tree(CX + 5.4, 3.5, BZ + .5, 1.4, 900, G2); }
  tree(GX - .8, 1.15, BZ - 3.4, .72, 420, ['#a9c25a', '#c3d46c', '#8fb04a']); tree(GX + .1, 1.3, BZ - 9, 1.2, 420, ['#b9cd74', '#d3dd92', '#a5bd60'], false); tree(GX + .95, 1.2, BZ - 4.6, .8, 420, ['#b5cb60', '#9bbb4f', '#cfdc7c']);
  // bunga hydrangea putih
  const bloom = (x, y, z, r) => { cores.whites.push(new T.SphereGeometry(r * .86, 10, 8).translate(x, y, z)); for (let i = 0; i < (phone ? 34 : 64); i++) { const [a, b, c] = shell(x, y, z, r, r * .9, r)(); petals.push([a, b, c, x, y, z, r * .27]); } }; cores.whites = [];
  const bouquet = (x, y, z, R, n, r) => { bush(x, y - R * .15, z, R * .92, 260, G1, .075, R * .6); for (let i = 0; i < n; i++) { const a = i * 2.4, u = i / n, q = Math.sqrt(1 - (1 - u) ** 2 * .98); bloom(x + Math.cos(a) * q * R, y + (1 - u) * R * .72, z + Math.sin(a) * q * R, r * (.85 + rnd() * .3)); } };
  bouquet(HX, .74, HZ, .4, small ? 13 : 17, .13); bouquet(FX, small ? .56 : .7, FZ, small ? .34 : .44, small ? 11 : 15, small ? .13 : .16);
  const coreM = hook(new T.MeshStandardMaterial({ color: '#2c4a1e', roughness: 1, normalMap: normalOf(soil, N, 12, [4, 3]) })), addMerged = (l, m, cast = true) => { const o = new T.Mesh(mergeGeometries(l.map((g) => { g = g.index ? g.toNonIndexed() : g; return g; })), m); o.castShadow = cast; o.receiveShadow = true; scene.add(o); };
  addMerged(cores, coreM); addMerged(cores.trunks, hook(new T.MeshStandardMaterial({ color: '#6b5440', roughness: 1 }))); addMerged(cores.whites, hook(new T.MeshStandardMaterial({ color: '#dfe3cf', roughness: .9 })));
  const wind = (amp, glow) => (s) => { s.uniforms.uT = time; s.uniforms.uS = sunCol; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vec3 ip = instanceMatrix[3].xyz; transformed.xy += sin( uT*1.6 + ip.x*2.3 + ip.y*3.1 + ip.z )*${amp};`); s.fragmentShader = 'uniform vec3 uS;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * uS * ${glow};\n#include <opaque_fragment>`); };
  const leaf = new T.CircleGeometry(1, 5).scale(.6, 1, 1);
  function many3(list, geo, mat, fn) { const m = new T.InstancedMesh(geo, mat, list.length); list.forEach((q, i) => { fn(q); m.setMatrixAt(i, M.compose(V, Q, SC)); if (typeof q[3] === 'string') m.setColorAt(i, C.set(q[3])); }); m.frustumCulled = false; m.receiveShadow = true; scene.add(m); return m; }
  many3(greens, leaf, hook(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .7 }), wind('.22', '.42')), (q) => { V.set(q[0], q[1], q[2]); Q.setFromEuler(E.set(rnd() * 2 - 1.2, rnd() * 6.3, rnd() * 6.3)); SC.setScalar(q[4]); });
  const Z1 = new T.Vector3(0, 0, 1), D1 = new T.Vector3();
  many3(petals, new T.CircleGeometry(1, 5), hook(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .75, color: '#fffdf4' }), wind('.05', '.12')), (q) => { V.set(q[0], q[1], q[2]); D1.set(q[0] - q[3] + (rnd() - .5) * .06, q[1] - q[4] + (rnd() - .5) * .06, q[2] - q[5] + .02).normalize(); Q.setFromUnitVectors(Z1, D1); SC.setScalar(q[6]); });
  // pohon di luar layar: hanya untuk bayangan belang di halaman
  { const m = new T.InstancedMesh(leaf, new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false, depthWrite: false }), 420); for (let i = 0; i < 420; i++) { const c = i % 6; m.setMatrixAt(i, M.compose(V.set(-hw(0) - 2.4 + (rnd() - .5) * 1.4, 1.2 + c * .5 + (rnd() - .5) * .6, .6 + (c % 3) * .9 + (rnd() - .5) * 1.1), Q.setFromEuler(E.set(rnd() * 3, rnd() * 6, rnd() * 6)), SC.setScalar(.1 + rnd() * .1))); } m.castShadow = true; m.frustumCulled = false; scene.add(m); }

  // ---------- lampu dan serbuk cahaya
  const glow = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.18, 'rgba(255,255,255,.5)'); g.addColorStop(.5, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  const halos = lampAt.map((p) => { const h = new T.Sprite(new T.SpriteMaterial({ map: glow, color: '#ffb861', blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })); h.position.copy(p); h.scale.setScalar(1.1); scene.add(h); return h; });
  const lamps = [[GX, 1.5, BZ + 1.5], [CX - .4, 1.5, BZ + 4]].map((p) => { const l = new T.PointLight('#ffad55', 0, 6.5, 1.5); l.position.set(p[0], p[1], p[2]); scene.add(l); return l; });
  const PN = phone ? 26 : 50, dust = new T.BufferGeometry(); dust.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: PN }, () => [(rnd() - .5) * 11, rnd() * 2.4 + .1, rnd() * 6 - 4]).flat(), 3));
  const dustM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: time, map: { value: glow }, col: { value: new T.Color() }, px: { value: 1 } }, vertexShader: 'uniform float uT,px; varying float a; void main(){ vec3 p=position; float k=p.x*7.+p.z*3.; p.x+=sin(uT*.35+k)*.35; p.y+=sin(uT*.5+k*2.)*.2; a=.35+.65*pow(.5+.5*sin(uT*1.4+k*4.),2.); vec4 m=modelViewMatrix*vec4(p,1.); gl_PointSize=px*.075*(.5+a)/-m.z; gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform sampler2D map; uniform vec3 col; varying float a; void main(){ gl_FragColor=vec4(col*pow(texture2D(map,gl_PointCoord).a,1.6)*a,1.); }' });
  const dustP = new T.Points(dust, dustM); dustP.frustumCulled = false; scene.add(dustP); dustReady = true; size();

  // ---------- hewan: badan dibentuk dari kode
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
  if (small) for (const k of Object.values(K)) k.s *= .84;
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
  // Baris depan dan belakang. Yang depan dikecilkan, supaya tidak menutupi yang belakang; keduanya bebas dari pagar tanaman dan dinding.
  // Dua baris terakhir tempat duduk anabul milik pelanggan yang login: paling depan, dan di sela-sela belakangnya.
  const LANES = [2.6, -.5, 3.2, 1.3], SIZE = [.78, 1, .7, .8], OWN = 2;
  // Lampu sorot anabul sendiri: kerucut cahaya, lingkaran di lantai, dan warna badan yang lebih terang. Bukan lampu sungguhan, supaya HP tidak terbebani.
  const beamM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 q; varying float e; void main(){ q=uv; vec4 m=modelViewMatrix*vec4(position,1.); e=abs(dot(normalize(normalMatrix*normal),normalize(-m.xyz))); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float k; varying vec2 q; varying float e; void main(){ gl_FragColor=vec4(vec3(1.,.9,.68)*k*pow(e,1.6)*(.35+.65*q.y)*smoothstep(0.,.05,q.y),1.); }' });
  const poolM = new T.MeshBasicMaterial({ map: glow, color: '#ffe2a6', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false });
  const beamG = new T.CylinderGeometry(.06, .95, 13, 28, 1, true).translate(0, 6.5, 0), poolG = new T.CircleGeometry(1.5, 32).rotateX(-Math.PI / 2).translate(0, .012, 0);
  const SPOT = { pagi: [.2, .7, 1.25, 1.2, 1.05], senja: [.24, .85, 1.5, 1.4, 1.2], malam: [.3, 1, 3.2, 2.6, 1.7] };
  function shine(p) { const [, , r, g, b] = SPOT[shown]; p.mats.forEach((m) => m.color.setRGB(r, g, b)); }
  function make(pet: FamilyPet, own: boolean) {
    const kind = KIND[pet.kind] ? pet.kind : 'other', name = pet.name, [c, d] = COAT[pet.coat] ?? COAT[KIND[kind][1]];
    const k = K[kind], root = new T.Group(), bd = new T.Group(); root.add(bd);
    const f = FORM[kind], furry = Boolean(k.fur), muscle = { m: { value: new T.Vector4() }, b: { value: 0 } }, end = k.body.at(-1)[0];
    const base = liveMat(new T.MeshStandardMaterial(furry ? { vertexColors: true, roughness: .95 } : { vertexColors: true, map: kind === 'reptile' ? scaleM : null, normalMap: kind === 'reptile' ? scaleN : null, normalScale: new T.Vector2(1.7, 1.7), roughnessMap: rough, roughness: kind === 'horse' ? .8 : kind === 'reptile' ? .5 : .85 }), muscle, 0, furry ? '' : kind);
    const fm = furry && liveMat(new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), muscle, k.fur * 1.6);
    const add = (g, to, fur = true, paintD = c, belly = false) => { if (!g.attributes.aF) { const n = g.attributes.position.count, u = g.attributes.uv; furAttr(g, Array.from({ length: n }, () => [0, -1, 0, .4]).flat(), Array.from({ length: n * 2 }, (_, i) => u.array[i]), new Array(n * 3).fill(0)); } paint(g, paintD, d, kind, belly); const m = new T.Mesh(g, base); m.castShadow = true; m.receiveShadow = true; to.add(m); if (fm && fur) { const f = new T.InstancedMesh(g, fm, SH); for (let q = 0; q < SH; q++) f.setMatrixAt(q, M.identity()); f.layers.set(1); f.frustumCulled = false; f.receiveShadow = true; to.add(f); } return m; };
    if (own) root.add(new T.Mesh(beamG, beamM), new T.Mesh(poolG, poolM));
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
    // kepala: bingkai bulat; fotonya di HTML supaya tajam dan bisa ditekan
    const R = (k.r || 21) * U, head = new T.Group(); head.position.set((k.hd[0] - 60) * U, k.hd[1] * U, 9 * U); bd.add(head);
    const face3 = new T.Mesh(new T.CircleGeometry(R, 40), hook(new T.MeshBasicMaterial({ color: '#efe6d5' }))), ring = new T.Mesh(mergeGeometries([new T.TorusGeometry(R * 1.04, R * .1, 12, 48), new T.CylinderGeometry(R * 1.05, R * 1.05, .05, 40).rotateX(Math.PI / 2).translate(0, 0, -.035)]), ringM); ring.castShadow = true; head.add(face3, ring);
    const b = document.createElement('button'); b.type = 'button'; b.className = PET; b.dataset.pet = ''; b.setAttribute('aria-label', [name, KIND[kind][0], own && 'anabul Anda'].filter(Boolean).join(', '));
    const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.referrerPolicy = 'no-referrer'; img.className = 'w-full h-full object-cover'; img.onerror = () => { b.innerHTML = PAW; }; img.src = pet.photo; b.append(img);
    const nm = document.createElement('span'); nm.className = `${NAME} ${own ? 'bg-emerald-700 text-white font-semibold' : 'bg-white/95 text-[#262320]'}`; nm.dataset.petName = ''; nm.translate = false; nm.textContent = own ? `♥ ${name}` : name;
    root.visible = false; scene.add(root);
    // Pose duduk: badan berputar di pangkal kaki belakang sampai pantatnya menyentuh lantai, kaki depan tetap berpijak.
    const [, [, by, br]] = k.body, px = (k.x[0] + k.x[1]) / 2, span = (k.x[2] ?? px) - px, pitch = k.bird ? 0 : Math.asin(Math.min(.72, Math.max(.2, (by - br) / span)));
    const p = { muscle, pet, own, per: 1, off: 0, sit: 0, px, span, pitch, mats: fm ? [base, fm] : [base], kind, k, root, bd, mid, tail, wings, legs, head, R, b, nm, half: 0, x: 0, z: 0, row: 0, s: 1, j: 0, n: 1, dir: 1, face: 1, ph: rnd() * 6, amp: 0, until: 3 + Math.random() * 14, rest: false, i: 0 };
    if (own) shine(p);
    b.onclick = (e) => { e.stopPropagation(); tap(p); }; return p;
  }
  let P = [], open = null, timer: any = 0, ball2 = null;
  const edge = (row) => hw(LANES[row]) + (small ? .95 : 1.15);
  // Panjang lintasan melingkar: cukup untuk semua badan, supaya barisan tidak saling mengunci di layar sempit.
  const lap = (row) => Math.max(2 * edge(row), P.reduce((sum, p) => sum + (p.row === row ? p.half * 2.08 : 0), 0) * 1.12);
  /** Tempat duduk anabul sendiri di baris depan: berdekatan di tengah, selebar setengah layar. */
  const seatX = (p) => (hw(p.z) - .12) * (p.j - (p.n - 1) / 2 + p.off) / p.per;
  function place(list, row) { list.forEach((p, j) => { p.row = row; p.j = j; p.n = list.length; p.s = p.k.s * SIZE[row]; p.half = Math.max(54, p.k.hd[0] - 60 + (p.k.r || 21) + 3) * U * p.s; p.z = LANES[row] + (p.own ? 0 : [.1, -.1, 0][j % 3]); p.root.scale.setScalar(p.s); }); }
  function tap(p) { const same = open === p; shut(); if (!same) { open = p; p.b.classList.add(...BIG); ui.say(p.b.getAttribute('aria-label')); timer = setTimeout(shut, 5000); if (!run) labels(); } }
  function shut() { clearTimeout(timer); open?.b.classList.remove(...BIG); open = null; if (!run) labels(); }
  // Bergantian, supaya dua pergantian tidak saling membuang anabul.
  let line: Promise<void> = Promise.resolve();
  const show = (pets: FamilyPet[], mine: FamilyPet[]) => (line = line.catch(() => {}).then(() => swap(pets, mine)));
  /** Rombongan baru disiapkan dulu selagi yang lama masih berjalan, lalu ditukar sekaligus. */
  async function swap(pets: FamilyPet[], mine: FamilyPet[]) {
    // Yang tetap tampil tidak dibuat ulang, jadi tidak melompat.
    const old = new Map(P.map((p) => [p.pet, p])), next = [...pets.map((pet) => old.get(pet) ?? make(pet, false)), ...mine.map((pet) => old.get(pet) ?? make(pet, true))];
    await renderer.compileAsync(scene, cam);
    if (closed) return;
    shut();
    for (const p of P) if (!next.includes(p)) { p.b.remove(); p.nm.remove(); scene.remove(p.root); p.root.traverse((o) => { if (![beamG, poolG].includes(o.geometry)) o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material && ![ringM, blackM, beamM, poolM].includes(o.material)) o.material.dispose(); }); }
    P = next; P.forEach((p, i) => { p.i = i; });
    // Kuda di belakang, supaya tidak menutupi yang lain; sisanya berselang-seling.
    const rear = (p) => +(p.kind === 'horse'), own = P.filter((p) => p.own), others = P.filter((p) => !p.own), clear = own.length && others.some((p) => p.root.visible && p.row !== 1), fresh = others.filter((p) => clear || !p.root.visible), order = [...fresh].sort((a, b) => rear(b) - rear(a) || b.i % 2 - a.i % 2), back = new Set(order.slice(0, own.length ? undefined : fresh.length >> 1)); // di depan yang duduk tidak ada yang lewat
    [fresh.filter((p) => !back.has(p)), fresh.filter((p) => back.has(p))].forEach(place);
    // Semua anabul sendiri duduk. Yang tidak muat di depan duduk di sela-sela belakangnya, yang tinggi lebih dulu.
    const per = petsFor(W) / 2, tall = (p) => p.k.hd[1] * p.k.s, front = new Set([...own].sort((a, b) => tall(a) - tall(b)).slice(0, Math.max(per, Math.ceil(own.length / 2))));
    const seats = [own.filter((p) => front.has(p)), own.filter((p) => !front.has(p))], shift = seats[1].length && (seats[1].length - seats[0].length) % 2 === 0 ? .25 : 0; seats.forEach((list, r) => { place(list, OWN + r); for (const p of list) { p.per = Math.min(own.length, per); p.off = r ? shift : -shift; } });
    for (const p of fresh) p.x = edge(p.row) - (p.j + .25 + p.row * .5) / p.n * lap(p.row);
    for (const p of own) if (!p.root.visible) { p.x = seatX(p); p.sit = 1; }
    P.forEach((p) => { p.root.visible = true; park.append(p.b, p.nm); });
    trim(); step(0, performance.now() / 1000); draw();
  renderer.domElement.dataset.ready = '';
  }
  function size() { if (!park.clientWidth) return; W = park.clientWidth; H = park.clientHeight; renderer.setSize(W, H); const h = H - FADE - SKY; cam.position.set(0, 1.7, W < 480 ? 9.8 : 10.4); cam.fov = W < 480 ? 26 : 23.5; cam.lookAt(0, W < 480 ? 1.14 : 1.27, 0); cam.setViewOffset(W, h, 0, -SKY, W, H); cam.updateMatrixWorld(); pxOf.v = h * renderer.getPixelRatio() / Math.tan(cam.fov * Math.PI / 360) / 2; dustReady && (dustM.uniforms.px.value = pxOf.v); }

  // ---------- suasana
  const MOOD: Record<Mood, any> = {
    pagi: { dir: [-6.5, 4, 3.6], sun: '#ffe9c4', k: 4, top: '#4e93cf', low: '#dcebf0', disc: '#fff3d6', env: .7, fill: .5, fog: '#dfe7e6', lamp: 0, dust: '#fff2c4', d: .22, back: .22, deep: '#2c5a58', lift: [0, .004, .012], gain: [1.04, 1.03, 1], sat: 1.1 },
    senja: { dir: [-7, 2.5, 3], sun: '#ffcb98', k: 3.7, top: '#4f7fb8', low: '#ffd3a1', disc: '#ffab5c', env: 1.05, fog: '#f3c79c', lamp: 1.6, dust: '#ffc773', d: .8, back: .45, deep: '#2f4a4a', lift: [.006, .004, .012], gain: [1.02, 1.01, .98], sat: 1.12, fill: .5 },
    malam: { dir: [-5, 5, 3], sun: '#9fb9f2', k: .95, top: '#0d1838', low: '#2c426c', disc: '#cfdcff', env: .8, fog: '#22355a', lamp: 7, dust: '#ffd56a', d: 1.3, back: .35, deep: '#0d1a2b', lift: [.0, .01, .034], gain: [1.02, 1.04, 1.12], sat: 1.05, fill: .5 } };
  const front = new T.DirectionalLight('#ffe6cc', 0); front.position.set(-2, 3, 6); scene.add(front);
  let shown: Mood;
  function mood(n: Mood) { const m = MOOD[n]; shown = n; sun.position.fromArray(m.dir).multiplyScalar(1.6); sun.color.set(m.sun); sun.intensity = m.k; front.intensity = m.fill || 0; sky.uTop.value.set(m.top); sky.uLow.value.set(m.low); sky.uSun.value.set(m.disc); sky.uDir.value.fromArray(m.dir).normalize(); scene.fog = new T.Fog(m.fog, 14, 44); envRT?.dispose(); renderer.toneMapping = T.NoToneMapping; envRT = pmrem.fromScene(envScene, .03, .1, 60); renderer.toneMapping = T.CustomToneMapping; scene.environment = envRT.texture; scene.environmentIntensity = m.env; bulbM.emissiveIntensity = m.lamp ? 3 : .1; glassM.emissiveIntensity = n === 'malam' ? 1.1 : n === 'senja' ? .28 : 0; darkM.emissiveIntensity = n === 'malam' ? .16 : n === 'senja' ? .05 : 0; lamps.forEach((l) => { l.intensity = m.lamp; }); halos.forEach((h) => { h.material.opacity = m.lamp ? .85 : 0; }); beamM.uniforms.k.value = SPOT[n][0]; poolM.opacity = SPOT[n][1]; P.forEach((p) => p.own && shine(p)); dustM.uniforms.col.value.set(m.dust).multiplyScalar(m.d); sunCol.value.set(m.sun).multiplyScalar(m.back); grade.gLift.value.setRGB(m.lift[0], m.lift[1], m.lift[2], T.LinearSRGBColorSpace); grade.gGain.value.setRGB(m.gain[0], m.gain[1], m.gain[2], T.LinearSRGBColorSpace); grade.gSat.value = m.sat; if (!run && P.length) draw(); }

  // ---------- gerak
  const ballR = .13, toy = new T.Mesh(new T.SphereGeometry(ballR, 28, 20), hook(new T.MeshStandardMaterial({ roughness: .38, map: tex(64, (x, y) => [[226, 62, 54], [250, 246, 236], [38, 120, 190], [250, 246, 236], [247, 189, 52], [250, 246, 236]][Math.min(5, x / 64 * 6 | 0)], true) }))); toy.castShadow = true; toy.visible = false; scene.add(toy);
  // Pengunjung yang meminta sedikit gerakan: taman diam, dan hanya bergerak sebentar setelah bola dilempar.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let calmIn = Infinity;
  let run = !calm, last = 0, seen = true, acc = 0, cnt = 0;
  function step(dt, t) {
    time.value = t; const b = ball2; if ((calmIn -= dt) < 0) { calmIn = Infinity; run = false; }
    if (b && (b.left -= dt) < 0) { ball2 = null; toy.visible = false; } else if (b) { b.vy -= 7.5 * dt; b.y += b.vy * dt; if (b.y < ballR) { b.y = ballR; b.vy = b.vy < -.7 ? -b.vy * .58 : 0; } b.vx *= Math.exp(-dt * (b.y > ballR + .01 ? .1 : .55)); b.x += b.vx * dt; const e = hw(b.z) - .3; if (Math.abs(b.x) > e) { b.x = Math.sign(b.x) * e; b.vx *= -.75; } toy.position.set(b.x, b.y, b.z); toy.rotation.z -= b.vx * dt / ballR; toy.scale.setScalar(Math.min(1, b.left * 2.5)); b.wait -= dt;
      const near = P.find((p) => p !== open && Math.abs(p.x + p.dir * p.half * .55 - b.x) < .32); if (near && b.wait < 0 && b.y < .5 && b.left > 1) { b.vx = near.dir * (1.7 + Math.random() * 1.3); b.vy = 1.6 + Math.random() * 1.1; b.wait = .9; } }
    const laps = [lap(0), lap(1)]; P.forEach((p, i) => { const { k } = p, L = laps[p.row]; let go = true, v = (27 + (k.v - 28) * .3) * U * (small ? .85 : 1); if (open === p) go = false; else if (ball2) { const far = p.own ? hw(p.z) - .12 - p.half : 99, g = Math.min(far, Math.max(-far, ball2.x + (p.j - (p.n - 1) / 2) * (W < 480 ? .72 : 1.05))) - p.x; if (Math.abs(g) < .12) go = false; else { p.dir = Math.sign(g); v *= 2.6 + (i % 3) * .35; } } else if (p.own) { const g = seatX(p) - p.x; if (!dt) p.x += g; go = dt && Math.abs(g) > .05; if (go) p.dir = Math.sign(g); } else { if ((p.until -= dt) < 0 && !p.rest && P.some((o) => o !== p && o.row === p.row && Math.abs(o.x - p.x) < (o.half + p.half) * .8)) p.until = .4; else if (p.until < 0) { p.rest = !p.rest; p.until = p.rest ? 1.5 + Math.random() * 2.5 : 5 + Math.random() * 7; } go = !p.rest; p.dir = 1;
        // beriringan: jaga jarak dengan anabul di depannya
        let d = Infinity, f; for (const o of P) if (o !== p && o.row === p.row) { let q = o.x - p.x; if (q < 0 || (q === 0 && o.i < p.i)) q += L; if (q < d) { d = q; f = o; } } const need = f ? (f.half + p.half) * 1.04 : 0; if (d < need) go = false; else if (d < need * 1.12 && f.rest) go = false; else if (d < need * 1.12) v = Math.min(v, (27 + (f.k.v - 28) * .3) * U * (small ? .85 : 1)); }
      p.amp += ((go ? 1 : 0) - p.amp) * Math.min(1, dt * 8); p.face += (p.dir - p.face) * Math.min(1, dt * 5); const down = !go && !ball2 && p.own; if (down !== p.b.hasAttribute('data-sit')) p.b.toggleAttribute('data-sit', down); p.sit += ((down ? 1 : 0) - p.sit) * Math.min(1, dt * 4); if (go) { p.x += p.dir * v * dt; p.ph += v * dt / (k.L * U * p.s * .32); if (!ball2 && !p.own && p.x > edge(p.row)) p.x -= L; }
      const a = p.amp, s = Math.sin(p.ph), S = p.sit, tilt = p.pitch * S, cs = Math.cos(tilt), sn = Math.sin(tilt), happy = Math.sin(t * 15 + i), low2 = k.bird ? k.L * .38 * S : p.span * sn, up = Math.abs(Math.sin(t * 5 + i)) * .9 * S * U + (k.hop ? Math.abs(Math.sin(p.ph / 1.4)) * 13 * a : Math.abs(s) * 1.6 * a + Math.sin(t * 1.8 + i) * .4) * U;
      p.root.position.set(p.x, 0, p.z); const walk = (1 - p.face) * Math.PI / 2 - .22 * p.face; p.root.rotation.y = lerp(walk, (p.face < 0 ? Math.PI * 1.5 : -Math.PI / 2) - Math.atan(p.x / (cam.position.z - p.z)), S) + happy * .05 * S; p.bd.position.y = up; p.mid.rotation.z = tilt + (k.hop ? Math.cos(p.ph / .7) * .07 * a : 0);
      p.mid.position.set((p.px - 60 - p.px * cs + k.hip * sn) * U, (k.hip - p.px * sn - k.hip * cs - low2) * U, 0); { const X = k.hd[0] - p.px, Y = k.hd[1] - k.hip; p.head.position.set((p.px - 60 + X * cs - Y * sn + 24 * S) * U, (k.hip + X * sn + Y * cs - low2) * U, 15 * (1 - S) * U); }
      p.legs.forEach(({ g, kn, j }) => { const q = p.ph + (k.bird ? j * Math.PI : k.hop ? (j > 1 ? 1.1 : 0) : [0, Math.PI, Math.PI * 1.5, Math.PI * .5][j]); const rear = k.bird || j < 2; g.rotation.z = Math.sin(q) * .46 * a + (k.bird ? .9 * S : rear ? (1.9 - p.pitch) * S : -tilt); g.rotation.x = !k.bird && rear ? (j % 2 ? -.35 : .35) * S : 0; kn.rotation.z = -Math.max(0, Math.cos(q)) * .75 * a * (k.bird ? .6 : 1) - (k.bird ? 1.8 : rear ? 2.5 : 0) * S; });
      { const q = p.muscle.m.value, z = 1.5 * U * a; q.set(Math.max(0, Math.cos(p.ph + Math.PI * .5)) * z, Math.max(0, Math.cos(p.ph + Math.PI * 1.5)) * z, Math.max(0, Math.cos(p.ph + Math.PI)) * z, Math.max(0, Math.cos(p.ph)) * z); p.muscle.b.value = (.5 + .5 * Math.sin(t * (p.own ? 5.5 : 3.2) + i)) * .8 * U; } // otot mengencang saat kaki menapak, dada bergerak saat bernapas
      if (p.tail) { const f = p.kind === 'dog' ? 9 : 2.4; p.tail.rotation.y = p.own ? happy * .75 : Math.sin(t * f + i) * (p.kind === 'dog' ? .5 : .28); p.tail.rotation.z = Math.sin(t * 1.7 + i) * .06 - tilt * 1.25; p.tail.rotation.x = happy * 1.05 * S; } p.wings.forEach((w) => { w.rotation.x = -w.userData.sd * Math.max(0, p.own ? happy : Math.sin(t * 3 + i)) * .3 * (1 + a + S * 2); });
      p.head.rotation.y = -p.root.rotation.y; p.head.rotation.z = s * .03 * a; });
  }
  function labels() { const f = (H - FADE - SKY) / 2 / Math.tan(cam.fov * Math.PI / 360); P.forEach((p) => { p.head.getWorldPosition(V); const dist = -V.applyMatrix4(cam.matrixWorldInverse).z; V.applyMatrix4(cam.projectionMatrix); let x = (V.x + 1) / 2 * W, y = (1 - V.y) / 2 * H; const r = p.R * p.s * f / dist, big = open === p, z = big ? (W < 480 ? 52 : 60) / r : 1, R = r * z + 4; if (big) { x = Math.min(W - R, Math.max(R, x)); y = Math.min(H - R, Math.max(R, y)); } const st = p.b.style; st.width = st.height = 2 * r + 'px'; st.transform = `translate(${x - r}px,${y - r}px) scale(${z.toFixed(3)})`; st.zIndex = big ? 50 : 10 + Math.round(p.z * 10); p.sx = x; p.sy = y; p.sr = r;
    // Foto dan nama ada di atas gambar 3D, jadi disembunyikan selagi melintas di balik badan yang duduk.
    if (!p.own) { st.transition = p.nm.style.transition = 'opacity .2s'; st.opacity = p.nm.style.opacity = !big && P.some((o) => o.own && o.sit > .5 && Math.abs(o.sx - x) < o.sr * .7 + r * .6 && y > o.sy && y < o.sy + o.sr * 3) ? '0' : ''; }
    V.set(p.x, 0, p.z + .12 + p.sit * .22 * p.s).project(cam); p.nm.style.transform = `translate(${(V.x + 1) / 2 * W}px,${p.row > OWN && p.sit > .5 ? y - r - 20 - p.j % 2 * 18 : (1 - V.y) / 2 * H + 3 + (p.own ? p.j % 2 * 18 : 0)}px) translateX(-50%)`; p.nm.style.zIndex = big ? 60 : p.own ? 48 : 30; }); }
  function draw() { labels(); renderer.render(scene, cam); }
  function tick(now: number) {
    if (closed || !run || !seen) return;
    requestAnimationFrame(tick);
    const gap = now - last; if (gap < 1000 / FPS - 4) return;
    last = now; step(Math.min(gap, 70) / 1000, now / 1000); draw(); cnt++;
    if (now - acc < 1000) return;
    const fps = cnt * 1000 / (now - acc); acc = now; cnt = 0;
    if (fps >= FPS * .72) slow = 0;
    else if (++slow > 1 && low < 4) { low++; slow = 0; if (low === 1) renderer.setPixelRatio(1); size(); trim(); if (low === 4) ui.slow(); }
    else if (slow > 4 && fps < 12) fail(); // sudah di mutu terendah dan tetap tersendat: deretan foto lebih nyaman
  }
  let slow = 0;
  /** Mutu rendah: bayangan anabul, lalu bulunya, tidak digambar lagi. Bayangan bangunan tetap. */
  function trim() {
    if (low >= 2) { P.forEach((p) => p.root.traverse((o) => { o.castShadow = false; })); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
    if (low >= 3) P.forEach((p) => p.root.traverse((o) => { if (o.isInstancedMesh) o.visible = false; }));
  }
  const wake = () => { last = acc = performance.now(); cnt = slow = 0; requestAnimationFrame(tick); };
  const watch = new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was) { if (run) wake(); else if (P.length) draw(); } });
  watch.observe(park);
  const resize = new ResizeObserver(() => { if (!park.clientWidth || (park.clientWidth === W && park.clientHeight === H)) return; size(); step(0, performance.now() / 1000); draw(); });
  resize.observe(park);
  park.addEventListener('click', (e) => { if (open) return shut(); const r = park.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top; const hit = P.find((p) => { V.set(p.x, .5 * p.s, p.z).project(cam); return Math.abs((V.x + 1) / 2 * W - mx) < 45 && Math.abs((1 - V.y) / 2 * H - my) < 45; }); hit ? tap(hit) : drop(mx / W * 2 - 1); });
  function drop(u) { shut(); const x = u * hw(1.05) * .9; ball2 = { x, y: 1.7, z: 1.05, vx: (u > 0 ? -1 : 1) * (.8 + Math.random()), vy: .6, left: 10, wait: .6 }; toy.visible = true; toy.rotation.y = .5; ui.say('Bola dilempar, semua mengejar.'); if (calm) calmIn = 20; if (!run) { run = true; wake(); } }
  function fail() { if (closed) return; closed = true; clearInterval(ticking); watch.disconnect(); resize.disconnect(); renderer.dispose(); ui.failed(); }
  const ticking = setInterval(() => { setClock(); const now = moodAt(new Date()); if (now !== shown) mood(now); }, 30_000);
  size(); setClock(); mood(moodAt(new Date())); if (run) wake();
  return { show, drop: () => drop(Math.random() * 1.2 - .6) };
}
