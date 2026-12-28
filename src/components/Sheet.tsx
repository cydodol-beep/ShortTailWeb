import React, { useSyncExternalStore } from 'react';
import { motion, MotionConfig, useDragControls, type TargetAndTransition, type Transition } from 'motion/react';
import { useBackClose } from '../lib/backClose';

const PHONE = window.matchMedia('(max-width: 639px)');
const watchPhone = (notify: () => void) => {
  PHONE.addEventListener('change', notify);
  return () => PHONE.removeEventListener('change', notify);
};

interface SheetProps {
  label: string;
  onClose: () => void;
  /** Sedang mengirim: hanya tombol X yang boleh menutup. */
  busy?: boolean;
  /** Letak, bentuk, dan gerakan di layar lebar. */
  wide: { place: string; panel: string; from: TargetAndTransition; transition: Transition };
  children: React.ReactNode;
}

/** Di HP: panel dari bawah yang bisa ditarik lewat bagian ber-data-gagang. Di layar lebar: jendela seperti biasa. */
export const Sheet: React.FC<SheetProps> = ({ label, onClose, busy = false, wide, children }) => {
  const phone = useSyncExternalStore(watchPhone, () => PHONE.matches);
  const controls = useDragControls();
  useBackClose(true, onClose, () => busy);
  const close = () => { if (!busy) onClose(); };

  return (
    <MotionConfig reducedMotion="user">
      <div
        onClick={(e) => { if (phone && e.target === e.currentTarget) close(); }}
        className={`fixed inset-0 z-50 flex max-sm:items-end bg-slate-900/60 backdrop-blur-xs ${wide.place}`}
      >
        <motion.div
          data-panel
          role="dialog"
          aria-modal="true"
          aria-label={label}
          initial={phone ? { y: '100%' } : wide.from}
          animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          transition={phone ? { duration: 0.28, ease: [0.16, 1, 0.3, 1] } : wide.transition}
          drag={phone ? 'y' : false}
          dragControls={controls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 1 }}
          onPointerDown={(e) => {
            const target = e.target as Element;
            if (phone && target.closest('[data-gagang]') && !target.closest('button')) controls.start(e);
          }}
          onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 600) close(); }}
          className={`bg-white w-full flex flex-col justify-between shadow-2xl relative overflow-hidden max-sm:max-h-[90dvh] max-sm:rounded-t-3xl ${wide.panel}`}
        >
          <div data-gagang className="sm:hidden h-9 shrink-0 flex items-center justify-center touch-none cursor-grab" aria-hidden="true">
            <span className="h-1.5 w-11 rounded-full bg-slate-300" />
          </div>
          {children}
        </motion.div>
      </div>
    </MotionConfig>
  );
};
