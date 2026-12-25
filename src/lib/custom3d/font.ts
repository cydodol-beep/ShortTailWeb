import data from './open-sans-tag.json';
import type { NameBox } from './rules';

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
