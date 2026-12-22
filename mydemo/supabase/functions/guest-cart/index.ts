// Edge Function: keranjang tamu.
// Dipanggil dari /api/cart di domain toko (fungsi proxy Vercel api/cart.ts atau proxy Vite), jadi cookie-nya
// milik domain toko. Token tamu hanya ada di cookie HttpOnly; database hanya menerima hash-nya.
// Tidak ada header CORS: situs lain tidak boleh memanggil fungsi ini dari browser.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Awalan __Host- memaksa Secure, Path=/, dan tanpa Domain.
const COOKIE = "__Host-st_visitor";
const MAX_AGE = 30 * 24 * 60 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY = { notes: "", items: [], total_quantity: 0, subtotal: 0 };
// Batas keranjang baru per alamat IP: 20 per 10 menit. Database juga membatasi total tamu baru.
const NEW_CART_LIMIT = 20;
const NEW_CART_WINDOW = 600;
const BUSY = "Terlalu banyak keranjang baru dari jaringan ini. Coba lagi beberapa menit lagi.";

const setCookie = (token: string, maxAge = MAX_AGE) =>
  `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

function reply(body: unknown, status = 200, cookie?: string): Response {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

// Kunci bersama dengan proxy Vercel (api/cart.ts). Kosong atau pendek = header proxy diabaikan.
const PROXY_KEY = Deno.env.get("CART_PROXY_SECRET") ?? "";

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// IP pengunjung. Lewat proxy Vercel: dari x-shorttail-client-ip, hanya bila kunci proxy cocok.
// Dipanggil langsung: dari x-forwarded-for yang diisi gateway Supabase (tidak bisa dipalsukan).
function clientIp(req: Request): string | null {
  const viaProxy = PROXY_KEY.length >= 32 && sameText(req.headers.get("x-shorttail-proxy-key") ?? "", PROXY_KEY);
  const ip = viaProxy
    ? (req.headers.get("x-shorttail-client-ip") ?? "").trim()
    : (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  return ip.length > 0 && ip.length <= 64 ? ip : null;
}

function readToken(req: Request): string | null {
  for (const part of (req.headers.get("Cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE && /^[0-9a-f]{64}$/.test(value ?? "")) return value;
  }
  return null;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (token: string) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));

class RpcError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

async function rpc(name: string, args: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const data = await res.json();
  if (!res.ok) throw new RpcError(data?.message ?? "rpc gagal", data?.code ?? "");
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply({ error: "Metode tidak didukung." }, 405);
  // Formulir dari situs lain tidak bisa mengirim application/json tanpa izin CORS.
  if (!(req.headers.get("Content-Type") ?? "").startsWith("application/json")) {
    return reply({ error: "Format permintaan tidak didukung." }, 415);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse((await req.text()).slice(0, 4096));
    if (typeof parsed !== "object" || parsed === null) throw new Error("bukan objek");
    body = parsed;
  } catch {
    return reply({ error: "Permintaan tidak valid." }, 400);
  }

  const id = (key: string) => (typeof body[key] === "string" && UUID.test(body[key] as string) ? body[key] : null);
  const quantity = Number.isInteger(body.quantity) ? (body.quantity as number) : null;
  if (body.variant_id != null && !id("variant_id")) return reply({ error: "Varian tidak valid." }, 400);

  const token = readToken(req);
  const tokenHash = token ? await hash(token) : null;

  try {
    switch (body.action) {
      case "get": {
        if (!tokenHash) return reply({ cart: EMPTY });
        return reply({ cart: await rpc("guest_cart_get", { p_token_hash: tokenHash }) }, 200, setCookie(token!));
      }
      case "add": {
        if (!id("product_id")) return reply({ error: "Produk tidak valid." }, 400);
        const ip = clientIp(req);
        if (!tokenHash && ip) {
          const allowed = await rpc("guest_rate_hit", {
            p_key_hash: await hash(`cart-new:${ip}`),
            p_limit: NEW_CART_LIMIT,
            p_window_seconds: NEW_CART_WINDOW,
          });
          if (allowed !== true) return reply({ error: BUSY, code: "CT429" }, 429);
        }
        const fresh = newToken();
        const result = await rpc("guest_cart_add", {
          p_token_hash: tokenHash,
          p_new_token_hash: await hash(fresh),
          p_product_id: id("product_id"),
          p_variant_id: id("variant_id"),
          p_quantity: quantity,
        });
        return reply({ cart: result.cart }, 200, setCookie(result.issued ? fresh : token!));
      }
      case "update": {
        if (!id("item_id") || quantity === null) return reply({ error: "Barang tidak valid." }, 400);
        const cart = await rpc("guest_cart_update", {
          p_token_hash: tokenHash,
          p_item_id: id("item_id"),
          p_quantity: quantity,
          p_variant_id: id("variant_id"),
        });
        return reply({ cart }, 200, setCookie(token!));
      }
      case "notes": {
        if (typeof body.notes !== "string") return reply({ error: "Catatan tidak valid." }, 400);
        const cart = await rpc("guest_cart_notes", { p_token_hash: tokenHash, p_notes: body.notes });
        return reply({ cart }, 200, setCookie(token!));
      }
      case "claim": {
        // Pindahkan keranjang tamu ke akun yang sedang login. Akunnya diperiksa ke Supabase Auth,
        // bukan dipercaya dari isi permintaan.
        if (!tokenHash) return reply({ claimed: false });
        const user = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          headers: { apikey: SERVICE_KEY, Authorization: req.headers.get("Authorization") ?? "" },
        });
        const userId = user.ok ? (await user.json())?.id : null;
        if (typeof userId !== "string" || !UUID.test(userId)) return reply({ error: "Silakan masuk dulu." }, 401);
        const result = await rpc("guest_cart_claim", { p_token_hash: tokenHash, p_auth_user_id: userId });
        return reply(result, 200, setCookie("", 0));
      }
      default:
        return reply({ error: "Tindakan tidak dikenal." }, 400);
    }
  } catch (err) {
    const code = err instanceof RpcError ? err.code : "";
    // Token salah, kedaluwarsa, atau sudah dipakai: buang cookie-nya dan mulai dari keranjang kosong.
    if (code === "CT404") return reply({ cart: EMPTY, expired: true }, 200, setCookie("", 0));
    if (code === "CT429") return reply({ error: (err as Error).message, code }, 429);
    if (code === "CT409" || code === "CT422") return reply({ error: (err as Error).message, code }, 409);
    console.error("guest-cart", body.action, code, (err as Error).message);
    return reply({ error: "Keranjang sedang bermasalah. Coba lagi sebentar lagi." }, 500);
  }
});
