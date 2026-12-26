import data from './open-sans-tag.json';
import { splitLines, type NameBox } from './rules';

export const fontData = data;
const glyphs = data.glyphs as Record<string, { ha: number; x_min: number; x_max: number; o: string }>;

/** Lebar tinta nama untuk huruf kapital setinggi 1. */
export function nameWidth(name: string): number {
  if (!name) return 0;
  const g = [...name].map((c) => glyphs[c]);
  const last = g[g.length - 1];
  return (g.reduce((sum, x) => sum + x.ha, 0) - last.ha + last.x_max - g[0].x_min) / data.capHeight;
}

/** Tinggi huruf dalam mm; mengecil bila nama melebihi tempatnya. */
export function letterHeight(name: string, box: NameBox): number {
  return Math.min(box.height, box.maxWidth / ((nameWidth(name) || Number.MIN_VALUE) * box.stretch));
}

/** Tinggi huruf nama satu atau dua baris. sizePct = ukuran dua baris dibanding satu baris. */
export function nameHeight(name: string, box: NameBox, sizePct = 100): number {
  const lines = splitLines(name);
  const height = lines.length > 1 ? (box.height * sizePct) / 100 : box.height;
  return Math.min(...lines.map((line) => letterHeight(line, { ...box, height })));
}
