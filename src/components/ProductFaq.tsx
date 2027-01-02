import React, { useEffect, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Faq { id: string; question: string; answer: string }

/** Pasang dengan key={productId}, supaya FAQ produk sebelumnya tidak terbawa. */
export const ProductFaq: React.FC<{ productId: string; headingClass: string }> = ({ productId, headingClass }) => {
  const [faqs, setFaqs] = useState<Faq[]>([]);

  useEffect(() => {
    let closed = false;
    // Gagal dibaca: data kosong, jadi hanya tautan umum yang tampil.
    supabase.from('product_faqs').select('id, question, answer').eq('product_id', productId).eq('is_published', true).order('sort_order').order('id')
      .then(({ data }) => { if (!closed && data) setFaqs(data); });
    return () => { closed = true; };
  }, [productId]);

  return (
    <div>
      {faqs.length > 0 && (
        <>
          <h3 className={headingClass}>Tanya jawab</h3>
          <div className="divide-y divide-slate-100 border-y border-slate-100">
            {faqs.map((faq) => (
              <details key={faq.id} className="group">
                <summary className="min-h-[44px] py-2.5 flex items-center justify-between gap-3 text-sm font-semibold text-slate-800 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 break-words">{faq.question}</span>
                  <ChevronDown className="w-4 h-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <p className="pb-3.5 text-sm text-slate-600 leading-relaxed whitespace-pre-line break-words">{faq.answer}</p>
              </details>
            ))}
          </div>
        </>
      )}
      <a href="/tanya-jawab" target="_blank" rel="noopener" className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline">
        {faqs.length > 0 ? 'Ongkir, pembayaran, dan lainnya' : 'Tanya jawab: ongkir, pembayaran, dan lainnya'}
        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="sr-only">(tab baru)</span>
      </a>
    </div>
  );
};
