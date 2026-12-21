import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { paginate } from '../lib/printPagination';

// Dokumen cetak berukuran milimeter sungguhan. Tinggi baris diukur di browser, lalu dibagi ke halaman,
// jadi nama produk yang panjang tidak terpotong. Halaman yang sama dipakai untuk pratinjau, cetak, dan PDF.

export const PAPER = {
  a4: { width: 210, height: 297, padding: 12 },
  thermal: { width: 100, height: 150, padding: 4 },
} as const;
export type Paper = keyof typeof PAPER;

const PX_PER_MM = 96 / 25.4;
const FOOT_MM = 5; // baris nomor halaman

interface Props {
  paper: Paper;
  header: ReactNode;
  rows: ReactNode[];
  footer?: ReactNode;
  /** null = otomatis */
  perPage?: number | null;
  /** Kecilkan isi supaya muat satu halaman. */
  fit?: boolean;
  onPages?: (count: number) => void;
}

export function PagedDocument({ paper, header, rows, footer, perPage = null, fit = false, onPages }: Props) {
  const { width, height, padding } = PAPER[paper];
  const measure = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ pages: number[]; scale: number }>({ pages: [], scale: 1 });
  const [preview, setPreview] = useState(1);
  const [, setFontsReady] = useState(false);

  useEffect(() => {
    // Lebar huruf berubah setelah font selesai dimuat, jadi ukur ulang.
    void document.fonts.ready.then(() => setFontsReady(true));
    const node = outer.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setPreview(Math.min(1, node.clientWidth / (width * PX_PER_MM))));
    observer.observe(node);
    return () => observer.disconnect();
  }, [width]);

  // Sengaja tanpa daftar dependensi: isi bisa berubah kapan saja, dan state hanya diubah jika hasilnya beda.
  useLayoutEffect(() => {
    const [head, body, foot] = [...(measure.current?.children ?? [])] as HTMLElement[];
    if (!foot) return;
    const h = (e: Element) => Math.ceil(e.getBoundingClientRect().height);
    const capacity = Math.floor((height - 2 * padding - FOOT_MM) * PX_PER_MM) - h(head) - 1;
    const heights = [...body.children].map(h);
    const total = heights.reduce((a, b) => a + b, 0) + h(foot);
    const next = fit
      ? { pages: [heights.length], scale: Math.min(1, (capacity + h(head)) / (total + h(head))) }
      : { pages: paginate(heights, capacity, capacity - h(foot), perPage), scale: 1 };
    if (JSON.stringify(next) !== JSON.stringify(layout)) {
      setLayout(next);
      onPages?.(next.pages.length);
    }
  });

  let start = 0;
  return (
    <div ref={outer} className="doc" data-paper={paper}>
      <style>{`@page{size:${width}mm ${height}mm;margin:0}`}</style>
      <div className="doc-measure" aria-hidden style={{ width: `${width - 2 * padding}mm` }} ref={measure}>
        <div className="doc-block">{header}</div>
        <div>
          {rows.map((r, i) => (
            <div key={i} className="doc-block">
              {r}
            </div>
          ))}
        </div>
        <div className="doc-block">{footer}</div>
      </div>
      {layout.pages.map((count, i) => {
        const part = rows.slice(start, start + count);
        start += count;
        return (
          <div key={i} className="doc-frame" style={{ width: `${width * preview}mm`, height: `${height * preview}mm` }}>
            <div className="doc-scaler" style={{ transform: `scale(${preview})` }}>
              <div className="doc-page" style={{ width: `${width}mm`, height: `${height}mm`, padding: `${padding}mm` }}>
                <div
                  style={
                    layout.scale < 1
                      ? { width: `${100 / layout.scale}%`, transform: `scale(${layout.scale})`, transformOrigin: 'top left' }
                      : undefined
                  }
                >
                  <div className="doc-block">{header}</div>
                  {part.map((r, j) => (
                    <div key={j} className="doc-block">
                      {r}
                    </div>
                  ))}
                  {i === layout.pages.length - 1 && <div className="doc-block">{footer}</div>}
                </div>
                <p className="absolute inset-x-0 text-center text-[8px] text-neutral-500" style={{ bottom: `${padding - 1}mm` }}>
                  Halaman {i + 1} dari {layout.pages.length}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
