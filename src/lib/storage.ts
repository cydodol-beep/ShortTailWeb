import { CartItem, Customer } from '../types';

const LARGE_DATA_URL_THRESHOLD = 48 * 1024; // 48KB

/**
 * Safely writes a string value to localStorage without throwing QuotaExceededError.
 */
export function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes legacy or other customers' pet caches to free up localStorage space.
 */
function pruneOldPetCaches(keepPhone?: string): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('shorttail_pets_') && k !== `shorttail_pets_${keepPhone || ''}`) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

function stripLargeDataUrlsFromPets(pets: any[]): any[] {
  return pets.map((p) => {
    if (!p || typeof p !== 'object') return p;
    const clone = { ...p };
    for (const field of ['photoUrl', 'photo_url', 'image_url', 'image']) {
      if (typeof clone[field] === 'string' && clone[field].startsWith('data:') && clone[field].length > LARGE_DATA_URL_THRESHOLD) {
        clone[field] = '';
      }
    }
    return clone;
  });
}

/**
 * Saves active customer to localStorage safely. Falls back to pruning old caches
 * or stripping large Base64 pet images from the localStorage copy only (never mutating React state/DB).
 */
export function safeSaveActiveCustomer(customer: Customer | null): void {
  try {
    if (!customer) {
      localStorage.removeItem('shorttail_active_customer');
      return;
    }

    const serialized = JSON.stringify(customer);
    if (safeSetLocalStorage('shorttail_active_customer', serialized)) {
      return;
    }

    // Free space from other cached pet lists and retry
    pruneOldPetCaches(customer.phone);
    if (safeSetLocalStorage('shorttail_active_customer', serialized)) {
      return;
    }

    // Also strip large Base64 images from cart snapshot if present, then retry
    try {
      const savedCart = localStorage.getItem('shorttail_cart');
      if (savedCart && savedCart.length > 100 * 1024) {
        const parsedCart = JSON.parse(savedCart);
        if (Array.isArray(parsedCart)) {
          safeSaveCart(parsedCart);
        }
      }
    } catch {
      // ignore
    }

    if (safeSetLocalStorage('shorttail_active_customer', serialized)) {
      return;
    }

    // Last resort: store lightweight customer snapshot without large Base64 pet photos
    const lightweightCustomer: Customer = {
      ...customer,
      pets: Array.isArray(customer.pets) ? stripLargeDataUrlsFromPets(customer.pets) : customer.pets,
    };
    safeSetLocalStorage('shorttail_active_customer', JSON.stringify(lightweightCustomer));
  } catch {
    // Never crash UI on localStorage failure
  }
}

/**
 * Saves pet list cache to localStorage safely without ever throwing QuotaExceededError.
 */
export function safeSavePetsCache(phone: string, pets: any[]): void {
  if (!phone) return;
  const key = `shorttail_pets_${phone}`;
  try {
    const serialized = JSON.stringify(pets);
    if (safeSetLocalStorage(key, serialized)) {
      return;
    }

    pruneOldPetCaches(phone);
    if (safeSetLocalStorage(key, serialized)) {
      return;
    }

    // Fall back to lightweight snapshot without large Base64 strings
    safeSetLocalStorage(key, JSON.stringify(stripLargeDataUrlsFromPets(pets)));
  } catch {
    // Never crash UI on localStorage failure
  }
}

/**
 * Saves cart to localStorage without embedding multi-MB Base64 product images.
 */
export function safeSaveCart(cart: CartItem[]): void {
  try {
    const compactCart = cart.map((item) => ({
      ...item,
      product: {
        ...item.product,
        main_image_url:
          typeof item.product?.main_image_url === 'string' &&
          item.product.main_image_url.startsWith('data:') &&
          item.product.main_image_url.length > LARGE_DATA_URL_THRESHOLD
            ? undefined
            : item.product?.main_image_url,
      },
      selectedVariant: item.selectedVariant
        ? {
            ...item.selectedVariant,
            variant_image_url:
              typeof item.selectedVariant.variant_image_url === 'string' &&
              item.selectedVariant.variant_image_url.startsWith('data:') &&
              item.selectedVariant.variant_image_url.length > LARGE_DATA_URL_THRESHOLD
                ? null
                : item.selectedVariant.variant_image_url,
          }
        : undefined,
    }));

    safeSetLocalStorage('shorttail_cart', JSON.stringify(compactCart));
  } catch {
    // ignore storage errors
  }
}

/**
 * Compresses and resizes an uploaded pet image file to a compact WebP/JPEG data URL
 * so it uploads fast to Supabase and avoids localStorage/payload bloat.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 640,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const rawDataUrl = reader.result as string;
      if (!rawDataUrl || file.type === 'image/svg+xml') {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }

          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          // Try compact WebP first, fall back to JPEG
          const webpUrl = canvas.toDataURL('image/webp', quality);
          if (webpUrl && webpUrl.startsWith('data:image/webp')) {
            resolve(webpUrl.length < rawDataUrl.length ? webpUrl : rawDataUrl);
            return;
          }

          const jpegUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(jpegUrl && jpegUrl.length < rawDataUrl.length ? jpegUrl : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
