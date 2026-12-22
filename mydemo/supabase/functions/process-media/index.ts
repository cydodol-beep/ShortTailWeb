// Edge Function: proses media toko.
// Alur: admin upload file asli ke media-incoming -> fungsi ini memeriksa izin, mendeteksi tipe dari isi,
// mengubah foto (sudah dikecilkan browser) ke WebP, membersihkan SVG, menyimpan ke store-media, lalu menghapus file asli.
import { createClient } from "npm:@supabase/supabase-js@2";
import { decode as decodePng } from "npm:@jsquash/png@3.1.1";
import { decode as decodeJpeg } from "npm:@jsquash/jpeg@1.6.0";
import { decode as decodeWebp, encode as encodeWebp } from "npm:@jsquash/webp@1.5.0";
import { detectType, sanitizeSvg } from "./media.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Batas ukuran per jenis (byte).
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
// Sisi terpanjang maksimum untuk gambar raster (px). Browser mengecilkan sebelum upload;
// lebih besar dari ini encode WebP mendekati batas CPU Edge Function.
const MAX_RASTER_PX = 2048;

// Target dan jenis yang diizinkan.
type Target = "logo" | "icon" | "qris" | "animation" | "product";
const ALLOWED: Record<Target, Array<"raster" | "svg" | "mp4">> = {
  logo: ["raster", "svg"],
  icon: ["svg"],
  qris: ["raster"],
  animation: ["mp4"],
  product: ["raster"],
};
// Foto produk diurus admin katalog, media lain diurus admin pengaturan toko.
const permissionFor = (target: Target) => (target === "product" ? "products.update" : "store_settings.update");

