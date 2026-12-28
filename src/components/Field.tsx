import React, { useId } from 'react';
import { Check } from 'lucide-react';

interface FieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'onChange'> {
  label: string;
  value: string;
  onValue?: (value: string) => void;
  error?: string;
  /** Teks tetap di depan isian, misalnya +62. */
  prefix?: string;
  multiline?: boolean;
  rows?: number;
  /** Bila diisi, kotak menjadi daftar pilihan. */
  options?: readonly { value: string; label: string }[];
}

/**
 * Kotak isian standar: label di dalam kotak, naik dan mengecil saat diketuk atau terisi.
 * Teks 16px: di bawah itu iPhone membesarkan layar setiap kotak diketuk.
 * Warna fokus mengikuti variabel --isian dari pembungkusnya.
 */
export const Field: React.FC<FieldProps> = ({ label, value, onValue, error, prefix, multiline, options, id, className = '', placeholder, ...rest }) => {
  const ownId = useId();
  const boxId = id ?? ownId;
  const Box = (options ? 'select' : multiline ? 'textarea' : 'input') as 'input';
  return (
    <div className="min-w-0">
      <div className="relative">
        <Box
          {...rest}
          id={boxId}
          value={value}
          onChange={(e) => onValue?.(e.target.value)}
          placeholder={options ? undefined : placeholder || ' '}
          aria-invalid={!!error}
          aria-describedby={error ? `${boxId}-salah` : undefined}
          className={`peer block w-full min-h-14 rounded-xl border bg-white pr-3.5 pt-6 pb-1.5 text-base text-slate-900 outline-none transition-colors focus:border-[var(--isian,#059669)] focus:shadow-[0_0_0_1px_var(--isian,#059669)] disabled:bg-slate-100 disabled:text-slate-600 disabled:placeholder:text-slate-500 ${prefix ? 'pl-12' : 'pl-3.5 enabled:placeholder:text-transparent enabled:focus:placeholder:text-slate-500'} ${error ? 'border-rose-600' : 'border-slate-300'} ${className}`}
        >
          {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Box>
        {prefix && <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-[25px] text-base text-slate-500">{prefix}</span>}
        <label
          htmlFor={boxId}
          className={`pointer-events-none absolute left-3.5 right-3.5 top-px truncate pt-1.5 text-xs text-slate-600 transition-all motion-reduce:transition-none ${multiline ? 'bg-white' : ''} ${prefix ? '' : 'peer-[:placeholder-shown:not(:focus):not(:disabled)]:pt-4 peer-[:placeholder-shown:not(:focus):not(:disabled)]:text-base'}`}
        >
          {label}
        </label>
      </div>
      {error && <p id={`${boxId}-salah`} className="mt-1 text-sm text-rose-700">{error}</p>}
    </div>
  );
};

/** Pilihan pendek berupa tombol besar. Isi lama di luar pilihan tidak diubah sampai pelanggan memilih. */
export const Choice: React.FC<{ label: string; value: string; options: readonly { value: string; label: string }[]; onValue: (value: string) => void }> = ({ label, value, options, onValue }) => {
  const name = useId();
  const typed = value.trim().toLowerCase();
  const chosen = options.find((o) => o.value.toLowerCase() === typed || o.label.toLowerCase() === typed)?.value;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm text-slate-600">{label}</legend>
      <div className="flex gap-1 rounded-xl border border-slate-300 bg-slate-100 p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={`relative flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-base has-focus-visible:outline-2 has-focus-visible:outline-[var(--isian,#059669)] ${chosen === o.value ? 'border-[var(--isian,#059669)] bg-white font-bold text-[var(--isian,#059669)]' : 'border-transparent text-slate-700'}`}
          >
            <input type="radio" name={name} checked={chosen === o.value} onChange={() => onValue(o.value)} className="sr-only" />
            {chosen === o.value && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
            {o.label}
          </label>
        ))}
      </div>
      {typed && !chosen && <p className="mt-1 text-sm text-slate-600">Tersimpan sebelumnya: {value}</p>}
    </fieldset>
  );
};

/** Dipanggil sesudah menandai kotak yang salah; ditunda supaya tanda salahnya sudah tampil. */
export const focusFirstError = (form: HTMLElement) => {
  setTimeout(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
};

/** Baris Simpan yang menempel di bawah layar. `data-simpan` menyembunyikan tombol mengambang (index.css). */
export const SaveBar: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div data-simpan className={`sticky bottom-0 z-10 border-t border-slate-200 bg-white py-3 ${className}`}>{children}</div>
);
