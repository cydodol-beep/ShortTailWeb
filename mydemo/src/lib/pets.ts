import { shrinkToPng } from './image';
import { supabase } from './supabase';

// Profil anabul, Lost & Found, dan Anabul Passport. Aturan dan izin ada di database (migrasi 1200).
// Sejak migrasi 1500: satu tautan per anabul, dengan satu fitur aktif yang bisa diganti tanpa mengganti tautan.

export type LinkType = 'lost_found' | 'passport';

export interface Pet {
  id: string;
  customer_id: string;
  tag_number: number;
  pet_name: string;
  pet_type: string;
  breed: string | null;
  gender: string | null;
  weight_kg: number | null;
  birth_date: string | null;
  color_markings: string | null;
  photo_storage_path: string | null;
  favorite_food: string | null;
  character_notes: string | null;
  preferences: string | null;
  special_notes: string | null;
  temperament: string | null;
  microchip_number: string | null;
  sterilized: boolean | null;
  show_lost_found_details: boolean;
  lost_found_gps_enabled: boolean;
  passport_gps_enabled: boolean;
  lost_found_note: string | null;
  lost_found_custom_message: string | null;
  lost_found_button_label: string | null;
  passport_whatsapp_message: string | null;
  pet_public_links: PetLink[];
}
export interface PetLink {
  link_type: LinkType;
  public_path: string;
  is_active: boolean;
}

export interface PublicPet {
  /** Fitur yang sedang aktif. Tidak ada di database sebelum migrasi 1500. */
  feature?: LinkType;
  name: string;
  type: string;
  breed: string | null;
  photo_path: string | null;
  tag_number: number;
  phone: string | null;
  message: string | null;
  gps: boolean;
  note?: string | null;
  temperament?: string | null;
  microchip?: string | null;
  button_label?: string | null;
  bio?: PublicBio;
}
export interface PublicBio {
  birth_date: string | null;
  gender: string | null;
  color_markings: string | null;
  sterilized: boolean | null;
  favorite_food: string | null;
  character_notes: string | null;
  preferences: string | null;
  vaccinations: Array<{ name: string; on: string | null; next: string | null }>;
  allergies: Array<{ allergen: string; reaction: string | null; severity: string | null }>;
  medical: Array<{ on: string | null; type: string | null; description: string }>;
  vets: Array<{ clinic: string | null; vet: string | null; phone: string | null; address: string | null }>;
}

// Urutan sesuai blueprint 5.6.
export const PET_TYPES: Record<string, string> = {
  cat: 'Kucing',
  dog: 'Anjing',
  horse: 'Kuda',
  bird: 'Burung',
  rabbit: 'Kelinci',
  hamster: 'Hamster',
  sugar_glider: 'Sugar Glider',
  reptile: 'Reptil',
  other: 'Lainnya',
};
export const GENDERS: Record<string, string> = { male: 'Jantan', female: 'Betina' };
export const FEATURES: Record<LinkType, string> = { lost_found: 'Lost & Found', passport: 'Anabul Passport' };

/** [nama_anabul] dan [tag_number] diganti saat pesan dibuka. */
export const DEFAULT_MESSAGE: Record<LinkType, string> = {
  lost_found: 'Halo Pawrent, saya menemukan *[nama_anabul]* (Tag #[tag_number])!\n\nMohon segera balas pesan ini atau telepon saya. Terima kasih banyak!',
  passport: 'Halo Pawrent, saya ingin menanyakan sesuatu tentang *[nama_anabul]* (Tag #[tag_number])!\n\nMohon segera balas pesan ini atau telepon saya. Terima kasih banyak!',
};
export const petMessage = (pet: PublicPet, type: LinkType) =>
  (pet.message?.trim() || DEFAULT_MESSAGE[type]).replaceAll('[nama_anabul]', pet.name).replaceAll('[tag_number]', String(pet.tag_number));

export const petPhotoUrl = (path: string | null): string | null =>
  path && supabase ? supabase.storage.from('store-media').getPublicUrl(path).data.publicUrl : null;

