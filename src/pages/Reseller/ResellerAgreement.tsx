import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImageUp, Printer } from 'lucide-react';
import { Field } from '../../components/Field';
import { ktpToWatermarkedGray, type MyAgreement } from '../../lib/agreement';
import { customerAuth } from '../../lib/customerAuth';
import { resellerError, tanggal } from '../../lib/reseller';
import { AgreementPaper } from './AgreementPaper';
import type { RunRpc } from './ResellerHistory';
import { SignaturePad } from './SignaturePad';
import { MUTED, PLAIN, PRIMARY, TILE, TITLE, WARN } from './ui';

interface Props { agreement: MyAgreement; logo: string | null; busy: boolean; run: RunRpc }
const CHECK = 'flex items-start gap-3 min-h-11 py-2 text-sm cursor-pointer';
const tidy = (value: string) => value.trim().replace(/\s+/g, ' ');

const Reading: React.FC<{ agreement: MyAgreement; logo: string | null }> = ({ agreement, logo }) => (
  <div role="region" aria-label="Isi perjanjian" tabIndex={0}
    className="max-h-[65vh] overflow-y-auto rounded-xl border border-[#EAE3D8] bg-white p-4 sm:p-6 print:max-h-none print:overflow-visible print:border-0 print:p-0">
    <AgreementPaper agreement={agreement} logo={logo} />
  </div>
);

const DraftForm: React.FC<Props> = ({ agreement: a, logo, busy, run }) => {
  const saved = () => ({ name: a.store.name ?? a.suggested?.name ?? '', owner: a.store.owner ?? '', address: a.store.address ?? a.suggested?.address ?? '', nib: a.store.nib ?? '' });
  const [store, setStore] = useState(saved);
  const [ktp, setKtp] = useState('');
  const [ktpProblem, setKtpProblem] = useState('');
  const [reading, setReading] = useState(false);
  const [signature, setSignature] = useState('');
  const [pad, setPad] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  // Isi perjanjian berganti: persetujuan untuk isi yang lama tidak berlaku lagi.
  const lastHash = useRef(a.text_hash);
  useEffect(() => {
    if (lastHash.current === a.text_hash) return;
    lastHash.current = a.text_hash;
    setAgreed(false);
    setSignature('');
    setPad((n) => n + 1);
  }, [a.text_hash]);

  const complete = !!tidy(store.name) && !!tidy(store.owner) && !!tidy(store.address);
  const stored = tidy(store.name) === (a.store.name ?? '') && tidy(store.owner) === (a.store.owner ?? '') && tidy(store.address) === (a.store.address ?? '') && tidy(store.nib) === (a.store.nib ?? '');
  const field = (key: keyof typeof store) => ({ value: store[key], onValue: (value: string) => setStore((prev) => ({ ...prev, [key]: value })) });

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // supaya foto yang sama bisa dipilih lagi
    if (!file) return;
    setKtpProblem('');
    setReading(true);
    try {
      setKtp(await ktpToWatermarkedGray(file, a.number));
    } catch (error) {
      setKtpProblem((error as Error).message);
    } finally {
      setReading(false);
    }
  };

  const missing = !complete || !stored ? 'Simpan data toko dulu.'
    : !a.text ? 'Teks perjanjian sedang disiapkan ShortTail.'
    : !ktp ? 'Tambahkan foto KTP.'
    : !signature ? 'Bubuhkan tanda tangan.'
    : !agreed || !allowed ? 'Centang kedua persetujuan.' : '';
  const sign = () => {
    if (confirm('Kirim perjanjian yang sudah ditandatangani? Data toko akan terkunci setelah ini.')) {
      void run('my_reseller_sign', { p_number: a.number, p_hash: a.text_hash, p_signature: signature, p_ktp: ktp }, 'Perjanjian terkirim. Menunggu tanda tangan ShortTail.');
    }
  };

  return (
    <>
      {a.fix_reason && <p className={WARN}>Perlu diperbaiki: <strong className="break-words">{a.fix_reason}</strong>. Periksa isiannya, lalu tanda tangani lagi.</p>}
      <section className={TILE} aria-label="Data toko">
        <h2 className={TITLE}>1. Data toko</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Nama toko" maxLength={100} autoComplete="organization" {...field('name')} />
          <Field label="Nama pemilik sesuai KTP" maxLength={100} autoComplete="name" {...field('owner')} />
        </div>
        <Field label="Alamat toko" multiline rows={2} maxLength={300} {...field('address')} />
        <Field label="NIB (boleh kosong)" maxLength={30} inputMode="numeric" {...field('nib')} />
        {stored && complete ? <p className={MUTED}>Data toko tersimpan.</p> : (
          <button type="button" aria-busy={busy} disabled={busy || !complete} className={PRIMARY}
            onClick={() => run('my_reseller_store_save', { p_name: store.name, p_owner: store.owner, p_address: store.address, p_nib: store.nib }, 'Data toko tersimpan')}>Simpan data toko</button>
        )}
      </section>

      <section className={TILE} aria-label="Baca perjanjian">
        <h2 className={TITLE}>2. Baca perjanjian</h2>
        {a.text ? <Reading agreement={a} logo={logo} /> : <p className={MUTED}>{a.ready ? 'Isi perjanjian tampil setelah data toko disimpan.' : 'Perjanjian sedang disiapkan ShortTail. Anda akan melihat ajakan di halaman ini setelah siap.'}</p>}
      </section>

      {a.text && <>
        <section className={TILE} aria-label="Foto KTP">
          <h2 className={TITLE}>3. Foto KTP pemilik toko</h2>
          <p className={MUTED}>Foto diubah menjadi abu-abu dan diberi tulisan penanda di perangkat ini. Foto aslinya tidak dikirim.</p>
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" aria-label="Kamera KTP" />
          <input ref={galleryInput} type="file" accept="image/*" onChange={pick} className="hidden" aria-label="Berkas KTP" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={reading} onClick={() => cameraInput.current?.click()} className={PLAIN}><Camera className="w-4 h-4" aria-hidden="true" />Ambil foto</button>
            <button type="button" disabled={reading} onClick={() => galleryInput.current?.click()} className={PLAIN}><ImageUp className="w-4 h-4" aria-hidden="true" />Pilih dari galeri</button>
          </div>
          <p role="status" className={MUTED}>{reading ? 'Menyiapkan foto…' : ''}</p>
          {ktpProblem && <p role="alert" className="text-sm font-semibold text-rose-700">{ktpProblem}</p>}
          {ktp && <img src={ktp} alt="Foto KTP yang akan dikirim" className="w-full max-w-md rounded-xl border border-[#EAE3D8]" />}
        </section>

        <section className={TILE} aria-label="Tanda tangan">
          <h2 className={TITLE}>4. Tanda tangan pemilik toko</h2>
          <SignaturePad key={pad} onChange={setSignature} />
          <label className={CHECK}><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="w-5 h-5 mt-0.5 shrink-0 accent-emerald-700" />Saya sudah membaca dan setuju dengan isi perjanjian ini.</label>
          <label className={CHECK}><input type="checkbox" checked={allowed} onChange={(e) => setAllowed(e.target.checked)} className="w-5 h-5 mt-0.5 shrink-0 accent-emerald-700" />Saya mengizinkan ShortTail.id menyimpan foto KTP ini hanya untuk perjanjian ini.</label>
          {missing && <p id="kurang-tanda" className={MUTED}>{missing}</p>}
          <button type="button" aria-busy={busy} disabled={busy || !!missing} aria-describedby={missing ? 'kurang-tanda' : undefined} onClick={sign} className={PRIMARY}>Tanda tangani</button>
        </section>
      </>}
    </>
  );
};

