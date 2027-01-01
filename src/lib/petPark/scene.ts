import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCamera, wrap } from './camera';
import { roomOf, type FamilyPet, type Room3 } from './familyPets';
import { KIND, petMaker, U } from './pets';
import { DEPAN, GERBANG, TX } from './plan';
import { DOORS, ROOMS, STOPS, tackOpen, type DoorId, type RoomId } from './rooms';
import { createShop } from './shop';

const PET = 'absolute left-0 top-0 p-0 rounded-full overflow-hidden bg-[#EFE6D5] cursor-pointer opacity-0 focus-visible:opacity-100 focus-visible:outline-3 focus-visible:outline-emerald-700';
const BIG = ['ring-1', 'ring-white', 'shadow-lg', 'opacity-100!'];
const NAME = 'absolute left-0 top-0 max-w-[78px] sm:max-w-[110px] truncate rounded-lg px-1.5 text-[11px] leading-4 pointer-events-none';
const LABEL = 'absolute left-0 top-0 z-[5] whitespace-nowrap font-bold cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ';
// Ruangan di denah: penanda neon yang berdetak. Namanya baru muncul saat ditunjuk tetikus, atau ditekan jari.
const ROOM = LABEL + 'group w-11 h-11 hover:z-[8] data-open:z-[8]';
const PIN = '<i aria-hidden="true" class="absolute left-1/2 bottom-[1px] w-8 h-3 -ml-4 rounded-[50%] border-2 border-[#1fd6c8] animate-ping motion-reduce:animate-none"></i><svg viewBox="0 0 24 30" aria-hidden="true" class="pin absolute left-1/2 bottom-[6px] w-[27px] h-[34px] -ml-[13.5px]"><path d="M12 28.5C7 21.5 2.5 16.8 2.5 11.5a9.5 9.5 0 0 1 19 0c0 5.3-4.5 10-9.5 17z" fill="#0b3f46" stroke="#4ff5e6" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="11.5" r="3.6" fill="#4ff5e6"/></svg>';
const TIP = 'absolute left-1/2 -translate-x-1/2 group-data-[edge="-1"]:left-0 group-data-[edge="-1"]:translate-x-0 group-data-[edge="1"]:left-auto group-data-[edge="1"]:right-0 group-data-[edge="1"]:translate-x-0 bottom-full mb-0.5 px-2.5 py-1.5 rounded-[9px] bg-[#0b3f46] text-[13px] leading-none text-white shadow-md pointer-events-none opacity-0 group-data-open:opacity-100 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity duration-150 motion-reduce:transition-none';
const DOOR = LABEL + 'z-[6] min-h-10 px-3.5 rounded-xl bg-emerald-600 text-[13px] text-white ring-4 ring-emerald-600/35';
// Tujuan di dalam ruangan. Yang di luar pandangan menepi, dengan panah ke arahnya.
const GO = LABEL + 'z-[6] min-h-11 px-3.5 rounded-full bg-[#0F4A4C]/90 text-[13px] text-white flex items-center gap-2 data-[side="0"]:pl-2 [&:not([data-side="0"])>i]:hidden data-[side="-1"]:before:content-["‹"] data-[side="1"]:after:content-["›"] before:text-[22px] before:leading-none after:text-[22px] after:leading-none';
const DOT = '<i aria-hidden="true" class="w-[26px] h-[26px] rounded-full border-4 bg-white ';
const PAW = '<svg viewBox="0 0 24 24" fill="#9B9185" class="w-1/2 h-1/2 m-auto" aria-hidden="true"><circle cx="5.5" cy="10" r="2.2"/><circle cx="9.5" cy="5.5" r="2.2"/><circle cx="14.5" cy="5.5" r="2.2"/><circle cx="18.5" cy="10" r="2.2"/><path d="M12 11c-3 0-6 3.5-6 6 0 2 1.5 3 3 3 1.2 0 2-.5 3-.5s1.8.5 3 .5c1.5 0 3-1 3-3 0-2.5-3-6-6-6z"/></svg>';
const BACK = '#eef0f5';
/** Tempat anabul di tiap ruangan: titik tengah dan jari-jari lintasan, paling banyak berapa yang berjalan, dan tempat duduk untuk sisanya [x, y, z]. Isi keempat: berdiri menghadap arah itu, tidak duduk. `gap`: jarak antaranabul sendiri. `climb`: anabul sendiri juga mendapat tempat duduk itu lebih dulu. */
interface Yard { x: number; z: number; y: number; rx: number; rz: number; walk: number; gap: number; spots: [number, number, number, number?][]; from: string; climb?: boolean }
const YARD: Record<Room3, Yard> = {
  dog: { x: 3, z: 12.6, y: .03, rx: .95, rz: 1.4, walk: 2, gap: .8, spots: [[4.2, .03, 9.5], [2.2, .03, 10.95], [1.4, .96, 9.7], [1.3, .96, 11.2]], from: 'anjing' },
  // Kucing kebanyakan duduk di tempat tinggi: yang di lantai tertutup dinding rendah.
  cat: { x: 3.3, z: 4.2, y: 0, rx: .75, rz: 1.05, walk: 1, gap: .55, spots: [[4.55, 1.41, 4.7], [1.25, .8, 2.95], [.65, 1.94, .6], [.6, 1.56, 4.5], [4.7, 1.83, .6]], from: 'kucing', climb: true },
  // Separuh kuda berjalan di lapangan, sisanya berdiri di bilik kandang. Badan kuda panjang: lebih dari tiga di lintasan ini saling mengunci.
  horse: { x: 16.3, z: -7.6, y: 0, rx: 2.3, rz: 1.5, walk: 3, gap: 1.45, spots: [[11.05, .02, -3.65, 0], [11.05, .02, -6.5, -.5], [12.35, .02, -11.75, -Math.PI / 2], [9.05, .02, -11.75, -Math.PI / 2], [5.75, .02, -8.4, 0], [5.75, .02, -4.7, 0]], from: 'lapangan' },
};
const KINDS = Object.keys(YARD) as Room3[];
/** Arah dari satu tempat ke mata pengunjung di titik berhentinya. */
const toEye = (y: Yard, x: number, z: number) => { const [a, b] = STOPS[y.from].pos; return Math.atan2(-(b - z), a - x); };

