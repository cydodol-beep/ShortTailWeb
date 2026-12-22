// Pemeriksa gaya Aurora Krem Emas (docs/superpowers/specs/2026-12-22-aurora-krem-emas-design.md).
// Pakai: node scripts/ui-check.mjs [berkas atau folder...]   (tanpa argumen: semua src/**/*.tsx)
// Keluar 1 dan mencetak "berkas:baris: aturan" jika ada pelanggaran.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
// Dokumen cetak tetap putih-hitam: hanya aturan loader yang berlaku.
const PRINT = ['documents.tsx', 'PagedDocument.tsx', 'ReceiptPage.tsx', 'ConsignmentPage.tsx', 'AdminPrint.tsx'];

const SPACING = /(?<![\w-])(?:[a-z0-9-]+:)*-?(gap-x|gap-y|space-x|space-y|gap|px|py|pt|pb|pl|pr|ps|pe|p|mx|my|mt|mb|ml|mr|ms|me|m)-(\[[^\]]*\]|[\w./]+)/g;
const ALLOWED = new Set(['0', '2', '4', '6', 'auto', 'px']);
const SMALL_TARGET = /(?<![\w-])(?:[a-z0-9-]+:)*(min-h-10|min-h-11|h-10|h-11)(?![\w-])/;
// Gaya dan palet lama (Sketchbook, Emerald, Warm Paper).
const OLD = /(?<![\w-])(?:[a-z0-9-]+:)*(sketch-[\w-]+|border-ink[\w/-]*|font-display|comic-yellow|pet-[\w-]+|terracotta|rounded-\[28px\]|(?:bg|text|border|border-[trblxyse]|from|via|to|ring|fill|stroke|outline|accent|decoration|divide|shadow)-(?:sage|emerald|teal|mint|cobalt|coral|pink-soft|sand|slate)[\w/-]*)/;

function files(target) {
  const full = join(ROOT, target);
  if (statSync(full).isDirectory()) return readdirSync(full).flatMap((name) => files(join(target, name)));
  return full.endsWith('.tsx') ? [full] : [];
}

const targets = process.argv.slice(2);
const list = (targets.length ? targets : ['src']).flatMap(files);
const problems = [];
for (const file of list) {
  const name = relative(ROOT, file).replace(/\\/g, '/');
  const print = PRINT.some((p) => name.endsWith(p));
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      const at = `${name}:${i + 1}`;
      if (/Memuat/.test(line) && !/label=/.test(line) && !/^\s*(\/\/|\*)/.test(line)) problems.push(`${at}: tulisan Memuat tanpa BrandLoader`);
      if (print || /^\s*(\/\/|\*|import )/.test(line)) return;
      // Nilai dengan env(...) adalah jarak aman layar ponsel (notch, home bar), bukan jarak desain.
      for (const m of line.matchAll(SPACING)) if (!ALLOWED.has(m[2]) && !m[2].includes('env(')) problems.push(`${at}: jarak ${m[0]} bukan 8/16/24`);
      const small = SMALL_TARGET.exec(line);
      if (small) problems.push(`${at}: target sentuh ${small[1]} di bawah 48 px`);
      const old = OLD.exec(line);
      if (old) problems.push(`${at}: gaya lama ${old[1]}`);
    });
}
for (const p of problems) console.log(p);
console.log(`${problems.length} pelanggaran di ${list.length} berkas`);
process.exit(problems.length ? 1 : 0);
