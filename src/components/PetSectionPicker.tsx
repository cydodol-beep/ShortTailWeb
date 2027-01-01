import type { PetSection } from '../lib/petSections';

/** Pilihan hewan di atas daftar produk. */
export function PetSectionPicker({ sections, value, onPick }: { sections: PetSection[]; value: string | null; onPick: (type: string | null) => void }) {
  return (
    <div role="group" aria-label="Pilih hewan" className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 sm:-mx-6 sm:px-6 py-1">
      {[{ type: null, label: 'Semua', is_active: true }, ...sections].map((s) => (
        <button
          key={s.type ?? 'semua'}
          type="button"
          aria-pressed={value === s.type}
          onClick={() => onPick(s.type)}
          className={`min-h-11 px-4 shrink-0 rounded-xl border text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${value === s.type ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-[#E5DDD2] bg-white text-[#262320] hover:bg-[#F5F1EB]'}`}
        >
          {s.label}
          {!s.is_active && <span className={`ml-2 px-1.5 py-0.5 rounded-md text-[11px] ${value === s.type ? 'bg-white text-[#7A4B00]' : 'bg-amber-100 text-amber-900'}`}>Coming Soon</span>}
        </button>
      ))}
    </div>
  );
}
