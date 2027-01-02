import React, { useEffect, useRef, useState } from 'react';
import { CartItem, Product, ProductVariant } from '../types';
import { formatRupiah } from '../lib/utils';
import { variantLeft } from '../lib/cart3d';
import { cleanTagName, joinLines, partColors, pickVariant, fitTagName, TAG_SAMPLES, typingTagName, variantColors, type Customization, type Product3D, type SampleKind } from '../lib/custom3d/rules';
import { TagPreview } from '../lib/custom3d/TagPreview';
import { Check, ChevronRight, MessageSquare, Smartphone, Share2, ShoppingBag, X } from 'lucide-react';
import { Field } from './Field';
import { ProductFaq } from './ProductFaq';
import { TagSample } from './TagSample';
import { useBackClose } from '../lib/backClose';

interface Custom3DModalProps {
  product: Product;
  title: string;
  setting: Product3D;
  modelUrl: string;
  cart: CartItem[];
  /** Anabul pertama di profil. */
  petName?: string;
  onAdd: (variant: ProductVariant | undefined, customization: Customization, addons: ProductVariant[]) => void;
  onOpenWhatsAppChat: (product: Product) => void;
  onClose: () => void;
}

export const Custom3DModal: React.FC<Custom3DModalProps> = ({ product, title, setting, modelUrl, cart, petName = '', onAdd, onOpenWhatsAppChat, onClose }) => {
  const { config } = setting;
  // Produk tanpa varian memakai kunci 'base'.
  const options: { id: string; variant?: ProductVariant }[] = product.has_variants
    ? (product.variants || []).map((variant) => ({ id: variant.id, variant }))
    : [{ id: 'base' }];
  const colored = options.filter((o) => variantColors(config, o.id));
  const ids = colored.map((o) => o.id);
  const addons = options.flatMap((o) => {
    const s = config.variants[o.id];
    return o.variant && s && 'addon' in s ? [o.variant] : [];
  });
  const left = (variant?: ProductVariant) => variantLeft(cart, product, variant);

  // Selama belum disentuh pelanggan, kolom nama mengikuti nama anabul di profil.
  const [typed, setTyped] = useState<[string, string] | null>(null);
  const [name, name2] = typed ?? fitTagName(petName, config.maxLetters, !!setting.two_line_size_pct);
  const fromProfile = !typed && !!name;
  const [sample, setSample] = useState<SampleKind | null>(null);
  const kinds = TAG_SAMPLES.filter((s) => setting[s.show] !== false).map((s) => s.kind);
  const sampleButton = useRef<HTMLButtonElement>(null);
  const closeSample = () => { setSample(null); sampleButton.current?.focus(); };
  const [optionId, setOptionId] = useState(() => (colored.find((o) => left(o.variant) > 0) || colored[0]).id);
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  useBackClose(true, onClose);

  // Fokus ke layar, bukan ke kolom nama: di HP papan ketik akan menutupi model.
  useEffect(() => { dialog.current?.focus(); }, []);

  // Link admin ?contoh= dibuka sekali, sesudah jendela ini tercatat, supaya Kembali menutup contohnya dulu.
  useEffect(() => {
    const url = new URL(window.location.href);
    const asked = kinds.find((k) => k === url.searchParams.get('contoh'));
    if (!url.searchParams.has('contoh')) return;
    url.searchParams.delete('contoh');
    window.history.replaceState(window.history.state, '', url);
    if (asked) setSample(asked);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (sample) closeSample(); else onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sample]);

  const option = colored.find((o) => o.id === optionId);
  const colors = variantColors(config, optionId) || {};
  const tagName = joinLines(cleanTagName(name, config.maxLetters), cleanTagName(name2, config.maxLetters));
  const stock = option ? left(option.variant) : 0;
  const chosenAddons = addons.filter((a) => addonIds.includes(a.id) && left(a) > 0);
  const price = Number(option?.variant ? option.variant.price_adjustment : product.base_price)
    + chosenAddons.reduce((sum, a) => sum + Number(a.price_adjustment), 0);
  const ready = !!tagName && stock > 0;

  return (
    <>
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Custom 3D" className="bg-white rounded-t-3xl sm:rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200/80 outline-none max-h-[94dvh] flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug line-clamp-2 break-words">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Tutup Custom 3D" className="w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) onAdd(option?.variant, { name: tagName, model: setting.model_version, colors }, chosenAddons);
          }}
          className="flex flex-col min-h-0 flex-1"
        >
          <div className="p-4 sm:p-6 grid sm:grid-cols-2 gap-5 overflow-y-auto min-h-0 flex-1">
            <div>
              <TagPreview
                modelUrl={modelUrl} config={config} name={tagName} colors={colors} printWidth={setting.print_width_mm}
                twoLine={{ size: setting.two_line_size_pct, shift: setting.two_line_shift_mm }}
                fallbackImage={option?.variant?.variant_image_url || product.main_image_url}
                className="h-56 sm:h-80 bg-slate-100 rounded-2xl border border-slate-200/70 text-slate-600"
              />
              <p className="text-[11px] text-slate-500 text-center mt-1.5">Geser untuk memutar. Warna hasil cetak bisa sedikit berbeda dari layar.</p>
              {kinds.length > 0 && (
                <button
                  ref={sampleButton} type="button" onClick={() => setSample(kinds[0])}
                  className="mt-3 w-full min-h-12 px-3.5 py-2 rounded-2xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-sm font-bold text-left flex items-center gap-2.5 cursor-pointer"
                >
                  <Smartphone className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span className="flex-1">Lihat yang muncul saat tag ditempel ke HP</span>
                  <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="space-y-5">
              <div>
                <div className="relative">
                  <Field
                    id="nama-anabul" label="Nama anabul" value={name} placeholder="Tulis nama di sini" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                    onValue={(value) => setTyped([typingTagName(value, config.maxLetters), name2])}
                    className="font-bold tracking-wide"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1.5 text-xs font-bold text-slate-500 tabular-nums">{name.length}/{config.maxLetters}</span>
                </div>
                {!!setting.two_line_size_pct && (
                  <div className="mt-3">
                    <div className="relative">
                      <Field
                        id="nama-anabul-2" label="Baris kedua (opsional)" value={name2} placeholder="Kosongkan bila satu baris" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                        onValue={(value) => setTyped([name, typingTagName(value, config.maxLetters)])}
                        className="font-bold tracking-wide"
                      />
                      <span className="pointer-events-none absolute right-3.5 top-1.5 text-xs font-bold text-slate-500 tabular-nums">{name2.length}/{config.maxLetters}</span>
                    </div>
                  </div>
                )}
                {fromProfile && (
                  <p className="text-xs text-emerald-800 mt-1.5 break-words">
                    {[name, name2].filter(Boolean).join(' ') === petName.toUpperCase()
                      ? 'Nama dari profil Anda. Ganti kalau tag ini untuk anabul lain.'
                      : `Nama di profil: ${petName}. Disesuaikan dengan tag ini (paling banyak ${config.maxLetters} huruf per baris, hanya A–Z dan angka). Ubah bila perlu.`}
                  </p>
                )}
                <p className="text-[11px] text-slate-500 mt-1">Huruf A–Z, angka, dan spasi. Periksa ejaannya; nama dicetak persis seperti ini.</p>
              </div>

              {config.customerParts.map((partId) => {
                // Dengan satu part saja, nama part dari admin tidak menambah kejelasan.
                const label = config.customerParts.length > 1 ? `Warna ${config.parts.find((p) => p.id === partId)?.label || partId}` : 'Warna';
                return (
                  <fieldset key={partId}>
                    <legend className="text-xs font-black text-slate-800 mb-2">{label}</legend>
                    <div className="flex flex-wrap gap-2">
                      {partColors(config, partId, ids).map((color) => {
                        const target = colored.find((o) => o.id === pickVariant(config, optionId, partId, color, ids));
                        const available = !!target && left(target.variant) > 0;
                        const pressed = colors[partId] === color;
                        const text = target ? target.variant?.variant_name || 'Standar' : 'Tidak tersedia';
                        return (
                          <button
                            key={color} type="button" aria-label={`${label} ${text}`} aria-pressed={pressed}
                            disabled={!available} onClick={() => target && setOptionId(target.id)}
                            className={`min-h-[44px] pl-2 pr-3 py-1.5 rounded-xl border flex items-center gap-2 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              pressed ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/30' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                            }`}
                          >
                            <span className="w-6 h-6 rounded-full border border-slate-300 shrink-0" style={{ background: color }} />
                            <span>{text}{target && !available ? ' (habis)' : ''}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}

              {addons.length > 0 && (
                <fieldset>
                  <legend className="text-xs font-black text-slate-800 mb-1">Tambahan</legend>
                  {addons.map((a) => (
                    <label key={a.id} className={`flex items-center gap-2.5 min-h-[44px] text-sm font-semibold text-slate-800 ${left(a) > 0 ? 'cursor-pointer' : 'opacity-40'}`}>
                      <input
                        type="checkbox" aria-label={a.variant_name} className="w-5 h-5 accent-emerald-600" disabled={left(a) <= 0} checked={addonIds.includes(a.id)}
                        onChange={(e) => setAddonIds(e.target.checked ? [...addonIds, a.id] : addonIds.filter((id) => id !== a.id))}
                      />
                      <span className="flex-1">{a.variant_name}</span>
                      <span className="font-bold text-emerald-700">+{formatRupiah(Number(a.price_adjustment))}</span>
                    </label>
                  ))}
                </fieldset>
              )}
            </div>

            <div className="sm:col-span-2 pt-4 border-t border-slate-100">
              <h3 className="text-xs font-black text-slate-800 mb-1.5">Deskripsi produk</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {product.description || 'Tidak ada deskripsi tambahan untuk produk ini.'}
              </p>
              <div className="mt-4">
                <ProductFaq key={product.id} productId={product.id} headingClass="text-xs font-black text-slate-800 mb-1.5" />
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/produk/${product.id.slice(0, 8)}`);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="min-h-[44px] px-3.5 rounded-2xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4 text-slate-500" />}
                  <span>{copied ? 'Tersalin!' : 'Salin Link'}</span>
                </button>
                <button
                  type="button" onClick={() => onOpenWhatsAppChat(product)}
                  className="min-h-[44px] px-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <span>Tanya Admin WA</span>
                </button>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
            <div>
              <span className="text-xl font-black text-emerald-700 block leading-tight">{formatRupiah(price)}</span>
              <span className="text-[11px] font-semibold text-slate-500">Stok: {Math.max(0, stock)}</span>
            </div>
            <button
              type="submit" disabled={!ready}
              className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white px-5 py-3.5 rounded-2xl text-sm font-bold cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Tambah ke Keranjang</span>
            </button>
          </div>
        </form>
      </div>
    </div>
    {sample && (
      <TagSample
        setting={setting} productName={product.name} kinds={kinds} start={sample} onClose={closeSample}
        // Halaman aslinya tidak dibatasi jumlah huruf, jadi nama dari profil tampil utuh.
        name={fromProfile ? petName : [name, name2].map((n) => n.trim()).filter(Boolean).join(' ').toLowerCase().replace(/(^| )[a-z]/g, (c) => c.toUpperCase())}
      />
    )}
    </>
  );
};
