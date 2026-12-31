import React, { useEffect, useRef } from 'react';
import { Customer, Category } from '../types';
import { ShoppingBag, Search, Store, User, X, Building2, ChevronDown } from 'lucide-react';
import { Menu } from './Menu';

interface NavbarProps {
  /** Null = tamu. */
  customer: Customer | null;
  onLogin: () => void;
  categories: Category[];
  selectedCategoryId: string | null;
  onSelectCategory: (id: string | null) => void;
  /** Panel produk sedang terbuka. */
  catalogOpen: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  onSignOut: () => void;
  onOpenResellerModal: () => void;
  /** Sudah reseller Jabodetabek: tombolnya membuka Halaman Reseller, bukan pendaftaran. */
  resellerMember?: boolean;
  profileOpen: boolean;
  onToggleProfile: () => void;
  onHome: () => void;
  storeLogo?: string | null;
  storeName?: string;
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';
const ACTION = `max-sm:hidden h-10 min-w-10 px-2.5 shrink-0 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${FOCUS}`;
const ITEM = `w-full h-10 px-3 rounded-xl text-left text-sm font-semibold hover:bg-[#F5F1EB] cursor-pointer ${FOCUS}`;
const ALL = 'semua';

/** Satu baris di semua layar. Tingginya tetap (h-14, sm:h-16): panel produk di App menempel tepat di bawahnya. */
export const Navbar: React.FC<NavbarProps> = ({
  customer,
  onLogin,
  categories,
  selectedCategoryId,
  onSelectCategory,
  catalogOpen,
  searchQuery,
  onSearchChange,
  cartCount,
  onOpenCart,
  onSignOut,
  onOpenResellerModal,
  resellerMember,
  profileOpen,
  onToggleProfile,
  onHome,
  storeLogo,
  storeName = 'ShortTail Web Store',
}) => {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resellerLabel = resellerMember ? 'Halaman Reseller' : 'Jadi Reseller';
  const shown = catalogOpen ? selectedCategoryId ?? ALL : '';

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
    <header className="sticky top-0 z-30 h-14 sm:h-16 border-b border-[#E8E0D5] bg-[#FBF9F6]">
      <div className="h-full px-3 sm:px-5 flex items-center gap-2 sm:gap-3">
        <button type="button" onClick={onHome} aria-label="Halaman depan" className={`shrink-0 flex items-center gap-2.5 rounded-xl cursor-pointer ${FOCUS}`}>
          <span className="w-10 h-10 rounded-xl bg-white border border-[#E5DDD2] overflow-hidden flex items-center justify-center">
            {storeLogo ? <img src={storeLogo} alt="" className="w-full h-full object-cover" /> : <Store className="w-5 h-5 text-emerald-700" aria-hidden="true" />}
          </span>
        </button>
        <h1 className="max-lg:sr-only min-[1440px]:max-[1599px]:sr-only shrink-0 max-w-[180px] truncate text-base font-bold text-[#262320]">{storeName}</h1>

        <div className="group flex-1 min-w-0 flex items-center gap-2 sm:gap-3">
          {/* Hanya ikon sampai disentuh. Mengecilnya ditunda sebentar supaya tombol di sebelahnya tidak bergeser saat sedang ditekan. */}
          <div className={`relative shrink-0 transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)] delay-150 focus-within:delay-0 motion-reduce:transition-none focus-within:w-[calc(100vw-72px)] sm:focus-within:w-[280px] ${searchQuery ? 'w-[calc(100vw-208px)] sm:w-[280px]' : 'w-10'}`}>
            <Search className="absolute left-3 inset-y-0 my-auto w-4 h-4 text-[#6B635A] pointer-events-none" aria-hidden="true" />
            <input
              ref={searchInputRef}
              id="cari-produk"
              type="text"
              enterKeyHint="search"
              aria-label="Cari produk"
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari produk..."
              className={`w-full h-10 pl-9 ${searchQuery ? 'pr-9' : 'pr-0 not-focus:cursor-pointer not-focus:placeholder-transparent'} bg-white border border-[#E5DDD2] rounded-xl text-base text-[#262320] placeholder-[#746B60] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600`}
            />
            {searchQuery && (
              <button type="button" onClick={() => onSearchChange('')} aria-label="Hapus pencarian" className="absolute right-0 inset-y-0 w-9 flex items-center justify-center text-[#6B635A] hover:text-[#262320] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Kategori: deretan tombol bila muat, selain itu satu pilihan. */}
          <div className="relative max-sm:flex-1 max-sm:group-has-[input:focus]:hidden shrink-0 min-[1440px]:hidden">
            <select
              aria-label="Kategori"
              value={shown}
              onChange={(e) => onSelectCategory(e.target.value === ALL ? null : e.target.value)}
              className={`h-10 w-full sm:w-[160px] pl-3 pr-8 appearance-none truncate rounded-xl border text-base sm:text-sm font-semibold cursor-pointer ${shown ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-[#E5DDD2] bg-white text-[#262320]'} ${FOCUS}`}
            >
              <option value="" disabled hidden>Kategori</option>
              <option value={ALL} className="bg-white text-[#262320]">Semua</option>
              {categories.map((cat) => <option key={cat.id} value={cat.id} className="bg-white text-[#262320]">{cat.name}</option>)}
            </select>
            <ChevronDown className={`absolute right-2.5 inset-y-0 my-auto w-4 h-4 pointer-events-none ${shown ? 'text-white' : 'text-[#6B635A]'}`} aria-hidden="true" />
          </div>
          <nav aria-label="Kategori" className="max-[1439px]:hidden min-w-0 flex gap-1.5 overflow-x-auto scrollbar-none">
            {[{ id: ALL, name: 'Semua Produk' }, ...categories].map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-current={shown === cat.id || undefined}
                onClick={() => onSelectCategory(cat.id === ALL ? null : cat.id)}
                className={`h-10 px-2.5 shrink-0 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${shown === cat.id ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-[#E5DDD2] bg-white text-[#4B453F] hover:bg-[#EDE6DC]'}`}
              >
                {cat.name}
              </button>
            ))}
          </nav>
        </div>

        {/* Di HP, akun, WhatsApp, dan keranjang ada di menu bawah; reseller ada di "Tentang toko". */}
        {customer ? (
          <Menu
            label="Akun saya"
            className="max-sm:hidden shrink-0"
            place="top-full right-0 mt-2 origin-top-right w-48 p-1.5"
            buttonClass={`${ACTION} ${profileOpen ? 'border-emerald-600 bg-white' : 'border-[#E5DDD2] bg-white hover:bg-[#EDE6DC]'} text-[#262320]`}
            trigger={<>
            <User className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="max-lg:hidden max-w-[110px] truncate">{customer.name}</span>
            {customer.is_reseller && <span className="max-lg:hidden px-1.5 py-0.5 rounded-md bg-amber-100 text-[10px] text-amber-900">Reseller</span>}
              <ChevronDown className="w-4 h-4 shrink-0 text-[#6B635A]" aria-hidden="true" />
            </>}
          >
            <button type="button" onClick={onToggleProfile} className={ITEM}>{profileOpen ? 'Kembali ke toko' : 'Profil saya'}</button>
            <button type="button" onClick={onSignOut} className={`${ITEM} text-rose-700`}>Keluar</button>
          </Menu>
        ) : (
          <button type="button" onClick={onLogin} className={`${ACTION} border-[#E5DDD2] bg-white hover:bg-[#EDE6DC] text-emerald-800`}>
            <User className="w-4 h-4 shrink-0" aria-hidden="true" />
            Masuk
          </button>
        )}
        <button type="button" onClick={onOpenResellerModal} aria-label={resellerLabel} title={resellerLabel} className={`${ACTION} border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900`}>
          <Building2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="max-[1799px]:hidden">{resellerLabel}</span>
        </button>
        <button type="button" onClick={onOpenCart} aria-label={cartCount ? `Keranjang, ${cartCount} barang` : 'Keranjang'} className={`${ACTION} border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white`}>
          <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="max-lg:hidden">Keranjang</span>
          {cartCount > 0 && <span className="min-w-[18px] px-1.5 py-0.5 rounded-full bg-amber-400 text-center text-[10px] text-slate-950 tabular-nums">{cartCount}</span>}
        </button>
      </div>
    </header>
  );
};
