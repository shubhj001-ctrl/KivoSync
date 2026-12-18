import React from 'react';
import { AlertOctagon, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface KickedNotificationModalProps {
  isOpen: boolean;
  reason: string;
  onReturnToLobby: () => void;
}

export const KickedNotificationModal: React.FC<KickedNotificationModalProps> = ({
  isOpen,
  reason,
  onReturnToLobby,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md"
          style={{ backgroundColor: 'var(--palette-backdrop)' }}
        >
          <motion.div
            id="kicked-notification-dialog"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="studio-card w-full max-w-md rounded-2xl p-6 text-center shadow-2xl space-y-4"
          >
            <div className="w-12 h-12 mx-auto rounded-xl bg-coral/12 border border-coral/25 flex items-center justify-center text-coral">
              <AlertOctagon className="w-6 h-6" />
            </div>

            <div>
              <h2 className="text-lg font-display font-bold text-ink">
                Removed From Room
              </h2>
              <p className="text-xs text-ink-muted mt-1">
                The room owner removed your connection from this room.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-canvas border border-border text-left">
              <div className="text-[10px] font-mono font-bold text-coral uppercase tracking-wider mb-1">
                Reason Given
              </div>
              <p className="text-xs text-ink font-medium leading-relaxed">
                {reason || 'High latency / connection congestion exceeding room threshold.'}
              </p>
            </div>

            <p className="text-[11px] text-ink-subtle">
              To rejoin with lower latency, connect to a faster Wi-Fi or wired network, close background downloads, or create your own room.
            </p>

            <div className="pt-1 flex flex-col sm:flex-row items-center gap-2">
              <button
                onClick={onReturnToLobby}
                className="w-full py-2.5 px-4 rounded-xl bg-coral hover:bg-coral-hover text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Return to Lobby</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
