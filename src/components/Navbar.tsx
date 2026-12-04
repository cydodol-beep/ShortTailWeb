import React, { useState, useEffect } from 'react';
import { Customer, Category } from '../types';
import { ShoppingBag, Search, Store, User, X, MessageSquare, Building2, Heart, QrCode, PawPrint, ArrowRight } from 'lucide-react';
import { formatDisplayPhone, maskPhoneNumber } from '../lib/utils';

interface NavbarProps {
  customer: Customer;
  categories: Category[];
  selectedCategoryId: string | null;
  onSelectCategory: (id: string | null) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  onChangeCustomer: () => void;
  onOpenWhatsAppChat?: () => void;
  onOpenResellerModal?: () => void;
  onOpenThankYouNote?: () => void;
  onOpenLostAndFound?: () => void;
  onOpenAnabulPassport?: () => void;
  storeLogo?: string | null;
  storeName?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  customer,
  categories,
  selectedCategoryId,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  cartCount,
  onOpenCart,
  onChangeCustomer,
  onOpenWhatsAppChat,
  onOpenResellerModal,
  onOpenThankYouNote,
  onOpenLostAndFound,
  onOpenAnabulPassport,
  storeLogo,
  storeName = 'ShortTail Web Store',
}) => {
  const [isPortalModalOpen, setIsPortalModalOpen] = useState(false);

  useEffect(() => {
    if (!isPortalModalOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsPortalModalOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPortalModalOpen]);

  const hasPortalActions = Boolean(onOpenLostAndFound || onOpenAnabulPassport);

  return (
    <>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-sm">
        {/* Top Bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex items-center justify-between gap-3">
            {/* Brand */}
            <div className="flex items-center space-x-3 shrink-0">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 shadow-md flex items-center justify-center overflow-hidden shrink-0">
                {storeLogo ? (
                  <img
                    src={storeLogo}
                    alt={storeName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-emerald-600 text-white flex items-center justify-center font-bold">
                    <Store className="w-5 h-5" />
                  </div>
                )}
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">{storeName}</h1>
                {hasPortalActions ? (
                  <button
                    type="button"
                    onClick={() => setIsPortalModalOpen(true)}
                    aria-haspopup="dialog"
                    className="text-[11px] text-emerald-700 hover:text-emerald-900 font-medium hover:underline cursor-pointer inline-flex items-center text-left transition-colors"
                    title="Pilih halaman Lost & Found atau Anabul Passport"
                  >
                    Self-Service Shop
                  </button>
                ) : (
                  <span className="text-[11px] text-emerald-700 font-medium">Self-Service Shop</span>
                )}
              </div>
            </div>

          {/* Active Customer Badge & Action Buttons */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Customer Badge */}
            <div className="hidden sm:flex items-center space-x-2 bg-slate-100 hover:bg-slate-200/80 px-3 py-1.5 rounded-xl border border-slate-200/80 transition-colors">
              <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                <User className="w-3.5 h-3.5" />
              </div>
              <div className="text-xs text-slate-700 leading-tight max-w-[160px] truncate">
                <div className="font-semibold text-slate-900 truncate">{customer.name}</div>
                <div className="text-[10px] text-slate-500 font-mono">{maskPhoneNumber(customer.phone)}</div>
              </div>
              <button
                onClick={onChangeCustomer}
                className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold underline ml-1 cursor-pointer"
                title="Ganti Pelanggan"
              >
                Ganti
              </button>
            </div>

            {/* Reseller Registration Button */}
            {onOpenResellerModal && (
              <button
                onClick={onOpenResellerModal}
                className="flex items-center space-x-1.5 bg-gradient-to-r from-amber-50 to-orange-50 hover:from-amber-100 hover:to-orange-100 text-amber-900 border border-amber-300/80 px-3 py-2 rounded-xl font-extrabold text-xs transition-all cursor-pointer shrink-0 shadow-2xs"
                title="Daftar Menjadi Reseller ShortTail.id / White Label"
              >
                <Building2 className="w-4 h-4 text-amber-600" />
                <span className="hidden sm:inline">Jadi Reseller</span>
              </button>
            )}

            {/* WhatsApp Chat Button */}
            {onOpenWhatsAppChat && (
              <button
                onClick={onOpenWhatsAppChat}
                className="flex items-center space-x-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 px-3 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer shrink-0 shadow-2xs"
                title="Chat Admin WA (Tanya / Tempel Link)"
              >
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                <span className="hidden sm:inline">Tanya WA</span>
              </button>
            )}






            {/* Cart Button */}
            <button
              onClick={onOpenCart}
              className="relative flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white px-3.5 py-2 rounded-xl font-semibold text-xs shadow-md shadow-emerald-200 transition-all cursor-pointer shrink-0"
            >
              <ShoppingBag className="w-4.5 h-4.5" />
              <span className="hidden sm:inline">Keranjang</span>
              {cartCount > 0 && (
                <span className="bg-amber-400 text-slate-950 text-[11px] font-bold px-2 py-0.5 rounded-full min-w-[20px] text-center shadow-xs">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Customer Badge */}
        <div className="sm:hidden mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-lg">
          <div className="flex items-center space-x-1.5 truncate">
            <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="font-medium truncate">{customer.name} (<span className="font-mono">{maskPhoneNumber(customer.phone)}</span>)</span>
          </div>
          <button
            onClick={onChangeCustomer}
            className="text-emerald-700 font-bold underline text-[11px] shrink-0 ml-2 cursor-pointer"
          >
            Ganti
          </button>
        </div>

        {/* Search Bar */}
        <div className="mt-3">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari nama produk, kategori, deskripsi..."
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category Tabs Scrollbar */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center space-x-2 overflow-x-auto py-2.5 scrollbar-none text-xs">
          <button
            onClick={() => onSelectCategory(null)}
            className={`px-3.5 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all cursor-pointer ${
              selectedCategoryId === null
                ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
            }`}
          >
            Semua Produk
          </button>

          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => onSelectCategory(cat.id)}
              className={`px-3.5 py-1.5 rounded-lg font-medium whitespace-nowrap transition-all cursor-pointer ${
                selectedCategoryId === cat.id
                  ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                  : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>
      </header>

      {/* Floating Pop-Up Choice: Lost & Found vs Anabul Passport */}
      {hasPortalActions && isPortalModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="portal-choice-title"
          onClick={() => setIsPortalModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="portal-choice-title" className="text-base sm:text-lg font-extrabold text-slate-900">
                  Pilih Halaman Tujuan
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mau buka layanan Lost &amp; Found atau Anabul Passport?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPortalModalOpen(false)}
                aria-label="Tutup pop-up"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {onOpenLostAndFound && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPortalModalOpen(false);
                    onOpenLostAndFound();
                  }}
                  className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 hover:border-[#1E5186]/40 hover:bg-sky-50/70 text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[#1E5186]/10 text-[#1E5186] group-hover:bg-[#1E5186] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900">Lost &amp; Found</div>
                      <div className="text-xs text-slate-500 truncate">Smart Tag Darurat &amp; QR Penemuan</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1E5186] group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              )}

              {onOpenAnabulPassport && (
                <button
                  type="button"
                  onClick={() => {
                    setIsPortalModalOpen(false);
                    onOpenAnabulPassport();
                  }}
                  className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 hover:border-[#BD7858]/50 hover:bg-amber-50/70 text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[#BD7858]/15 text-[#9F4716] group-hover:bg-[#BD7858] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                      <PawPrint className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900">Anabul Passport</div>
                      <div className="text-xs text-slate-500 truncate">Profil Lengkap &amp; Biodata Anabul</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#9F4716] group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
