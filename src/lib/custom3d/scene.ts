// Penampil 3D. Muat lewat import(), supaya Three.js tidak ikut berkas utama.
import {
  Box3, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Sphere, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Font, type FontData } from 'three/addons/loaders/FontLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fontData, nameHeight } from './font';
import { createRuler } from './ruler';
import { splitLines, type Custom3DConfig } from './rules';

/** Pengaturan admin untuk nama dua baris: ukuran huruf (persen) dan geseran ke atas (mm). */
export interface TwoLine { size?: number | null; shift?: number | null }

export interface TagScene {
  /** Lebar model dalam milimeter. */
  width: number;
  update(name: string, colors: Record<string, string>, printWidth?: number | null, twoLine?: TwoLine): void;
  dispose(): void;
}

const font = new Font(fontData as unknown as FontData);

/** Gagal (reject) bila model tidak termuat atau WebGL mati; pemanggil menampilkan foto produk. */
export async function createTagScene(host: HTMLElement, modelUrl: string, config: Custom3DConfig): Promise<TagScene> {
  const model = (await new GLTFLoader().loadAsync(modelUrl)).scene;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });

  const materials = new Map<string, MeshStandardMaterial>();
  model.traverse((o) => {
    if (o instanceof Mesh) materials.set(o.material.name, o.material);
  });
  const nameMaterial = new MeshStandardMaterial({ metalness: 0, roughness: 1 });
  const nameMesh = new Mesh(undefined, nameMaterial);
  const ruler = createRuler(model, new Box3().setFromObject(model));
  const tag = new Group().add(model, nameMesh, ruler.group);
  const ball = ruler.bounds.getBoundingSphere(new Sphere());

  const camera = new PerspectiveCamera(30, 1, ball.radius / 10, ball.radius * 20);
  const light = new DirectionalLight(0xffffff, 1.4);
  light.position.set(-ball.radius, ball.radius * 2, ball.radius);
  camera.add(light);
  const scene = new Scene().add(tag, camera, new HemisphereLight(0xffffff, 0xcccccc, 1.9));

  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.setAttribute('role', 'img');
  host.appendChild(canvas);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.target.copy(ball.center);
  const view = new Vector3(0, -0.35, 1); // arah kamera dari tengah tag
  canvas.style.touchAction = 'pan-y'; // geser tegak tetap menggulir halaman

  const render = () => {
    ruler.face(view.subVectors(camera.position, controls.target));
    renderer.render(scene, camera);
  };
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    // Jarak yang memuat seluruh model di sisi wadah yang paling sempit.
    const half = Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect);
    const distance = (ball.radius * 1.05) / Math.sin(Math.atan(half));
    camera.position.copy(controls.target).add(view.setLength(distance));
    camera.updateProjectionMatrix();
    controls.update();
    render();
  };
  controls.addEventListener('change', render);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  let shown = '';
  let disposed = false;
  return {
    width: ruler.width,
    update(name, colors, printWidth, twoLine) {
      // React masih bisa memanggil sekali lagi saat model diganti; menggambar tanpa WebGL menjatuhkan seluruh layar.
      if (disposed) return;
      for (const [part, color] of Object.entries(colors)) {
        (part === config.nameBox?.part ? nameMaterial : materials.get(`part:${part}`))?.color.set(color);
      }
      const box = config.nameBox;
      const drawn = `${name}|${twoLine?.size}|${twoLine?.shift}`;
      if (box && drawn !== shown) {
        shown = drawn;
        nameMesh.geometry.dispose();
        const lines = splitLines(name);
        const height = nameHeight(name, box, twoLine?.size ?? 100);
        const size = (height * fontData.resolution) / fontData.capHeight;
        const rows = lines.map((line, i) => new ExtrudeGeometry(font.generateShapes(line, size), { depth: box.depth, bevelEnabled: false, curveSegments: 6 })
          .scale(box.stretch, 1, 1).center().translate(0, ((lines.length - 1) / 2 - i) * height * 1.3, 0));
        nameMesh.geometry = rows.length > 1 ? mergeGeometries(rows) : rows[0];
        nameMesh.position.set(...box.center);
        if (lines.length > 1) nameMesh.position.y += Number(twoLine?.shift ?? 0);
      }
      nameMesh.visible = !!name;
      canvas.setAttribute('aria-label', `Model 3D${name ? ` dengan nama ${name}` : ''}, lebar ${ruler.write(printWidth ?? ruler.width)}`);
      render();
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      controls.dispose();
      scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); o.material.dispose(); } });
      ruler.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
