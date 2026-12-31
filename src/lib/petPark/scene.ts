import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { FamilyPet } from './familyPets';
import { KIND, petMaker, U } from './pets';
import { ROOMS, type RoomId } from './rooms';
import { createShop, WARM } from './shop';

const PET = 'absolute left-0 top-0 p-0 rounded-full overflow-hidden bg-[#EFE6D5] cursor-pointer opacity-0 focus-visible:opacity-100 focus-visible:outline-3 focus-visible:outline-emerald-700';
const BIG = ['ring-1', 'ring-white', 'shadow-lg', 'opacity-100!'];
const NAME = 'absolute left-0 top-0 max-w-[78px] sm:max-w-[110px] truncate rounded-lg px-1.5 text-[11px] leading-4 pointer-events-none';
const LABEL = 'group absolute left-0 top-0 z-[5] hover:z-[6] w-10 h-10 cursor-pointer';
// Titik berdetak; nama ruangannya muncul saat ditunjuk tetikus. Di layar sentuh, menekannya langsung masuk.
const DOT = '<span aria-hidden="true" class="absolute inset-0 m-auto w-4 h-4 rounded-full bg-white animate-ping motion-reduce:animate-none"></span><span data-titik class="absolute inset-0 m-auto w-4 h-4 rounded-full border-[3px] border-white bg-emerald-600 shadow-md"></span>';
const TIP = 'absolute left-1/2 bottom-full -translate-x-1/2 px-3 py-1.5 rounded-lg bg-[#0F4A4C] text-[13px] font-bold whitespace-nowrap text-white shadow-md pointer-events-none origin-bottom transition-[opacity,scale] duration-200 motion-reduce:transition-none opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100';
const PAW = '<svg viewBox="0 0 24 24" fill="#9B9185" class="w-1/2 h-1/2 m-auto" aria-hidden="true"><circle cx="5.5" cy="10" r="2.2"/><circle cx="9.5" cy="5.5" r="2.2"/><circle cx="14.5" cy="5.5" r="2.2"/><circle cx="18.5" cy="10" r="2.2"/><path d="M12 11c-3 0-6 3.5-6 6 0 2 1.5 3 3 3 1.2 0 2-.5 3-.5s1.8.5 3 .5c1.5 0 3-1 3-3 0-2.5-3-6-6-6z"/></svg>';
const MOOD = {
  malam: { sun: '#ffe9d2', k: 1.15, env: .5, ground: '#59606c', back: 'radial-gradient(90% 90% at 56% 46%,#6a7280 0,#4b525f 52%,#353b47 100%)' },
  siang: { sun: '#fff1dc', k: 2.5, env: .85, ground: '#e9dfce', back: 'radial-gradient(90% 90% at 56% 46%,#f6efe1 0,#ebe1cf 60%,#ddd0b9 100%)' },
};
/** Bagian rumput yang dipakai anabul: titik tengahnya, arah ke kanan dan arah ke kamera, serta jari-jari lintasan yang berjalan. */
const YARD = { x: 7.35, z: 4.8, right: [.879, .477], front: [-.477, .879], rx: 2.3, rz: 1.6 };
const spot = (r: number, f: number): [number, number] => [YARD.x + YARD.right[0] * r + YARD.front[0] * f, YARD.z + YARD.right[1] * r + YARD.front[1] * f];
const FACING = Math.atan2(-YARD.front[1], YARD.front[0]);

interface ParkUi { say: (text: string) => void; room: (id: RoomId) => void; slow: () => void; failed: () => void }
export type PetPark = Awaited<ReturnType<typeof createPark>>;

