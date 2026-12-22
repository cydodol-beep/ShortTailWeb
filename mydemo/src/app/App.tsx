import { lazy, Suspense } from 'react';
import { Route, Routes, useSearchParams } from 'react-router';
import { StorefrontHome } from '../pages/StorefrontHome';
import { PetPortal } from '../pages/PetPortal';
import { ResellerSignup } from '../pages/ResellerSignup';
import { NotFound } from '../pages/NotFound';
import { AuthProvider } from '../lib/auth';
import { consignmentLinkFrom } from '../lib/consignment';
import { receiptIdFrom } from '../lib/receipt';
import { BrandLoader } from '../components/BrandLoader';

// Admin dimuat terpisah supaya pelanggan toko tidak ikut mengunduhnya.
const AdminShell = lazy(() => import('../pages/AdminShell').then((m) => ({ default: m.AdminShell })));
const MyPets = lazy(() => import('../pages/MyPets'));
const PublicPetPage = lazy(() => import('../pages/PublicPetPage'));
const ReceiptPage = lazy(() => import('../pages/ReceiptPage'));
const ConsignmentPage = lazy(() => import('../pages/ConsignmentPage'));

// Tiga permukaan aplikasi, satu codebase:
// - /            : WebStore pelanggan (publik, di-prerender, SEO)
// - /pet         : penjelasan tag QR anabul (publik, di-prerender)
// - /anabul      : pelanggan mengelola anabulnya (perlu masuk)
// - /t/:token    : halaman publik Lost & Found (hasil pindai QR, noindex)
// - /p/:token    : halaman publik Anabul Passport (hasil pindai QR, noindex)
// - /?receipt=ID : struk digital publik (alias: e-receipt, order_id; tidak di-prerender)
// - /?csg_receipt=ID, /?csg_doc=ID : dokumen konsinyasi (publik terbatas)
// - /reseller    : pendaftaran reseller (publik)
// - /admin/*     : Admin POS (privat, noindex, tidak di-prerender)
export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route index element={<PublicRoot />} />
        <Route path="pet" element={<PetPortal />} />
        <Route path="anabul" element={<Suspense fallback={<BrandLoader label="Memuat…" className="min-h-dvh" />}><MyPets /></Suspense>} />
        <Route path="t/:token" element={<Suspense fallback={<BrandLoader label="Memuat…" className="min-h-dvh" />}><PublicPetPage type="lost_found" /></Suspense>} />
        <Route path="p/:token" element={<Suspense fallback={<BrandLoader label="Memuat…" className="min-h-dvh" />}><PublicPetPage type="passport" /></Suspense>} />
        <Route path="reseller" element={<ResellerSignup />} />
        <Route
          path="admin/*"
          element={
            <Suspense fallback={<BrandLoader label="Memuat…" className="min-h-dvh" />}>
              <AdminShell />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}

function PublicRoot() {
  const [params] = useSearchParams();
  const receiptId = receiptIdFrom(params);
  const consignment = consignmentLinkFrom(params);
  if (consignment) {
    return (
      <Suspense fallback={<BrandLoader label="Memuat dokumen…" />}>
        <ConsignmentPage link={consignment} />
      </Suspense>
    );
  }
  if (receiptId === null) return <StorefrontHome />;
  return (
    <Suspense fallback={<BrandLoader label="Memuat struk…" />}>
      <ReceiptPage orderId={receiptId} />
    </Suspense>
  );
}
