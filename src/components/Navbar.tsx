import React, { useState, useEffect, useRef } from 'react';
import { Customer, Category } from '../types';
import { ShoppingBag, Search, Store, User, X, MessageSquare, Building2, QrCode, PawPrint, ArrowRight } from 'lucide-react';
import { maskPhoneNumber } from '../lib/utils';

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
  onOpenLostAndFound,
  onOpenAnabulPassport,
  storeLogo,
  storeName = 'ShortTail Web Store',
}) => {
  const [isPortalModalOpen, setIsPortalModalOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isScrollingDown, setIsScrollingDown] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const roleBadge = (
    <span
      className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
        customer.is_reseller ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
      }`}
    >
      {customer.is_reseller ? 'Reseller' : 'Normal'}
    </span>
  );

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

  // Lightweight rAF-throttled scroll tracker for compact Floating Glass top bar (Opsi 2)
  // and auto-folding category strip (Opsi 3) with hysteresis to prevent jitter.
  useEffect(() => {
    let lastScrollY = window.scrollY || 0;
    let ticking = false;

    const updateScrollState = () => {
      const currentY = Math.max(0, window.scrollY || 0);
      const delta = currentY - lastScrollY;

      setIsScrolled(currentY > 24);

      if (currentY <= 56) {
        setIsScrollingDown(false);
        setIsSearchExpanded(false);
      } else if (delta > 10 && currentY > 96) {
        setIsScrollingDown(true);
      } else if (delta < -8) {
        setIsScrollingDown(false);
      }

      lastScrollY = currentY;
      ticking = false;
    };

    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrollState);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    updateScrollState();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const hasActiveSearch = searchQuery.trim().length > 0;
  const shouldFoldSubBars = isScrollingDown && !hasActiveSearch && !isSearchExpanded;
  const showCompactSearchButton = shouldFoldSubBars;

  const handleOpenCompactSearch = () => {
    setIsSearchExpanded(true);
    setIsScrollingDown(false);
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 120);
  };

  const hasPortalActions = Boolean(onOpenLostAndFound || onOpenAnabulPassport);

  return (
    <>
      <header
        className={`sticky top-0 z-30 transition-[padding] duration-300 ease-out ${
          isScrolled ? 'px-2 sm:px-4 pt-2 pointer-events-none' : ''
        }`}
      >
        <div
          className={`pointer-events-auto transition-all duration-300 ease-out overflow-hidden ${
            isScrolled
              ? 'max-w-7xl mx-auto rounded-2xl bg-white/68 backdrop-blur-xl border border-[#E5DDD2]/85 shadow-[0_14px_34px_-18px_rgba(38,35,32,0.28)]'
              : 'bg-[#FBF9F6]/94 backdrop-blur-md border-b border-[#E8E0D5]'
          }`}
        >
          {/* Top Bar */}
          <div
            className={`max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 transition-[padding] duration-300 ease-out ${
              isScrolled ? 'py-2' : 'py-2.5 sm:py-3'
            }`}
          >
            <div className="flex items-center justify-between gap-2 sm:gap-3">
              {/* Brand */}
              <div className="flex items-center space-x-2.5 sm:space-x-3 shrink-0 min-w-0">
                <div
                  className={`rounded-xl bg-white border border-[#E5DDD2]/90 shadow-xs flex items-center justify-center overflow-hidden shrink-0 transition-all duration-300 ease-out ${
                    isScrolled ? 'w-8 h-8' : 'w-9 h-9 sm:w-10 sm:h-10'
                  }`}
                >
                  {storeLogo ? (
                    <img
                      src={storeLogo}
                      alt={storeName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-emerald-600 text-white flex items-center justify-center font-bold">
                      <Store className={isScrolled ? 'w-4 h-4' : 'w-4.5 h-4.5 sm:w-5 sm:h-5'} />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <h1
                    className={`font-bold text-[#262320] leading-tight truncate transition-all duration-300 ${
                      isScrolled ? 'text-sm sm:text-base' : 'text-sm sm:text-lg'
                    }`}
                  >
                    {storeName}
                  </h1>
                  {hasPortalActions ? (
                    <button
                      type="button"
                      onClick={() => setIsPortalModalOpen(true)}
                      aria-haspopup="dialog"
                      className={`text-emerald-700 hover:text-emerald-900 font-medium hover:underline cursor-pointer inline-flex items-center text-left transition-all whitespace-nowrap ${
                        isScrolled ? 'text-[10px]' : 'text-[11px]'
                      }`}
                      title="Pilih halaman Lost & Found atau Anabul Passport"
                    >
                      Self-Service Shop
                    </button>
                  ) : (
                    <span
                      className={`text-emerald-700 font-medium block whitespace-nowrap transition-all ${
                        isScrolled ? 'text-[10px]' : 'text-[11px]'
                      }`}
                    >
                      Self-Service Shop
                    </span>
                  )}
                </div>
              </div>

              {/* Active Customer Badge & Action Buttons */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                {/* Compact Search Icon Button (appears when search bar folds down while scrolling) */}
                {showCompactSearchButton && (
                  <button
                    type="button"
                    onClick={handleOpenCompactSearch}
                    aria-label="Buka pencarian produk"
                    title="Cari produk"
                    className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/85 hover:bg-white text-[#262320] border border-[#E5DDD2] transition-all cursor-pointer shrink-0 shadow-2xs"
                  >
                    <Search className="w-4 h-4 text-emerald-700" />
                  </button>
                )}

                {/* Customer Badge (Desktop) */}
                <div className="hidden md:flex items-center space-x-2 bg-white/75 hover:bg-white px-2.5 py-1 rounded-xl border border-[#E5DDD2] transition-colors">
                  <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xs text-[#4B453F] leading-tight max-w-[140px] truncate">
                    <div className="font-semibold text-[#262320] truncate">{customer.name}</div>
                    {!isScrolled && (
                      <div className="text-[10px] text-[#7A7268] font-mono">
                        {maskPhoneNumber(customer.phone)}
                      </div>
                    )}
                  </div>
                  {roleBadge}
                  <button
                    onClick={onChangeCustomer}
                    className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold underline ml-0.5 cursor-pointer whitespace-nowrap"
                    title="Keluar dari akun"
                  >
                    Keluar
                  </button>
                </div>

                {/* Reseller Registration Button */}
                {onOpenResellerModal && (
                  <button
                    onClick={onOpenResellerModal}
                    className={`flex items-center space-x-1.5 bg-gradient-to-r from-amber-50/90 to-orange-50/90 hover:from-amber-100 hover:to-orange-100 text-amber-900 border border-amber-300/80 rounded-xl font-extrabold text-xs transition-all cursor-pointer shrink-0 shadow-2xs whitespace-nowrap ${
                      isScrolled ? 'px-2 py-1.5 sm:px-2.5' : 'px-2.5 py-1.5 sm:px-3 sm:py-2'
                    }`}
                    title="Daftar Menjadi Reseller ShortTail.id / White Label"
                  >
                    <Building2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="hidden sm:inline">Jadi Reseller</span>
                  </button>
                )}

                {/* WhatsApp Chat Button */}
                {onOpenWhatsAppChat && (
                  <button
                    onClick={onOpenWhatsAppChat}
                    className={`flex items-center space-x-1.5 bg-emerald-50/90 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 rounded-xl font-bold text-xs transition-all cursor-pointer shrink-0 shadow-2xs whitespace-nowrap ${
                      isScrolled ? 'px-2 py-1.5 sm:px-2.5' : 'px-2.5 py-1.5 sm:px-3 sm:py-2'
                    }`}
                    title="Chat Admin WA (Tanya / Tempel Link)"
                  >
                    <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="hidden sm:inline">Tanya WA</span>
                  </button>
                )}

                {/* Cart Button */}
                <button
                  onClick={onOpenCart}
                  className={`relative flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl font-semibold text-xs shadow-sm shadow-emerald-600/20 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    isScrolled ? 'px-2.5 py-1.5 sm:px-3' : 'px-3 py-1.5 sm:px-3.5 sm:py-2'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Keranjang</span>
                  {cartCount > 0 && (
                    <span className="bg-amber-400 text-slate-950 text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center shadow-xs tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Mobile Customer Badge (folds away smoothly while scrolling down to free mobile viewport) */}
            <div
              className={`md:hidden grid transition-[grid-template-rows,opacity,margin] duration-250 ease-out ${
                shouldFoldSubBars
                  ? 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  : 'grid-rows-[1fr] opacity-100 mt-2'
              }`}
            >
              <div className="overflow-hidden">
                <div className="pt-1.5 border-t border-[#EFE9DF] flex items-center justify-between text-[11px] text-[#5C554D] bg-white/65 px-2.5 py-1 rounded-lg">
                  <div className="flex items-center space-x-1.5 truncate">
                    <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-medium truncate">
                      {customer.name} (<span className="font-mono">{maskPhoneNumber(customer.phone)}</span>)
                    </span>
                    {roleBadge}
                  </div>
                  <button
                    onClick={onChangeCustomer}
                    className="text-emerald-700 font-bold underline text-[11px] shrink-0 ml-2 cursor-pointer"
                  >
                    Keluar
                  </button>
                </div>
              </div>
            </div>

            {/* Slim Search Bar (compact & unobtrusive; folds on scroll down and returns on scroll up or icon tap) */}
            <div
              className={`grid transition-[grid-template-rows,opacity,margin] duration-250 ease-out ${
                shouldFoldSubBars
                  ? 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  : isScrolled
                  ? 'grid-rows-[1fr] opacity-100 mt-1.5'
                  : 'grid-rows-[1fr] opacity-100 mt-2'
              }`}
            >
              <div className="overflow-hidden">
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#8E857B]">
                    <Search className="w-3.5 h-3.5" />
                  </div>
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Cari produk, kategori, atau deskripsi..."
                    className="w-full pl-9 pr-8 py-1.5 bg-white/85 border border-[#E5DDD2] rounded-xl text-xs sm:text-[13px] font-medium text-[#262320] placeholder-[#9B9185] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 focus:bg-white transition-all"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => onSearchChange('')}
                      aria-label="Hapus pencarian"
                      className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-[#8E857B] hover:text-[#262320] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Category Tabs Scrollbar — Opsi 3: smoothly folds down when scrolling down & glides back on scroll up */}
          <div
            className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
              shouldFoldSubBars
                ? 'grid-rows-[0fr] opacity-0 pointer-events-none'
                : 'grid-rows-[1fr] opacity-100'
            }`}
          >
            <div className="overflow-hidden">
              <div
                className={`border-t transition-colors duration-300 ${
                  isScrolled
                    ? 'border-[#E8E0D5]/70 bg-white/45'
                    : 'border-[#EFE9DF] bg-[#F5F1EB]/75'
                }`}
              >
                <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 flex items-center space-x-1.5 sm:space-x-2 overflow-x-auto py-1.5 sm:py-2 scrollbar-none text-xs">
                  <button
                    onClick={() => onSelectCategory(null)}
                    className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                      selectedCategoryId === null
                        ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                        : 'bg-white/85 text-[#5C554D] hover:bg-[#EDE6DC] border border-[#E5DDD2]/90'
                    }`}
                  >
                    Semua Produk
                  </button>

                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => onSelectCategory(cat.id)}
                      className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                        selectedCategoryId === cat.id
                          ? 'bg-emerald-600 text-white shadow-xs font-semibold'
                          : 'bg-white/85 text-[#5C554D] hover:bg-[#EDE6DC] border border-[#E5DDD2]/90'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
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
