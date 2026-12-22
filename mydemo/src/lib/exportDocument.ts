import { getFontEmbedCSS, toCanvas } from 'html-to-image';

// Elemen halaman -> gambar atau PDF. Modul ini dimuat hanya saat tombol unduh ditekan.

async function render(node: HTMLElement, pixelRatio: number, fontEmbedCSS: string): Promise<HTMLCanvasElement> {
  const options = { pixelRatio, fontEmbedCSS, backgroundColor: '#ffffff' };
  // Safari sering melewatkan gambar (logo, QRIS) pada render pertama; render kedua baru lengkap.
  if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await toCanvas(node, options);
  return toCanvas(node, options);
}

function save(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

export async function downloadImage(node: HTMLElement, filename: string, type: 'png' | 'jpeg'): Promise<void> {
  const canvas = await render(node, 3, await getFontEmbedCSS(node));
  save(canvas.toDataURL(`image/${type}`, 0.92), `${filename}.${type === 'jpeg' ? 'jpg' : 'png'}`);
}

export async function downloadPdf(container: HTMLElement, filename: string, size: { width: number; height: number }): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const pages = [...container.querySelectorAll<HTMLElement>('.doc-page')];
  const pdf = new jsPDF({ unit: 'mm', format: [size.width, size.height], compress: true });
  const fonts = await getFontEmbedCSS(container);
  // Kertas termal kecil butuh resolusi lebih tinggi supaya teks tetap tajam (sekitar 380 dpi).
  const ratio = size.width <= 110 ? 4 : 2.5;
  for (const [i, page] of pages.entries()) {
    if (i > 0) pdf.addPage([size.width, size.height]);
    const canvas = await render(page, ratio, fonts);
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, size.width, size.height);
  }
  pdf.save(`${filename}.pdf`);
}
