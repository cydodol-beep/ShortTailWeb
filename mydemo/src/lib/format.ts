// Helper bersama: nomor telepon, masking, dan format uang/tanggal (blueprint 1.2).

const currency = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const dateFormat = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeZone: 'Asia/Jakarta',
});

export function formatRupiah(amount: number): string {
  return currency.format(amount);
}

export function formatDate(date: Date | string | number): string {
  return dateFormat.format(new Date(date));
}

/**
 * Menormalkan nomor Indonesia ke format kanonik 628xxxx.
 * Mengembalikan null jika input tidak berbentuk nomor Indonesia yang valid.
 */
export function normalizePhoneID(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let normalized: string;

  if (digits.startsWith('62')) normalized = digits;
  else if (digits.startsWith('0')) normalized = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) normalized = `62${digits}`;
  else return null;

  // 628 diikuti 8 sampai 11 digit.
  return /^628\d{8,11}$/.test(normalized) ? normalized : null;
}

/** Menyamarkan nama per kata, contoh "Budi Santoso" menjadi "B*d* S*n*o*o". */
export function maskName(name: string): string {
  return name.replace(/\S+/g, (word) => [...word].map((c, i) => (i % 2 ? '*' : c)).join(''));
}

/** Menyamarkan nomor untuk tampilan publik, contoh 628123456789 menjadi 6281****6789. */
export function maskPhone(phone: string): string {
  if (phone.length <= 8) return '*'.repeat(phone.length);
  return `${phone.slice(0, 4)}${'*'.repeat(phone.length - 8)}${phone.slice(-4)}`;
}

/**
 * Catatan pesanan untuk packing list: teks di dalam [kurung siku] bersifat internal dan dibuang.
 * Kurung yang lupa ditutup ikut dibuang sampai akhir, supaya bagian internal tidak bocor.
 */
export function cleanOrderNotes(notes: string | null | undefined): string {
  return (notes ?? '')
    .replace(/\[[^\]]*(\]|$)/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n\s*/g, '\n')
    .trim();
}

/** Packing gabungan hanya boleh untuk orang yang sama: nama DAN telepon harus terisi dan cocok. */
export function isSameRecipient(people: Array<{ name: string | null; phone: string | null }>): boolean {
  const keys = people.map((p) => {
    const name = (p.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const phone = normalizePhoneID(p.phone ?? '');
    return name && phone ? `${name}|${phone}` : null;
  });
  return keys.length > 0 && keys[0] !== null && keys.every((k) => k === keys[0]);
}
