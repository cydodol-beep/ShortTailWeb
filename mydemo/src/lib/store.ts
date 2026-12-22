import { CACHE_TTL, cachedFetch } from './cache';
import { formatRupiah } from './format';
import { supabase } from './supabase';
import { appPath } from '../seo/site';
import { setBrandLogo } from './brand';

// Katalog publik untuk WebStore. Harga dan stok di sini hanya untuk tampilan;
// keranjang dan checkout selalu diperiksa ulang oleh database.

export const ADMIN_WHATSAPP = '6287888177362';

export interface StoreVariant {
  id: string;
  variant_name: string;
  sku: string | null;
  variant_image_url: string | null;
  weight_grams: number | null;
  price_adjustment: number;
  stock_quantity: number;
  is_active: boolean;
}
export interface StoreProduct {
  id: string;
  name: string;
  description: string | null;
  sku: string | null;
  category_id: string | null;
  base_price: number;
  stock_quantity: number;
  has_variants: boolean;
  unit_weight_grams: number | null;
  main_image_url: string | null;
  product_variants: StoreVariant[];
}
export interface StoreCategory {
  id: string;
  name: string;
}
export interface Catalog {
  products: StoreProduct[];
  categories: StoreCategory[];
}
export interface StoreInfo {
  store_name: string;
  store_logo_url: string | null;
}

export function loadCatalog(): Promise<Catalog> {
  return cachedFetch('catalog:store', CACHE_TTL.catalog, async () => {
    if (!supabase) throw new Error('Toko belum terhubung ke database.');
    // is_active disaring di sini juga karena admin yang sedang login boleh melihat produk nonaktif.
    const [products, categories] = await Promise.all([
      supabase
        .from('products')
        .select(
          'id,name,description,sku,category_id,base_price,stock_quantity,has_variants,unit_weight_grams,main_image_url,product_variants(id,variant_name,sku,variant_image_url,weight_grams,price_adjustment,stock_quantity,is_active)',
        )
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .order('id')
        // shortcut: satu halaman data; di atas 1.000 produk perlu pencarian dan halaman di server.
        .limit(1000),
      supabase.from('categories').select('id,name').eq('is_active', true).order('sort_order').order('name'),
    ]);
    if (products.error) throw new Error(products.error.message);
    if (categories.error) throw new Error(categories.error.message);
    return {
      categories: categories.data as StoreCategory[],
      products: (products.data as StoreProduct[]).map((p) => ({
        ...p,
        product_variants: p.product_variants.filter((v) => v.is_active).sort((a, b) => a.variant_name.localeCompare(b.variant_name, 'id')),
      })),
    };
  });
}

export function loadStoreInfo(): Promise<StoreInfo | null> {
  return cachedFetch('store-settings:info', CACHE_TTL.settings, async () => {
    if (!supabase) return null;
    const { data, error } = await supabase.from('store_settings').select('store_name,store_logo_url').limit(1);
    if (error) throw new Error(error.message);
    const info = (data?.[0] as StoreInfo | undefined) ?? null;
    setBrandLogo(info?.store_logo_url ?? null);
    return info;
  });
}

export const variantPrice = (p: StoreProduct, v: StoreVariant) => Number(p.base_price) + Number(v.price_adjustment);

export const productStock = (p: StoreProduct) =>
  p.has_variants ? p.product_variants.reduce((sum, v) => sum + v.stock_quantity, 0) : p.stock_quantity;

/** Satu harga, atau rentang termurah sampai termahal untuk produk bervarian. */
export function getProductPriceDisplay(p: StoreProduct): string {
  const prices = p.has_variants ? p.product_variants.map((v) => variantPrice(p, v)) : [];
  if (prices.length === 0) return formatRupiah(Number(p.base_price));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? formatRupiah(min) : `${formatRupiah(min)} – ${formatRupiah(max)}`;
}

export function filterProducts(catalog: Catalog, search: string, categoryId: string | null): StoreProduct[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const names = new Map(catalog.categories.map((c) => [c.id, c.name]));
  return catalog.products.filter((p) => {
    if (categoryId && p.category_id !== categoryId) return false;
    const text = `${p.name} ${p.description ?? ''} ${names.get(p.category_id ?? '') ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** id produk dari tautan toko (?product= atau ?product_id=), atau null. */
export function productIdFrom(params: URLSearchParams): string | null {
  return params.get('product') ?? params.get('product_id');
}

export const productLink = (id: string) => window.location.origin + appPath(`/?product=${id}`);

export const whatsappLink = (text: string) => `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(text)}`;
