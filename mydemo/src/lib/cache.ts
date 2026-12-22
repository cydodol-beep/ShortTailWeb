// Satu cache engine untuk seluruh aplikasi (blueprint 1.2).
// Menyediakan TTL, deduplikasi request yang sedang berjalan, dan invalidasi per prefix.

export const CACHE_TTL = {
  /** Katalog publik untuk WebStore. */
  catalog: 5 * 60_000,
  /** Pengaturan toko yang jarang berubah. */
  settings: 10 * 60_000,
  /** Data admin yang harus cepat terlihat setelah diubah. */
  admin: 30_000,
} as const;

interface Entry {
  value: unknown;
  expires: number;
}

const values = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

export async function cachedFetch<T>(key: string, ttlMs: number, fetcher: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = values.get(key);
  if (hit && hit.expires > now) return hit.value as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const request = fetcher()
    .then((value) => {
      values.set(key, { value, expires: Date.now() + ttlMs });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, request);
  return request;
}

/** Hapus semua entri yang key-nya diawali prefix, misalnya "catalog:". */
export function invalidateCache(prefix: string): void {
  for (const key of [...values.keys()]) {
    if (key.startsWith(prefix)) values.delete(key);
  }
  for (const key of [...inflight.keys()]) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
}
