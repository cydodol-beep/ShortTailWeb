import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { HelmetProvider } from 'react-helmet-async';
import App from './app/App';
import { consignmentLinkFrom } from './lib/consignment';
import { receiptIdFrom } from './lib/receipt';
import { BASE_PATH } from './seo/site';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Elemen #root tidak ditemukan');

const tree = (
  <StrictMode>
    <HelmetProvider>
      <BrowserRouter basename={BASE_PATH || '/'}>
        <App />
      </BrowserRouter>
    </HelmetProvider>
  </StrictMode>
);

// data-path ditulis scripts/prerender.mjs. Halaman hanya di-hydrate jika HTML-nya memang milik rute ini;
// server bisa saja mengirim HTML beranda untuk alamat lain, dan itu harus dirender ulang dari nol.
const currentPath = window.location.pathname.replace(/\/$/, '') || '/';

// Tautan struk memakai path / tetapi isinya bukan beranda, jadi tidak boleh di-hydrate.
const query = new URLSearchParams(window.location.search);
const isReceipt = receiptIdFrom(query) !== null || consignmentLinkFrom(query) !== null;

if (root.dataset.path === currentPath && !isReceipt) {
  hydrateRoot(root, tree);
} else {
  createRoot(root).render(tree);
}
