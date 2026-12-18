import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface KivoMonogramProps {
  className?: string;
  animated?: boolean;
  delayOffset?: number;
}

export const KivoMonogram: React.FC<KivoMonogramProps> = ({
  className = 'w-5 h-5',
  animated = true,
  delayOffset = 0,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const shouldAnimate = animated && !prefersReducedMotion;

  if (!shouldAnimate) {
    return (
      <svg
        viewBox="0 0 100 100"
        className={className}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M40 52 L64 76 C71 83 82 83 87 76 C91 70 89 61 82 55 L54 33 Z"
          fill="var(--palette-coral)"
          opacity="0.72"
        />
        <rect x="18" y="10" width="24" height="80" rx="12" fill="currentColor" />
        <path
          d="M21 63 C16 70 18 81 26 86 C34 91 44 88 50 80 L61 63 L83 51 C91 47 93 36 87 29 L73 16 C66 10 56 11 50 18 L21 63 Z"
          fill="var(--palette-coral)"
        />
      </svg>
    );
  }

  return (
    <motion.svg
      viewBox="0 0 100 100"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      whileHover={{ scale: 1.06 }}
      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
    >
      {/* Back coral leg */}
      <motion.path
        d="M40 52 L64 76 C71 83 82 83 87 76 C91 70 89 61 82 55 L54 33 Z"
        fill="var(--palette-coral)"
        initial={{ opacity: 0, x: -14, y: -14, scale: 0.72 }}
        animate={{ opacity: 0.72, x: 0, y: 0, scale: 1 }}
        transition={{
          type: 'spring',
          stiffness: 380,
          damping: 20,
          mass: 0.75,
          delay: delayOffset + 0.14,
        }}
        style={{ transformOrigin: '48px 50px' }}
      />

      {/* Primary obsidian/ink vertical stem */}
      <motion.rect
        x="18"
        y="10"
        width="24"
        height="80"
        rx="12"
        fill="currentColor"
        initial={{ opacity: 0, scaleY: 0.2, y: -10 }}
        animate={{ opacity: 1, scaleY: 1, y: 0 }}
        transition={{
          type: 'spring',
          stiffness: 430,
          damping: 20,
          mass: 0.7,
          delay: delayOffset + 0.02,
        }}
        style={{ transformOrigin: '30px 50px' }}
      />

      {/* Sweeping front coral sync wing */}
      <motion.path
        d="M21 63 C16 70 18 81 26 86 C34 91 44 88 50 80 L61 63 L83 51 C91 47 93 36 87 29 L73 16 C66 10 56 11 50 18 L21 63 Z"
        fill="var(--palette-coral)"
        initial={{ opacity: 0, x: -18, y: 16, scale: 0.7 }}
        animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
        transition={{
          type: 'spring',
          stiffness: 360,
          damping: 17,
          mass: 0.78,
          delay: delayOffset + 0.24,
        }}
        style={{ transformOrigin: '42px 58px' }}
      />
    </motion.svg>
  );
};

interface KivoRefreshSplashProps {
  onComplete: () => void;
}

export const KivoRefreshSplash: React.FC<KivoRefreshSplashProps> = ({ onComplete }) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      key="kivo-refresh-splash"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={
        prefersReducedMotion
          ? { opacity: 0, transition: { duration: 0.18 } }
          : {
              opacity: 0,
              scale: 1.03,
              filter: 'blur(6px)',
              transition: { duration: 0.34, ease: [0.16, 1, 0.3, 1] },
            }
      }
      onClick={onComplete}
      role="status"
      aria-label="Loading Kivo Sync"
      className="fixed inset-0 z-[100] bg-canvas text-ink flex flex-col items-center justify-center select-none overflow-hidden cursor-pointer"
    >
      {/* Subtle architectural grid backdrop */}
      <div className="absolute inset-0 pointer-events-none studio-hairline-grid" />
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.75 }}
        animate={{ opacity: 0.32, scale: 1.05 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="absolute w-[380px] h-[380px] rounded-full blur-[120px] pointer-events-none"
        style={{ background: 'radial-gradient(circle, var(--palette-coral), transparent 70%)' }}
      />

      <div className="relative z-10 flex flex-col items-center">
        {/* Monogram Emblem Stage */}
        <div className="relative flex items-center justify-center">
          {/* Expanding sync pulse ring triggered when wing locks in */}
          {!prefersReducedMotion && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.75 }}
                animate={{ opacity: [0, 0.55, 0], scale: [0.85, 1.48, 1.72] }}
                transition={{ duration: 0.75, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-2xl border border-coral/60 pointer-events-none"
              />
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: [0, 0.28, 0], scale: [0.92, 1.8, 2.1] }}
                transition={{ duration: 0.85, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-2xl border border-ink/25 pointer-events-none"
              />
            </>
          )}

          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.16 }
                : { type: 'spring', stiffness: 380, damping: 20, mass: 0.8 }
            }
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-surface-elevated border border-border shadow-[0_24px_60px_-18px_rgba(0,0,0,0.65)] flex items-center justify-center"
          >
            <KivoMonogram className="w-11 h-11 sm:w-13 sm:h-13" animated delayOffset={0.05} />
          </motion.div>
        </div>

        {/* Wordmark Reveal */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 text-center"
        >
          <div className="font-display font-bold text-2xl sm:text-[28px] tracking-tight text-ink leading-none">
            Kivo <span className="studio-accent-text">Sync</span>
          </div>
          <div className="mt-1.5 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.22em] text-ink-muted">
            Synchronized Media Rooms
          </div>
        </motion.div>

        {/* Precision Hairline Progress Sweep */}
        <div className="mt-5 w-28 h-[2px] rounded-full bg-surface-elevated overflow-hidden border border-border/40">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: prefersReducedMotion ? 0.18 : 0.85, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full bg-coral rounded-full"
          />
        </div>
      </div>
    </motion.div>
  );
};
