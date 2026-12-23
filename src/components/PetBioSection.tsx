import React from 'react';
import {
  PawPrint,
  Sparkles,
  Scale,
  Cake,
  Smile,
  Utensils,
  ShieldAlert,
  Heart,
  StickyNote,
  Edit3,
} from 'lucide-react';

export interface PetBioDetails {
  name: string;
  type?: string;
  breed?: string;
  gender?: string;
  weight?: string;
  age?: string;
  character?: string;
  food?: string;
  allergic?: string;
  loves?: string;
  notes?: string;
}

interface PetBioSectionProps {
  pet: PetBioDetails;
  isOwnerMode?: boolean;
  onOpenEdit?: () => void;
}

const cleanVal = (val?: string | null): string => (typeof val === 'string' ? val.trim() : '');

export const PetBioSection: React.FC<PetBioSectionProps> = ({
  pet,
  isOwnerMode = false,
  onOpenEdit,
}) => {
  const type = cleanVal(pet.type);
  const breed = cleanVal(pet.breed);
  const gender = cleanVal(pet.gender);
  const weight = cleanVal(pet.weight);
  const age = cleanVal(pet.age);
  const character = cleanVal(pet.character);
  const food = cleanVal(pet.food);
  const allergic = cleanVal(pet.allergic);
  const loves = cleanVal(pet.loves);
  const notes = cleanVal(pet.notes);

  const hasIdentity = Boolean(type || breed || gender);
  const hasStats = Boolean(weight || age);
  const hasLifestyle = Boolean(character || loves || food);
  const hasAlerts = Boolean(allergic || notes);
  const hasAnyDetail = hasIdentity || hasStats || hasLifestyle || hasAlerts;

  if (!hasAnyDetail && !isOwnerMode) {
    return null;
  }

  const normalizedGender = gender.toLowerCase();
  const isFemale =
    normalizedGender.includes('female') ||
    normalizedGender.includes('betina') ||
    normalizedGender === 'f' ||
    normalizedGender === 'p';
  const isMale =
    !isFemale &&
    (normalizedGender.includes('male') ||
      normalizedGender.includes('jantan') ||
      normalizedGender === 'm' ||
      normalizedGender === 'l');

  return (
    <div className="mt-3 bg-[#FCFBF8] rounded-2xl p-4 border border-[#E4DDD0] shadow-[0_6px_18px_rgba(92,68,51,0.08)] space-y-3 relative overflow-hidden">
      {/* Subtle Passport Header Accent */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-dashed border-[#DFD5C5]">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EFE7DA] border border-[#DDD0BC] text-[#5C4433] text-[10px] font-black uppercase tracking-wider">
            <PawPrint className="w-3 h-3 text-[#BD7858]" />
            <span>Anabul Passport</span>
          </span>
        </div>
        <span
          className="text-base font-bold text-[#9F4716] leading-none truncate max-w-[160px]"
          style={{ fontFamily: "'Caveat', cursive, serif" }}
        >
          All about <span translate="no" className="notranslate">{pet.name}</span>
        </span>
      </div>

      {!hasAnyDetail ? (
        <div className="rounded-xl border border-dashed border-[#D8CCB8] bg-[#F7F3EB] p-3.5 text-center space-y-2">
          <p className="text-[11px] text-[#6B5645] font-medium leading-relaxed">
            Belum ada detail info anabul (ras, usia, berat, makanan, alergi, atau catatan khusus).
          </p>
          {onOpenEdit && (
            <button
              type="button"
              onClick={onOpenEdit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#BD7858] hover:bg-[#AA6748] text-white text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
            >
              <Edit3 className="w-3 h-3" />
              <span>Lengkapi Bio di Edit Foto/Data</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Identity Tags: Jenis Hewan, Ras/Breed, Jenis Kelamin/Gender */}
          {hasIdentity && (
            <div className="flex flex-wrap items-center gap-1.5">
              {type && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F6EAE3] border border-[#E7CFC1] text-[#8A4426] text-[11px] font-extrabold">
                  <PawPrint className="w-3 h-3 shrink-0" />
                  <span>{type}</span>
                </span>
              )}
              {breed && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F1ECE3] border border-[#DDD3C3] text-[#4A3728] text-[11px] font-extrabold">
                  <Sparkles className="w-3 h-3 text-[#C68642] shrink-0" />
                  <span>{breed}</span>
                </span>
              )}
              {gender && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${
                    isFemale
                      ? 'bg-[#FAEDF0] border-[#ECCAD2] text-[#9A3B52]'
                      : isMale
                        ? 'bg-[#EAF1F6] border-[#C9DAE7] text-[#2B597A]'
                        : 'bg-[#EEF2ED] border-[#CEDCC9] text-[#3E583D]'
                  }`}
                >
                  <span aria-hidden="true">{isFemale ? '♀' : isMale ? '♂' : '✦'}</span>
                  <span>{gender}</span>
                </span>
              )}
            </div>
          )}

          {/* Bento Metric Tiles: Berat (Weight) & Usia (Age) */}
          {hasStats && (
            <div className={`grid gap-2 ${weight && age ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {weight && (
                <div className="bg-[#F6F2EA] border border-[#E5DCCD] rounded-xl px-3 py-2 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-[#E9DFCE] text-[#7D4A2D] flex items-center justify-center shrink-0">
                    <Scale className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#8C7563]">
                      Berat
                    </div>
                    <div className="text-xs font-black text-[#3B2A1E] truncate">{weight}</div>
                  </div>
                </div>
              )}
              {age && (
                <div className="bg-[#F6F2EA] border border-[#E5DCCD] rounded-xl px-3 py-2 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-[#E9DFCE] text-[#7D4A2D] flex items-center justify-center shrink-0">
                    <Cake className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#8C7563]">
                      Usia
                    </div>
                    <div className="text-xs font-black text-[#3B2A1E] truncate">{age}</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Vibe & Lifestyle Cards: Karakter, Kesukaan (Loves), Makanan */}
          {hasLifestyle && (
            <div className="space-y-2">
              {character && (
                <div className="bg-[#FBF4EC] border border-[#EFE0CE] rounded-xl px-3 py-2.5 flex items-start gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-[#BD7858]/15 text-[#9F4716] flex items-center justify-center shrink-0 mt-0.5">
                    <Smile className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#9F5E39]">
                      Karakter &amp; Vibe
                    </div>
                    <p className="text-xs font-bold text-[#3B2A1E] leading-snug break-words">
                      {character}
                    </p>
                  </div>
                </div>
              )}

              {loves && (
                <div className="bg-[#F1F6F0] border border-[#D4E2D2] rounded-xl px-3 py-2.5 flex items-start gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-[#768E75]/20 text-[#476346] flex items-center justify-center shrink-0 mt-0.5">
                    <Heart className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#4E6B4D]">
                      Kesukaan (Loves)
                    </div>
                    <p className="text-xs font-bold text-[#2F422E] leading-snug break-words">
                      {loves}
                    </p>
                  </div>
                </div>
              )}

              {food && (
                <div className="bg-[#FAF6EB] border border-[#E8DEC3] rounded-xl px-3 py-2.5 flex items-start gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-[#E9DEC0] text-[#7D5B26] flex items-center justify-center shrink-0 mt-0.5">
                    <Utensils className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#886A38]">
                      Makanan
                    </div>
                    <p className="text-xs font-bold text-[#3B2A1E] leading-snug break-words">
                      {food}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Safety & Care Highlights: Alergi & Catatan Khusus */}
          {hasAlerts && (
            <div className="space-y-2">
              {allergic && (
                <div className="bg-[#FDF1F1] border border-[#F2CCCC] rounded-xl px-3 py-2.5 flex items-start gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9px] font-black uppercase tracking-wider text-[#B91C1C]">
                      Alergi · Perhatian
                    </div>
                    <p className="text-xs font-extrabold text-[#7F1D1D] leading-snug break-words">
                      {allergic}
                    </p>
                  </div>
                </div>
              )}

              {notes && (
                <div className="bg-[#FFF9E6] border border-[#EEDB9F] rounded-xl px-3 py-2.5 flex items-start gap-2.5 shadow-[0_2px_8px_rgba(180,140,40,0.06)]">
                  <div className="w-6 h-6 rounded-lg bg-[#FEF0C3] text-[#9F4716] flex items-center justify-center shrink-0 mt-0.5">
                    <StickyNote className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[9px] font-black uppercase tracking-wider text-[#9F4716]">
                      Catatan Khusus
                    </div>
                    <p className="text-xs font-bold text-[#4A3728] leading-snug break-words">
                      {notes}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
