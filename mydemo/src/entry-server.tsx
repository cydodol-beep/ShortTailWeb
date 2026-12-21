import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { HelmetProvider } from 'react-helmet-async';
import App from './app/App';
import { appPath, BASE_PATH } from './seo/site';

export interface RenderResult {
  /** Markup isi #root. */
  html: string;
  /** Tag title, meta, dan link untuk <head>. */
  head: string;
}

// Tag yang harus berada di <head>. Pada React 19, <Helmet> merender tag ini di tempat
// (inline), jadi saat SSR ke string tag tersebut dipindahkan ke <head> di sini.
const HEAD_TAG = /<title>[\s\S]*?<\/title>|<meta\b[^>]*>|<link\b[^>]*>/g;

// Dipanggil oleh scripts/prerender.mjs untuk setiap rute publik.
export function render(url: string): RenderResult {
  const markup = renderToString(
    <HelmetProvider>
      <MemoryRouter basename={BASE_PATH || '/'} initialEntries={[appPath(url)]}>
        <App />
      </MemoryRouter>
    </HelmetProvider>,
  );

  const head = (markup.match(HEAD_TAG) ?? []).join('');
  const html = markup.replace(HEAD_TAG, '');
  return { html, head };
}
