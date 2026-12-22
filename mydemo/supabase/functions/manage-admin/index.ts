// Edge Function: membuat akun admin, tautan kata sandi, dan ganti email. Hanya Master Admin.
// Kunci service role hanya ada di sini. Izin selalu diperiksa database memakai token pemanggil.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const ROLES = ["supervisor_admin", "staff_cashier", "staff_pets", "staff_admin"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Metode tidak didukung." }, 405);

  const user = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  // getUser memeriksa keabsahan token; is_master_admin memeriksa hak dari database.
  const { data: who } = await user.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer /, ""));
  if (!who?.user) return json({ error: "Masuk dulu sebagai Master Admin." }, 401);
  const { data: master } = await user.rpc("is_master_admin");
  if (master !== true) return json({ error: "Hanya Master Admin yang bisa mengelola admin." }, 403);

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const text = (key: string) => (typeof body?.[key] === "string" ? (body[key] as string).trim() : "");
  const email = text("email").toLowerCase();
  const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  if (body?.action === "add") {
    const name = text("name");
    const role = text("role");
    if (!EMAIL.test(email) || email.length > 254) return json({ error: "Email tidak valid." }, 400);
    if (name.length < 2 || name.length > 120) return json({ error: "Nama harus 2 sampai 120 huruf." }, 400);
    if (!ROLES.includes(role)) return json({ error: "Pilih role." }, 400);

    const { data: found, error: findError } = await user.rpc("admin_find_account", { p_email: email });
    if (findError) return json({ error: findError.message }, 400);
    const existing = found?.[0] as { user_id: string; is_admin: boolean } | undefined;
    if (existing?.is_admin) return json({ error: "Email ini sudah ada di daftar admin." }, 409);
    // Siapa pun bisa mendaftar di toko memakai email orang lain, jadi akun lama harus dikonfirmasi dulu.
    if (existing && body.confirm_existing !== true) return json({ exists: true, error: "Email ini sudah punya akun di toko." }, 409);

    let id = existing?.user_id;
    let token: string | null = null;
    if (!id) {
      const { data, error } = await service.auth.admin.generateLink({ type: "invite", email, options: { data: { full_name: name } } });
      if (error || !data.user || !data.properties) return json({ error: "Akun gagal dibuat. Coba lagi." }, 500);
      id = data.user.id;
      token = data.properties.hashed_token;
    }
    const { error } = await user.rpc("admin_assign_role", { p_target: id, p_role_code: role });
    if (error) {
      if (!existing) await service.auth.admin.deleteUser(id);
      return json({ error: error.message }, 400);
    }
    await user.rpc("admin_set_name", { p_target: id, p_name: name });
    await user.rpc("admin_log_account", { p_target: id, p_action: "admin.invited" });
    return json({ token, type: "invite" });
  }

  // Tindakan lain hanya untuk admin yang sudah ada di daftar, bukan akun pelanggan biasa.
  const { data: accounts, error: listError } = await user.rpc("admin_accounts");
  if (listError) return json({ error: listError.message }, 400);
  const target = (accounts as Array<{ user_id: string; email: string; role_code: string }>).find((a) => a.user_id === body?.user_id);
  if (!target) return json({ error: "Admin tidak ditemukan." }, 404);
  if (target.role_code === "master_admin") return json({ error: "Akun Master Admin tidak bisa diubah di sini." }, 403);

  if (body?.action === "link") {
    const { data, error } = await service.auth.admin.generateLink({ type: "recovery", email: target.email });
    if (error || !data.properties) return json({ error: "Tautan gagal dibuat. Coba lagi." }, 500);
    await user.rpc("admin_log_account", { p_target: target.user_id, p_action: "admin.link_created" });
    return json({ token: data.properties.hashed_token, type: "recovery" });
  }

  if (body?.action === "email") {
    if (!EMAIL.test(email) || email.length > 254) return json({ error: "Email tidak valid." }, 400);
    const { data: found, error: findError } = await user.rpc("admin_find_account", { p_email: email });
    if (findError) return json({ error: findError.message }, 400);
    if (found?.length) return json({ error: "Email ini sudah dipakai akun lain." }, 409);
    const { error } = await service.auth.admin.updateUserById(target.user_id, { email, email_confirm: true });
    if (error) return json({ error: "Email gagal diubah. Coba lagi." }, 500);
    await user.rpc("admin_log_account", { p_target: target.user_id, p_action: "admin.email_changed" });
    return json({ ok: true });
  }
  return json({ error: "Tindakan tidak dikenal." }, 400);
});
