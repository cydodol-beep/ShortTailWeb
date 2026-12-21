import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// /api/cart harus satu domain dengan toko supaya cookie keranjang tamu bisa HttpOnly dan SameSite.
// Di produksi penerusannya diatur vercel.json; di komputer ini diatur di sini.
export default defineConfig(({ mode }) => {
  const url = process.env.VITE_SUPABASE_URL ?? loadEnv(mode, '.', 'VITE_').VITE_SUPABASE_URL;
  const proxy = url
    ? { '/api/cart': { target: url, changeOrigin: true, rewrite: () => '/functions/v1/guest-cart' } }
    : undefined;
  return { plugins: [react(), tailwindcss()], server: { proxy }, preview: { proxy } };
});