/**
 * Alamat dasar untuk QR yang dicetak. Kosong sampai domain final ditentukan, karena QR di tag fisik
 * tidak bisa diubah lagi. QR selalu memakai /t/ dan /p/ di alamat utama, tanpa /mydemo: selama demo, situs lama
 * mengarahkannya ke /mydemo, sehingga tag tetap berlaku saat aplikasi pindah ke alamat utama. Sengaja terpisah dari VITE_SITE_URL yang boleh berisi alamat sementara.
 */
const QR_BASE = ((import.meta.env.VITE_QR_BASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
export const qrUrl = (path: string): string | null => (/^https:\/\/[^/]+$/.test(QR_BASE) ? QR_BASE + path : null);

export function petAge(birthDate: string): string | null {
  const [y, m, d] = birthDate.split('-').map(Number);
  const now = new Date();
  const months = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < d ? 1 : 0);
  if (months < 0) return null;
  if (months < 1) return 'kurang dari 1 bulan';
  const years = Math.floor(months / 12);
  return [years && `${years} tahun`, months % 12 && `${months % 12} bulan`].filter(Boolean).join(' ');
}

/** Pesan yang bisa dibaca pelanggan untuk penolakan yang paling mungkin terjadi. */
export function petError(error: { code?: string; message: string }): string {
  if (error.code === '23514' || error.code === '22008' || error.code === '22007' || error.code === '22003') return 'Ada isian yang tidak valid atau terlalu panjang. Periksa lagi.';
  if (error.code === '42501') return 'Anda tidak punya izin untuk tindakan ini.';
  return error.code ? 'Terjadi kesalahan di server. Coba lagi sebentar lagi.' : 'Server belum bisa dihubungi. Periksa koneksi internet, lalu coba lagi.';
}

export const PET_SELECT = '*,pet_public_links(link_type,public_path,is_active)';

/**
 * Sejak migrasi 1500 tiap anabul paling banyak punya satu tautan, sehingga Supabase mengirimnya sebagai objek
 * (atau null), bukan daftar. Diseragamkan jadi daftar agar layar tidak bergantung pada bentuk itu.
 */
export function withLinks<T extends { pet_public_links: unknown }>(rows: T[]): Array<T & { pet_public_links: PetLink[] }> {
  return rows.map((row) => {
    const links = row.pet_public_links;
    return { ...row, pet_public_links: (Array.isArray(links) ? links : links ? [links] : []) as PetLink[] };
  });
}

/** Mengirim hanya kolom yang diubah, supaya fitur lain tidak ikut tertimpa. */
export async function updatePet(id: string, patch: Partial<Pet>): Promise<string | null> {
  if (!supabase) return petError({ message: '' });
  const { data, error } = await supabase.from('customer_pets').update(patch).eq('id', id).select('id');
  if (error) return petError(error);
  return data.length === 1 ? null : 'Data tidak ditemukan, atau Anda tidak punya izin mengubahnya.';
}

/** Dikecilkan ke 640 px di browser, lalu diubah ke WebP dan disimpan oleh server. */
export async function uploadPetPhoto(petId: string, file: File): Promise<string | null> {
  if (!supabase) return petError({ message: '' });
  if (file.size > 20 * 1024 * 1024) return 'Ukuran foto maksimal 20 MB.';
  let body: Blob;
  try {
    body = await shrinkToPng(file, 640);
  } catch {
    return 'Foto tidak bisa dibaca. Coba file JPG, PNG, atau WebP lain.';
  }
  const { error } = await supabase.functions.invoke(`process-media?pet=${petId}`, { body, headers: { 'Content-Type': 'image/png' } });
  if (!error) return null;
  const res = (error as { context?: unknown }).context;
  const reply = res instanceof Response ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
  return reply?.error ?? petError({ message: '' });
}

/** null = tag tidak dikenal atau belum aktif. */
export async function fetchPublicPet(token: string, type: LinkType): Promise<PublicPet | null> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi.');
  const { data, error } = await supabase.rpc('public_pet', { p_token: token, p_link_type: type });
  if (error) throw new Error(petError(error));
  return data as PublicPet | null;
}
