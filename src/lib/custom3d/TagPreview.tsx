import React, { useEffect, useRef, useState } from 'react';
import type { Custom3DConfig } from './rules';
import type { TagScene, TwoLine } from './scene';

interface TagPreviewProps {
  modelUrl: string;
  config: Custom3DConfig;
  name: string;
  colors: Record<string, string>;
  fallbackImage?: string | null;
  className?: string;
  /** Lebar cetak dalam milimeter; kosong = lebar model. */
  printWidth?: number | null;
  twoLine?: TwoLine;
  onModelWidth?: (mm: number) => void;
}

/** Model 3D dengan nama dan warna. Bila tidak bisa dimuat, foto produk tampil dan pemesanan tetap bisa dilakukan. */
export function TagPreview({ modelUrl, config, name, colors, fallbackImage, className, printWidth, twoLine, onModelWidth }: TagPreviewProps) {
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<TagScene | null>(null);
  const [failed, setFailed] = useState(false);
  const nameBox = JSON.stringify(config.nameBox);

  useEffect(() => {
    let current: TagScene | null = null;
    let closed = false;
    setFailed(false);
    import('./scene')
      .then((m) => (closed ? null : m.createTagScene(host.current!, modelUrl, config)))
      .then((s) => {
        if (!s) return;
        if (closed) return s.dispose();
        current = s;
        setScene(s);
        onModelWidth?.(s.width);
      })
      .catch((error) => {
        console.warn('Model 3D tidak bisa dimuat:', error);
        if (!closed) setFailed(true);
      });
    return () => {
      closed = true;
      setScene(null);
      current?.dispose();
    };
  }, [modelUrl, nameBox]);

  useEffect(() => scene?.update(name, colors, printWidth, twoLine), [scene, name, JSON.stringify(colors), printWidth, twoLine?.size, twoLine?.shift]);

  return (
    <div className={`relative overflow-hidden ${className || ''}`}>
      <div ref={host} className="absolute inset-0" />
      {!scene && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-xs font-semibold">
          {failed && fallbackImage && <img src={fallbackImage} alt="" className="min-h-0 flex-1 object-contain" />}
          <span role="status">{failed ? 'Model 3D tidak bisa ditampilkan. Pesanan tetap bisa dibuat.' : 'Memuat model 3D…'}</span>
        </div>
      )}
    </div>
  );
}
