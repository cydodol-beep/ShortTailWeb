// Garis ukuran lebar di bawah model, ikut berputar bersama tag.
import { Box3, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import { rulerOpacity, widthLabel } from './rules';

const INK = '#334155';

export function createRuler(model: Object3D, box: Box3) {
  const width = box.max.x - box.min.x;
  const z = (box.min.z + box.max.z) / 2;
  const lineY = box.min.y - width * 0.08;
  const stroke = width * 0.008;
  const ink = new MeshBasicMaterial({ color: INK, transparent: true, side: DoubleSide });
  const group = new Group();
  const bar = (w: number, h: number, x: number, y: number) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), ink);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };

  bar(width, stroke, (box.min.x + box.max.x) / 2, lineY);
  const point = new Vector3();
  for (const [x, inward] of [[box.min.x, 1], [box.max.x, -1]]) {
    const arrow = new BufferGeometry();
    const tip = width * 0.045;
    arrow.setAttribute('position', new BufferAttribute(new Float32Array([x, lineY, z, x + inward * tip, lineY + tip * 0.35, z, x + inward * tip, lineY - tip * 0.35, z]), 3));
    group.add(new Mesh(arrow, ink));

    // Garis bantu dimulai dari titik terlebar tag, bukan dari dasarnya.
    let widest = box.max.y;
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const at = o.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        point.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld);
        if (Math.abs(point.x - x) < width * 0.01) widest = Math.min(widest, point.y);
      }
    });
    const dash = width * 0.028;
    for (let y = widest - dash * 1.5; y > lineY - dash; y -= dash * 1.8) bar(stroke, dash, x, y);
  }

  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d')!;
  // Sprite selalu menghadap pelanggan, jadi tulisannya tetap tegak.
  const label = new Sprite(new SpriteMaterial({ transparent: true }));
  const height = width * 0.13;
  label.position.set((box.min.x + box.max.x) / 2, lineY - height * 0.8, z);
  group.add(label);
  let text = '';
  const write = (mm: number) => {
    if (text === widthLabel(mm)) return text;
    text = widthLabel(mm);
    const font = '600 72px system-ui, sans-serif';
    pen.font = font;
    canvas.width = Math.ceil(pen.measureText(text).width) + 8;
    canvas.height = 88;
    pen.font = font; // mengubah ukuran kanvas menghapus pengaturannya
    pen.fillStyle = INK;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, canvas.width / 2, canvas.height / 2);
    label.material.map?.dispose();
    label.material.map = new CanvasTexture(canvas);
    label.material.map.colorSpace = SRGBColorSpace;
    label.scale.set((height * canvas.width) / canvas.height, height, 1);
    return text;
  };
  write(width);

  return {
    group,
    width,
    /** Mengganti angkanya; mengembalikan tulisan yang tampil. */
    write,
    /** Ruang yang harus muat di layar: model beserta garisnya. */
    bounds: box.clone().expandByPoint(new Vector3(box.min.x, lineY - height * 1.4, z)),
    face(direction: Vector3) {
      const opacity = rulerOpacity((Math.acos(direction.z / direction.length()) * 180) / Math.PI);
      group.visible = opacity > 0;
      ink.opacity = label.material.opacity = opacity;
    },
    dispose() { label.material.map?.dispose(); label.material.dispose(); },
  };
}
