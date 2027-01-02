import React from 'react';
import { Building2, MessageSquare, ShoppingBag, Store, User } from 'lucide-react';

interface BottomNavProps {
  profileOpen: boolean;
  cartCount: number;
  onShop: () => void;
  resellerMember: boolean;
  onReseller: () => void;
  onCart: () => void;
  onChat: () => void;
  onAccount: () => void;
  /** Null = program poin tidak berlaku. */
  points: number | null;
}

/** Menu bawah, hanya di HP. Bersembunyi saat mengetik dan saat baris Simpan tampil (lihat index.css). */
export const BottomNav: React.FC<BottomNavProps> = ({ profileOpen, cartCount, onShop, resellerMember, onReseller, onCart, onChat, onAccount, points }) => {
  const items = [
    { label: 'Toko', Icon: Store, onClick: onShop, current: !profileOpen },
    { label: resellerMember ? 'Reseller' : 'Jadi Reseller', Icon: Building2, onClick: onReseller },
    { label: 'Keranjang', Icon: ShoppingBag, onClick: onCart, count: cartCount, unit: 'barang' },
    { label: 'Tanya', Icon: MessageSquare, onClick: onChat },
    { label: 'Akun', Icon: User, onClick: onAccount, current: profileOpen, count: points ?? 0, unit: 'poin' },
  ];
  return (
    <nav
      aria-label="Menu utama"
      data-mengambang
      data-menu-bawah
      className="sm:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-[1fr_1.25fr_1.1fr_1fr_1fr] border-t border-[#E5DDD2] bg-white pb-[max(0.375rem,env(safe-area-inset-bottom))]"
    >
      {items.map(({ label, Icon, onClick, current, count, unit }) => (
        <button
          key={label}
          data-tur={label.toLowerCase()}
          type="button"
          onClick={onClick}
          aria-label={count ? `${label}, ${count} ${unit}` : undefined}
          aria-current={current ? 'page' : undefined}
          className={`min-h-14 min-w-0 flex flex-col items-center justify-center gap-1 text-[11px] whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${
            current ? 'font-bold text-emerald-700' : 'font-medium text-[#5C554D]'
          }`}
        >
          <span className="relative">
            <Icon className="w-5 h-5" aria-hidden="true" />
            {!!count && (
              <span className="absolute -top-1.5 left-3 min-w-[18px] rounded-full bg-amber-400 px-1 text-center text-[10px] font-bold leading-[18px] text-slate-950 tabular-nums">
                {count.toLocaleString('id-ID')}
              </span>
            )}
          </span>
          {label}
        </button>
      ))}
    </nav>
  );
};
