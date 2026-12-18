import React from 'react';
import { AlertTriangle, UserX, X, Activity } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { HealthCongestionAlert } from '../types';
import { AvatarIcon } from '../utils/icons';

interface HealthMonitorAlertBannerProps {
  alerts: HealthCongestionAlert[];
  onKickParticipant: (userId: string, userName: string, reason: string) => void;
  onDismissAlert: (alertId: string) => void;
  onOpenHealthMonitor: () => void;
}

export const HealthMonitorAlertBanner: React.FC<HealthMonitorAlertBannerProps> = ({
  alerts,
  onKickParticipant,
  onDismissAlert,
  onOpenHealthMonitor,
}) => {
  const currentAlert =
    alerts && alerts.length > 0
      ? [...alerts].sort((a, b) => b.latencyMs - a.latencyMs)[0]
      : null;
  const excessMs = currentAlert
    ? Math.max(0, currentAlert.latencyMs - currentAlert.thresholdMs)
    : 0;

  return (
    <AnimatePresence>
      {currentAlert && (
        <motion.div
          key={currentAlert.id}
          id="health-monitor-alert-banner"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="bg-surface border-b border-coral/35 px-3 sm:px-4 py-2.5 text-ink z-40"
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-coral/12 border border-coral/30 flex items-center justify-center shrink-0 text-coral">
                <AlertTriangle className="w-4 h-4" />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-mono font-bold text-white uppercase tracking-wider bg-coral px-2 py-0.5 rounded">
                    High Latency
                  </span>
                  <span className="text-xs text-ink font-semibold flex items-center gap-1.5">
                    <span className="w-6 h-6 rounded-lg bg-surface-elevated border border-border inline-flex items-center justify-center">
                      <AvatarIcon name={currentAlert.participantAvatar} className="text-sm" />
                    </span>
                    <span className="underline decoration-coral/60 font-bold">
                      {currentAlert.participantName}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono font-semibold tabular-nums text-ink bg-surface-elevated px-2 py-0.5 rounded border border-border">
                    {currentAlert.latencyMs}ms (+{excessMs}ms over {currentAlert.thresholdMs}ms)
                  </span>
                </div>
                <p className="text-[11px] text-ink-muted hidden sm:block mt-0.5">
                  Causing playback desynchronization and connection congestion for other participants in the room.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
              <button
                id="health-alert-open-monitor-btn"
                onClick={onOpenHealthMonitor}
                className="px-2.5 py-1.5 rounded-lg bg-surface-elevated hover:border-ink/25 text-ink border border-border text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-ink-muted" />
                <span>Health Monitor</span>
              </button>

              <button
                id="health-alert-kick-btn"
                onClick={() =>
                  onKickParticipant(
                    currentAlert.participantId,
                    currentAlert.participantName,
                    `Excessive latency of ${currentAlert.latencyMs}ms (> ${currentAlert.thresholdMs}ms threshold) causing connection congestion`
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                title="Remove user to restore room synchronization"
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Kick User</span>
              </button>

              <button
                id="health-alert-dismiss-btn"
                onClick={() => onDismissAlert(currentAlert.id)}
                className="p-1.5 text-ink-muted hover:text-ink hover:bg-surface-elevated rounded-lg transition-colors cursor-pointer"
                title="Dismiss alert"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
