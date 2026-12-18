import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface WaterDropletCodeInputProps {
  value: string;
  onChange: (code: string) => void;
  onComplete?: (code: string) => void;
  hasError?: boolean;
  disabled?: boolean;
  labelId?: string;
}

const SLOT_COUNT = 4;

function normalizeCodeToSlots(code: string): string[] {
  const cleaned = code.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, SLOT_COUNT);
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const ch = cleaned[i];
    return ch && ch !== ' ' ? ch : '';
  });
}

function serializeSlots(slots: string[]): string {
  return slots.map((d) => (d ? d : ' ')).join('').replace(/\s+$/, '');
}

export const WaterDropletCodeInput: React.FC<WaterDropletCodeInputProps> = ({
  value,
  onChange,
  onComplete,
  hasError = false,
  disabled = false,
  labelId,
}) => {
  const instanceId = useId();
  const prefersReducedMotion = useReducedMotion();
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  // Per-slot droplet burst counter so each newly typed digit triggers a fresh drop + splash
  const [dropSeq, setDropSeq] = useState<number[]>([0, 0, 0, 0]);
  const pasteTimersRef = useRef<number[]>([]);

  const slots = normalizeCodeToSlots(value);

  useEffect(() => {
    return () => {
      pasteTimersRef.current.forEach((t) => clearTimeout(t));
      pasteTimersRef.current = [];
    };
  }, []);

  const triggerSlotDroplet = (index: number) => {
    setDropSeq((prev) => {
      const next = [...prev];
      next[index] = (next[index] || 0) + 1;
      return next;
    });
  };

  const focusSlot = (index: number) => {
    const clamped = Math.max(0, Math.min(SLOT_COUNT - 1, index));
    requestAnimationFrame(() => {
      const el = inputRefs.current[clamped];
      if (el) {
        el.focus();
        el.select();
      }
    });
  };

  const handleDigitChange = (index: number, raw: string) => {
    if (disabled) return;

    const sanitized = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

    // If slot already had 1 digit and keyboard produced 2 chars without selection, replace with the new char
    if (slots[index] && sanitized.length === 2) {
      const nextChar = sanitized[0] === slots[index] ? sanitized[1] : sanitized[sanitized.length - 1];
      const nextSlots = [...slots];
      nextSlots[index] = nextChar;
      triggerSlotDroplet(index);

      const nextCode = serializeSlots(nextSlots);
      onChange(nextCode);

      if (index < SLOT_COUNT - 1) {
        focusSlot(index + 1);
      } else {
        inputRefs.current[index]?.blur();
      }

      if (nextSlots.every((d) => d.length === 1)) {
        onComplete?.(nextCode);
      }
      return;
    }

    // Handle multi-char input (e.g. mobile autofill / SMS one-time-code / quick paste into an empty slot)
    if (sanitized.length > 1) {
      handleMultiCharFill(sanitized, index);
      return;
    }

    const char = sanitized.slice(-1);
    const nextSlots = [...slots];

    if (!char) {
      nextSlots[index] = '';
      onChange(serializeSlots(nextSlots));
      return;
    }

    nextSlots[index] = char;
    triggerSlotDroplet(index);

    const nextCode = serializeSlots(nextSlots);
    onChange(nextCode);

    if (index < SLOT_COUNT - 1) {
      focusSlot(index + 1);
    } else {
      inputRefs.current[index]?.blur();
    }

    if (nextSlots.every((d) => d.length === 1)) {
      onComplete?.(nextCode);
    }
  };

  const handleMultiCharFill = (rawChars: string, startIndex: number) => {
    pasteTimersRef.current.forEach((t) => clearTimeout(t));
    pasteTimersRef.current = [];

    const cleaned = rawChars.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, SLOT_COUNT);
    if (!cleaned) return;

    const origin = cleaned.length >= SLOT_COUNT ? 0 : startIndex;
    const nextSlots = [...slots];

    for (let i = 0; i < cleaned.length && origin + i < SLOT_COUNT; i++) {
      const targetIdx = origin + i;
      nextSlots[targetIdx] = cleaned[i];
      if (i === 0) {
        triggerSlotDroplet(targetIdx);
      } else {
        const timer = window.setTimeout(() => {
          triggerSlotDroplet(targetIdx);
        }, i * 70);
        pasteTimersRef.current.push(timer);
      }
    }

    const nextCode = serializeSlots(nextSlots);
    onChange(nextCode);

    const nextFocus = Math.min(SLOT_COUNT - 1, origin + cleaned.length);
    if (nextSlots.every((d) => d.length === 1)) {
      inputRefs.current[origin + cleaned.length - 1]?.blur();
      onComplete?.(nextCode);
    } else {
      focusSlot(nextFocus);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'Backspace') {
      if (slots[index]) {
        e.preventDefault();
        const nextSlots = [...slots];
        nextSlots[index] = '';
        onChange(serializeSlots(nextSlots));
      } else if (index > 0) {
        e.preventDefault();
        const nextSlots = [...slots];
        nextSlots[index - 1] = '';
        onChange(serializeSlots(nextSlots));
        focusSlot(index - 1);
      }
      return;
    }

    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusSlot(index - 1);
      return;
    }

    if (e.key === 'ArrowRight' && index < SLOT_COUNT - 1) {
      e.preventDefault();
      focusSlot(index + 1);
      return;
    }

    if (e.key === 'Enter') {
      const joined = serializeSlots(slots);
      if (slots.every((d) => d.length === 1)) {
        e.preventDefault();
        onComplete?.(joined);
      }
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (disabled) return;
    const text = e.clipboardData.getData('text');
    handleMultiCharFill(text, index);
  };

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex items-center justify-between gap-2.5 sm:gap-3.5 pt-3 pb-1"
    >
      {slots.map((digit, idx) => {
        const isFilled = digit.length === 1;
        const isFocused = focusedIndex === idx;
        const seq = dropSeq[idx] || 0;

        return (
          <div
            key={idx}
            onClick={() => focusSlot(idx)}
            className="relative flex-1 flex items-center justify-center cursor-text select-none"
          >
            {/* Falling Water Droplet + Splash Ripples (triggered on each digit entry) */}
            {!prefersReducedMotion && seq > 0 && isFilled && (
              <div
                key={`drop-fx-${idx}-${seq}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-visible"
              >
                {/* Falling Crystal Teardrop */}
                <motion.svg
                  viewBox="0 0 28 38"
                  className="absolute -top-6 w-6 h-8 drop-shadow-[0_4px_10px_rgba(56,189,248,0.55)]"
                  initial={{ y: -22, scaleX: 0.72, scaleY: 1.38, opacity: 0.95 }}
                  animate={{
                    y: [-22, 18, 22],
                    scaleX: [0.72, 0.92, 1.35],
                    scaleY: [1.38, 1.05, 0.55],
                    opacity: [0.95, 1, 0],
                  }}
                  transition={{
                    duration: 0.24,
                    times: [0, 0.75, 1],
                    ease: [0.45, 0, 0.85, 0.75],
                  }}
                >
                  <defs>
                    <linearGradient id={`${instanceId}-drop-${idx}`} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#F0F9FF" />
                      <stop offset="45%" stopColor="#7DD3FC" />
                      <stop offset="100%" stopColor="#0284C7" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M14 2 C14 2 25 16.5 25 24.5 C25 31 20.1 36 14 36 C7.9 36 3 31 3 24.5 C3 16.5 14 2 14 2 Z"
                    fill={`url(#${instanceId}-drop-${idx})`}
                  />
                  <ellipse cx="10.5" cy="21.5" rx="2.4" ry="4.6" transform="rotate(-18 10.5 21.5)" fill="rgba(255,255,255,0.72)" />
                </motion.svg>

                {/* Primary Water Impact Ripple */}
                <motion.span
                  initial={{ scale: 0.25, opacity: 0 }}
                  animate={{ scale: [0.25, 1.35], opacity: [0.85, 0] }}
                  transition={{ duration: 0.44, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="w-12 h-12 rounded-full border-2 border-sky-400/75"
                />

                {/* Secondary Outer Ripple */}
                <motion.span
                  initial={{ scale: 0.25, opacity: 0 }}
                  animate={{ scale: [0.25, 1.6], opacity: [0.55, 0] }}
                  transition={{ duration: 0.52, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute w-12 h-12 rounded-full border border-sky-200/50"
                />

                {/* Micro Water Splash Beads */}
                {[
                  { dx: -15, dy: -21 },
                  { dx: 0, dy: -25 },
                  { dx: 15, dy: -21 },
                ].map((bead, bIdx) => (
                  <motion.span
                    key={bIdx}
                    initial={{ x: 0, y: 0, scale: 0, opacity: 0 }}
                    animate={{
                      x: [0, bead.dx * 0.7, bead.dx],
                      y: [0, bead.dy, bead.dy * 0.35],
                      scale: [0.2, 1, 0.1],
                      opacity: [0, 0.9, 0],
                    }}
                    transition={{ duration: 0.36, delay: 0.17, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute w-1.5 h-1.5 rounded-full bg-sky-300"
                  />
                ))}
              </div>
            )}

            {/* Liquid Droplet Vessel Shell */}
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : isFilled
                    ? { scale: [1, 1.07, 0.97, 1] }
                    : { scale: isFocused ? 1.02 : 1 }
              }
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className={`relative w-14 h-[68px] sm:w-[68px] sm:h-[78px] flex items-center justify-center overflow-hidden border transition-all duration-150 ${
                isFilled
                  ? 'rounded-[50%_50%_48%_48%/60%_60%_40%_40%]'
                  : 'rounded-[50%_50%_46%_46%/56%_56%_44%_44%]'
              } ${
                hasError
                  ? 'bg-coral/10 border-coral shadow-[0_0_0_3px_rgba(255,85,51,0.16)]'
                  : isFilled
                    ? 'border-sky-400/65 bg-surface-elevated shadow-[0_8px_22px_-8px_rgba(14,165,233,0.45),inset_0_1px_2px_rgba(255,255,255,0.28)]'
                    : isFocused
                      ? 'border-sky-400/75 bg-sky-500/8 shadow-[0_0_0_3px_rgba(56,189,248,0.16)]'
                      : 'border-border bg-surface-elevated hover:border-ink/25'
              }`}
            >
              {/* Optical Crystal Liquid Pool Inside Filled Vessel */}
              <AnimatePresence>
                {isFilled && (
                  <motion.span
                    key={`fill-${idx}`}
                    initial={prefersReducedMotion ? { opacity: 0 } : { y: 38, opacity: 0.4 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { y: 38, opacity: 0 }}
                    transition={{ duration: 0.32, delay: seq > 0 ? 0.12 : 0, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[78%] rounded-t-[50%] bg-gradient-to-t from-sky-500/32 via-sky-400/20 to-sky-300/10"
                  />
                )}
              </AnimatePresence>

              {/* Optical Specular Arc */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-2.5 left-3.5 w-3.5 h-1.5 rounded-full -rotate-24 transition-opacity ${
                  isFilled ? 'bg-white/55 opacity-100' : 'bg-ink/15 opacity-60'
                }`}
              />

              {/* Empty Slot Quiet Focus Cue */}
              {!isFilled && (
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute w-1.5 h-1.5 rounded-full transition-colors ${
                    isFocused ? 'bg-sky-400' : 'bg-ink-subtle/40'
                  }`}
                />
              )}

              {/* Buoyant Entered Digit Display */}
              <AnimatePresence mode="popLayout">
                {isFilled && (
                  <motion.span
                    key={`char-${idx}-${digit}-${seq}`}
                    aria-hidden="true"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.38, y: -14 }
                    }
                    animate={
                      prefersReducedMotion
                        ? { opacity: 1 }
                        : {
                            opacity: 1,
                            scale: [0.38, 1.2, 0.95, 1],
                            y: [-14, 3, -1.5, 0],
                          }
                    }
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { opacity: 0, scale: 0.55, y: 10 }
                    }
                    transition={{
                      duration: 0.34,
                      delay: seq > 0 ? 0.12 : 0,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className="relative z-10 font-mono font-bold text-2xl sm:text-[26px] text-ink pointer-events-none tabular-nums"
                  >
                    {digit}
                  </motion.span>
                )}
              </AnimatePresence>

              {/* Transparent Accessible Input Overlay */}
              <input
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                id={`${instanceId}-digit-${idx}`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label={`Room code digit ${idx + 1} of ${SLOT_COUNT}`}
                maxLength={4}
                disabled={disabled}
                value={digit}
                onFocus={(e) => {
                  setFocusedIndex(idx);
                  e.target.select();
                }}
                onBlur={() => {
                  setFocusedIndex((prev) => (prev === idx ? null : prev));
                }}
                onChange={(e) => handleDigitChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                onPaste={(e) => handlePaste(idx, e)}
                className="absolute inset-0 z-20 w-full h-full opacity-0 cursor-text text-center caret-transparent"
              />
            </motion.div>
          </div>
        );
      })}
    </div>
  );
};
