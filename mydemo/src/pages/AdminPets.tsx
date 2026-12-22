import QRCode from 'qrcode';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { NewPetForm, PetAvatar, PetEditor } from '../components/PetEditor';
import { btn, ErrorLine, input, Labeled, Modal } from '../components/ui';
import { useAuth } from '../lib/auth';
import { FEATURES, PET_SELECT, PET_TYPES, petError, qrUrl, type LinkType, type Pet } from '../lib/pets';
import { supabase } from '../lib/supabase';
import { appPath } from '../seo/site';

// Anabul semua pelanggan. Di sini admin menentukan anabul mana yang memakai Lost & Found atau Passport.
type AdminPet = Pet & { customers: { name: string; phone: string | null } | null };
interface Owner {
  id: string;
  name: string;
  phone: string | null;
}
const PAGE = 50;

export function AdminPets() {
  const { can } = useAuth();
  const [pets, setPets] = useState<AdminPet[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    // Koma, kurung, dan tanda kutip punya arti khusus di filter PostgREST.
    const term = query.replace(/[,()"\\%*]/g, ' ').trim();
    let request = supabase.from('customer_pets').select(`${PET_SELECT},customers(name,phone)`, { count: 'exact' });
    if (term) {
      const digits = term.replace(/\D/g, '');
      const owners = await supabase
        .from('customers')
        .select('id')
        .or(`name.ilike.%${term}%${digits.length >= 4 ? `,phone_normalized.ilike.%${digits.replace(/^0/, '')}%` : ''}`)
        .limit(200);
      const ids = (owners.data ?? []).map((o) => o.id as string);
      const rules = [`pet_name.ilike.%${term}%`];
      if (/^#?\d{1,12}$/.test(term)) rules.push(`tag_number.eq.${digits}`);
      if (ids.length > 0) rules.push(`customer_id.in.(${ids.join(',')})`);
      request = request.or(rules.join(','));
    }
    const { data, error: e, count } = await request
      .order('created_at', { ascending: false })
      .order('id')
      .range(page * PAGE, page * PAGE + PAGE - 1);
    setError(e ? e.message : null);
    if (e) return;
    setPets((data ?? []) as unknown as AdminPet[]);
    setTotal(count ?? 0);
  }, [query, page]);
  useEffect(() => {
    void load();
  }, [load]);

  const open = pets?.find((p) => p.id === openId);
  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold">Anabul</h1>
        {can('pets.create') && can('customers.view') && (
          <button type="button" onClick={() => setAdding(true)} className={`${btn} bg-comic-yellow`}>
            Tambah anabul
          </button>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(0);
          setQuery(search);
        }}
        className="flex items-end gap-2"
      >
        <Labeled label="Cari nama anabul, nomor tag, pemilik, atau telepon" className="flex-1">
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
        </Labeled>
        <button type="submit" className={`${btn} bg-white`}>
          Cari
        </button>
      </form>
      <ErrorLine message={error} />
      {!pets ? (
        !error && <p role="status">Memuat anabul…</p>
      ) : pets.length === 0 ? (
        <p>{query ? 'Tidak ada yang cocok.' : 'Belum ada anabul. Pelanggan bisa menambahkannya sendiri dari akun mereka.'}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {pets.map((p) => (
            <li key={p.id} className="sketch-card flex flex-col gap-3 p-4">
              <div className="flex items-center gap-3">
                <PetAvatar pet={p} />
                <div className="min-w-0 flex-1">
                  <p translate="no" className="notranslate truncate text-lg font-bold">
                    {p.pet_name}
                  </p>
                  <p className="text-sm">
                    {PET_TYPES[p.pet_type]} · Tag #{p.tag_number}
                  </p>
                  {p.customers && (
                    <p className="truncate text-sm text-ink-muted">
                      {p.customers.name}
                      {p.customers.phone && ` · ${p.customers.phone}`}
                    </p>
                  )}
                </div>
                <button type="button" onClick={() => setOpenId(p.id)} className={`${btn} bg-white`}>
                  {can('pets.update') ? 'Ubah' : 'Lihat'}
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(FEATURES) as LinkType[]).map((type) => (
                  <Feature key={type} pet={p} type={type} onChanged={load} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
      {total > PAGE && (
        <div className="flex items-center gap-3">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className={`${btn} bg-white`}>
            Sebelumnya
          </button>
          <span className="text-sm">
            {page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} dari {total}
          </span>
          <button type="button" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)} className={`${btn} bg-white`}>
            Berikutnya
          </button>
        </div>
      )}
      {open && (
        <Modal title={open.pet_name} onClose={() => setOpenId(null)}>
          <PetEditor key={open.id} pet={open} admin readOnly={!can('pets.update')} onSaved={load} />
          {can('pets.delete') && <DeletePet pet={open} onDeleted={load} onError={setError} />}
        </Modal>
      )}
      {adding && (
        <Modal title="Tambah anabul" onClose={() => setAdding(false)}>
          <AddPet
            onCreated={async (id) => {
              setSearch('');
              setQuery('');
              setPage(0);
              await load();
              setAdding(false);
              setOpenId(id);
            }}
          />
        </Modal>
      )}
    </section>
  );
}

function Feature({ pet, type, onChanged }: { pet: AdminPet; type: LinkType; onChanged: () => Promise<void> }) {
  const { can } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const link = pet.pet_public_links.find((l) => l.link_type === type);
  const active = link?.is_active === true;
  const allowed = can('pets.manage_links');

  async function run(fn: 'pet_set_feature' | 'pet_rotate_link', args: Record<string, unknown>) {
    if (!supabase) return;
    setBusy(true);
    const { error: e } = await supabase.rpc(fn, { p_pet_id: pet.id, p_link_type: type, ...args });
    setError(e ? petError(e) : null);
    if (!e) await onChanged();
    setBusy(false);
  }
  function onToggle() {
    if (active && !window.confirm(`Matikan ${FEATURES[type]} untuk ${pet.pet_name}? Tag yang sudah dicetak tidak bisa dibuka sampai diaktifkan lagi. Tautannya tetap sama.`)) return;
    void run('pet_set_feature', { p_active: !active });
  }
  function onRotate() {
    const reason = window.prompt(`Ganti tautan ${FEATURES[type]} untuk ${pet.pet_name}?\n\nSemua tag yang sudah dicetak akan mati selamanya dan harus dicetak ulang. Tulis alasannya untuk melanjutkan.`);
    if (reason === null) return;
    if (reason.trim().length < 3) return setError('Alasan wajib diisi.');
    void run('pet_rotate_link', { p_reason: reason });
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border-2 border-ink/20 p-3 text-sm">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold">
        <span>
          {FEATURES[type]}
          <span className="block font-normal text-ink-muted">{active ? 'Aktif' : link ? 'Dimatikan' : 'Belum aktif'}</span>
        </span>
        <input type="checkbox" role="switch" checked={active} disabled={!allowed || busy} onChange={onToggle} className="size-6 accent-sage" />
      </label>
      <ErrorLine message={error} />
      {link && (
        <div className="flex flex-wrap gap-2">
          {active && (
            <a href={appPath(link.public_path)} target="_blank" rel="noreferrer" className={`${btn} bg-white`}>
              Buka
            </a>
          )}
          <button type="button" onClick={() => setShowQr(true)} className={`${btn} bg-white`}>
            QR
          </button>
          {allowed && (
            <button type="button" disabled={busy} onClick={onRotate} className={`${btn} bg-white text-red-700`}>
              Ganti tautan
            </button>
          )}
        </div>
      )}
      {showQr && link && <QrDialog pet={pet} type={type} path={link.public_path} onClose={() => setShowQr(false)} />}
    </div>
  );
}

function QrDialog({ pet, type, path, onClose }: { pet: AdminPet; type: LinkType; path: string; onClose: () => void }) {
  const url = qrUrl(path);
  const [image, setImage] = useState<string | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!url) return;
    let active = true;
    // Koreksi kesalahan Q: tag di kalung sering tergores.
    const opts = { errorCorrectionLevel: 'Q' as const, margin: 4 };
    Promise.all([QRCode.toDataURL(url, { ...opts, width: 1024 }), QRCode.toString(url, { ...opts, type: 'svg' })]).then(
      ([png, text]) => {
        if (!active) return;
        setImage(png);
        setSvg(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`);
      },
      () => active && setError('QR gagal dibuat.'),
    );
    return () => {
      active = false;
    };
  }, [url]);
  const file = `${type === 'lost_found' ? 'lost-found' : 'passport'}-${pet.tag_number}`;
  return (
    <Modal title={`QR ${FEATURES[type]}`} onClose={onClose}>
      <div className="flex flex-col gap-3 text-sm">
        <p>
          {pet.pet_name} · Tag #{pet.tag_number}
        </p>
        {!url ? (
          <p className="rounded-lg border-2 border-ink bg-comic-yellow p-3">
            QR belum bisa diunduh karena domain untuk QR belum ditentukan. QR yang sudah dicetak tidak bisa diubah, jadi domainnya harus pasti dulu. Isi VITE_QR_BASE_URL dengan domain final, lalu build ulang.
          </p>
        ) : (
          <>
            <ErrorLine message={error} />
            {image && <img src={image} alt={`QR ke ${url}`} className="mx-auto w-full max-w-64" />}
            <p className="break-all font-mono text-xs">{url}</p>
            <div className="flex flex-wrap gap-2">
              {svg && (
                <a href={svg} download={`${file}.svg`} className={`${btn} bg-mint`}>
                  Unduh SVG
                </a>
              )}
              {image && (
                <a href={image} download={`${file}.png`} className={`${btn} bg-white`}>
                  Unduh PNG
                </a>
              )}
              <button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true), () => setError('Tautan tidak bisa disalin. Salin manual dari teks di atas.'))} className={`${btn} bg-white`}>
                {copied ? 'Tersalin' : 'Salin tautan'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function DeletePet({ pet, onDeleted, onError }: { pet: AdminPet; onDeleted: () => Promise<void>; onError: (m: string | null) => void }) {
  async function onClick() {
    const warning = pet.pet_public_links.length > 0 ? ' Tag yang sudah dicetak akan mati selamanya.' : '';
    if (!supabase || !window.confirm(`Hapus ${pet.pet_name} beserta semua riwayatnya?${warning} Ini tidak bisa dibatalkan.`)) return;
    const { error } = await supabase.from('customer_pets').delete().eq('id', pet.id);
    onError(error ? petError(error) : null);
    await onDeleted();
  }
  return (
    <button type="button" onClick={() => void onClick()} className={`${btn} mt-4 bg-white text-red-700`}>
      Hapus anabul
    </button>
  );
}

function AddPet({ onCreated }: { onCreated: (id: string) => Promise<void> }) {
  const [term, setTerm] = useState('');
  const [owners, setOwners] = useState<Owner[] | null>(null);
  const [owner, setOwner] = useState<Owner | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function onSearch(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    const clean = term.replace(/[,()"\\%*]/g, ' ').trim();
    const digits = clean.replace(/\D/g, '').replace(/^0/, '');
    const { data, error: e } = await supabase
      .from('customers')
      .select('id,name,phone')
      .or(`name.ilike.%${clean}%${digits.length >= 4 ? `,phone_normalized.ilike.%${digits}%` : ''}`)
      .order('name')
      .limit(20);
    setError(e ? e.message : null);
    setOwners((data ?? []) as Owner[]);
  }
  if (owner) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm">
          Pemilik: <strong>{owner.name}</strong>
        </p>
        <NewPetForm customerId={owner.id} onCreated={onCreated} onCancel={() => setOwner(null)} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={onSearch} className="flex items-end gap-2">
        <Labeled label="Cari pemilik (nama atau telepon)" className="flex-1">
          <input required value={term} onChange={(e) => setTerm(e.target.value)} className={input} />
        </Labeled>
        <button type="submit" className={`${btn} bg-white`}>
          Cari
        </button>
      </form>
      <ErrorLine message={error} />
      {owners?.length === 0 && <p className="text-sm">Tidak ada pelanggan yang cocok. Tambahkan dulu di menu Pelanggan.</p>}
      <ul className="flex flex-col gap-2">
        {owners?.map((o) => (
          <li key={o.id}>
            <button type="button" onClick={() => setOwner(o)} className={`${btn} w-full justify-start bg-white text-left`}>
              {o.name}
              {o.phone && ` · ${o.phone}`}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
