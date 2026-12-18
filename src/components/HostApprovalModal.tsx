import React, { useEffect } from 'react';
import { UserCheck, UserX, Bell, Crown } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { JoinRequest } from '../types';
import { AvatarIcon } from '../utils/icons';
import { playLobbyApprovalSound } from '../utils/audio';

interface HostApprovalModalProps {
  requests: JoinRequest[];
  onRespond: (requestId: string, approved: boolean) => void;
}

export const HostApprovalModal: React.FC<HostApprovalModalProps> = ({
  requests,
  onRespond,
}) => {
  const prevCountRef = React.useRef(0);

  // Play ElevenLabs audio notification when a new request arrives
  useEffect(() => {
    if (requests.length > prevCountRef.current && typeof window !== 'undefined') {
      playLobbyApprovalSound();
    }
    prevCountRef.current = requests.length;
  }, [requests.length]);

  return (
    <AnimatePresence>
      {requests.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.96 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="fixed top-16 right-3 sm:right-6 z-50 max-w-sm w-[calc(100%-1.5rem)]"
        >
          <div className="studio-card rounded-xl p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-coral/12 text-coral border border-coral/25">
                  <Bell className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-xs font-display font-bold text-ink flex items-center gap-1.5">
                    <span>Join Request</span>
                    <span className="px-1.5 py-0.5 rounded bg-coral text-white text-[10px] font-mono tabular-nums">
                      {requests.length}
                    </span>
                  </h4>
                  <p className="text-[11px] text-ink-muted">
                    Someone wants to join your room
                  </p>
                </div>
              </div>
              <Crown className="w-4 h-4 text-coral" />
            </div>

            {/* Requests Queue */}
            <div className="space-y-2.5 max-h-60 overflow-y-auto">
              {requests.map((req) => (
                <motion.div
                  key={req.id}
                  layout
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  className="p-3 rounded-xl bg-canvas border border-border flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-surface-elevated border border-border flex items-center justify-center shrink-0">
                      <AvatarIcon name={req.avatar} className="text-xl" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-ink truncate">
                        {req.name}
                      </div>
                      <div className="text-[10px] text-ink-subtle">
                        Waiting for approval
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      id={`decline-request-${req.id}`}
                      onClick={() => onRespond(req.id, false)}
                      className="px-2.5 py-1.5 rounded-lg bg-surface-elevated hover:border-ink/25 border border-border text-ink-muted hover:text-ink text-xs font-semibold transition-all active:scale-95 cursor-pointer flex items-center gap-1"
                      title="Decline entry"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span className="hidden xs:inline">Decline</span>
                    </button>

                    <button
                      id={`approve-request-${req.id}`}
                      onClick={() => onRespond(req.id, true)}
                      className="px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-hover active:scale-95 text-white text-xs font-semibold transition-all cursor-pointer flex items-center gap-1"
                      title="Approve & let in"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Let In</span>
                    </button>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
