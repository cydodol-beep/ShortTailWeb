import { useState } from 'react';
import { productIdFrom, productLink, whatsappLink, type StoreProduct } from '../../lib/store';
import { field, Icon, primaryBtn, StoreDialog } from './parts';

const QUESTIONS = ['Apakah stoknya masih ada?', 'Boleh minta foto aslinya?', 'Berapa lama pengirimannya?', 'Apakah bisa pesan dengan nama anabul saya?'];

export function WhatsAppDialog({ products, productId, onClose }: { products: StoreProduct[]; productId: string | null; onClose: () => void }) {
  const [selected, setSelected] = useState(productId ?? '');
  const [link, setLink] = useState('');
  const [question, setQuestion] = useState('');
  const product = products.find((p) => p.id === selected);
  const message = ['Halo Admin ShortTail.id,', product && `Saya mau tanya soal ${product.name}\n${productLink(product.id)}`, question.trim() || (product ? null : 'saya mau bertanya.')].filter(Boolean).join('\n\n');

  function onLink(value: string) {
    setLink(value);
    try {
      const id = productIdFrom(new URL(value.trim()).searchParams);
      if (id && products.some((p) => p.id === id)) setSelected(id);
    } catch {
      // Belum berupa tautan lengkap.
    }
  }

  return (
    <StoreDialog
      title="Tanya Admin WA"
      onClose={onClose}
      footer={
        <a href={whatsappLink(message)} target="_blank" rel="noreferrer" className={`${primaryBtn} w-full`}>
          <Icon name="chat" />
          Kirim lewat WhatsApp
        </a>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Produk (opsional)
          <select value={selected} onChange={(e) => setSelected(e.target.value)} className={`${field} font-normal`}>
            <option value="">Pertanyaan umum</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Atau tempel tautan produk
          <input type="url" inputMode="url" value={link} onChange={(e) => onLink(e.target.value)} className={`${field} font-normal`} />
        </label>
        <div className="flex flex-col gap-2">
          <span className="text-sm font-semibold">Pertanyaan cepat</span>
          <div className="flex flex-wrap gap-2">
            {QUESTIONS.map((q) => (
              <button key={q} type="button" aria-pressed={question === q} onClick={() => setQuestion(q)} className="min-h-11 rounded-full border border-slate-300 px-4 text-sm hover:bg-slate-100 aria-pressed:border-emerald-600 aria-pressed:bg-emerald-50">
                {q}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Pertanyaan Anda
          <textarea rows={3} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} className={`${field} py-2 font-normal`} />
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Pesan yang akan dikirim</span>
          <p className="whitespace-pre-line break-words rounded-2xl bg-emerald-50 p-3 text-sm">{message}</p>
        </div>
      </div>
    </StoreDialog>
  );
}
