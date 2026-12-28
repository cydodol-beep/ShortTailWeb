import { useEffect, useRef } from 'react';

type OpenWindow = { close: () => void; busy: () => boolean };

// Setiap jendela yang terbuka punya satu langkah riwayat, ditandai { jendela: n }, sehingga tombol Kembali menutupnya.
const open: OpenWindow[] = [];
let timer: number | undefined;
let stepping = false;
let listening = false;

const depth = (): number => window.history.state?.jendela ?? 0;

const sync = () => {
  if (stepping) return;
  const extra = depth() - open.length;
  if (extra > 0) {
    stepping = true;
    window.history.go(-extra);
    return;
  }
  for (let n = depth() + 1; n <= open.length; n++) window.history.pushState({ jendela: n }, '');
};

// Ditunda: jendela yang langsung digantikan jendela lain tidak perlu menyentuh riwayat.
const schedule = () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(sync);
};

const onPopState = () => {
  if (stepping) {
    stepping = false;
  } else {
    for (const top of open.slice(depth()).reverse()) {
      if (top.busy()) break;
      top.close();
    }
  }
  schedule();
};

/** Tombol Kembali menutup jendela ini, kecuali selama busy() benar. */
export function useBackClose(isOpen: boolean, onClose: () => void, busy = () => false) {
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    if (!isOpen) return;
    if (!listening) {
      listening = true;
      window.addEventListener('popstate', onPopState);
    }
    const entry: OpenWindow = { close: () => latest.current.onClose(), busy: () => latest.current.busy() };
    open.push(entry);
    schedule();
    return () => {
      open.splice(open.indexOf(entry), 1);
      schedule();
    };
  }, [isOpen]);
}
