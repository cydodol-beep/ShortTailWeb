import { supabase } from '../supabase';
import type { Product3D } from './rules';

export const modelUrl = (path: string) => supabase.storage.from('model-3d').getPublicUrl(path).data.publicUrl;

/** Produk 3D yang aktif. Bila gagal dibaca hasilnya kosong, sehingga penjualan biasa tetap berjalan. */
export async function loadProduct3D(): Promise<Map<string, Product3D>> {
  try {
    const { data, error } = await supabase.from('product_3d').select('*').eq('enabled', true);
    if (error) throw error;
    return new Map((data as Product3D[]).filter((p) => p.config?.variants).map((p) => [p.product_id, p]));
  } catch (error) {
    console.warn('Produk 3D tidak bisa dibaca:', error);
    return new Map();
  }
}
