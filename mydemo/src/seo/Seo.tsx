import { Helmet } from 'react-helmet-async';
import { appPath, SITE_NAME, SITE_URL } from './site';

interface SeoProps {
  title: string;
  description: string;
  /** Path relatif, contoh "/" atau "/pet". Dipakai untuk canonical dan og:url. */
  path: string;
  /** Halaman privat tidak boleh masuk indeks mesin pencari. */
  noindex?: boolean;
  image?: string;
}

// Satu komponen untuk semua meta SEO per halaman.
export function Seo({ title, description, path, noindex = false, image }: SeoProps) {
  const url = new URL(appPath(path), SITE_URL).toString();
  const fullTitle = title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;

  return (
    <Helmet htmlAttributes={{ lang: 'id' }}>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta name="robots" content={noindex ? 'noindex, nofollow' : 'index, follow'} />

      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content="website" />
      <meta property="og:locale" content="id_ID" />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      {image && <meta property="og:image" content={new URL(image, SITE_URL).toString()} />}

      <meta name="twitter:card" content={image ? 'summary_large_image' : 'summary'} />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
    </Helmet>
  );
}
