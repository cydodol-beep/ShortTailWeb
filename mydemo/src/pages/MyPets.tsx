import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { NewPetForm, petCard, PetAvatar, PetEditor, PetError, petPrimary, petSecondary } from '../components/PetEditor';
import { AuthForm, ProfileForm } from '../components/store/Account';
import { useAuth } from '../lib/auth';
import { isComplete, useProfile } from '../lib/customer';
import { FEATURES, PET_SELECT, PET_TYPES, petError, withLinks, type Pet } from '../lib/pets';
import { supabase } from '../lib/supabase';
import { Seo } from '../seo/Seo';
import { appPath } from '../seo/site';
import { BrandLoader } from '../components/BrandLoader';

// /anabul: pelanggan mengelola profil anabulnya. Lost & Found dan Passport hanya diaktifkan dan diatur oleh admin.
export default function MyPets() {
  const { loading, session } = useAuth();
  const { profile, loading: profileLoading, error, reload } = useProfile(session?.user.id ?? null);
  let body: ReactNode;
  if (loading || (session && profileLoading)) body = <BrandLoader label="Memuat akun…" />;
  else if (!session)
    body = (
      <div className={petCard}>
        <AuthForm next="/anabul" />
      </div>
    );
  else if (error && !profile)
    body = (
      <>
        <PetError message={error} />
        <button type="button" onClick={() => void reload()} className={`${petSecondary} self-start`}>
          Coba lagi
        </button>
      </>
    );
  else if (!isComplete(profile))
    body = (
      <div className={petCard}>
        <ProfileForm profile={profile} onSaved={reload} />
      </div>
    );
  else body = <PetList customerId={profile.id} />;

  return (
    <main className="min-h-dvh aurora px-4 pb-6 pt-[max(1rem,env(safe-area-inset-top))] text-ink">
      <Seo title="Anabul Saya" description="Kelola profil anabul Anda di ShortTail.id." path="/anabul" noindex />
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-extrabold">Anabul Saya</h1>
          <Link to="/" className="inline-flex min-h-12 items-center font-semibold text-green underline">
            Kembali ke toko
          </Link>
        </header>
        {body}
      </div>
    </main>
  );
}

function PetList({ customerId }: { customerId: string }) {
  const [params, setParams] = useSearchParams();
  const [pets, setPets] = useState<Pet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    // Disaring per pelanggan juga di sini: admin boleh membaca semua anabul.
    const { data, error: e } = await supabase.from('customer_pets').select(PET_SELECT).eq('customer_id', customerId).order('created_at').order('id');
    setError(e ? petError(e) : null);
    if (!e) setPets(withLinks((data ?? []) as unknown as Pet[]));
  }, [customerId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!pets)
    return error ? (
      <>
        <PetError message={error} />
        <button type="button" onClick={() => void load()} className={`${petSecondary} self-start`}>
          Coba lagi
        </button>
      </>
    ) : (
      <BrandLoader label="Memuat anabul…" />
    );

  const pet = pets.find((p) => p.id === params.get('id')) ?? pets[0];
  const select = (id: string) => {
    setAdding(false);
    setParams({ id }, { replace: true, preventScrollReset: true });
  };
  const showForm = adding || !pet;

  async function onDelete(p: Pet) {
    if (!supabase || !window.confirm(`Hapus ${p.pet_name} beserta semua riwayatnya? Ini tidak bisa dibatalkan.`)) return;
    const { data, error: e } = await supabase.from('customer_pets').delete().eq('id', p.id).select('id');
    if (e) return setError(petError(e));
    await load();
    if (data.length === 0) setError('Anabul ini tidak bisa dihapus.');
  }

  return (
    <>
      <PetError message={error} />
      {pets.length > 0 && (
        <nav aria-label="Pilih anabul" className="flex flex-wrap gap-2">
          {pets.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={!showForm && p.id === pet.id}
              onClick={() => select(p.id)}
              className={`flex min-h-12 items-center gap-2 rounded-full border-2 bg-white py-2 pl-2 pr-4 font-semibold ${!showForm && p.id === pet.id ? 'border-green text-green' : 'border-line'}`}
            >
              <PetAvatar pet={p} className="size-10" />
              <span translate="no" className="notranslate max-w-40 truncate">
                {p.pet_name}
              </span>
            </button>
          ))}
          <button type="button" onClick={() => setAdding(true)} className={petSecondary}>
            Tambah anabul
          </button>
        </nav>
      )}
      {showForm ? (
        <NewPetForm
          customerId={customerId}
          onCancel={pets.length > 0 ? () => setAdding(false) : undefined}
          onCreated={async (id) => {
            await load();
            select(id);
          }}
        />
      ) : (
        <>
          <section className={`${petCard} flex flex-col gap-4`}>
            <p className="text-sm text-ink-muted">
              {PET_TYPES[pet.pet_type]} · Tag #{pet.tag_number}
            </p>
            <FeatureStatus pet={pet} />
          </section>
          <PetEditor key={pet.id} pet={pet} onSaved={load} />
          {pet.pet_public_links.length === 0 && (
            <button type="button" onClick={() => void onDelete(pet)} className={`${petSecondary} self-start text-red-700`}>
              Hapus anabul ini
            </button>
          )}
        </>
      )}
    </>
  );
}

function FeatureStatus({ pet }: { pet: Pet }) {
  const link = pet.pet_public_links.find((l) => l.is_active);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-bold">Tag QR: {link ? FEATURES[link.link_type] : 'belum aktif'}</p>
        <p className="text-sm text-ink-muted">
          {link ? 'Ingin ganti ke fitur lain? Hubungi admin ShortTail.id. Tag dan QR tetap sama.' : 'Diaktifkan oleh admin ShortTail.id: Lost & Found atau Anabul Passport.'}
        </p>
      </div>
      {link && (
        <a href={appPath(link.public_path)} target="_blank" rel="noreferrer" className={petPrimary}>
          Lihat halaman
        </a>
      )}
    </div>
  );
}
