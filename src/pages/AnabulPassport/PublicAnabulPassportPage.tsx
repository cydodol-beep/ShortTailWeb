import React, { useState, useEffect } from 'react';
import { 
  MessageSquare, 
  MapPin, 
  ShieldCheck, 
  ExternalLink, 
  Sparkles, 
  Heart,
  Share2,
  Copy,
  Check,
  RefreshCw
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Customer, PetData } from '../../types';
import { normalizePhoneNumber } from '../../lib/utils';
import { detectOneTimeGps, dispatchWhatsAppUrl } from '../../lib/gpsWhatsApp';
import { PetBioSection } from '../../components/PetBioSection';

interface PublicAnabulPassportPageProps {
  brandName?: string;
  storeLogo?: string | null;
}

export const PublicAnabulPassportPage: React.FC<PublicAnabulPassportPageProps> = ({
  brandName = 'ShortTail.id',
  storeLogo,
}) => {
  const [loading, setLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [locationAddress, setLocationAddress] = useState<string>('');
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [gpsAttempted, setGpsAttempted] = useState(false);
  const [preparedWaUrl, setPreparedWaUrl] = useState<string | null>(null);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);
  const [customFinderMessage, setCustomFinderMessage] = useState<string>('');

  // Loaded Pet Data
  const [pet, setPet] = useState<{
    id: string;
    tag_number: number;
    name: string;
    subtitle: string;
    noteText: string;
    photoUrl: string;
    temperamentTitle: string;
    temperamentDesc: string;
    ownerName: string;
    ownerPhone: string;
    owner2Name: string;
    owner2Phone: string;
    vetName: string;
    vetPhone: string;
    microchipId: string;
    ownerAddress?: string;
    custom_wa_template?: string;
    enable_gps_sharing?: boolean;
    passport_enable_gps_sharing?: boolean;
    tagBadgeText?: string;
    textOwnerButtonLabel?: string;
    waCtaButtonLabel?: string;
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
    show_pet_details?: boolean;
  }>({
    id: 'default',
    tag_number: 1,
    name: 'Boss',
    subtitle: 'Hello, my name is',
    noteText: 'Please call my mum! She will be worried',
    photoUrl: '/assets/aistudio/Screenshot_2026-11-08_193920_85dd8fe9.png',
    temperamentTitle: 'I am nervous',
    temperamentDesc: 'Please be gentle with me',
    ownerName: 'Emma',
    ownerPhone: '087888177362',
    owner2Name: 'Sam',
    owner2Phone: '081298765432',
    vetName: 'Main Street Vet Clinic',
    vetPhone: '02195959595',
    microchipId: 'ID-982 000 123 451',
    enable_gps_sharing: false,
    passport_enable_gps_sharing: true,
    tagBadgeText: '',
    textOwnerButtonLabel: '',
    waCtaButtonLabel: '',
    type: '',
    breed: '',
    gender: '',
    weight: '',
    age: '',
    character: '',
    food: '',
    allergic: '',
    loves: '',
    notes: '',
    show_pet_details: false,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const custParam = params.get('cust') || params.get('customer') || params.get('phone');
    const petParam = params.get('pet') || params.get('pet_id') || params.get('tag');

    if (custParam) {
      setLoading(true);

      const fetchCustomerTag = async () => {
        try {
          let data: any = null;
          if (custParam.includes('-')) {
            const res = await supabase.from('customers').select('*').eq('id', custParam).maybeSingle();
            data = res.data;
          } else {
            const normalized = normalizePhoneNumber(custParam);
            const res = await supabase.from('customers').select('*').eq('phone', normalized).maybeSingle();
            data = res.data;
            if (!data && custParam !== normalized) {
              const fallbackRes = await supabase.from('customers').select('*').eq('phone', custParam).maybeSingle();
              data = fallbackRes.data;
            }
          }

          if (data) {
            const cust = data as Customer;
            let rawPets: any[] = [];
            if (Array.isArray(cust.pets)) {
              rawPets = cust.pets;
            } else if (typeof cust.pets === 'string') {
              try {
                const parsed = JSON.parse(cust.pets);
                if (Array.isArray(parsed)) rawPets = parsed;
              } catch {
                rawPets = [];
              }
            }

            let targetPet: any = null;
            if (rawPets.length > 0) {
              if (petParam) {
                targetPet = rawPets.find((p: any, idx: number) => 
                  p.id === petParam ||
                  String(p.tag_number) === petParam ||
                  String(idx + 1) === petParam ||
                  String(idx) === petParam ||
                  (p.name && p.name.toLowerCase() === petParam.toLowerCase())
                );
              }
              if (!targetPet) {
                targetPet = rawPets[0];
              }
            }

            const tagNum = targetPet?.tag_number || 1;
            const photo = targetPet?.photoUrl || targetPet?.photo_url || targetPet?.image_url || '/assets/aistudio/Screenshot_2026-11-08_193920_85dd8fe9.png';
            const dbPetName =
              (typeof targetPet?.name === 'string' && targetPet.name.trim() ? targetPet.name : null) ||
              (typeof targetPet?.pet_name === 'string' && targetPet.pet_name.trim() ? targetPet.pet_name : null) ||
              (typeof targetPet?.nama === 'string' && targetPet.nama.trim() ? targetPet.nama : null) ||
              'Boss';

            setPet({
              id: targetPet?.id || `pet_${tagNum}`,
              tag_number: tagNum,
              name: dbPetName,
              subtitle: targetPet?.subtitle || 'Hello, my name is',
              noteText: targetPet?.noteText || `Please call my owner ${cust.name}!`,
              photoUrl: photo,
              temperamentTitle: targetPet?.temperamentTitle || 'I am nervous',
              temperamentDesc: targetPet?.temperamentDesc || 'Please be gentle with me',
              ownerName: cust.name,
              ownerPhone: cust.phone,
              owner2Name: targetPet?.secondaryContactName || targetPet?.owner2Name || 'Sam',
              owner2Phone: targetPet?.secondaryContactPhone || targetPet?.owner2Phone || '081298765432',
              vetName: targetPet?.vetName || 'Main Street Vet Clinic',
              vetPhone: targetPet?.vetPhone || '02195959595',
              microchipId: targetPet?.microchipId || `ID-982 000 123 45${tagNum}`,
              ownerAddress: `${cust.city || ''}, ${cust.province || ''}`,
              custom_wa_template: targetPet?.custom_wa_template || '',
              enable_gps_sharing: Boolean(targetPet?.enable_gps_sharing),
              passport_enable_gps_sharing:
                targetPet?.passport_enable_gps_sharing === undefined || targetPet?.passport_enable_gps_sharing === null
                  ? true
                  : Boolean(targetPet.passport_enable_gps_sharing),
              tagBadgeText: targetPet?.tagBadgeText || '',
              textOwnerButtonLabel: targetPet?.textOwnerButtonLabel || '',
              waCtaButtonLabel: targetPet?.waCtaButtonLabel || '',
              type: targetPet?.type || targetPet?.species || targetPet?.jenis_hewan || '',
              breed: targetPet?.breed || targetPet?.ras || '',
              gender: targetPet?.gender || targetPet?.sex || targetPet?.jenis_kelamin || '',
              weight: targetPet?.weight || targetPet?.berat || '',
              age: targetPet?.age || targetPet?.usia || '',
              character: targetPet?.character || targetPet?.karakter || '',
              food: targetPet?.food || targetPet?.makanan || '',
              allergic: targetPet?.allergic || targetPet?.allergy || targetPet?.allergies || targetPet?.alergi || '',
              loves: targetPet?.loves || targetPet?.likes || targetPet?.kesukaan || '',
              notes: targetPet?.notes || targetPet?.special_notes || targetPet?.catatan_khusus || targetPet?.catatan || '',
              show_pet_details: Boolean(targetPet?.show_pet_details),
            });
          }
        } catch (err) {
          console.error('Error fetching public pet tag data:', err);
        } finally {
          setLoading(false);
        }
      };

      fetchCustomerTag();
    } else {
      setLoading(false);
    }
  }, []);

  const cleanPhone2 = pet.owner2Phone.replace(/[^0-9]/g, '');
  const cleanVetPhone = pet.vetPhone.replace(/[^0-9]/g, '');

  const getWhatsAppTargetPhone = (phone: string) => {
    let cleaned = phone.replace(/[^0-9]/g, '');
    if (cleaned.startsWith('0')) {
      cleaned = '62' + cleaned.substring(1);
    }
    return cleaned;
  };

  const createWhatsAppMessageText = (coordsAddress?: string) => {
    const loc = coordsAddress || locationAddress;
    if (pet.custom_wa_template && pet.custom_wa_template.trim()) {
      let custom = pet.custom_wa_template
        .replace(/\[nama_anabul\]/gi, pet.name)
        .replace(/\[nama_pemilik\]/gi, pet.ownerName)
        .replace(/\[tag_number\]/gi, String(pet.tag_number));
      const locationPart = loc ? `\n\n📍 *Lokasi penemuan saat ini:* ${loc}` : '';
      return `${custom}${locationPart}`;
    }

    const greeting = `Halo Pawrent, saya ingin menanyakan sesuatu tentang *${pet.name}* (Tag #${pet.tag_number})!`;
    const locationPart = loc ? `\n\n📍 *Lokasi saat ini:* ${loc}` : '';
    const customPart = customFinderMessage.trim() ? `\n\n💬 *Catatan:* "${customFinderMessage.trim()}"` : '';
    const closing = `\n\nMohon segera balas pesan ini atau telepon saya. Terima kasih banyak!`;

    return `${greeting}${locationPart}${customPart}${closing}`;
  };

  const targetWhatsAppNumber = getWhatsAppTargetPhone(pet.ownerPhone);
  const whatsappUrl = `https://wa.me/${targetWhatsAppNumber}?text=${encodeURIComponent(createWhatsAppMessageText())}`;

  // One-time GPS detection & dispatch WhatsApp message (iOS & Android cross-platform)
  const handleSendWhatsAppWithOptionalGPS = (e?: React.MouseEvent) => {
    if (!pet.passport_enable_gps_sharing || locationAddress || gpsAttempted) {
      if (e) e.preventDefault();
      const readyUrl = locationAddress
        ? `https://wa.me/${targetWhatsAppNumber}?text=${encodeURIComponent(createWhatsAppMessageText(locationAddress))}`
        : whatsappUrl;
      const opened = dispatchWhatsAppUrl(readyUrl);
      if (!opened) {
        setPreparedWaUrl(readyUrl);
      }
      return;
    }

    if (e) e.preventDefault();
    setDetectingLocation(true);
    setGpsFeedback(null);

    // Must be invoked synchronously inside user click so iOS Safari & Android WebView preserve gesture token
    detectOneTimeGps((result) => {
      setDetectingLocation(false);
      setGpsAttempted(true);

      let finalUrl = whatsappUrl;
      if (result.success && result.locationText) {
        setLocationAddress(result.locationText);
        finalUrl = `https://wa.me/${targetWhatsAppNumber}?text=${encodeURIComponent(createWhatsAppMessageText(result.locationText))}`;
        setGpsFeedback('✓ Lokasi GPS terlampir! Membuka WhatsApp...');
      } else if (result.reason === 'permission_denied') {
        setGpsFeedback('Akses lokasi tidak diizinkan. Pesan siap dikirim tanpa koordinat GPS.');
      } else if (result.reason === 'insecure_context') {
        setGpsFeedback('Koneksi non-HTTPS tidak mendukung GPS. Pesan siap dikirim tanpa koordinat.');
      } else {
        setGpsFeedback('Sinyal GPS tidak tersedia saat ini. Pesan siap dikirim tanpa koordinat.');
      }

      setPreparedWaUrl(finalUrl);
      dispatchWhatsAppUrl(finalUrl);
    });
  };

  const handleRetryGpsDetection = () => {
    setLocationAddress('');
    setGpsAttempted(false);
    setPreparedWaUrl(null);
    setGpsFeedback(null);
    setDetectingLocation(true);

    detectOneTimeGps((result) => {
      setDetectingLocation(false);
      setGpsAttempted(true);

      let finalUrl = whatsappUrl;
      if (result.success && result.locationText) {
        setLocationAddress(result.locationText);
        finalUrl = `https://wa.me/${targetWhatsAppNumber}?text=${encodeURIComponent(createWhatsAppMessageText(result.locationText))}`;
        setGpsFeedback('✓ Lokasi GPS berhasil dideteksi & dilampirkan!');
      } else {
        setGpsFeedback('Lokasi GPS tetap tidak tersedia. Pastikan izin lokasi browser aktif.');
      }
      setPreparedWaUrl(finalUrl);
    });
  };

  const handleCopyTagUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="min-h-screen bg-[#F0F7FD] flex flex-col justify-between selection:bg-sky-200 font-sans text-slate-800">

      {/* Main View-Only Tag Card */}
      <main className="flex-1 max-w-md w-full mx-auto px-4 py-5 sm:py-7 flex flex-col items-center">
        
        {loading ? (
          <div className="w-full bg-white rounded-3xl p-12 text-center space-y-3 shadow-lg border border-slate-100 my-8">
            <div className="w-10 h-10 border-3 border-[#1E5186] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 font-bold">Memuat Data Tag Darurat Anabul...</p>
          </div>
        ) : (
          /* Physical Tag Container - View-Only (Warm Paper, Terracotta & Sage Theme 3) */
          <div className="w-full bg-[#F7F5F0] rounded-[36px] overflow-hidden shadow-2xl border-4 border-[#FDFBF7] relative flex flex-col">
            
            {/* Paw Print Decorative Background Watermarks */}
            <svg
              viewBox="0 0 36 36"
              className="w-8 h-8 absolute top-5 left-5 text-[#CBC0AE] -rotate-12 pointer-events-none select-none drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]"
              fill="currentColor"
              aria-hidden="true"
            >
              <circle cx="10" cy="11" r="2.6" />
              <circle cx="16.5" cy="8.5" r="2.6" />
              <circle cx="23" cy="10.5" r="2.6" />
              <circle cx="26.5" cy="16" r="2.4" />
              <path d="M18 14.5c-4.3 0-7.5 3.3-7.5 6.8 0 2.4 1.8 4.2 4.2 4.2 1.2 0 2.2-.5 3.3-.5s2.1.5 3.3.5c2.4 0 4.2-1.8 4.2-4.2 0-3.5-3.2-6.8-7.5-6.8z" />
            </svg>
            <svg
              viewBox="0 0 36 36"
              className="w-8 h-8 absolute top-11 right-5 text-[#CBC0AE] rotate-12 pointer-events-none select-none drop-shadow-[0_1px_1px_rgba(255,255,255,0.8)]"
              fill="currentColor"
              aria-hidden="true"
            >
              <circle cx="10" cy="11" r="2.6" />
              <circle cx="16.5" cy="8.5" r="2.6" />
              <circle cx="23" cy="10.5" r="2.6" />
              <circle cx="26.5" cy="16" r="2.4" />
              <path d="M18 14.5c-4.3 0-7.5 3.3-7.5 6.8 0 2.4 1.8 4.2 4.2 4.2 1.2 0 2.2-.5 3.3-.5s2.1.5 3.3.5c2.4 0 4.2-1.8 4.2-4.2 0-3.5-3.2-6.8-7.5-6.8z" />
            </svg>

            {/* Top Header Section */}
            <div className="pt-7 pb-2 text-center px-6 relative z-10">
              {/* Cursive Handwriting Header: "Hello, my name is" */}
              <p 
                className="text-2xl sm:text-[28px] text-[#5C4433] tracking-wide mb-0.5 select-none"
                style={{ fontFamily: "'Caveat', cursive, serif" }}
              >
                {pet.subtitle}
              </p>

              {/* Giant Friendly Pet Name (Strict anti-translate, exact DB value) */}
              <h1
                translate="no"
                className="notranslate text-5xl sm:text-6xl font-black text-[#BE7856] tracking-tight leading-none select-none"
              >
                {pet.name}
              </h1>
            </div>

            {/* Pet Photo Avatar */}
            <div className="relative pt-4 pb-4 flex flex-col items-center justify-center">
              {/* Center Circular Pet Avatar Container (Pure view, no edit controls) */}
              <div className="relative z-10 flex items-center justify-center">
                <div className="relative z-20 w-36 h-36 sm:w-40 sm:h-40 rounded-full border-[5px] border-[#EAE3D7] ring-2 ring-[#C9BCAB] shadow-[0_6px_18px_rgba(92,68,51,0.16)] overflow-hidden bg-[#DED4C4]">
                  <img
                    src={pet.photoUrl}
                    alt={pet.name}
                    className={`w-full h-full object-cover ${
                      pet.photoUrl.includes('Screenshot')
                        ? 'scale-[2.2] object-[50%_33%]'
                        : ''
                    }`}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/assets/aistudio/Screenshot_2026-11-08_193920_85dd8fe9.png';
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Lower Warm Paper Body */}
            <div className="pt-1 pb-2 relative z-10 flex flex-col">
              {/* Direct WhatsApp CTA Button & Pets JSONB Bio Passport (Bio placed above WhatsApp CTA) */}
              <div className="px-5 pb-4 pt-1 relative z-10">
                {/* Pets JSONB Bio & Care Passport (Always displayed by default on Anabul Passport) */}
                <PetBioSection pet={pet} isOwnerMode={false} />

                {/* Direct WhatsApp CTA Button Highlight Card (Sending WhatsApp message to owner) */}
                <div className="mt-3 bg-[#FCFBF8] rounded-2xl p-4 border border-[#E4DDD0] shadow-[0_6px_18px_rgba(92,68,51,0.08)] space-y-3">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#3B2A1E]">
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#C68642]" />
                      Kirim Pesan WhatsApp ke Pemilik
                    </span>
                  </div>

                  {/* Primary Direct WhatsApp CTA Button -> Native <a> once GPS is off/resolved/attempted */}
                  {(!pet.passport_enable_gps_sharing || locationAddress || gpsAttempted) ? (
                    <a
                      href={preparedWaUrl || whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3 px-4 bg-[#768E75] hover:bg-[#647B63] active:bg-[#556A54] text-white font-extrabold text-sm rounded-2xl shadow-[0_4px_12px_rgba(90,115,88,0.28)] border border-[#688067] transition-all flex items-center justify-center gap-2.5 cursor-pointer text-center"
                    >
                      <MessageSquare className="w-4 h-4 shrink-0" />
                      <span>
                        {pet.waCtaButtonLabel?.trim()
                          ? pet.waCtaButtonLabel.replace(/\[nama_anabul\]/gi, pet.name)
                          : 'Contact my Owner'}
                      </span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSendWhatsAppWithOptionalGPS}
                      disabled={detectingLocation}
                      className="w-full py-3 px-4 bg-[#768E75] hover:bg-[#647B63] active:bg-[#556A54] text-white font-extrabold text-sm rounded-2xl shadow-[0_4px_12px_rgba(90,115,88,0.28)] border border-[#688067] transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-75 text-center"
                    >
                      {detectingLocation ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin text-white shrink-0" />
                          <span>Mendeteksi Lokasi GPS & Membuka WhatsApp...</span>
                        </>
                      ) : (
                        <>
                          <MessageSquare className="w-4 h-4 shrink-0" />
                          <span>
                            {pet.waCtaButtonLabel?.trim()
                              ? pet.waCtaButtonLabel.replace(/\[nama_anabul\]/gi, pet.name)
                              : 'Contact my Owner'}
                          </span>
                        </>
                      )}
                    </button>
                  )}

                  <div className="flex flex-col items-center gap-1.5">
                    {pet.passport_enable_gps_sharing && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1 border ${
                          locationAddress
                            ? 'text-[#355234] bg-[#E5EDE4] border-[#C6D6C4]'
                            : 'text-[#4A3728] bg-[#E8DFD1] border-[#D7CBB8]'
                        }`}>
                          <MapPin className={`w-3 h-3 ${locationAddress ? 'text-[#4E734C]' : 'text-[#8C5A3C]'}`} />
                          <span>{locationAddress ? 'Lokasi GPS Terlampir ✓' : 'One-Time GPS Sharing Aktif'}</span>
                        </span>
                        {gpsAttempted && !locationAddress && !detectingLocation && (
                          <button
                            type="button"
                            onClick={handleRetryGpsDetection}
                            className="text-[10px] text-[#8C5A3C] hover:text-[#4A3728] underline font-semibold cursor-pointer"
                          >
                            Deteksi ulang GPS
                          </button>
                        )}
                      </div>
                    )}

                    {gpsFeedback && (
                      <p className="text-[10px] text-[#4A3728] bg-[#F2ECE2] border border-[#DDD3C3] px-2.5 py-1 rounded-lg text-center font-medium">
                        {gpsFeedback}
                      </p>
                    )}

                    <p className="text-[11px] text-[#5C4B3E] text-center leading-relaxed">
                      Pesan Anda akan langsung terbuka di Whatsapp nomor Pemilik <strong className="text-[#3B2A1E]">{pet.ownerPhone}</strong>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Strip: "TAP. CONNECT. GET ME HOME." */}
            <div className="bg-[#9F4716] text-[#FDFBF7] py-3.5 px-4 text-center text-[11px] sm:text-xs font-extrabold uppercase tracking-widest flex items-center justify-center gap-2.5 select-none">
              <svg viewBox="0 0 36 36" className="w-3.5 h-3.5 text-[#E8D5C4]" fill="currentColor" aria-hidden="true">
                <circle cx="10" cy="11" r="2.6" />
                <circle cx="16.5" cy="8.5" r="2.6" />
                <circle cx="23" cy="10.5" r="2.6" />
                <circle cx="26.5" cy="16" r="2.4" />
                <path d="M18 14.5c-4.3 0-7.5 3.3-7.5 6.8 0 2.4 1.8 4.2 4.2 4.2 1.2 0 2.2-.5 3.3-.5s2.1.5 3.3.5c2.4 0 4.2-1.8 4.2-4.2 0-3.5-3.2-6.8-7.5-6.8z" />
              </svg>
              <span>TAP. CONNECT. GET ME HOME.</span>
              <svg viewBox="0 0 36 36" className="w-3.5 h-3.5 text-[#E8D5C4]" fill="currentColor" aria-hidden="true">
                <circle cx="10" cy="11" r="2.6" />
                <circle cx="16.5" cy="8.5" r="2.6" />
                <circle cx="23" cy="10.5" r="2.6" />
                <circle cx="26.5" cy="16" r="2.4" />
                <path d="M18 14.5c-4.3 0-7.5 3.3-7.5 6.8 0 2.4 1.8 4.2 4.2 4.2 1.2 0 2.2-.5 3.3-.5s2.1.5 3.3.5c2.4 0 4.2-1.8 4.2-4.2 0-3.5-3.2-6.8-7.5-6.8z" />
              </svg>
            </div>

          </div>
        )}

        {/* Footer Credit & Store Links */}
        <div className="mt-6 text-center space-y-2 text-xs text-slate-500">

          <p className="text-[11px] text-slate-400">
            Layanan Anabul Passport dipersembahkan oleh{' '}
            <a
              href="https://shorttail.id"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold underline hover:text-[#1E5186] transition-colors"
            >
              ShortTail.id
            </a>
          </p>
        </div>

      </main>

    </div>
  );
};
