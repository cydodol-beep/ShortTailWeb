import * as T from 'three';
import { DOORS, ROOMS, route, STOPS, TURNS, type DoorId, type RoomId } from './rooms';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Sudut dibawa ke antara -180 dan 180 derajat. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const facing = (yaw: number, pitch: number) => new T.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const EYE = 1.55, FOV = 20, NEAREST = 15, HOME_YAW = -.845, MID = [10.3, .8];
const CORNERS = [[0, 0], [0, 15], [20.7, 15], [20.7, -13.5], [4.6, -13.2]];
const eye = ([x, z]: readonly [number, number, ...unknown[]]) => new T.Vector3(x, EYE, z);
const aim = (id: string, tall: boolean) => { const t = STOPS[id], [x, z] = t.pos, [a, b, c] = tall && t.tall || t.look; return { yaw: Math.atan2(a - x, z - c), pitch: Math.atan2(b - EYE, Math.hypot(a - x, c - z)) }; };

interface Pose { pos: T.Vector3; yaw: number; pitch: number }
interface Leg extends Pose { t: number; open?: DoorId }
interface Hooks { room: (id: RoomId) => void; wake: () => void; touched: () => void }

/** Kamera denah: dari luar bisa diputar, digeser, dan dizoom; di dalam berjalan dari titik ke titik. */
export function createCamera(park: HTMLElement, calm: boolean, { room, wake, touched }: Hooks) {
  const cam = new T.PerspectiveCamera(FOV, 1, .1, 400), touch = matchMedia('(pointer:coarse)').matches;
  let W = 1, H = 1, mode: 'out' | 'in' = 'out', stop: string | null = null, queue: Leg[] = [], leg: (Leg & { from: Pose; k: number }) | null = null, whole = true, first = true, farthest = 200;
  const L = { x: MID[0], z: MID[1], d: 60, yaw: HOME_YAW, pitch: -.55 }, now: Pose = { pos: new T.Vector3(), yaw: L.yaw, pitch: L.pitch };
  const home = () => { whole = true; Object.assign(L, { yaw: HOME_YAW, pitch: W < H ? -.72 : -.55 }); };
  const moving = () => Boolean(leg || queue.length), wantOpen: Record<DoorId, number> = { depan: 0, kuda: 0 };

  /** Jarak supaya seluruh denah terlihat, di sela kartu dan menu. */
  function fit(yaw = L.yaw, pitch = L.pitch) {
    const tan = Math.tan(FOV * Math.PI / 360), f = facing(yaw, pitch), r = new T.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), u = r.clone().cross(f), v = new T.Vector3(); let d = 0;
    for (const [x, z] of CORNERS) for (const y of [0, 3.1]) { v.set(x - MID[0], y, z - MID[1]); const deep = v.dot(f); d = Math.max(d, Math.abs(v.dot(r)) / (tan * cam.aspect * .97) - deep, Math.abs(v.dot(u)) / (tan * (1 - Math.min(170, H * .24) / H)) - deep); }
    return d;
  }
  function outside(): Pose {
    if (whole) { L.d = fit(); [L.x, L.z] = MID; }
    L.d = clamp(L.d, NEAREST, farthest); const s = clamp((farthest - L.d) / farthest * 2.2, 0, 1);
    L.x = clamp(L.x, MID[0] - 11 * s, MID[0] + 11 * s); L.z = clamp(L.z, MID[1] - 14.5 * s, MID[1] + 14.5 * s);
    return { pos: new T.Vector3(L.x, 0, L.z).addScaledVector(facing(L.yaw, L.pitch), -L.d), yaw: L.yaw, pitch: L.pitch };
  }
  const settle = () => { if (mode === 'out' && !moving()) Object.assign(now, outside()); wake(); };
  function place(p: Pose) {
    // Sudut pandang melebar saat kamera turun setinggi mata. Batas dekat ikut menjauh supaya lantai yang bertumpuk tidak belang di HP.
    const low = clamp(1 - (p.pos.y - EYE) / 8, 0, 1);
    cam.fov = mode === 'out' && !leg ? FOV : FOV + (cam.aspect < 1 ? 56 : 42) * low; cam.near = Math.max(.1, (p.pos.y - 3.6) * .9); cam.updateProjectionMatrix();
    cam.position.copy(p.pos); cam.lookAt(facing(p.yaw, p.pitch).add(p.pos)); cam.updateMatrixWorld();
  }
  /** Perjalanan jauh dipercepat supaya pengunjung tidak menunggu lebih dari lima detik. */
  function walk(...legs: Leg[]) { const k = Math.min(1, 5 / legs.reduce((n, q) => n + q.t, 0)); queue = legs.map((q) => ({ ...q, t: q.t * k })); leg = null; delete park.dataset.room; room(stop ? STOPS[stop].room : 'denah'); wake(); }

  /** Ke satu titik. Dari luar lewat `door` atau langsung turun; di dalam menyusuri jalur. */
  function goTo(id: string, door?: DoorId) {
    // Tujuan diganti di tengah jalan: jalan yang sedang dilalui diselesaikan dulu dengan cepat, supaya tidak menembus dinding.
    const rest = [...(leg ? [leg] : []), ...queue].map(({ pos, yaw, pitch, t, open }) => ({ pos, yaw, pitch, open, t: Math.min(t, .45) }));
    const there = { pos: eye(STOPS[id].pos), ...aim(id, W < H) }, was = stop, outdoors = mode === 'out'; mode = 'in'; stop = id;
    if (outdoors && door) return walk(...rest, { pos: eye(DOORS[door].outside), yaw: DOORS[door].yaw, pitch: -.02, t: 1.6, open: door }, { ...there, t: 1.9 });
    if (outdoors || !was) return walk(...rest, { ...there, t: 1.7 });
    const points = route(was, id).flatMap((b, i, all) => { const a = i ? all[i - 1] : was; return [...(TURNS[`${a}>${b}`] ?? [...(TURNS[`${b}>${a}`] ?? [])].reverse()), STOPS[b].pos]; });
    let [x, z] = STOPS[was].pos;
    walk(...rest, ...points.map((q): Leg => { const yaw = Math.atan2(q[0] - x, z - q[1]), far = Math.hypot(q[0] - x, q[1] - z); [x, z] = q; return { pos: eye(q), yaw, pitch: -.03, t: .35 + far * .2, open: q[2] }; }), { ...there, t: points.length ? .7 : .5 });
  }
  function leave() {
    const door = mode === 'in' && !moving() && stop && STOPS[stop].exit; mode = 'out'; stop = null; home();
    walk(...(door ? [{ pos: eye(DOORS[door].outside), yaw: now.yaw, pitch: 0, t: 1.3, open: door }] : []), { ...outside(), t: door ? 1.5 : .9 });
  }
  /** Gulir atau cubit di dalam: pindah ke titik yang searah atau berlawanan dengan pandangan. */
  function stepTo(ahead: boolean) {
    if (moving() || !stop) return; const s = STOPS[stop], f = facing(now.yaw + (ahead ? 0 : Math.PI), 0), score = ([x, z]: [number, number]) => new T.Vector3(x - s.pos[0], 0, z - s.pos[1]).normalize().dot(f); let best = '', top = .35;
    for (const id of s.next) if (score(STOPS[id].pos) > top) { top = score(STOPS[id].pos); best = id; }
    if (s.exit && score(DOORS[s.exit].outside) > top) leave(); else if (best) goTo(best);
  }
  const nd = new T.Vector2(), ray = new T.Raycaster(), floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
  function floorAt(x: number, y: number) { place(outside()); nd.set(x / W * 2 - 1, 1 - y / H * 2); ray.setFromCamera(nd, cam); return ray.ray.intersectPlane(floor, new T.Vector3()); }
  /** Zoom dari luar. Titik lantai di bawah kursor atau jari tetap di tempatnya. */
  function zoomAt(f: number, x = W / 2, y = H / 2, x0 = x, y0 = y) {
    const a = floorAt(x0, y0), want = L.d * f;
    if (f < 1 && want < NEAREST * .9) { const near = (Object.keys(DOORS) as DoorId[]).find((d) => Math.hypot(L.x - DOORS[d].at[0], L.z - DOORS[d].at[1]) < 3.6); if (near) return goTo(DOORS[near].stop, near); }
    whole = f > 1 && want >= fit() * .995; L.d = clamp(want, NEAREST, farthest); const b = floorAt(x, y); if (a && b && a.distanceTo(b) < 30) { L.x += a.x - b.x; L.z += a.z - b.z; } settle();
  }
  function zoom(f: number) { if (moving()) return; if (mode === 'out') zoomAt(f); else stepTo(f < 1); }
  function turn() {
    if (moving()) return;
    if (mode === 'in') return walk({ pos: now.pos.clone(), yaw: now.yaw + Math.PI / 2, pitch: now.pitch, t: .5 });
    L.yaw += Math.PI / 4; walk({ ...outside(), t: .5 });
  }

  // ---------- gerakan: satu jari memutar, dua jari menggeser dan zoom; tetikus: tarik, klik kanan, dan roda
  const fingers = new Map<number, { x: number; y: number; x0: number; y0: number; right: boolean }>(), stopAll = new AbortController(), on = { signal: stopAll.signal };
  let dragged = false, pair: { x: number; y: number; r: number } | null = null, pinch = 1, scrolled = 0, paused = 0, left = 0, top = 0;
  const middle = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  park.addEventListener('pointerdown', (e) => {
    if (!fingers.size) dragged = false; const box = park.getBoundingClientRect(); left = box.left; top = box.top; const x = e.clientX - left, y = e.clientY - top;
    fingers.set(e.pointerId, { x, y, x0: x, y0: y, right: e.button === 2 || e.shiftKey }); pair = fingers.size === 2 ? middle() : null; pinch = 1;
  }, on);
  addEventListener('pointermove', (e) => {
    const j = fingers.get(e.pointerId); if (!j) return; const x = e.clientX - left, y = e.clientY - top, dx = x - j.x, dy = y - j.y;
    if (Math.hypot(x - j.x0, y - j.y0) > 7) { if (!dragged) touched(); dragged = true; } j.x = x; j.y = y;
    if (moving()) { pair = null; return; } if (!dragged) return;
    if (fingers.size === 2) {
      const n = middle();
      if (pair) { if (mode === 'out') zoomAt(pair.r / n.r, n.x, n.y, pair.x, pair.y); else { pinch *= n.r / pair.r; if (pinch > 1.25 || pinch < .8) { stepTo(pinch > 1); pinch = 1; } } } pair = n;
    } else if (mode === 'in') { now.yaw -= dx * (touch ? .006 : .004); now.pitch = clamp(now.pitch + dy * .004, -.7, .6); wake(); }
    else if (j.right) zoomAt(1, x, y, x - dx, y - dy);
    else { L.yaw += dx * .007; L.pitch = clamp(L.pitch - dy * .004, -1.35, -.3); settle(); }
  }, on);
  const release = (e: PointerEvent) => { fingers.delete(e.pointerId); pair = null; };
  addEventListener('pointerup', release, on); addEventListener('pointercancel', release, on); addEventListener('blur', () => fingers.clear(), on);
  // Sesudah gerakan dua jari, browser kadang tidak mengirim klik untuk ketukan pertama, juga di menu dan kartu di atas denah. Jadi ketukan jari pada tombol dikenali sendiri, dan klik susulannya diabaikan.
  const over = (e: Event) => Boolean(park.parentElement?.contains(e.target as Node)), capture = { capture: true, ...on };
  let down: { b: HTMLElement | null; x: number; y: number } | null = null, tapped = -1e9;
  addEventListener('pointerdown', (e) => { tapped = -1e9; down = e.pointerType === 'touch' && e.isPrimary && over(e) ? { b: (e.target as Element).closest('button'), x: e.clientX, y: e.clientY } : null; }, capture);
  addEventListener('pointerup', (e) => { const t = down; down = null; if (t?.b && e.isPrimary && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 12) { dragged = false; t.b.click(); tapped = e.timeStamp; } }, capture);
  addEventListener('click', (e) => { if (e.isTrusted && e.detail && e.timeStamp - tapped < 500) { tapped = -1e9; e.stopPropagation(); e.preventDefault(); } }, capture);
  park.addEventListener('click', (e) => { if (dragged && e.detail) { e.stopPropagation(); e.preventDefault(); } dragged = false; }, capture);
  park.addEventListener('contextmenu', (e) => e.preventDefault(), on);
  park.addEventListener('wheel', (e) => {
    e.preventDefault(); touched(); if (moving()) return; const d = clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120), box = park.getBoundingClientRect();
    if (mode === 'out') return zoomAt(Math.exp(d * .0016), e.clientX - box.left, e.clientY - box.top);
    if (performance.now() - paused > 250) scrolled = 0; paused = performance.now(); scrolled += d; if (Math.abs(scrolled) >= 100) { stepTo(scrolled < 0); scrolled = 0; }
  }, { passive: false, ...on });

  return {
    cam, now, wantOpen, moving, leave, goTo, zoom, turn,
    get stop() { return stop; }, get width() { return W; }, get height() { return H; },
    /** Keadaan untuk uji gerakan. */
    get state() { return { mode, stop, busy: moving(), whole, d: L.d, max: fit(), x: L.x, z: L.z, yaw: L.yaw, look: now.yaw }; },
    go(id: RoomId) { touched(); if (id === 'denah') leave(); else goTo(ROOMS.find((r) => r.id === id)!.stop ?? id); },
    size() {
      W = park.clientWidth; H = park.clientHeight; cam.aspect = W / H; if (first) home();
      farthest = Math.max(...[.2, .42, .6, .9].map((y) => fit(y))); // sama untuk semua arah supaya memutar tidak mengubah zoom
      if (first) { first = false; if (W < 640) { whole = false; L.d = fit() * .6; L.x = 7; L.z = 5.5; const b = floorAt(W / 2, H * .44); if (b) { L.x = b.x; L.z = b.z; } } } // turun sedikit: kartu di atas lebih tinggi daripada menu di bawah
      settle();
    },
    /** Memajukan perjalanan. Mengembalikan false bila kamera diam. */
    tick(dt: number) {
      const busy = moving();
      if (!leg && queue.length) { const q = queue.shift()!; leg = { ...q, from: { pos: now.pos.clone(), yaw: now.yaw, pitch: now.pitch }, k: 0 }; if (q.open) for (const d of Object.keys(DOORS) as DoorId[]) wantOpen[d] = d === q.open ? 1 : 0; }
      if (leg) {
        leg.k = calm ? 1 : Math.min(1, leg.k + dt / leg.t); const e = leg.k ** 2 * (3 - 2 * leg.k), a = leg.from;
        now.pos.lerpVectors(a.pos, leg.pos, e); now.yaw = a.yaw + wrap(leg.yaw - a.yaw) * e; now.pitch = a.pitch + (leg.pitch - a.pitch) * e;
        if (leg.k === 1) { leg = null; if (!queue.length) { wantOpen.depan = wantOpen.kuda = 0; if (mode === 'out') { L.yaw = now.yaw; Object.assign(now, outside()); } park.dataset.room = stop ? STOPS[stop].room : 'denah'; } }
      }
      place(now); return busy;
    },
    dispose() { stopAll.abort(); },
  };
}