// Foto anabul dikirim langsung oleh pelanggan, jadi batasnya lebih ketat: PNG kecil dari browser.
const MAX_PET_BYTES = 4 * 1024 * 1024;
const MAX_PET_PX = 640;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// Pemilik anabul atau admin dengan pets.update. Izin diperiksa database memakai token pengguna.
// deno-lint-ignore no-explicit-any
async function savePetPhoto(req: Request, petId: string, userClient: any): Promise<Response> {
  if (!UUID.test(petId)) return json({ error: "anabul tidak dikenal" }, 400);
  const { data: allowed } = await userClient.rpc("can_access_pet", { p_pet_id: petId, p_action: "update" });
  if (allowed !== true) return json({ error: "Anda tidak punya izin mengubah anabul ini." }, 403);
  if (Number(req.headers.get("Content-Length") ?? 0) > MAX_PET_BYTES) return json({ error: "Foto terlalu besar." }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_PET_BYTES) return json({ error: "Foto terlalu besar." }, 413);
  if (detectType(bytes) !== "png" || bytes.length < 24) return json({ error: "Foto tidak valid." }, 415);
  // Ukuran dibaca dari kepala file sebelum didekode, supaya gambar raksasa tidak menghabiskan memori.
  const view = new DataView(bytes.buffer);
  const [width, height] = [view.getUint32(16), view.getUint32(20)];
  if (!width || !height || Math.max(width, height) > MAX_PET_PX) return json({ error: "Foto tidak valid." }, 413);

  let webp: Uint8Array;
  try {
    webp = new Uint8Array(await encodeWebp(await decodePng(bytes.buffer), { quality: 85 }));
  } catch {
    return json({ error: "Foto tidak bisa diproses." }, 422);
  }
  const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const media = service.storage.from("store-media");
  const dest = `pet/${crypto.randomUUID()}.webp`;
  const { error: upError } = await media.upload(dest, webp, { contentType: "image/webp", upsert: false });
  if (upError) return json({ error: "Foto gagal disimpan. Coba lagi." }, 500);
  const { data: old, error } = await service.rpc("pet_set_photo", { p_pet_id: petId, p_path: dest });
  await (error ? media.remove([dest]) : old ? media.remove([old]) : Promise.resolve());
  if (error) return json({ error: "Foto gagal disimpan. Coba lagi." }, 500);
  return json({ path: dest });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  // 1. Autentikasi dan izin. Token pengguna dipakai untuk memeriksa permission lewat RPC.
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "unauthenticated" }, 401);

  const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "unauthenticated" }, 401);
  const userId = userData.user.id;

  const petId = new URL(req.url).searchParams.get("pet");
  if (petId !== null) return await savePetPhoto(req, petId, userClient);

  const { data: perms, error: permError } = await userClient.rpc("admin_my_permissions");
  if (permError) return json({ error: "forbidden" }, 403);
  const granted = ((perms ?? []) as Array<{ permission_code: string }>).map((p) => p.permission_code);

  // 2. Masukan.
  let body: { path?: string; target?: Target };
  try {
    body = await req.json();
  } catch {
    return json({ error: "body tidak valid" }, 400);
  }
  const path = body.path ?? "";
  const target = body.target as Target;
  if (!Object.hasOwn(ALLOWED, target)) return json({ error: "target tidak dikenal" }, 400);
  if (!granted.includes(permissionFor(target))) return json({ error: `forbidden: ${permissionFor(target)}` }, 403);
  // Hanya file milik admin ini yang boleh diproses.
  if (!path.startsWith(`${userId}/`) || path.includes("..")) return json({ error: "path tidak valid" }, 400);

  const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  // 3. Unduh file asli.
  const { data: blob, error: dlError } = await service.storage.from("media-incoming").download(path);
  if (dlError || !blob) return json({ error: "file tidak ditemukan" }, 404);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  // 4. Deteksi tipe dari isi, lalu cek batas.
  const detected = detectType(bytes);
  const kind: "raster" | "svg" | "mp4" | null =
    detected === "png" || detected === "jpeg" || detected === "webp" ? "raster"
    : detected === "svg" ? "svg"
    : detected === "mp4" ? "mp4"
    : null;
  if (!kind) return json({ error: "tipe file tidak didukung" }, 415);
  if (!ALLOWED[target].includes(kind)) return json({ error: `jenis ${kind} tidak cocok untuk ${target}` }, 422);
  if (kind === "mp4" && bytes.length > MAX_VIDEO_BYTES) return json({ error: "video terlalu besar" }, 413);
  if (kind !== "mp4" && bytes.length > MAX_IMAGE_BYTES) return json({ error: "gambar terlalu besar" }, 413);

  // 5. Proses sesuai jenis.
  let outBytes: Uint8Array;
  let contentType: string;
  let ext: string;
  try {
    if (kind === "raster") {
      const decoded =
        detected === "png" ? await decodePng(bytes.buffer)
        : detected === "jpeg" ? await decodeJpeg(bytes.buffer)
        : await decodeWebp(bytes.buffer);
      if (Math.max(decoded.width, decoded.height) > MAX_RASTER_PX) {
        return json({ error: `resolusi gambar maksimal ${MAX_RASTER_PX} px` }, 413);
      }
      const webp = await encodeWebp(decoded, { quality: 85 });
      outBytes = new Uint8Array(webp);
      contentType = "image/webp";
      ext = "webp";
    } else if (kind === "svg") {
      const text = new TextDecoder("utf-8").decode(bytes);
      const result = sanitizeSvg(text);
      if (!result.ok) return json({ error: result.reason }, 422);
      outBytes = new TextEncoder().encode(result.svg);
      contentType = "image/svg+xml";
      ext = "svg";
    } else {
      outBytes = bytes;
      contentType = "video/mp4";
      ext = "mp4";
    }
  } catch (err) {
    return json({ error: "gagal memproses file", detail: String(err) }, 422);
  }

  // 6. Simpan ke store-media (hanya service role yang boleh menulis).
  const dest = `${target}/${crypto.randomUUID()}.${ext}`;
  const { error: upError } = await service.storage
    .from("store-media")
    .upload(dest, outBytes, { contentType, upsert: false });
  if (upError) return json({ error: "gagal menyimpan" }, 500);

  // 7. Hapus file asli dan catat audit.
  await service.storage.from("media-incoming").remove([path]);
  await service.from("admin_audit_logs").insert({
    actor_user_id: userId,
    action: "store_media.uploaded",
    entity_type: "store_media",
    details: `target=${target}, jenis=${kind}, tujuan=${dest}`,
  });

  const { data: pub } = service.storage.from("store-media").getPublicUrl(dest);
  return json({ url: pub.publicUrl, contentType });
});