const MyKtp: React.FC = () => {
  const [image, setImage] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const show = async () => {
    setProblem('');
    const { data, error } = await customerAuth.rpc('my_reseller_ktp');
    if (error) setProblem(resellerError(error));
    else if (data) setImage(data as string);
    else setProblem('Foto KTP sudah dihapus.');
  };
  return (
    <div className="space-y-2 print:hidden">
      {image ? <img src={image} alt="Foto KTP yang tersimpan" className="w-full max-w-md rounded-xl border border-[#EAE3D8]" />
        : <button type="button" onClick={show} className={PLAIN}>Lihat foto KTP yang tersimpan</button>}
      {problem && <p role="alert" className="text-sm font-semibold text-rose-700">{problem}</p>}
    </div>
  );
};

export const ResellerAgreement: React.FC<Props> = (props) => {
  const { agreement: a, logo } = props;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <h2 className={TITLE}>Perjanjian {a.number}</h2>
        {a.status !== 'draft' && a.text && <button type="button" onClick={() => window.print()} className={PLAIN}><Printer className="w-4 h-4" aria-hidden="true" />Cetak / simpan PDF</button>}
      </div>
      {a.status === 'draft' && <DraftForm key={a.number} {...props} />}
      {a.status === 'paper' && <p className={MUTED}>Perjanjian ini ditandatangani di kertas{a.paper_date && ` pada ${tanggal(a.paper_date)}`}. Salinannya ada pada kedua pihak.</p>}
      {(a.status === 'signed' || a.status === 'done') && <>
        <Reading agreement={a} logo={logo} />
        {a.has_ktp && <MyKtp />}
      </>}
      {a.history.length > 0 && (
        <section className={`${TILE} print:hidden`} aria-label="Perjanjian sebelumnya">
          <h2 className={TITLE}>Perjanjian sebelumnya</h2>
          <ul className="text-sm space-y-1">
            {a.history.map((h) => <li key={h.number}>{h.number}{h.date && ` · ${tanggal(h.date)}`}{h.current && ' · masih berlaku sampai yang baru selesai'}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
};