interface ParkUi { say: (text: string) => void; room: (id: RoomId) => void; touched: () => void; slow: () => void; failed: () => void }
export type PetPark = Awaited<ReturnType<typeof createPark>>;

/** Cahaya ruangan yang sudah dihitung di komputer (contoh-denah/cahaya/hitung.mjs). null: tidak ada atau tidak cocok, denah memakai cahaya biasa. */
async function loadLight(): Promise<Uint8Array | null> {
  try {
    const reply = await fetch(`/taman/denah-cahaya${tackOpen ? '-kuda' : ''}.bin`, { signal: AbortSignal.timeout(20_000) });
    if (!reply.ok) throw new Error(String(reply.status));
    return new Uint8Array(await new Response(reply.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  } catch (error) { console.warn('Cahaya denah belum bisa dimuat:', error); return null; }
}

const loadPhoto = (url: string) => new Promise<HTMLImageElement | null>((done) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.referrerPolicy = 'no-referrer'; i.onload = () => done(i); i.onerror = () => done(null); i.src = url; });
/** Gambar tapak kaki, pengganti foto yang tidak bisa dibuka. */
function paw(g: CanvasRenderingContext2D, x: number, y: number, s: number, c: string) { g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = c; for (const [a, b, rx, ry] of [[0, .28, .42, .34], [-.5, -.1, .15, .22], [-.18, -.42, .15, .22], [.18, -.42, .15, .22], [.5, -.1, .15, .22]]) { g.beginPath(); g.ellipse(a, b, rx, ry, 0, 0, 7); g.fill(); } g.restore(); }
/** Foto dipotong kotak dari tengah. */
const cover = (g: CanvasRenderingContext2D, i: HTMLImageElement, x: number, y: number, s: number) => { const q = Math.min(i.naturalWidth, i.naturalHeight); g.drawImage(i, (i.naturalWidth - q) / 2, (i.naturalHeight - q) / 2, q, q, x, y, s, s); };

/** Denah petshop 3D. `park` harus sudah terpasang di halaman dan punya ukuran. Melempar galat bila perangkat tidak mendukung WebGL. */
export async function createPark(park: HTMLElement, ui: ParkUi) {
  const phone = matchMedia('(pointer:coarse)').matches || innerWidth < 640, FPS = phone ? 30 : 60;
  // Pengunjung yang meminta sedikit gerakan: hewan diam dan kamera langsung berpindah.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const light = loadLight();
  await Promise.all(['600', '700', '800'].map((w) => document.fonts.load(`${w} 20px "Plus Jakarta Sans"`))).catch(() => {});

  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.domElement.className = 'absolute inset-0 block opacity-0 transition-opacity duration-500 data-ready:opacity-100';
  renderer.domElement.addEventListener('webglcontextlost', fail);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(); scene.background = new T.Color(BACK); scene.environmentIntensity = 1.15;
  { const p = new T.PMREMGenerator(renderer), room = new RoomEnvironment(); scene.environment = p.fromScene(room, .04).texture; room.dispose(); p.dispose(); }

  // ---------- cahaya: lampu dan pantulannya dibaca dari titik, matahari dan bayangannya dihitung langsung
  const lit = { uLamp: { value: 1.05 }, uSky: { value: 1 }, uPet: { value: new T.Vector3() } }, sunCol = { value: new T.Color('#fff1e0').multiplyScalar(.25) }, keys = new Map();
  const hook = (m: any, extra?: any) => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, lit); extra?.(s);
      s.vertexShader = '#ifdef BAKED\nattribute vec3 aL; attribute vec3 aS; varying vec3 vLm; varying vec3 vSk;\n#endif\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef BAKED\n vLm = aL * aL * 6.; vSk = aS * aS * 1.5;\n#endif\n');
      s.fragmentShader = 'uniform float uLamp; uniform vec3 uPet; uniform float uSky;\n#ifdef BAKED\nvarying vec3 vLm; varying vec3 vSk;\n#endif\n' + s.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #ifdef BAKED
        irradiance += vLm * uLamp; iblIrradiance *= vSk * uSky; radiance *= min( 1., dot( vSk, vec3( .33 ) ) * 1.15 ) * .8 + .04; radiance += vLm * uLamp * .12;
      #elif defined( USE_ENVMAP )
        irradiance += uPet * ( .65 + .35 * geometryNormal.y ); iblIrradiance *= .8 * uSky;
      #endif`);
    };
    if (extra && !keys.has(extra)) keys.set(extra, keys.size);
    m.customProgramCacheKey = () => (extra ? 'x' + (extra.k ?? keys.get(extra)) : 'polos'); return m;
  };
  const sun = new T.DirectionalLight('#fff6ec', 1.6); sun.target.position.set(10.3, 0, .8); sun.position.set(26.3, 24, -8.2); sun.castShadow = true; sun.shadow.mapSize.setScalar(phone ? 2048 : 4096); sun.shadow.radius = 4; sun.shadow.bias = -.0005; sun.shadow.normalBias = .04; Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 16, bottom: -16, near: 4, far: 60 }); scene.add(sun, sun.target);
  const ground = new T.Mesh(new T.PlaneGeometry(200, 200).rotateX(-Math.PI / 2).translate(0, -.24, 0), new T.ShadowMaterial({ opacity: .15 })); ground.receiveShadow = true; scene.add(ground);

  const shop = createShop(hook, phone); scene.add(shop.root, ...shop.extras);
  {
    const data = await light, total = shop.baked.reduce((n, e) => n + e.geometry.attributes.position.count, 0); let o = 0;
    if (data && data.length !== total * 6) console.warn(`Cahaya denah tidak cocok: ${data.length} dan ${total * 6}`);
    // Tiap jalur warna disimpan berurutan sebagai selisih, supaya berkasnya lebih kecil.
    else if (data) for (const e of shop.baked) {
      const n = e.geometry.attributes.position.count, pair = [new Uint8Array(n * 3), new Uint8Array(n * 3)];
      for (let c = 0; c < 6; c++) { let v = 0; for (let i = 0; i < n; i++) { v = (v + data[c * total + o + i]) & 255; pair[c / 3 | 0][i * 3 + c % 3] = v; } }
      o += n; e.geometry.setAttribute('aL', new T.BufferAttribute(pair[0], 3, true)); e.geometry.setAttribute('aS', new T.BufferAttribute(pair[1], 3, true)); e.material.defines = { ...e.material.defines, BAKED: '' };
    }
  }

  // ---------- Dinding Foto: satu gambar untuk lima belas bingkai
  const wallC = document.createElement('canvas'), wallPx = phone ? 300 : 400; wallC.width = 2.9 * wallPx; wallC.height = 1.62 * wallPx; const wallG = wallC.getContext('2d')!; wallG.scale(wallPx, wallPx);
  const wallT = new T.CanvasTexture(wallC); wallT.colorSpace = T.SRGBColorSpace; wallT.anisotropy = 8;
  { const e = new T.Mesh(new T.PlaneGeometry(2.9, 1.62), new T.MeshBasicMaterial({ map: wallT, transparent: true, toneMapped: false })), box = new T.Box3().setFromPoints(shop.photos.map((p) => new T.Vector3(...p))); box.getCenter(e.position); e.position.x -= .003; e.rotation.y = -Math.PI / 2; e.userData.zona = 'tirai-foto'; scene.add(e); }
  const frames = (pets: FamilyPet[], photos: (HTMLImageElement | null)[]) => {
    wallG.clearRect(0, 0, 2.9, 1.62);
    for (let i = 0; i < 15; i++) { const x = .29 + i % 5 * .58, y = .27 + (i / 5 | 0) * .54, photo = photos[i], name = pets[i]?.name; wallG.fillStyle = '#efe6d5'; wallG.fillRect(x - .19, y - .2, .38, .4); if (photo) { wallG.save(); wallG.beginPath(); wallG.rect(x - .19, y - .2, .38, .4); wallG.clip(); cover(wallG, photo, x - .2, y - .2, .4); wallG.restore(); } else paw(wallG, x, y - .02, .19, '#b9ab97'); if (name) plate(wallG, name, x, y + .145); }
    wallT.needsUpdate = true;
  };
  frames([], []);

  // ---------- dinding tinggi di sisi depan menjadi bening saat dilihat dari luar
  const veils = ([['tirai-foto', () => view.now.pos.x > TX], ['tirai-freezer', () => view.now.pos.z > 15]] as [string, () => boolean][]).map(([zone, beyond]) => { const list: [any, number][] = []; scene.traverse((e: any) => { if (e.userData.zona === zone) list.push([e.material, e.material.opacity]); }); return { beyond, list, a: 1 }; });
  const veil = (dt: number) => { for (const q of veils) { const want = view.now.pos.y > 3.6 && q.beyond() ? .4 : 1; if (q.a === want) continue; q.a = Math.abs(want - q.a) < .01 ? want : q.a + (want - q.a) * Math.min(1, dt * 7); for (const [m, o] of q.list) { m.opacity = o * q.a; if (o === 1) m.depthWrite = q.a > .98; } } };

  // ---------- daun pintu yang terbuka saat dilewati
  const doors: Record<DoorId, { leaves: T.Group[]; open: number }> = { depan: { leaves: [], open: 0 }, kuda: { leaves: [], open: 0 } };
  {
    const steel = hook(new T.MeshStandardMaterial({ color: '#6f747e', roughness: .4 })), glass = new T.MeshStandardMaterial({ color: '#dff3ee', roughness: .04, transparent: true, opacity: .16, depthWrite: false, side: T.DoubleSide }), wood = hook(new T.MeshStandardMaterial({ color: '#a06a3c', roughness: .7 }));
    const bar = (g: T.Group, m: any, w: number, h: number, d: number, x: number, y: number, rz = 0) => { const e = new T.Mesh(new T.BoxGeometry(w, h, d), m); e.position.set(x, y, 0); e.rotation.z = rz; e.castShadow = m !== glass; g.add(e); };
    const leaf = (id: DoorId, x: number, z: number, ry: number) => { const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = g.userData.ry = ry; scene.add(g); doors[id].leaves.push(g); return g; };
    const z0 = DEPAN[0] + 1.05, z1 = DEPAN[1] - 1.05, w = (z1 - z0) / 2, W = (GERBANG[1] - GERBANG[0]) / 2;
    for (const g of [leaf('depan', TX - .15, z0, -Math.PI / 2), leaf('depan', TX - .15, z1, Math.PI / 2)]) { bar(g, steel, w, .08, .06, w / 2, 1.97); bar(g, steel, w, .12, .06, w / 2, .07); bar(g, steel, .07, 1.95, .06, .04, 1); bar(g, steel, .07, 1.95, .06, w - .04, 1); bar(g, glass, w - .1, 1.85, .01, w / 2, 1); bar(g, steel, .03, .5, .14, w - .16, 1.05); }
    for (const g of [leaf('kuda', GERBANG[0], -.5, 0), leaf('kuda', GERBANG[1], -.5, Math.PI)]) { for (const y of [.3, .7, 1.08]) bar(g, wood, W - .1, .12, .05, W / 2, y); for (const x of [.12, W - .1]) bar(g, wood, .1, .95, .06, x, .68); bar(g, wood, W, .09, .04, W / 2, .69, .62); }
  }
  const swing = (dt: number) => { let busy = false; for (const id of Object.keys(doors) as DoorId[]) { const d = doors[id], want = view.wantOpen[id]; if (Math.abs(want - d.open) > .002) { busy = true; d.open += (want - d.open) * Math.min(1, dt * 5); d.leaves.forEach((g, i) => { g.rotation.y = g.userData.ry + (i ? -1 : 1) * d.open * 1.5; }); } } return busy; };

  // ---------- hewan
  const V = new T.Vector3(), Y = new T.Vector3(0, 1, 0);
  const { make, pose, dispose } = petMaker({ hook, phone, sunCol });
  // Lampu sorot anabul sendiri: kerucut cahaya dan lingkaran di rumput. Bukan lampu sungguhan, supaya HP tidak terbebani.
  const beamM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: .3 } }, vertexShader: 'varying vec2 q; varying float e; void main(){ q=uv; vec4 m=modelViewMatrix*vec4(position,1.); e=abs(dot(normalize(normalMatrix*normal),normalize(-m.xyz))); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float k; varying vec2 q; varying float e; void main(){ gl_FragColor=vec4(vec3(1.,.9,.68)*k*pow(e,1.6)*smoothstep(1.,.35,q.y)*smoothstep(0.,.05,q.y),1.); }' });
  const poolM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: beamM.uniforms, vertexShader: 'varying vec2 q; void main(){ q=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float k; varying vec2 q; void main(){ gl_FragColor=vec4(vec3(1.,.86,.6)*k*1.6*smoothstep(.5,.1,length(q)),1.); }' });
  const beamG = new T.CylinderGeometry(.1, .5, 2.4, 24, 1, true).translate(0, 1.26, 0), poolG = new T.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2).translate(0, .06, 0);

  let P: any[] = [], open: any = null, timer: any = 0, ball: any = null, closed = false, here: Room3 | null = null; // here: ruangan hewan tempat pengunjung berdiri
  const track = (y: Yard, a: number): [number, number] => [y.x + Math.cos(a) * y.rx, y.z + Math.sin(a) * y.rz];
  function add(pet: FamilyPet, own: boolean) {
    const p = make(pet, own), kind = KIND[p.kind][0]; p.room = roomOf(pet); p.yard = YARD[p.room];
    p.s = p.room === 'horse' ? 1.25 : p.k.s * .54; p.floor = p.y = p.yard.y; p.half = Math.max(54, p.k.hd[0] - 57 + (p.k.r || 21)) * U * p.s; p.until = 3 + Math.random() * 14; p.rest = false; p.a = 0; p.neck = new T.Vector3();
    // Foto ditempel di kepalanya, jadi tertutup benda di depannya seperti sungguhan.
    const c = document.createElement('canvas'); c.width = c.height = 192; const g = c.getContext('2d')!; g.fillStyle = '#efe6d5'; g.fillRect(0, 0, 192, 192); paw(g, 96, 96, 92, '#9b9185');
    const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4; p.face.material.map = map; p.face.material.color.set('#fff');
    const b = document.createElement('button'); b.type = 'button'; b.className = PET; b.dataset.pet = ''; b.setAttribute('aria-label', [pet.name, kind, own && 'anabul Anda'].filter(Boolean).join(', ')); b.hidden = true; b.onclick = (e) => { e.stopPropagation(); tap(p); };
    loadPhoto(pet.photo).then((i) => { if (!i) { b.innerHTML = PAW; return; } i.alt = ''; i.draggable = false; i.className = 'w-full h-full object-cover'; b.append(i); cover(g, i, 0, 0, 192); map.needsUpdate = true; kick(); });
    const nm = document.createElement('span'); nm.className = `${NAME} ${own ? 'bg-emerald-700 text-white font-semibold' : 'bg-white/95 text-[#262320]'}`; nm.dataset.petName = ''; nm.translate = false; nm.textContent = own ? `♥ ${pet.name}` : pet.name; nm.hidden = true;
    if (own) scene.add(p.beam = new T.Group().add(new T.Mesh(beamG, beamM), new T.Mesh(poolG, poolM)));
    p.root.visible = false; scene.add(p.root); return Object.assign(p, { b, nm });
  }
  function tap(p) { const same = open === p; shut(); if (!same) { open = p; p.b.classList.add(...BIG); ui.say(p.b.getAttribute('aria-label')); timer = setTimeout(shut, 5000); } kick(); }
  function shut() { clearTimeout(timer); open?.b.classList.remove(...BIG); open = null; kick(); }

  /** Tempat duduk anabul sendiri, di tengah lintasan: paling banyak empat sebaris menghadap pengunjung, yang tinggi di belakang, tiap baris di sela-sela baris depannya dilihat dari matanya. */
  function seat(own: any[], y: Yard) {
    const rows = Math.ceil(own.length / 4), list = [...own].sort((a, b) => a.k.hd[1] * a.k.s - b.k.hd[1] * b.k.s), yaw = toEye(y, y.x, y.z), front = [Math.cos(yaw), -Math.sin(yaw)], eye = STOPS[y.from].pos, away = Math.hypot(eye[0] - y.x, eye[1] - y.z); let shift = 0, before = 0;
    for (let r = 0; r < rows; r++) {
      const row = list.splice(0, Math.ceil(list.length / (rows - r))); if (r) shift = (row.length - before) % 2 ? shift : .5 - shift; before = row.length;
      row.sort((a, b) => a.i - b.i).forEach((p, j) => { const ahead = ((rows - 1) / 2 - r) * y.gap, side = (j - (row.length - 1) / 2 + shift - (rows > 1 ? .25 : 0)) * y.gap * (1 - ahead / away); p.seat = [y.x - front[1] * side + front[0] * ahead, y.z + front[0] * side + front[1] * ahead]; p.beam.position.set(p.seat[0], y.y, p.seat[1]); p.beam.scale.setScalar(p.s * 1.6); });
    }
  }
  // Bergantian, supaya dua pergantian tidak saling membuang anabul.
  let line: Promise<void> = Promise.resolve();
  const show = (pets: Record<Room3, FamilyPet[]>, mine: FamilyPet[]) => (line = line.catch(() => {}).then(() => swap(pets, mine)));
  /** Rombongan baru disiapkan dulu selagi yang lama masih berjalan, lalu ditukar sekaligus. Yang tetap tampil tidak dibuat ulang, jadi tidak melompat. */
  async function swap(pets: Record<Room3, FamilyPet[]>, mine: FamilyPet[]) {
    const old = new Map(P.map((p) => [p.pet, p])), next = [...KINDS.flatMap((k) => pets[k]).map((pet) => old.get(pet) ?? add(pet, false)), ...mine.map((pet) => old.get(pet) ?? add(pet, true))];
    await renderer.compileAsync(scene, cam);
    if (closed) return;
    shut();
    for (const p of P) if (!next.includes(p)) { p.b.remove(); p.nm.remove(); scene.remove(p.root); if (p.beam) scene.remove(p.beam); dispose(p); }
    P = next; P.forEach((p, i) => { p.i = i; });
    for (const k of KINDS) {
      const y = YARD[k], room = P.filter((p) => p.room === k), own = room.filter((p) => p.own), up = y.climb ? own.slice(0, y.spots.length) : [], free = y.spots.slice(up.length), others = room.filter((p) => !p.own), roam = k === 'horse' ? Math.min(y.walk, Math.ceil(others.length / 2)) : y.walk, sit = others.slice(roam, roam + free.length);
      const put = (p: any, [a, b, c, look]: (number | undefined)[]) => { p.look = look; const move = p.placed && p.seat?.[0] !== a; p.walks = false; p.seat = [a, c]; p.floor = b; if (move) { [p.x, p.z] = p.seat; p.y = b; } };
      up.forEach((p, j) => { put(p, y.spots[j]); p.beam.position.set(y.spots[j][0], y.spots[j][1], y.spots[j][2]); p.beam.scale.setScalar(p.s * 1.6); }); seat(own.slice(up.length), y); sit.forEach((p, j) => put(p, free[j]));
      const walkers = others.filter((p) => !sit.includes(p)); walkers.forEach((p, j) => { p.seat = null; p.look = undefined; p.floor = y.y; if (p.placed && p.walks) return; p.walks = true; p.a = -j / walkers.length * Math.PI * 2; [p.x, p.z] = track(y, p.a); });
    }
    for (const p of P) { if (!p.placed && p.seat) { [p.x, p.z] = p.seat; p.yaw = p.look ?? toEye(p.yard, p.x, p.z); p.sit = p.look === undefined ? 1 : 0; } if (!p.placed) p.y = p.floor; p.placed = true; p.root.visible = true; park.append(p.b, p.nm); }
    trim(); if (!run) step(0, 0); kick();
  }

  // ---------- gerak
  const ballR = .1, stripes = ['#e23e36', '#faf6ec', '#2678be', '#faf6ec', '#f7bd34', '#faf6ec'], toyC = document.createElement('canvas'); toyC.width = 60; toyC.height = 4; { const g = toyC.getContext('2d')!; stripes.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 10, 0, 10, 4); }); }
  const toyT = new T.CanvasTexture(toyC); toyT.colorSpace = T.SRGBColorSpace; const toy = new T.Mesh(new T.SphereGeometry(ballR, 24, 16), hook(new T.MeshStandardMaterial({ roughness: .38, map: toyT }))); toy.castShadow = true; toy.visible = false; scene.add(toy);
  const turn = (p, to, k) => { p.yaw += Math.atan2(Math.sin(to - p.yaw), Math.cos(to - p.yaw)) * Math.min(1, k); };
  function step(dt: number, t: number) {
    if ((calmIn -= dt) < 0) { calmIn = Infinity; run = false; }
    const b = ball, dogs = P.filter((p) => p.room === 'dog');
    if (b && (b.left -= dt) < 0) { ball = null; toy.visible = false; }
    else if (b) {
      b.vy -= 7.5 * dt; b.y += b.vy * dt; if (b.y < ballR + .06) { b.y = ballR + .06; b.vy = b.vy < -.7 ? -b.vy * .58 : 0; }
      const slow = Math.exp(-dt * .5); b.vx *= slow; b.vz *= slow; b.x += b.vx * dt; b.z += b.vz * dt;
      for (const [c, v, lo, hi] of [['x', 'vx', 2.5, 4.4], ['z', 'vz', 11.1, 14]] as const) if (b[c] < lo || b[c] > hi) { b[c] = Math.min(hi, Math.max(lo, b[c])); b[v] *= -.75; }
      toy.position.set(b.x, b.y, b.z); toy.rotation.x += b.vz * dt / ballR; toy.rotation.z -= b.vx * dt / ballR; toy.scale.setScalar(Math.min(1, b.left * 2.5)); b.wait -= dt;
      const near = dogs.find((p) => p !== open && Math.hypot(p.x - b.x, p.z - b.z) < p.half + .2);
      if (near && b.wait < 0 && b.y < .5 && b.left > 1) { const a = Math.random() * 6.28, v = 1 + Math.random(); b.vx = Math.cos(a) * v; b.vz = Math.sin(a) * v; b.vy = 1.6 + Math.random() * 1.1; b.wait = .9; }
    }
    P.forEach((p, i) => {
      if (here && p.room !== here) return;
      const { k, yard } = p, chase = ball && p.room === 'dog'; let v = (27 + (k.v - 28) * .3) * U * (p.room === 'horse' ? 1.3 : .6), to: [number, number] | null = null, go = false, reach = .04;
      if (open === p) { /* berhenti selagi fotonya dibesarkan */ }
      else if (chase) { const a = dogs.indexOf(p) / dogs.length * 6.283, r = .3 + p.half; to = [Math.min(4.5, Math.max(2.3, ball.x + Math.cos(a) * r)), Math.min(14.1, Math.max(10.8, ball.z + Math.sin(a) * r))]; v *= 2.4 + (i % 3) * .3; reach = .15; }
      else if (p.seat) { to = p.seat; v *= 1.8; reach = .01; }
      else {
        const [x, z] = track(yard, p.a);
        if (Math.hypot(x - p.x, z - p.z) > .2) { to = [x, z]; v *= 1.8; }
        else {
          if ((p.until -= dt) < 0) { p.rest = !p.rest; p.until = p.rest ? 1.5 + Math.random() * 2.5 : 5 + Math.random() * 7; }
          // beriringan: jaga jarak dengan anabul di depannya
          const blocked = P.some((o) => { if (o === p || !o.walks || o.room !== p.room) return false; const d = (((o.a - p.a) % 6.2832) + 6.2832) % 6.2832; return d < (o.half + p.half) * 1.1 / ((yard.rx + yard.rz) / 2) && (d > .001 || o.i < p.i); });
          go = !p.rest && !blocked;
          if (go) { p.a += v * dt / Math.hypot(Math.sin(p.a) * yard.rx, Math.cos(p.a) * yard.rz); [p.x, p.z] = track(yard, p.a); const [nx, nz] = track(yard, p.a + .05); turn(p, Math.atan2(-(nz - p.z), nx - p.x), dt * 6); }
        }
      }
      p.y += ((chase || go ? yard.y : p.floor) - p.y) * Math.min(1, dt * 6);
      if (to) { const dx = to[0] - p.x, dz = to[1] - p.z, d = Math.hypot(dx, dz); go = d > reach; if (go) { const m = Math.min(d, v * dt); p.x += dx / d * m; p.z += dz / d * m; turn(p, Math.atan2(-dz, dx), dt * 7); } }
      const down = p.seat && !go && !chase && open !== p || p.seat && open === p && p.sit > .5; if (down !== p.b.hasAttribute('data-sit')) p.b.toggleAttribute('data-sit', Boolean(down));
      if (down) turn(p, p.look ?? toEye(yard, p.x, p.z), dt * 5); p.sit += ((down && p.look === undefined ? 1 : 0) - p.sit) * Math.min(1, dt * 4); p.amp += ((go ? 1 : 0) - p.amp) * Math.min(1, dt * 8); if (go) p.ph += v * dt / (k.L * U * p.s * .32);
      if (p.beam) p.beam.visible = p.sit > .5;
      pose(p, t, i); p.neck.copy(p.head.position);
    });
  }

  // ---------- kamera dan tombol di atas gambar
  const view = createCamera(park, calm, { room: (id) => { shut(); ui.room(id); }, wake: () => kick(), touched: () => ui.touched() }), { cam } = view; cam.layers.enable(1);
  let byTouch = false, named: HTMLButtonElement | null = null;
  const name = (b: HTMLButtonElement | null) => { named?.removeAttribute('data-open'); named = b; b?.setAttribute('data-open', ''); };
  park.addEventListener('pointerdown', (e) => { byTouch = e.pointerType === 'touch'; if (!named?.contains(e.target as Node)) name(null); });
  interface Label { b: HTMLButtonElement; at: T.Vector3; when: () => boolean; kind: 'room' | 'door' | 'go'; w: number; h: number }
  const labels: Label[] = [], label = (kind: Label['kind'], text: string, at: [number, number, number], when: () => boolean, tap: () => void, dot = '#34d399') => {
    const b = document.createElement('button'); b.type = 'button'; b.className = { room: ROOM, door: DOOR, go: GO }[kind]; b.dataset.label = kind; if (kind === 'go') b.innerHTML = `${DOT}" style="border-color:${dot}"></i>`; if (kind === 'room') { b.innerHTML = PIN; const tip = document.createElement('span'); tip.className = TIP; tip.textContent = text; b.append(tip); } else b.append(text); b.hidden = true;
    if (kind === 'room') { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); } // papan ketik memakai deretan tombol ruangan
    b.onclick = (e) => {
      e.stopPropagation(); ui.touched();
      // Jari tidak bisa menunjuk: tekanan pertama menampilkan nama, tekanan kedua masuk.
      if (kind === 'room' && byTouch && b !== named) { name(b); return; }
      name(null); tap();
    }; park.append(b); labels.push({ b, at: new T.Vector3(...at), when, kind, w: 0, h: 0 });
  };
  for (const id of Object.keys(DOORS) as DoorId[]) { // pintu didahulukan saat label berebut tempat
    const d = DOORS[id]; label('door', d.name, phone && id === 'kuda' ? [18.6, .9, -4] : [d.at[0], .9, d.at[1]], () => !view.stop, () => view.goTo(d.stop, id));
    label('go', 'Keluar', [d.at[0], .1, d.at[1]], () => Boolean(view.stop) && STOPS[view.stop!].exit === id, view.leave, '#fbbf24');
  }
  for (const r of ROOMS) if (r.at) label('room', r.short, [r.at[0], 1.2, r.at[1]], () => !view.stop, () => view.go(r.id));
  for (const id in STOPS) { const t = STOPS[id]; label('go', t.name ?? ROOMS.find((r) => r.id === t.room)!.short, [t.pos[0], .05, t.pos[1]], () => Boolean(view.stop) && STOPS[view.stop!].next.includes(id), () => view.goTo(id)); }
  let under = 130; // tinggi menu di bawah gambar, supaya tombol tujuan tidak tertutup
  const space = (px: number) => { if (px !== under) { under = px; kick(); } };
  function size() { if (!park.clientWidth) return; renderer.setSize(park.clientWidth, park.clientHeight); view.size(); }

  // ---------- suasana: toko selalu terang, yang dinyalakan dan dipadamkan hanya lampu neon
  const led = shop.m.led.color.clone(); let lampK = 1, lampT = 1;
  function setLamp(lamp: boolean) { lampT = lamp ? 1 : 0; if (calm) lampK = lampT; kick(); }
  /** Papan dan pita Coming Soon di kandang dan rak kuda. */
  function soon(on: boolean) { scene.traverse((e) => { if (e.userData.zona === 'segera') e.visible = on; }); renderer.shadowMap.needsUpdate = true; kick(); }

  // ---------- gambar
  let run = !calm, calmIn = Infinity, on = false, last = 0, seen = true, acc = 0, cnt = 0, low = 0, slow = 0, once = false, frame = 0;
  /** Mengembalikan true selama masih ada yang bergerak. */
  function draw(dt: number) {
    lampK += (lampT - lampK) * Math.min(1, dt * 7); const busy = view.tick(dt) || view.moving(), swinging = swing(dt); veil(dt);
    // Di ruangan hewan hanya anabul ruangan itu yang bergerak, supaya bebannya tetap.
    const room = view.stop && STOPS[view.stop].room, now = !busy && (room === 'anjing' ? 'dog' : room === 'kucing' ? 'cat' : room === 'kuda' ? 'horse' : null) || null;
    if (now !== here) here = now;
    for (const p of P) { p.root.visible = !here || p.room === here; if (p.beam) p.beam.visible = p.root.visible && p.sit > .5; }
    lit.uLamp.value = 1.05 * lampK; lit.uPet.value.set(.12, .2, .15).multiplyScalar(lampK); shop.m.led.color.copy(led).multiplyScalar(.45 + lampK * .55); shop.m.floor.emissiveIntensity = .9 * lampK; shop.halo.material.uniforms.k.value = lampK; shop.boards.forEach((b) => b.material.color.setScalar(.78 + lampK * .22));
    // Foto selalu menghadap kamera dan sedikit maju ke arahnya, supaya tidak terbenam di badan.
    for (const p of P) { const r = -p.root.rotation.y; cam.getWorldDirection(V).negate().applyAxisAngle(Y, r).multiplyScalar((15 - 9 * p.sit) * U); p.head.position.copy(p.neck).add(V); p.head.quaternion.setFromAxisAngle(Y, r).multiply(cam.quaternion); }
    // HP: bayangan cukup diperbarui tiap dua gambar.
    if (phone && low < 2) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate ||= frame++ % 2 === 0; }
    renderer.render(scene, cam); overlay(busy); return busy || swinging || Math.abs(lampT - lampK) > .01;
  }
  /** Nama ruangan, pintu, tujuan, serta foto dan nama anabul di atas gambar. */
  function overlay(busy: boolean) {
    const W = view.width, H = view.height, inside = Boolean(view.stop), { pos, yaw } = view.now, half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) * .7, edge = [0, 0], taken: number[][] = [];
    const rest: [Label, number, number][] = [];
    for (const q of labels) {
      let show = !busy && q.when(), side = 0;
      if (show && inside) { const a = wrap(Math.atan2(q.at.x - pos.x, pos.z - q.at.z) - yaw); if (Math.abs(a) > half) side = Math.sign(a) || 1; }
      if (show && !side) { V.copy(q.at).project(cam); show = V.z < 1 && Math.abs(V.x) < 1.15 && (inside || Math.abs(V.y) < 1.1); }
      q.b.hidden = !show; if (!show) continue; q.b.dataset.side = String(side); q.h ||= q.b.offsetHeight;
      if (!side) { rest.push([q, (V.x + 1) * W / 2, (1 - V.y) * H / 2]); continue; }
      const w = q.b.offsetWidth, y = Math.min(H * .6, H - under - 176) + edge[side > 0 ? 1 : 0]++ * 50; taken.push([side < 0 ? 10 + w / 2 : W - 10 - w / 2, y, w, q.h]); q.b.style.transform = `translate(${side < 0 ? 10 : W - 10}px,${y}px) translate(${side < 0 ? 0 : -100}%,-50%)`;
    }
    for (let [q, x, y] of rest) {
      if (q.kind === 'room') { y -= 20; q.b.dataset.edge = x < 70 ? '-1' : x > W - 70 ? '1' : '0'; } // ujung penanda menunjuk tempatnya
      q.w ||= q.b.offsetWidth; const hit = () => taken.some(([a, b, w, h]) => Math.abs(a - x) < (w + q.w) / 2 + 2 && Math.abs(b - y) < (h + q.h) / 2 + 2);
      if (inside) { y = Math.min(H - under - 30, Math.max(H * .4, y)); x = Math.min(W - q.w / 2 - 6, Math.max(q.w / 2 + 6, x)); for (let n = 0; n < 9 && hit(); n++) y -= 16; }
      else if (hit()) { q.b.hidden = true; continue; }
      taken.push([x, y, q.w, q.h]); q.b.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    }
    const f = H / 2 / Math.tan(cam.fov * Math.PI / 360), plates: number[][] = [];
    for (const p of P) {
      let show = inside ? here === p.room : !busy; if (show) { p.head.getWorldPosition(V).applyMatrix4(cam.matrixWorldInverse); show = V.z < -.3; } p.b.hidden = p.nm.hidden = !show; if (!show) continue;
      const dist = -V.z; V.applyMatrix4(cam.projectionMatrix); let x = (V.x + 1) / 2 * W, y = (1 - V.y) / 2 * H;
      const r = Math.max(inside ? 0 : 15, p.R * p.s * f / dist), big = open === p, z = big ? Math.max(1, (W < 480 ? 52 : 60) / r) : 1, R = r * z + 4, front = 60 - Math.round(dist * 4);
      if (big) { x = Math.min(W - R, Math.max(R, x)); y = Math.min(H - R - 18, Math.max(R, y)); }
      p.nm.hidden = !inside && !big; // dari luar namanya ikut fotonya
      let below = y + (big ? R : r + 1);
      if (p.own && inside && !big) { // nama anabul sendiri yang bertabrakan diturunkan
        p.nw ||= p.nm.offsetWidth; p.nh ||= p.nm.offsetHeight; for (let n = 0; n < 14 && plates.some(([a, b, w]) => Math.abs(a - x) < (w + p.nw) / 2 && Math.abs(b - below) < p.nh); n++) below += p.nh / 2; plates.push([x, below, p.nw]);
      }
      p.nm.style.transform = `translate(${x}px,${below}px) translateX(-50%)`; p.nm.style.zIndex = p.b.style.zIndex = String(Math.max(0, Math.min(4, front / 15 | 0)));
      if (big) { p.b.style.zIndex = '200'; p.nm.style.zIndex = '201'; }
      const st = p.b.style; st.width = st.height = 2 * r + 'px'; st.transform = `translate(${x - r}px,${y - r}px) scale(${z.toFixed(3)})`;
    }
  }
  function tick(now: number) {
    if (closed || !seen || !(once || run)) { on = false; return; }
    requestAnimationFrame(tick);
    const gap = now - last; if (gap < 1000 / FPS - 4) return;
    once = false; last = now; const dt = Math.min(gap, 70) / 1000; if (run) step(dt, now / 1000); if (draw(dt)) once = true; cnt++;
    if (now - acc < 1000) return;
    const fps = cnt * 1000 / (now - acc); acc = now; cnt = 0;
    if (fps >= FPS * .72 || !run) slow = 0;
    else if (++slow > 1 && low < 4) { low++; slow = 0; if (low === 1) { renderer.setPixelRatio(1); size(); draw(0); } trim(); if (low === 4) ui.slow(); }
    else if (slow > 4 && fps < 12) fail(); // sudah di mutu terendah dan tetap tersendat: deretan foto lebih nyaman
  }
  function kick() { once = true; if (on || closed) return; on = true; last = acc = performance.now(); last -= 34; cnt = slow = 0; requestAnimationFrame(tick); }
  /** Mutu rendah: bayangan anabul, lalu bulunya, tidak digambar lagi. Bayangan bangunan tetap. */
  function trim() {
    const all = P; if (low >= 2) renderer.shadowMap.autoUpdate = false;
    if (low >= 2) { all.forEach((p) => p.root.traverse((o) => { o.castShadow = false; })); toy.castShadow = false; renderer.shadowMap.needsUpdate = true; }
    if (low >= 3) all.forEach((p) => p.root.traverse((o) => { if (o.isInstancedMesh) o.visible = false; }));
  }
  const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) kick(); }); watch.observe(park);
  // Mengubah ukuran mengosongkan kanvas: langsung digambar lagi supaya tidak berkedip.
  const resize = new ResizeObserver(() => { if (!park.clientWidth || (park.clientWidth === view.width && park.clientHeight === view.height)) return; size(); draw(0); kick(); }); resize.observe(park);

  park.addEventListener('click', () => { if (open) shut(); else if (here === 'dog' && P.some((p) => p.room === 'dog')) drop(); });
  function drop() { shut(); const a = Math.random() * 6.28; ball = { x: 3.4 + Math.random() * .8 - .4, z: 12.2 + Math.random(), y: 1.5, vx: Math.cos(a), vz: Math.sin(a), vy: .6, left: 10, wait: .6 }; toy.visible = true; ui.say('Bola dilempar, semua mengejar.'); if (calm) calmIn = 20; run = true; kick(); }

  /** Label nama kecil di bawah foto. Nama yang terlalu panjang dipendekkan. */
  function plate(g: CanvasRenderingContext2D, name: string, x: number, y: number) {
    g.font = '700 .056px "Plus Jakarta Sans", system-ui, sans-serif'; g.letterSpacing = '0px';
    let s = name; while (g.measureText(s).width > .33) s = `${[...s.replace(/…$/, '')].slice(0, -1).join('').trimEnd()}…`;
    const w = g.measureText(s).width + .06; g.fillStyle = '#fffdf8'; g.beginPath(); g.roundRect(x - w / 2, y - .039, w, .078, .02); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#262320'; g.fillText(s, x, y + .003);
  }

  /** Logo toko di atas pintu depan. Bila gambarnya tidak bisa dibuka, tempatnya tetap kosong. */
  async function logo(url: string) {
    const photo = await loadPhoto(url); if (!photo || closed) return;
    const map = shop.signs[0].material.map, c = map.image as HTMLCanvasElement, g = c.getContext('2d')!, n = c.width, k = n / Math.max(photo.naturalWidth, photo.naturalHeight), w = photo.naturalWidth * k, h = photo.naturalHeight * k;
    g.clearRect(0, 0, n, n); g.save(); g.beginPath(); g.arc(n / 2, n / 2, n / 2, 0, 7); g.clip(); g.fillStyle = '#fbf7ee'; g.fillRect(0, 0, n, n); g.drawImage(photo, (n - w) / 2, (n - h) / 2, w, h); g.restore(); map.needsUpdate = true; shop.signs.forEach((e) => { e.visible = true; }); kick();
  }

  let hung = 0;
  /** Memasang foto di lima belas bingkai Dinding Foto. */
  async function hang(pets: FamilyPet[]) { const id = ++hung, photos = await Promise.all(pets.map((p) => loadPhoto(p.photo))); if (id === hung && !closed) { frames(pets, photos); kick(); } }
  function fail() { if (closed) return; closed = true; watch.disconnect(); resize.disconnect(); view.dispose(); renderer.dispose(); ui.failed(); }

  park.prepend(renderer.domElement); size(); step(0, 0); draw(0);
  await renderer.compileAsync(scene, cam);
  park.dataset.room = 'denah'; draw(0); renderer.domElement.dataset.ready = ''; kick();
  const api = { show, hang, logo, setLamp, drop, soon, space, go: view.go, zoom: view.zoom, turn: view.turn };
  if ((import.meta as any).env.DEV) (window as any).__denah = { ...api, view, renderer, get pets() { return P; } }; // untuk uji gerakan
  return api;
}
