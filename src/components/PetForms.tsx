import React, { useId, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { compressImageFileToDataUrl } from '../lib/storage';
import { Choice, Field, focusFirstError } from './Field';

const DEFAULT_PHOTO = '/assets/aistudio/Screenshot_2026-11-08_193920_85dd8fe9.png';

// Nilai yang disimpan harus sama dengan pilihan di POS (CustomersView).
const KINDS = [
  { value: 'Cat', label: 'Kucing' },
  { value: 'Dog', label: 'Anjing' },
  { value: 'Horse', label: 'Kuda' },
  { value: 'Bird', label: 'Burung' },
  { value: 'Rabbit', label: 'Kelinci' },
  { value: 'Hamster', label: 'Hamster' },
  { value: 'Sugar Glider', label: 'Sugar Glider' },
  { value: 'Reptile', label: 'Reptil' },
  { value: 'Other', label: 'Lainnya' },
];
const GENDERS = [
  { value: 'Male', label: 'Jantan' },
  { value: 'Female', label: 'Betina' },
];

interface PetModalProps {
  title: string;
  subtitle: string;
  saveLabel: string;
  saveColor: string;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSave: (event: React.FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
}

/** Popup formulir anabul: isian bisa digulir, pesan gagal dan tombol Simpan tetap di bawah. */
export const PetModal: React.FC<PetModalProps> = ({ title, subtitle, saveLabel, saveColor, saving, error, onClose, onSave, children }) => {
  const id = useId();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 sm:px-6 py-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-extrabold text-slate-900 text-base break-words">{title}</h3>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="Tutup formulir"
            disabled={saving}
            onClick={onClose}
            className="w-11 h-11 shrink-0 rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center text-sm font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
        <form id={id} noValidate onSubmit={onSave} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs">
          {children}
        </form>
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 sm:px-6 py-3">
          {error && <p role="alert" className="mb-2 text-sm text-rose-700">{error}</p>}
          <button
            type="submit"
            form={id}
            disabled={saving}
            className={`w-full min-h-12 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 ${saveColor}`}
          >
            {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
            <span>{saveLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface NewPet { name: string; noteText: string; temperamentTitle: string; temperamentDesc: string }

export const AddPetModal: React.FC<{ number: number; form: NewPet; onChange: (fields: Partial<NewPet>) => void; saving: boolean; error: string; onClose: () => void; onSave: (event: React.FormEvent<HTMLFormElement>) => void }> = ({ number, form, onChange, saving, error, onClose, onSave }) => {
  const [checked, setChecked] = useState(false);
  return (
    <PetModal
      title={`Tambah Anabul Baru (Tag #${number})`}
      subtitle="Setiap anabul akan memiliki halaman tersendiri"
      saveLabel={`Simpan & Buat Tag Baru #${number}`}
      saveColor="bg-emerald-600 hover:bg-emerald-700"
      saving={saving}
      error={error}
      onClose={onClose}
      onSave={(event) => {
        event.preventDefault();
        setChecked(true);
        if (form.name.trim()) onSave(event);
        else focusFirstError(event.currentTarget);
      }}
    >
      <Field label="Nama anabul baru *" required value={form.name} onValue={(name) => onChange({ name })} placeholder="Contoh: Milo, Luna, Choco..." error={checked && !form.name.trim() ? 'Nama anabul wajib diisi' : ''} />
      <Field label="Pesan Lengkung di Bawah Foto" value={form.noteText} onValue={(noteText) => onChange({ noteText })} />
      <Field label="Temperamen (tebal)" value={form.temperamentTitle} onValue={(temperamentTitle) => onChange({ temperamentTitle })} placeholder="Contoh: Sangat ramah" />
      <Field label="Keterangan" value={form.temperamentDesc} onValue={(temperamentDesc) => onChange({ temperamentDesc })} placeholder="Contoh: Suka dielus lembut" />
    </PetModal>
  );
};

export const PetPhotoField: React.FC<{ name: string; photoUrl: string; onPhoto: (photoUrl: string) => void }> = ({ name, photoUrl, onPhoto }) => {
  const [error, setError] = useState('');
  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (file.size > 10 * 1024 * 1024) { setError('Ukuran foto maksimal 10MB.'); return; }
    try {
      onPhoto(await compressImageFileToDataUrl(file, 640, 0.82));
    } catch {
      setError('Gagal memproses foto. Coba pilih file gambar lain.');
    }
  };
  return (
    <div className="bg-sky-50/60 p-3.5 rounded-2xl border border-sky-100 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-16 h-16 rounded-full border-2 border-white shadow-md overflow-hidden bg-slate-900 shrink-0">
          <img src={photoUrl} alt={name} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).src = DEFAULT_PHOTO; }} />
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          <p className="font-bold text-slate-800 text-xs">Foto profil anabul</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-h-11 px-3 bg-[#1E5186] hover:bg-[#163f68] text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#1E5186] relative">
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Foto</span>
              <input type="file" accept="image/*" className="sr-only" onChange={pick} />
            </label>
            <button type="button" onClick={() => onPhoto(DEFAULT_PHOTO)} title="Kembalikan ke foto bawaan" className="min-h-11 px-3 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold rounded-lg cursor-pointer transition-colors">
              Reset Default
            </button>
          </div>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <Field
        label="Atau tempel URL gambar"
        value={photoUrl.startsWith('data:') ? 'Foto Lokal (Base64)' : photoUrl}
        onValue={(url) => { if (!url.startsWith('Foto Lokal')) onPhoto(url); }}
      />
    </div>
  );
};

interface PetBio { type?: string; breed?: string; gender?: string; weight?: string; age?: string; character?: string; loves?: string; food?: string; allergic?: string; notes?: string }

export const PetBioFields: React.FC<{ pet: PetBio; onChange: (fields: Partial<PetBio>) => void }> = ({ pet, onChange }) => {
  const kind = pet.type || '';
  const kinds = KINDS.some((k) => k.value === kind) ? KINDS : [{ value: kind, label: kind || 'Belum dipilih' }, ...KINDS];
  return (
    <div className="pt-3 border-t border-amber-200/70 space-y-3 [--isian:#9F4716]">
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Jenis hewan" options={kinds} value={kind} onValue={(type) => onChange({ type })} />
        <Field label="Ras" placeholder="Toy Poodle, Persia..." value={pet.breed || ''} onValue={(breed) => onChange({ breed })} />
      </div>
      <Choice label="Kelamin" options={GENDERS} value={pet.gender || ''} onValue={(gender) => onChange({ gender })} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Berat" placeholder="5 kg" value={pet.weight || ''} onValue={(weight) => onChange({ weight })} />
        <Field label="Usia" disabled title="Usia hanya bisa diubah admin" placeholder="Diisi admin" value={pet.age || ''} />
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Karakter" placeholder="Manja, suka main..." value={pet.character || ''} onValue={(character) => onChange({ character })} />
        <Field label="Kesukaan (Loves)" placeholder="Main bola, snack..." value={pet.loves || ''} onValue={(loves) => onChange({ loves })} />
        <Field label="Makanan" placeholder="Royal Canin, raw food..." value={pet.food || ''} onValue={(food) => onChange({ food })} />
        <Field label="Alergi" placeholder="Ayam, susu sapi..." value={pet.allergic || ''} onValue={(allergic) => onChange({ allergic })} />
      </div>
      <Field label="Catatan khusus" multiline rows={3} placeholder="Contoh: Agak sensitif, butuh obat rutin..." value={pet.notes || ''} onValue={(notes) => onChange({ notes })} />
    </div>
  );
};