/** Cahaya ruangan yang sudah dihitung di komputer (lihat contoh-denah/sumber/cahaya.ts). null: tidak ada atau tidak cocok, denah memakai cahaya biasa. */
async function loadLight(phone: boolean): Promise<Uint8Array | null> {
  try {
    const reply = await fetch(`/taman/cahaya-${phone ? 'hp' : 'komputer'}.bin`, { signal: AbortSignal.timeout(20_000) });
    if (!reply.ok) throw new Error(String(reply.status));
    return new Uint8Array(await new Response(reply.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (error) { console.warn('Cahaya denah belum bisa dimuat:', error); return null; }
}

const loadPhoto = (url: string) => new Promise<HTMLImageElement | null>((done) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => done(i); i.onerror = () => done(null); i.src = url; });
/** Foto dipotong kotak dari tengah. */
const cover = (g: CanvasRenderingContext2D, i: HTMLImageElement, x: number, y: number, s: number) => { const q = Math.min(i.naturalWidth, i.naturalHeight); g.drawImage(i, (i.naturalWidth - q) / 2, (i.naturalHeight - q) / 2, q, q, x, y, s, s); };

/** Denah petshop 3D. `park` harus sudah terpasang di halaman dan punya ukuran. Melempar galat bila perangkat tidak mendukung WebGL. */
export async function createPark(park: HTMLElement, ui: ParkUi) {
  const phone = matchMedia('(pointer:coarse)').matches || innerWidth < 640, FPS = phone ? 30 : 60;
  // Pengunjung yang meminta sedikit gerakan: hewan diam dan kamera langsung berpindah.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const light = loadLight(phone);
  await Promise.all(['600', '700', '800'].map((w) => document.fonts.load(`${w} 20px "Plus Jakarta Sans"`))).catch(() => {});

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.domElement.className = 'absolute inset-0 block opacity-0 transition-opacity duration-500 data-ready:opacity-100';
  renderer.domElement.addEventListener('webglcontextlost', fail);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 1, 90); cam.layers.enable(1);
  { const p = new T.PMREMGenerator(renderer), room = new RoomEnvironment(); scene.environment = p.fromScene(room, .04).texture; room.dispose(); p.dispose(); }

  // ---------- cahaya: lampu dan pantulannya dibaca dari titik, matahari dan bayangannya dihitung langsung
  const lit = { uLamp: { value: new T.Vector3() }, uSky: { value: 1 }, uPet: { value: new T.Vector3() } }, sunCol = { value: new T.Color() }, keys = new Map();
  const hook = (m: any, extra?: any) => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, lit); extra?.(s);
      s.vertexShader = '#ifdef BAKED\nattribute vec3 aL; attribute vec3 aS; varying vec3 vLm; varying vec3 vSk;\n#endif\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef BAKED\n vLm = aL * aL * 6.; vSk = aS * aS * 1.5;\n#endif\n');
      s.fragmentShader = 'uniform vec3 uLamp; uniform vec3 uPet; uniform float uSky;\n#ifdef BAKED\nvarying vec3 vLm; varying vec3 vSk;\n#endif\n' + s.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #ifdef BAKED
        irradiance += vLm * uLamp; iblIrradiance *= vSk * uSky; radiance *= min( 1., dot( vSk, vec3( .33 ) ) * 1.15 ) * .8 + .04; radiance += vLm * uLamp * .06;
      #elif defined( USE_ENVMAP )
        irradiance += uPet * ( .65 + .35 * geometryNormal.y ); iblIrradiance *= .8 * uSky;
      #endif`);
    };
    if (extra && !keys.has(extra)) keys.set(extra, keys.size);
    m.customProgramCacheKey = () => (extra ? 'x' + (extra.k ?? keys.get(extra)) : 'polos'); return m;
  };
  const sun = new T.DirectionalLight('#fff', 1); sun.castShadow = true; sun.position.set(-1, 15, 18); sun.target.position.set(6, 0, 5); sun.shadow.mapSize.setScalar(phone ? 1024 : 2048); sun.shadow.radius = 6; sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; Object.assign(sun.shadow.camera, { left: -9.5, right: 9.5, top: 8.5, bottom: -8.5, near: 2, far: 36 }); scene.add(sun, sun.target);

  const shop = createShop(hook, phone); scene.add(shop.root);
  {
    const data = await light, total = shop.baked.reduce((n, e) => n + e.geometry.attributes.position.count, 0); let o = 0;
    if (data && data.length !== total * 6) console.warn(`Cahaya denah tidak cocok: ${data.length} dan ${total * 6}`);
    else if (data) for (const e of shop.baked) {
      const n = e.geometry.attributes.position.count, a = new Uint8Array(n * 3), b = new Uint8Array(n * 3);
      for (let i = 0; i < n; i++) { a.set(data.subarray(o, o + 3), i * 3); b.set(data.subarray(o + 3, o + 6), i * 3); o += 6; }
      e.geometry.setAttribute('aL', new T.BufferAttribute(a, 3, true)); e.geometry.setAttribute('aS', new T.BufferAttribute(b, 3, true)); e.material.defines = { ...e.material.defines, BAKED: '' };
    }
  }

  // ---------- daun dan rumput
  const M = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), V = new T.Vector3(), SC = new T.Vector3(), C = new T.Color(), X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1);
  const many = (list, g, m, fn) => { const e = new T.InstancedMesh(g, m, list.length); list.forEach((q, i) => { fn(q); e.setMatrixAt(i, M.compose(V, Q, SC)); e.setColorAt(i, C); }); e.castShadow = true; e.receiveShadow = true; e.frustumCulled = false; scene.add(e); return e; };
  const leafM = hook(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: .55 }));
  { const g = new T.PlaneGeometry(.13, 1, 2, 6).translate(0, .5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i) * Math.sin(Math.PI * Math.min(.97, .12 + y * .88)) * 1.25; p.setXYZ(i, x, y - y * y * .28, y * y * .42 - Math.abs(x) * .5); } g.computeVertexNormals(); many(shop.long, g, leafM, ([x, y, z, a, t, s, c]) => { V.set(x, y, z); Q.setFromAxisAngle(Y, a).multiply(Q2.setFromAxisAngle(X, t * .8)); SC.set(s * 1.15, s, s); C.set(c).multiplyScalar(.7 + t * .5); }); }
  many(shop.leaf, new T.CircleGeometry(1, 6).scale(.55, 1, 1), leafM, ([x, y, z, d, s, c, k]) => { V.set(x, y, z); Q.setFromUnitVectors(Z, SC.set(d[0] + Math.sin(x * 90) * .5, d[1] + Math.sin(z * 90) * .5, d[2]).normalize()).multiply(Q2.setFromAxisAngle(Z, x * 77)); SC.setScalar(s); C.set(c).multiplyScalar(k); });
  { const [x0, x1, z0, z1] = shop.turf, r = Math.random, g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-.011, 0, 0, .011, 0, 0, 0, .075, .012], 3)); g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); many(Array.from({ length: phone ? 9000 : 26000 }), g, hook(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 1 })), () => { V.set(x0 + r() * (x1 - x0), .05, z0 + r() * (z1 - z0)); Q.setFromAxisAngle(Y, r() * 6.28); SC.set(phone ? 1.8 : 1.2, .6 + r() * .7, 1); C.set(['#5c8f35', '#6da142', '#4c7c2b'][r() * 3 | 0]); }).castShadow = false; }

  // ---------- hewan
  const { make, pose, dispose } = petMaker({ hook, phone, sunCol });
  /** Penghias Sudut Santai: kucing di menara dan anjing yang tidur. */
  const guests = [Object.assign(make({ kind: 'cat', coat: 'gray' }, null), { x: 11.2, y: 1.9, z: 8.86, s: .72, yaw: FACING + .3, sit: 1 }), Object.assign(make({ kind: 'dog', coat: 'cream' }, null, true), { x: 8.1, y: .2, z: 9.75, s: .85, yaw: FACING - .5 })];
  guests.forEach((p) => scene.add(p.root));
  // Lampu sorot anabul sendiri: kerucut cahaya dan lingkaran di rumput. Bukan lampu sungguhan, supaya HP tidak terbebani.
  const beamM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: .15 } }, vertexShader: 'varying vec2 q; varying float e; void main(){ q=uv; vec4 m=modelViewMatrix*vec4(position,1.); e=abs(dot(normalize(normalMatrix*normal),normalize(-m.xyz))); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float k; varying vec2 q; varying float e; void main(){ gl_FragColor=vec4(vec3(1.,.9,.68)*k*pow(e,1.6)*smoothstep(1.,.35,q.y)*smoothstep(0.,.05,q.y),1.); }' });
  const poolM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: beamM.uniforms, vertexShader: 'varying vec2 q; void main(){ q=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float k; varying vec2 q; void main(){ gl_FragColor=vec4(vec3(1.,.86,.6)*k*1.6*smoothstep(.5,.1,length(q)),1.); }' });
  const beamG = new T.CylinderGeometry(.1, .5, 2.4, 24, 1, true).translate(0, 1.26, 0), poolG = new T.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2).translate(0, .13, 0);

  let P: any[] = [], open: any = null, timer: any = 0, ball: any = null, closed = false;
  const track = (a: number): [number, number] => spot(Math.cos(a) * YARD.rx, Math.sin(a) * YARD.rz);
  function add(pet: FamilyPet, own: boolean) {
    const p = make(pet, own), kind = KIND[p.kind][0];
    p.s = p.k.s * .62; p.y = .055; p.half = Math.max(54, p.k.hd[0] - 57 + (p.k.r || 21)) * U * p.s; p.until = 3 + Math.random() * 14; p.rest = false; p.a = 0; p.neck = new T.Vector3();
    // Foto ditempel di kepalanya, jadi tertutup benda di depannya seperti sungguhan.
    const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d')!; g.fillStyle = '#efe6d5'; g.fillRect(0, 0, 192, 192); shop.paw(g, 96, 96, 92, '#9b9185');
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; p.face.material.map = map; p.face.material.color.set('#fff');
    const b = document.createElement('button'); b.type = 'button'; b.className = PET; b.dataset.pet = ''; b.setAttribute('aria-label', [pet.name, kind, own && 'anabul Anda'].filter(Boolean).join(', ')); b.hidden = true; b.onclick = (e) => { e.stopPropagation(); tap(p); };
    loadPhoto(pet.photo).then((i) => { if (!i) { b.innerHTML = PAW; return; } i.alt = ''; i.draggable = false; i.className = 'w-full h-full object-cover'; b.append(i); cover(g, i, 0, 0, 192); map.needsUpdate = true; kick(); });
    const nm = document.createElement('span'); nm.className = `${NAME} ${own ? 'bg-emerald-700 text-white font-semibold' : 'bg-white/95 text-[#262320]'}`; nm.dataset.petName = ''; nm.translate = false; nm.textContent = own ? `♥ ${pet.name}` : pet.name; nm.hidden = true;
    if (own) scene.add(p.beam = new T.Group().add(new T.Mesh(beamG, beamM), new T.Mesh(poolG, poolM)));
    p.root.visible = false; scene.add(p.root); return Object.assign(p, { b, nm });
  }
  function tap(p) { const same = open === p; shut(); if (!same) { open = p; p.b.classList.add(...BIG); ui.say(p.b.getAttribute('aria-label')); timer = setTimeout(shut, 5000); } kick(); }
  function shut() { clearTimeout(timer); open?.b.classList.remove(...BIG); open = null; kick(); }

  /** Tempat duduk anabul sendiri: paling banyak empat sebaris, yang tinggi di belakang, tiap baris di sela-sela baris depannya. */
  function seat(own: any[]) {
    const rows = Math.ceil(own.length / 4), list = [...own].sort((a, b) => a.k.hd[1] * a.k.s - b.k.hd[1] * b.k.s); let shift = 0, before = 0;
    for (let r = 0; r < rows; r++) {
      const row = list.splice(0, Math.ceil(list.length / (rows - r))); if (r) shift = (row.length - before) % 2 ? shift : .5 - shift; before = row.length;
      row.sort((a, b) => a.i - b.i).forEach((p, j) => { p.seat = spot((j - (row.length - 1) / 2 + shift - (rows > 1 ? .25 : 0)) * (row.length > 3 ? 1 : .9), ((rows - 1) / 2 - r) * .92 - .1); p.beam.position.set(p.seat[0], 0, p.seat[1]); });
    }
  }
  // Bergantian, supaya dua pergantian tidak saling membuang anabul.
  let line: Promise<void> = Promise.resolve();
  const show = (pets: FamilyPet[], mine: FamilyPet[]) => (line = line.catch(() => {}).then(() => swap(pets, mine)));
  /** Rombongan baru disiapkan dulu selagi yang lama masih berjalan, lalu ditukar sekaligus. Yang tetap tampil tidak dibuat ulang, jadi tidak melompat. */
  async function swap(pets: FamilyPet[], mine: FamilyPet[]) {
    const old = new Map(P.map((p) => [p.pet, p])), next = [...pets.map((pet) => old.get(pet) ?? add(pet, false)), ...mine.map((pet) => old.get(pet) ?? add(pet, true))];
    await renderer.compileAsync(scene, cam);
    if (closed) return;
    shut();
    for (const p of P) if (!next.includes(p)) { p.b.remove(); p.nm.remove(); scene.remove(p.root); if (p.beam) scene.remove(p.beam); dispose(p); }
    P = next; P.forEach((p, i) => { p.i = i; });
    seat(P.filter((p) => p.own));
    const walkers = P.filter((p) => !p.own); walkers.forEach((p, j) => { if (p.root.visible) return; p.a = -j / walkers.length * Math.PI * 2; [p.x, p.z] = track(p.a); });
    for (const p of P) { if (p.own && !p.root.visible) { [p.x, p.z] = p.seat; p.yaw = FACING; p.sit = 1; } p.root.visible = true; park.append(p.b, p.nm); }
    trim(); if (!run) step(0, 0); kick();
  }

  // ---------- gerak
  const ballR = .1, stripes = ['#e23e36', '#faf6ec', '#2678be', '#faf6ec', '#f7bd34', '#faf6ec'], toyC = document.createElement('canvas'); toyC.width = 60; toyC.height = 4; { const g = toyC.getContext('2d')!; stripes.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 10, 0, 10, 4); }); }
  const toyT = new T.CanvasTexture(toyC); toyT.colorSpace = T.SRGBColorSpace; const toy = new T.Mesh(new T.SphereGeometry(ballR, 24, 16), hook(new T.MeshStandardMaterial({ roughness: .38, map: toyT }))); toy.castShadow = true; toy.visible = false; scene.add(toy);
  const turn = (p, to, k) => { p.yaw += Math.atan2(Math.sin(to - p.yaw), Math.cos(to - p.yaw)) * Math.min(1, k); };
  function step(dt: number, t: number) {
    if ((calmIn -= dt) < 0) { calmIn = Infinity; run = false; }
    const b = ball;
    if (b && (b.left -= dt) < 0) { ball = null; toy.visible = false; }
    else if (b) {
      b.vy -= 7.5 * dt; b.y += b.vy * dt; if (b.y < ballR + .06) { b.y = ballR + .06; b.vy = b.vy < -.7 ? -b.vy * .58 : 0; }
      const slow = Math.exp(-dt * .5); b.vx *= slow; b.vz *= slow; b.x += b.vx * dt; b.z += b.vz * dt;
      for (const [c, v, lo, hi] of [['x', 'vx', 5.2, 9.6], ['z', 'vz', 3.8, 6.5]] as const) if (b[c] < lo || b[c] > hi) { b[c] = Math.min(hi, Math.max(lo, b[c])); b[v] *= -.75; }
      toy.position.set(b.x, b.y, b.z); toy.rotation.x += b.vz * dt / ballR; toy.rotation.z -= b.vx * dt / ballR; toy.scale.setScalar(Math.min(1, b.left * 2.5)); b.wait -= dt;
      const near = P.find((p) => p !== open && Math.hypot(p.x - b.x, p.z - b.z) < p.half + .2);
      if (near && b.wait < 0 && b.y < .5 && b.left > 1) { const a = Math.random() * 6.28, v = 1 + Math.random(); b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; b.vy = 1.6 + Math.random() * 1.1; b.wait = .9; }
    }
    P.forEach((p, i) => {
      const { k } = p; let v = (27 + (k.v - 28) * .3) * U * .8, to: [number, number] | null = null, go = false, reach = .04;
      if (open === p) { /* berhenti selagi fotonya dibesarkan */ }
      else if (ball) { const a = i / P.length * 6.283, r = .45 + p.half; to = [ball.x + Math.cos(a) * r, ball.z + Math.sin(a) * r]; v *= 2.4 + (i % 3) * .3; reach = .15; }
      else if (p.own) { to = p.seat; v *= 1.8; reach = .01; }
      else {
        const [x, z] = track(p.a);
        if (Math.hypot(x - p.x, z - p.z) > .2) { to = [x, z]; v *= 1.8; }
        else {
          if ((p.until -= dt) < 0) { p.rest = !p.rest; p.until = p.rest ? 1.5 + Math.random() * 2.5 : 5 + Math.random() * 7; }
          // beriringan: jaga jarak dengan anabul di depannya
          const blocked = P.some((o) => { if (o === p || o.own) return false; const d = (((o.a - p.a) % 6.2832) + 6.2832) % 6.2832; return d < (o.half + p.half) * 1.1 / 1.95 && (d > .001 || o.i < p.i); });
          go = !p.rest && !blocked;
          if (go) { p.a += v * dt / Math.hypot(Math.sin(p.a) * YARD.rx, Math.cos(p.a) * YARD.rz); [p.x, p.z] = track(p.a); const [nx, nz] = track(p.a + .05); turn(p, Math.atan2(-(nz - p.z), nx - p.x), dt * 6); }
        }
      }
      if (to) { const dx = to[0] - p.x, dz = to[1] - p.z, d = Math.hypot(dx, dz); go = d > reach; if (go) { const m = Math.min(d, v * dt); p.x += dx / d * m; p.z += dz / d * m; turn(p, Math.atan2(-dz, dx), dt * 7); } }
      const down = p.own && !go && !ball && open !== p || p.own && open === p && p.sit > .5; if (down !== p.b.hasAttribute('data-sit')) p.b.toggleAttribute('data-sit', down);
      if (down) turn(p, FACING, dt * 5); p.sit += ((down ? 1 : 0) - p.sit) * Math.min(1, dt * 4); p.amp += ((go ? 1 : 0) - p.amp) * Math.min(1, dt * 8); if (go) p.ph += v * dt / (k.L * U * p.s * .32);
      if (p.beam) p.beam.visible = p.sit > .5;
      pose(p, t, i); p.neck.copy(p.head.position);
    });
    guests.forEach((p, i) => pose(p, t, i));
  }

  // ---------- kamera
  let W = 1, H = 1, room: RoomId = 'denah', k = 1, yaw = 0, tyaw = 0, rise = 0, trise = 0;
  const eye = new T.Vector3(), look = new T.Vector3(), a0 = new T.Vector3(), b0 = new T.Vector3(), a1 = new T.Vector3(), b1 = new T.Vector3();
  function goal() {
    const wide = W / H, r = ROOMS.find((q) => q.id === room)!;
    if (!r.eye) { const d = wide > 1.25 ? Math.max(28.4, 44 / wide) : 29.4 / Math.min(1, wide * 1.05), y = .72 + yaw, e = .52 + rise; b1.set(wide > 1.25 ? 6.25 : 6.7, .55, 5.35); a1.set(b1.x - Math.sin(y) * Math.cos(e) * d, b1.y + Math.sin(e) * d, b1.z + Math.cos(y) * Math.cos(e) * d); return; }
    b1.fromArray(r.look!); a1.fromArray(r.eye); if (wide < 1) a1.y += r.lift || 0;
    a1.sub(b1).multiplyScalar(Math.max(1, ((wide > 1.25 && r.wide) || (r.near ?? 1.35)) / wide)).applyAxisAngle(Y, -yaw).add(b1); a1.y += rise * 3;
  }
  function go(id: RoomId) { shut(); room = id; k = calm ? 1 : 0; a0.copy(eye); b0.copy(look); yaw = tyaw = rise = trise = 0; if (calm) park.dataset.room = id; else delete park.dataset.room; kick(); }
  const labels = ROOMS.filter((r) => r.at).map((r) => { const b = document.createElement('button'); b.type = 'button'; b.className = LABEL; b.dataset.label = ''; b.innerHTML = DOT; b.append(Object.assign(document.createElement('span'), { className: TIP, textContent: r.name })); (b.lastChild as HTMLElement).dataset.nama = ''; b.hidden = true; b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); b.onclick = (e) => { e.stopPropagation(); ui.room(r.id); }; park.append(b); return { b, r, x: 0, y: 0 }; }); // papan ketik memakai deretan tombol ruangan
  function size() { if (!park.clientWidth) return; W = park.clientWidth; H = park.clientHeight; renderer.setSize(W, H); cam.aspect = W / H; cam.fov = W / H > 1.25 ? 24 : 30; cam.setViewOffset(W, H, W / H > 1.25 && W > 900 ? -W * .075 : 0, 0, W, H); cam.updateProjectionMatrix(); }

  // ---------- suasana
  const led = shop.m.led.color.clone(), ice = shop.m.ice.color.clone(), glow = shop.root.children.filter((e) => e.userData.glow) as any[];
  let lampK = 1, lampT = 1, lampOn = true;
  function mood(day: boolean, lamp: boolean) {
    const m = day ? MOOD.siang : MOOD.malam; lampOn = lamp; lampT = lamp ? (day ? .55 : 1) : 0; if (calm) lampK = lampT;
    sun.color.set(m.sun); sun.intensity = day || lamp ? m.k : .45; scene.environmentIntensity = day || lamp ? m.env : .3; shop.groundM.color.set(m.ground); sunCol.value.set(m.sun).multiplyScalar(.25);
    renderer.domElement.style.background = m.back; park.dataset.mood = day ? 'siang' : 'malam'; kick();
  }

  // ---------- gambar
  let run = !calm, calmIn = Infinity, on = false, last = 0, seen = true, acc = 0, cnt = 0, low = 0, slow = 0, once = false;
  function draw(dt: number) {
    yaw += (tyaw - yaw) * .14; rise += (trise - rise) * .14; lampK += (lampT - lampK) * Math.min(1, dt * 7);
    if (k < 1) { k = Math.min(1, k + dt / 1.5); if (k === 1) park.dataset.room = room; }
    goal(); const e = k * k * (3 - 2 * k); eye.lerpVectors(a0, a1, e); look.lerpVectors(b0, b1, e); if (k < 1) eye.y += Math.sin(e * Math.PI) * 1.2;
    cam.position.copy(eye); cam.lookAt(look); cam.updateMatrixWorld();
    lit.uLamp.value.setScalar(lampK * 2.7); lit.uPet.value.fromArray(WARM).multiplyScalar(lampK * .95); shop.m.led.color.copy(led).multiplyScalar(.35 + lampK * 1.25); shop.m.ice.color.copy(ice).multiplyScalar(.35 + lampK * .9); glow.forEach((q) => q.material.color.setScalar(.4 + (lampOn ? 1 : lampK) * .75));
    // Foto selalu menghadap kamera dan sedikit maju ke arahnya, supaya tidak terbenam di badan.
    for (const p of P) { const r = -p.root.rotation.y; V.copy(eye).sub(look).normalize().applyAxisAngle(Y, r).multiplyScalar((15 - 9 * p.sit) * U); p.head.position.copy(p.neck).add(V); p.head.quaternion.setFromAxisAngle(Y, r).multiply(cam.quaternion); }
    renderer.render(scene, cam); overlay();
  }
  /** Tombol foto, nama, dan label ruangan di atas gambar. */
  function overlay() {
    const home = room === 'denah' && k === 1, main = room === 'main' && k === 1;
    for (const q of labels) { q.b.hidden = !home; if (!home) continue; V.fromArray(q.r.at!).project(cam); const w = q.b.offsetWidth / 2 + 6; q.x = Math.min(W - w, Math.max(w, (V.x + 1) / 2 * W)); q.y = (1 - V.y) / 2 * H; q.b.style.transform = `translate(${q.x}px,${q.y}px) translate(-50%,-50%)`; }
    const f = H / 2 / Math.tan(cam.fov * Math.PI / 360);
    for (const p of P) {
      p.b.hidden = p.nm.hidden = !main; if (!main) continue;
      p.head.getWorldPosition(V); const dist = -V.applyMatrix4(cam.matrixWorldInverse).z; V.applyMatrix4(cam.projectionMatrix); let x = (V.x + 1) / 2 * W, y = (1 - V.y) / 2 * H;
      const r = p.R * p.s * f / dist, big = open === p, z = big ? (W < 480 ? 52 : 60) / r : 1, R = r * z + 4, front = Math.round((p.x - YARD.x) * YARD.front[0] * 10 + (p.z - YARD.z) * YARD.front[1] * 10) + 60;
      p.nm.style.transform = `translate(${x}px,${y + r + 1}px) translateX(-50%)`; p.nm.style.zIndex = front;
      if (big) { x = Math.min(W - R, Math.max(R, x)); y = Math.min(H - R, Math.max(R, y)); }
      const st = p.b.style; st.width = st.height = 2 * r + 'px'; st.transform = `translate(${x - r}px,${y - r}px) scale(${z.toFixed(3)})`; st.zIndex = big ? 200 : front;
    }
  }
  function tick(now: number) {
    if (closed || !seen || !(once || run || k < 1 || drag || Math.abs(tyaw - yaw) + Math.abs(trise - rise) > .002 || Math.abs(lampT - lampK) > .01)) { on = false; return; }
    requestAnimationFrame(tick);
    const gap = now - last; if (gap < 1000 / FPS - 4) return;
    once = false; last = now; const dt = Math.min(gap, 70) / 1000; if (run) step(dt, now / 1000); draw(dt); cnt++;
    if (now - acc < 1000) return;
    const fps = cnt * 1000 / (now - acc); acc = now; cnt = 0;
    if (fps >= FPS * .72 || !run) slow = 0;
    else if (++slow > 1 && low < 4) { low++; slow = 0; if (low === 1) { renderer.setPixelRatio(1); size(); draw(0); } trim(); if (low === 4) ui.slow(); }
    else if (slow > 4 && fps < 12) fail(); // sudah di mutu terendah dan tetap tersendat: deretan foto lebih nyaman
  }
  function kick() { once = true; if (on || closed) return; on = true; last = acc = performance.now(); last -= 34; cnt = slow = 0; requestAnimationFrame(tick); }
  /** Mutu rendah: bayangan anabul, lalu bulunya, tidak digambar lagi. Bayangan bangunan tetap. */
  function trim() {
    const all = [...P, ...guests];
    if (low >= 2) { all.forEach((p) => p.root.traverse((o) => { o.castShadow = false; })); toy.castShadow = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
    if (low >= 3) all.forEach((p) => p.root.traverse((o) => { if (o.isInstancedMesh) o.visible = false; }));
  }
  const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) kick(); }); watch.observe(park);
  // Mengubah ukuran mengosongkan kanvas: langsung digambar lagi supaya tidak berkedip.
  const resize = new ResizeObserver(() => { if (!park.clientWidth || (park.clientWidth === W && park.clientHeight === H)) return; size(); draw(0); kick(); }); resize.observe(park);

  // ---------- sentuhan: usap ke samping memutar, ke atas atau bawah tetap menggulir halaman
  let drag: number[] | null = null, moved = false;
  const move = (e: PointerEvent) => { if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1], max = room === 'denah' ? .55 : .3; moved ||= Math.hypot(dx, dy) > 6; tyaw = Math.max(-max, Math.min(max, drag[2] + dx * .004)); if (e.pointerType === 'mouse') trise = Math.max(-.2, Math.min(.35, drag[3] + dy * .003)); kick(); };
  const drop0 = () => { drag = null; };
  park.addEventListener('pointerdown', (e) => { moved = false; if (!(e.target as Element).closest('button')) drag = [e.clientX, e.clientY, tyaw, trise]; });
  addEventListener('pointermove', move); addEventListener('pointerup', drop0); addEventListener('pointercancel', drop0);
  park.addEventListener('click', (e) => {
    if (moved) return; if (open) return shut();
    const r = park.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (room === 'main' && P.length) drop();
    else if (room === 'denah') { const [near] = labels.map((q) => [Math.hypot(q.x - x, q.y - y), q.r.id] as const).sort((a, b) => a[0] - b[0]); if (near[0] < 110) ui.room(near[1]); }
  });
  function drop() { shut(); const [x, z] = spot(Math.random() * 2 - 1, Math.random() - .3), a = Math.random() * 6.28; ball = { x, z, y: 1.7, vx: Math.cos(a), vz: Math.sin(a), vy: .6, left: 10, wait: .6 }; toy.visible = true; ui.say('Bola dilempar, semua mengejar.'); if (calm) calmIn = 20; run = true; kick(); }

  /** Label nama kecil di bawah foto. Nama yang terlalu panjang dipendekkan. */
  function plate(g: CanvasRenderingContext2D, name: string, x: number, y: number) {
    g.font = '700 .066px "Plus Jakarta Sans", system-ui, sans-serif'; g.letterSpacing = '0px';
    let s = name; while (g.measureText(s).width > .42) s = `${[...s.replace(/…$/, '')].slice(0, -1).join('').trimEnd()}…`;
    const w = g.measureText(s).width + .06; g.fillStyle = '#fffdf8'; g.beginPath(); g.roundRect(x - w / 2, y - .046, w, .092, .025); g.fill();
    shop.write(g, s, x, y + .003, .066, '#262320', 700, 'center');
  }

  /** Logo toko di dinding kasir, dekat Dinding Foto, dan dinding kanan. Bila tidak bisa dibuka, tapak kakinya tetap. */
  async function logo(url: string) {
    const photo = await loadPhoto(url); if (!photo || closed) return;
    shop.signs.forEach((sign, i) => {
      const c = sign.material.map.image as HTMLCanvasElement, g = c.getContext('2d')!, n = c.width, framed = i === 2, box = framed ? n * .74 : n, k = box * (framed ? .88 : 1) / Math.max(photo.naturalWidth, photo.naturalHeight), w = photo.naturalWidth * k, h = photo.naturalHeight * k;
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      if (framed) { g.fillStyle = '#fbf7ee'; g.fillRect((n - box) / 2, (n - box) / 2, box, box); } else { g.clearRect(0, 0, n, n); g.beginPath(); g.arc(n / 2, n / 2, n * .6, 0, 7); g.clip(); }
      g.drawImage(photo, (n - w) / 2, (n - h) / 2, w, h); g.restore(); sign.material.map.needsUpdate = true;
    });
    kick();
  }

  let hung = 0;
  /** Memasang foto di dua belas bingkai Dinding Foto. */
  async function hang(pets: FamilyPet[]) {
    const id = ++hung, c = shop.wall.material.map.image as HTMLCanvasElement, g = c.getContext('2d')!, photos = await Promise.all(pets.map((p) => loadPhoto(p.photo)));
    if (id !== hung) return;
    for (let i = 0; i < 12; i++) { const x = i % 4 * .7, y = (i / 4 | 0) * .66, photo = photos[i], name = pets[i]?.name; g.fillStyle = '#efe6d5'; g.fillRect(x, y, .5, .5); if (photo) cover(g, photo, x, y, .5); else shop.paw(g, x + .25, y + .22, .24, '#b9ab97'); if (name) plate(g, name, x + .25, y + .435); }
    shop.wall.material.map.needsUpdate = true; kick();
  }
  function fail() { if (closed) return; closed = true; watch.disconnect(); resize.disconnect(); removeEventListener('pointermove', move); removeEventListener('pointerup', drop0); removeEventListener('pointercancel', drop0); renderer.dispose(); ui.failed(); }

  park.prepend(renderer.domElement); size(); mood(park.dataset.mood !== 'malam', true); lampK = lampT; goal(); a0.copy(a1); b0.copy(b1); step(0, 0);
  await renderer.compileAsync(scene, cam);
  draw(0); park.dataset.room = 'denah'; renderer.domElement.dataset.ready = ''; kick();
  return { show, hang, logo, go, mood, drop };
}
