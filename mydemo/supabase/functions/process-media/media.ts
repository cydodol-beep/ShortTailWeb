// Fungsi murni untuk Edge Function process-media: deteksi tipe file dari isinya, dan sanitasi SVG.
// Tidak bergantung pada nama file atau MIME yang dikirim browser.
import { DOMParser } from "npm:linkedom";

export type DetectedType = "png" | "jpeg" | "webp" | "svg" | "mp4" | "unknown";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function detectType(bytes: Uint8Array): DetectedType {
  if (bytes.length >= 8 && PNG_SIG.every((b, i) => bytes[i] === b)) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "webp";
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") return "mp4";

  // SVG: teks yang memuat elemen <svg>, setelah BOM dan deklarasi opsional.
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 4096)).replace(/^\uFEFF/, "").trimStart();
  if (/^(<\?xml|<!--|<svg|<!doctype svg)/i.test(head) && /<svg[\s>]/i.test(head)) return "svg";

  return "unknown";
}

const DANGEROUS_ELEMENTS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "animate",
  "set",
  "animatemotion",
  "animatetransform",
  "handler",
  "listener",
]);

export type SvgResult = { ok: true; svg: string } | { ok: false; reason: string };

// Parser linkedom tidak melapor XML yang rusak, jadi kita cek keseimbangan tag sendiri.
// Komentar, PI, dan CDATA dibuang dulu. Tag yang tidak tertutup atau salah urut ditolak.
export function tagsBalanced(xml: string): boolean {
  const stripped = xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const re = /<(\/?)([A-Za-z_][\w:.-]*)\b[^>]*?(\/?)>/g;
  const stack: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(stripped)) !== null) {
    const closing = m[1] === "/";
    const name = m[2];
    const selfClosing = m[3] === "/";
    if (selfClosing) continue;
    if (closing) {
      if (stack.pop() !== name) return false;
    } else {
      stack.push(name);
    }
  }
  return stack.length === 0;
}

// Semua elemen turunan (rekursif). linkedom tidak mendukung getElementsByTagName("*").
function allElements(node: any, out: any[] = []): any[] {
  for (const child of Array.from(node.childNodes ?? []) as any[]) {
    if (child.nodeType === 1) {
      out.push(child);
      allElements(child, out);
    }
  }
  return out;
}

// Membuang elemen berbahaya, atribut on*, referensi eksternal, dan url() di style.
// Menolak dokumen yang memuat DOCTYPE atau ENTITY (mencegah serangan entity expansion).
export function sanitizeSvg(input: string): SvgResult {
  if (/<!DOCTYPE|<!ENTITY/i.test(input)) {
    return { ok: false, reason: "SVG dengan DOCTYPE atau ENTITY ditolak" };
  }
  if (!tagsBalanced(input)) {
    return { ok: false, reason: "SVG tidak valid (tag tidak seimbang)" };
  }

  const doc: any = new DOMParser().parseFromString(input, "image/svg+xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    return { ok: false, reason: "SVG tidak valid" };
  }
  const root: any = doc.documentElement;
  if (!root || String(root.localName).toLowerCase() !== "svg") {
    return { ok: false, reason: "Elemen utama bukan <svg>" };
  }

  // Hapus elemen berbahaya (dan turunannya).
  for (const el of allElements(root)) {
    if (DANGEROUS_ELEMENTS.has(String(el.localName).toLowerCase())) el.remove();
  }

  // Bersihkan atribut di semua elemen yang tersisa, termasuk <svg> sendiri.
  for (const el of [root, ...allElements(root)]) {
    for (const attr of Array.from(el.attributes as unknown as Array<{ name: string; value: string }>)) {
      const name = attr.name.toLowerCase();
      const value = String(attr.value ?? "").trim();

      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === "href" || name === "xlink:href" || name === "src") {
        if (!value.startsWith("#")) el.removeAttribute(attr.name);
        continue;
      }
      if (name === "style") {
        if (/url\(\s*(?!#)|expression\s*\(|@import|javascript:/i.test(value)) el.removeAttribute(attr.name);
        continue;
      }
      if (/javascript:|vbscript:/i.test(value)) {
        el.removeAttribute(attr.name);
      }
    }
  }

  const serialized = root.outerHTML;
  return { ok: true, svg: `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}` };
}
