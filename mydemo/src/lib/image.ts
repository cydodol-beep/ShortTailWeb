// Mengecilkan gambar di browser sebelum upload. Edge Function punya batas CPU, dan foto
// beresolusi penuh melewatinya. Hasilnya PNG (lossless, didukung semua browser);
// konversi ke WebP tetap dilakukan server.
export async function shrinkToPng(file: Blob, maxPx: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxPx / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat PNG'))), 'image/png'),
    );
  } finally {
    bitmap.close();
  }
}
