import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export type TagKind = 'lost_found' | 'passport';
/** Jenis tag tiap anabul, dicatat admin di POS. undefined = sedang dimuat, null = tidak diketahui. */
export type PetKinds = Map<string, ReadonlySet<TagKind>> | null | undefined;

/** Anabul tanpa catatan tampil di kedua halaman, supaya pelanggan tidak pernah terhalang mengedit datanya. */
export function showsOn(kinds: PetKinds, petId: string, page: TagKind): boolean {
  return kinds?.get(petId)?.has(page) ?? true;
}

export function usePetKinds(customerId?: string): PetKinds {
  const [kinds, setKinds] = useState<PetKinds>(customerId ? undefined : null);
  useEffect(() => {
    if (!customerId) { setKinds(null); return; }
    let current = true;
    setKinds(undefined);
    supabase.rpc('customer_pet_tags', { p_customer: customerId }).then(({ data, error }) => {
      if (!current) return;
      if (error) { console.warn('Jenis tag belum bisa dibaca:', error.message); setKinds(null); return; }
      const map = new Map<string, Set<TagKind>>();
      for (const { pet_id, kind } of data as { pet_id: string; kind: TagKind }[]) map.set(pet_id, (map.get(pet_id) || new Set<TagKind>()).add(kind));
      setKinds(map);
    });
    return () => { current = false; };
  }, [customerId]);
  return kinds;
}

const DEFAULT_NOTE = 'Tolong Hubungi Pemilik Saya !!';
/** Pesan lengkung di bawah foto. Hanya teks otomatis lama yang diganti; tulisan yang pernah diedit dibiarkan. */
export const petNote = (note: string | null | undefined, ownerName: string) =>
  !note?.trim() || note === 'Please call my mum! She will be worried' || note === `Please call my owner ${ownerName}!` ? DEFAULT_NOTE : note;
