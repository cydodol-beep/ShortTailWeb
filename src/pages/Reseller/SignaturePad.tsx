import React, { useRef, useState } from 'react';
import { strokesToPath } from '../../lib/agreement';
import { MUTED, PLAIN } from './ui';

const WIDTH = 600;
const HEIGHT = 240;

export const Signature: React.FC<{ path: string; className?: string }> = ({ path, className = '' }) => (
  <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className={className} role="img" aria-label="Tanda tangan">
    <path d={path} fill="none" stroke="#1a2b5f" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Kosongkan dengan mengganti `key`. */
export const SignaturePad: React.FC<{ onChange: (path: string) => void }> = ({ onChange }) => {
  const [strokes, setStrokes] = useState<[number, number][][]>([]);
  const current = useRef<[number, number][][]>([]);
  const drawing = useRef(false);

  const point = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    const fit = (value: number, max: number) => Math.min(Math.max(value, 0), max);
    return [fit(((e.clientX - box.left) / box.width) * WIDTH, WIDTH), fit(((e.clientY - box.top) / box.height) * HEIGHT, HEIGHT)];
  };
  const update = (next: [number, number][][]) => { current.current = next; setStrokes(next); };
  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawing.current) return; // jari kedua diabaikan
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    update([...current.current, [point(e)]]);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawing.current) return;
    update([...current.current.slice(0, -1), [...current.current[current.current.length - 1], point(e)]]);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(strokesToPath(current.current));
  };

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Kotak tanda tangan" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="block w-full max-w-xl rounded-xl border-2 border-dashed border-[#B9AE9F] bg-white touch-none cursor-crosshair">
        <line x1={40} x2={WIDTH - 40} y1={HEIGHT - 45} y2={HEIGHT - 45} stroke="#E5DDD2" strokeWidth={2} />
        {strokes.map((s, n) => <polyline key={n} points={s.map((p) => p.join(',')).join(' ')} fill="none" stroke="#1a2b5f" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />)}
      </svg>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => { update([]); onChange(''); }} disabled={!strokes.length} className={PLAIN}>Ulangi</button>
        <p className={MUTED}>Gunakan jari atau mouse di dalam kotak.</p>
      </div>
    </div>
  );
};
