import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Customer, Category } from '../types';
import { ShoppingBag, Search, Store, User, X, MessageSquare, Building2, ChevronDown } from 'lucide-react';
import { maskPhoneNumber } from '../lib/utils';

interface NavbarProps {
  /** Null = tamu. */
  customer: Customer | null;
  onLogin: () => void;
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
  /** Sudah reseller Jabodetabek: tombolnya membuka Halaman Reseller, bukan pendaftaran. */
  resellerMember?: boolean;
  profileOpen: boolean;
  onToggleProfile: () => void;
  onOpenCatalog: () => void;
  storeLogo?: string | null;
  storeName?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  customer,
  onLogin,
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
  resellerMember,
  profileOpen,
  onToggleProfile,
  onOpenCatalog,
  storeLogo,
  storeName = 'ShortTail Web Store',
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isScrollingDown, setIsScrollingDown] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const [fullHeight, setFullHeight] = useState<number>();

  // Tempat header di halaman tetap setinggi saat terbuka. Kalau ikut menyusut saat melipat, isi halaman bergeser,
  // browser mengoreksi posisi gulir, dan koreksi itu terbaca sebagai gulir naik: header membuka-melipat terus.
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header || isScrolled) return;
    const measure = () => header.getBoundingClientRect().height;
    setFullHeight((height) => height ?? measure());
    let timer: number | undefined;
    // Ditunda sampai animasi membuka selesai, supaya tinggi antara tidak terpakai.
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFullHeight(measure()), 350);
    });
    observer.observe(header);
    return () => { window.clearTimeout(timer); observer.disconnect(); };
  }, [isScrolled]);

  const roleBadge = customer && (
    <span
      className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
        customer.is_reseller ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'
      }`}
    >
      {customer.is_reseller ? 'Reseller' : 'Normal'}
    </span>
  );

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

  // Fokus langsung di dalam ketukan: iPhone tidak membuka papan ketik kalau ditunda.
  const handleOpenCompactSearch = () => searchInputRef.current?.focus({ preventScroll: true });

  // Menggulir halaman menutup papan ketik, supaya menu bawah kembali.
  useEffect(() => {
    const leaveSearch = (e: TouchEvent) => {
      const input = searchInputRef.current;
      if (input && document.activeElement === input && e.target !== input) input.blur();
    };
    window.addEventListener('touchmove', leaveSearch, { passive: true });
    return () => window.removeEventListener('touchmove', leaveSearch);
  }, []);

  return (
    <div className="sticky top-0 z-30 pointer-events-none" style={{ height: fullHeight }}>
      <header
        ref={headerRef}
        className={`transition-[padding] duration-300 ease-out ${
          isScrolled ? 'px-2 sm:px-4 pt-2' : ''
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
                <button
                  type="button"
                  onClick={onOpenCatalog}
                  aria-label="Lihat katalog"
                  className={`rounded-xl bg-white border border-[#E5DDD2]/90 shadow-xs flex items-center justify-center overflow-hidden shrink-0 cursor-pointer transition-all duration-300 ease-out ${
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
                </button>
                <div className="min-w-0">
                  <h1
                    className={`font-bold text-[#262320] leading-tight truncate transition-all duration-300 ${
                      isScrolled ? 'text-sm sm:text-base' : 'text-sm sm:text-lg'
                    }`}
                  >
                    {storeName}
                  </h1>
                  <span
                    className={`text-emerald-700 font-medium block whitespace-nowrap transition-all ${
                      isScrolled ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    Self-Service Shop
                  </span>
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

                {/* Di HP, akun, reseller, WhatsApp, dan keranjang ada di menu bawah dan isi halaman. */}
                {/* Customer Badge (Desktop) */}
                {customer ? <div className={`hidden lg:flex items-center space-x-2 hover:bg-white px-2.5 py-1 rounded-xl border transition-colors ${profileOpen ? 'bg-white border-emerald-600' : 'bg-white/75 border-[#E5DDD2]'}`}>
                  <button type="button" onClick={onToggleProfile} aria-label="Profil saya" aria-current={profileOpen ? 'page' : undefined} className="flex items-center space-x-2 text-left cursor-pointer">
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
                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-emerald-700 transition-transform ${profileOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {roleBadge}
                  <button
                    onClick={onChangeCustomer}
                    className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold underline ml-0.5 cursor-pointer whitespace-nowrap"
                    title="Keluar dari akun"
                  >
                    Keluar
                  </button>
                </div> : (
                  <button
                    type="button"
                    onClick={onLogin}
                    className="hidden lg:flex items-center space-x-1.5 px-3 py-2 bg-white/75 hover:bg-white border border-[#E5DDD2] rounded-xl font-bold text-xs text-emerald-800 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4" />
                    <span>Masuk</span>
                  </button>
                )}

                {/* Reseller Registration Button */}
                {onOpenResellerModal && (
                  <button
                    onClick={onOpenResellerModal}
                    className={`max-sm:hidden flex items-center space-x-1.5 bg-gradient-to-r from-amber-50/90 to-orange-50/90 hover:from-amber-100 hover:to-orange-100 text-amber-900 border border-amber-300/80 rounded-xl font-extrabold text-xs transition-all cursor-pointer shrink-0 shadow-2xs whitespace-nowrap ${
                      isScrolled ? 'px-2 py-1.5 sm:px-2.5' : 'px-2.5 py-1.5 sm:px-3 sm:py-2'
                    }`}
                    title={resellerMember ? 'Halaman Reseller' : 'Daftar Menjadi Reseller ShortTail.id / White Label'}
                  >
                    <Building2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="hidden sm:inline">{resellerMember ? 'Halaman Reseller' : 'Jadi Reseller'}</span>
                  </button>
                )}

                {/* WhatsApp Chat Button */}
                {onOpenWhatsAppChat && (
                  <button
                    onClick={onOpenWhatsAppChat}
                    className={`max-sm:hidden flex items-center space-x-1.5 bg-emerald-50/90 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/90 rounded-xl font-bold text-xs transition-all cursor-pointer shrink-0 shadow-2xs whitespace-nowrap ${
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
                  className={`max-sm:hidden relative flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl font-semibold text-xs shadow-sm shadow-emerald-600/20 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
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
              className={`max-sm:hidden lg:hidden grid transition-[grid-template-rows,opacity,margin] duration-250 ease-out ${
                shouldFoldSubBars
                  ? 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  : 'grid-rows-[1fr] opacity-100 mt-2'
              }`}
            >
              <div className="overflow-hidden">
                {customer ? <div className="pt-1.5 border-t border-[#EFE9DF] flex items-center justify-between text-[11px] text-[#5C554D] bg-white/65 px-2.5 py-1 rounded-lg">
                  <button type="button" onClick={onToggleProfile} aria-label="Profil saya" aria-current={profileOpen ? 'page' : undefined} className="flex flex-1 min-h-9 items-center space-x-1.5 truncate text-left cursor-pointer">
                    <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-medium truncate">
                      {customer.name} (<span className="font-mono">{maskPhoneNumber(customer.phone)}</span>)
                    </span>
                    {roleBadge}
                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-emerald-700 transition-transform ${profileOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  <button
                    onClick={onChangeCustomer}
                    className="text-emerald-700 font-bold underline text-[11px] shrink-0 ml-2 cursor-pointer"
                  >
                    Keluar
                  </button>
                </div> : (
                  <button
                    type="button"
                    onClick={onLogin}
                    className="w-full min-h-11 border-t border-[#EFE9DF] flex items-center space-x-1.5 text-[11px] font-bold text-emerald-700 bg-white/65 px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    <User className="w-3.5 h-3.5 shrink-0" />
                    <span>Masuk ke akun Anda</span>
                  </button>
                )}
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
                    id="cari-produk"
                    type="text"
                    enterKeyHint="search"
                    onFocus={() => { setIsSearchExpanded(true); setIsScrollingDown(false); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Cari produk, kategori, atau deskripsi..."
                    className="w-full pl-9 pr-8 py-1 bg-white/85 border border-[#E5DDD2] rounded-xl text-base font-medium text-[#262320] placeholder-[#9B9185] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 focus:bg-white transition-all"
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
                      !profileOpen && selectedCategoryId === null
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
                        !profileOpen && selectedCategoryId === cat.id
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
    </div>
  );
};
