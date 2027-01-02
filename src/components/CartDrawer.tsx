import React, { useEffect, useState } from 'react';
import { CartItem, Customer } from '../types';
import { formatRupiah, formatDisplayPhone, maskPhoneNumber, maskAddress } from '../lib/utils';
import { itemLabel } from '../lib/custom3d/rules';
import { cartTotal, stockLeft } from '../lib/cart3d';
import { X, Trash2, Plus, Minus, ShoppingBag, MapPin, User, ArrowRight, Store } from 'lucide-react';
import { Field } from './Field';
import { Sheet } from './Sheet';
import { PointsInvite, PointsOffer } from './Points';
import { cutNow, minSpend, rewardEffect, type MyPoints, type Program, type Reward } from '../lib/points';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  /** Saran produk saat keranjang kosong. */
  picks?: React.ReactNode;
  /** Null = tamu: checkout membuka halaman login. */
  customer: Customer | null;
  onUpdateQuantity: (cartItemId: string, delta: number) => void;
  onRemoveItem: (cartItemId: string) => void;
  onClearCart: () => void;
  onCheckout: (notes: string, reward: Reward | null) => Promise<void>;
  /** Null = program poin tidak berlaku untuk pelanggan ini. */
  points: MyPoints | null;
  program: Program | null;
  /** Nama yang disapa di kartu poin. */
  nickname: string;
  submitting: boolean;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cart,
  picks,
  customer,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onCheckout,
  submitting,
  points,
  program,
  nickname,
}) => {
  const [orderNotes, setOrderNotes] = useState('');
  const [picked, setPicked] = useState<Reward | null>(null);
  const [notice, setNotice] = useState('');

  const totalAmount = cartTotal(cart);
  // Dicari lagi di data terbaru: poin, belanja, atau daftar hadiahnya bisa berubah sesudah dipilih.
  const fresh = points?.rewards.find((r) => r.id === picked?.id && r.points <= points.points);
  const reward = fresh && totalAmount >= minSpend(fresh, points!) ? fresh : null;
  const dropped = !!picked && !reward;
  useEffect(() => {
    if (!dropped) return;
    setNotice(cart.length && fresh ? `${fresh.name} dilepas karena belanja kurang dari ${formatRupiah(minSpend(fresh, points!))}. Poin tidak berkurang.` : '');
    setPicked(null);
  }, [dropped]);

  if (!isOpen) return null;

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleProcessCheckout = async () => {
    if (cart.length === 0) return;
    await onCheckout(orderNotes, reward);
  };

  return (
    <Sheet
      label="Keranjang Belanja"
      onClose={onClose}
      busy={submitting}
      wide={{ place: 'justify-end', panel: 'sm:max-w-md sm:h-full', from: { x: '100%' }, transition: { type: 'spring', damping: 25, stiffness: 200 } }}
    >
          {/* Cart Header */}
          <div data-gagang className="p-4 max-sm:pt-0 sm:p-5 border-b border-slate-200 flex items-center justify-between sm:bg-slate-50/80 max-sm:touch-none">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold">
                <ShoppingBag className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900 text-base">Keranjang Belanja</h2>
                <p className="text-xs text-slate-500">{totalItems} Item Dipilih</p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 divide-y divide-slate-100">
            {cart.length === 0 ? (
              <div className="text-center py-8 px-1 space-y-3">
                <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-300 flex items-center justify-center mx-auto">
                  <ShoppingBag className="w-8 h-8" />
                </div>
                <h3 className="font-bold text-slate-700 text-base">Keranjang Anda Kosong</h3>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Silakan pilih produk favorit Anda di katalog untuk menambahkannya ke keranjang.
                </p>
                {picks && <div className="pt-5">{picks}</div>}
              </div>
            ) : (
              <>
                {/* Items loop */}
                <div className="space-y-3">
                  {cart.map((item) => {
                    const itemPrice = item.selectedVariant
                      ? Number(item.selectedVariant.price_adjustment)
                      : Number(item.product.base_price);
                    const itemImg = item.selectedVariant?.variant_image_url || item.product.main_image_url;
                    const label = itemLabel(item.selectedVariant?.variant_name, item.customization);
                    const spokenName = item.customization?.name || item.product.name;

                    return (
                      <div
                        key={item.id}
                        className="flex items-center space-x-3 bg-slate-50/80 p-3 rounded-2xl border border-slate-100"
                      >
                        {/* Thumbnail */}
                        <div className="w-14 h-14 bg-white rounded-xl border border-slate-200/80 flex items-center justify-center shrink-0 overflow-hidden p-1">
                          {itemImg ? (
                            <img
                              src={itemImg}
                              alt={item.product.name}
                              className="object-contain w-full h-full"
                            />
                          ) : (
                            <ShoppingBag className="w-6 h-6 text-slate-300" />
                          )}
                        </div>

                        {/* Product details */}
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-slate-800 text-xs sm:text-sm truncate">
                            {item.product.name}
                          </h4>
                          {label && (
                            <div className="text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-200/60 px-1.5 py-0.5 rounded-md inline-block mt-0.5">
                              {item.selectedVariant ? 'Varian: ' : ''}{label}
                            </div>
                          )}
                          <div className="text-xs font-semibold text-slate-900 mt-0.5">
                            {formatRupiah(itemPrice)}
                          </div>
                        </div>

                        {/* Tambahan mengikuti jumlah tag pemiliknya */}
                        {item.parentId ? (
                          <span className="text-xs font-bold text-slate-700 shrink-0 px-2">x{item.quantity}</span>
                        ) : (<>
                        {/* Qty Controls */}
                        <div className="flex items-center space-x-1.5 shrink-0 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
                          <button
                            onClick={() => onUpdateQuantity(item.id, -1)}
                            aria-label={`Kurangi jumlah ${spokenName}`}
                            className="w-6 h-6 text-slate-600 hover:bg-slate-100 rounded-md flex items-center justify-center font-bold cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center font-bold text-xs text-slate-900">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => onUpdateQuantity(item.id, 1)}
                            aria-label={`Tambah jumlah ${spokenName}`}
                            disabled={stockLeft(cart, item) <= 0}
                            className="w-6 h-6 text-slate-600 hover:bg-slate-100 rounded-md flex items-center justify-center font-bold cursor-pointer disabled:opacity-30"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Remove Button */}
                        <button
                          onClick={() => onRemoveItem(item.id)}
                          className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg transition-colors cursor-pointer"
                          title="Hapus item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        </>)}
                      </div>
                    );
                  })}
                </div>

                {/* Customer Shipping Address Preview */}
                {customer && <div className="pt-4 space-y-3">
                  <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 flex items-center space-x-1">
                        <User className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Data Pemesan</span>
                      </span>
                      <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md">
                        Terverifikasi
                      </span>
                    </div>

                    <div className="text-xs text-slate-700 space-y-1 bg-white p-2.5 rounded-xl border border-emerald-100">
                      <div className="font-bold text-slate-900">{customer.name}</div>
                      <div className="text-slate-600 font-mono">{maskPhoneNumber(customer.phone)}</div>
                      <div className="text-slate-500 text-[11px] flex items-start space-x-1 mt-1">
                        <MapPin className="w-3 h-3 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          {maskAddress(customer.address)}, {customer.city}, {customer.province} {customer.postcode || ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Order Notes input */}
                  <div>
                    <Field label="Catatan pesanan (opsional)" multiline rows={3} value={orderNotes} onValue={setOrderNotes} placeholder="Contoh: Titip di satpam, bungkus rapi ya kak..." />
                  </div>
                </div>}
              </>
            )}
          </div>

          {/* Cart Footer / Checkout Button */}
          {cart.length > 0 && (
            <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0 max-h-[65%] overflow-y-auto">
              {customer && points && <PointsOffer mine={points} spend={totalAmount} name={nickname} picked={reward} notice={notice} disabled={submitting} onPick={(r) => { setPicked(r); setNotice(''); }} />}
              {!customer && program && <PointsInvite program={program} />}
              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal ({totalItems} item)</span>
                  <span className="font-semibold text-slate-900">{formatRupiah(totalAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Sumber Pesanan</span>
                  <span className="font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded text-[10px]">
                    WebStore
                  </span>
                </div>
                {reward && points && (
                  <>
                    <div className="flex justify-between gap-3 text-emerald-700">
                      <span className="break-words min-w-0">{reward.name}</span>
                      <span className="font-semibold whitespace-nowrap">{rewardEffect(reward)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sisa poin</span>
                      <span className="font-semibold text-slate-900">{(points.points - reward.points).toLocaleString('id-ID')}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                  <span>Total Pembayaran</span>
                  <span className="text-emerald-700">{formatRupiah(Math.max(0, totalAmount - cutNow(reward)))}</span>
                </div>
              </div>

              <button
                onClick={handleProcessCheckout}
                disabled={submitting}
                aria-busy={submitting}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold rounded-2xl text-sm shadow-md shadow-emerald-200 transition-all flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <span>Memproses Pesanan...</span>
                  </>
                ) : (
                  <>
                    <span>{customer ? 'Proses Checkout Sekarang' : 'Masuk untuk Checkout'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          )}
    </Sheet>
  );
};
