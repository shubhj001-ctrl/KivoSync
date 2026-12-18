import React, { useState } from 'react';
import {
  Activity,
  X,
  Wifi,
  AlertTriangle,
  UserX,
  ShieldCheck,
  ShieldPlus,
  ShieldOff,
  Crown,
  Lock,
  Sliders,
  Zap,
  Gauge,
  Info,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { Participant, JitterBufferStats } from '../types';
import { AvatarIcon } from '../utils/icons';

interface RoomHealthModalProps {
  isOpen: boolean;
  onClose: () => void;
  participants: Participant[];
  currentUser: Participant | null;
  latencyThresholdMs: number;
  onUpdateThreshold: (thresholdMs: number) => void;
  isAutoMonitorEnabled: boolean;
  onToggleAutoMonitor: (enabled: boolean) => void;
  jitterStats: JitterBufferStats;
  onSetJitterMode: (mode: 'adaptive' | 'ultra-low' | 'stable') => void;
  onKickParticipant: (userId: string, userName: string, reason: string) => void;
  onSetAdminAccess?: (targetUserId: string, isAdmin: boolean) => void;
}

export const RoomHealthModal: React.FC<RoomHealthModalProps> = ({
  isOpen,
  onClose,
  participants,
  currentUser,
  latencyThresholdMs,
  onUpdateThreshold,
  isAutoMonitorEnabled,
  onToggleAutoMonitor,
  jitterStats,
  onSetJitterMode,
  onKickParticipant,
  onSetAdminAccess,
}) => {
  const [kickCandidate, setKickCandidate] = useState<{
    id: string;
    name: string;
    latency: number;
  } | null>(null);
  const [customKickReason, setCustomKickReason] = useState(
    'High latency (> threshold) causing connection congestion'
  );

  const isCurrentUserAdmin = Boolean(currentUser?.isAdmin || currentUser?.isHost);

  // Calculate overall metrics
  const totalCount = participants.length;
  const congestedParticipants = participants.filter(
    (p) => !p.isCreator && !p.isAdmin && !p.isHost && p.latencyMs > latencyThresholdMs
  );
  const avgLatency = Math.round(
    participants.reduce((acc, p) => acc + (p.latencyMs || 20), 0) / Math.max(1, totalCount)
  );

  const roomHealthStatus: 'optimal' | 'moderate' | 'congested' =
    congestedParticipants.length > 0 ? 'congested' : avgLatency > 120 ? 'moderate' : 'optimal';

  const handleConfirmKick = () => {
    if (!kickCandidate) return;
    onKickParticipant(kickCandidate.id, kickCandidate.name, customKickReason);
    setKickCandidate(null);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'var(--palette-backdrop)' }}
          onClick={onClose}
        >
          <motion.div
            id="room-health-monitor-dialog"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="studio-card relative w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2 rounded-lg border ${
                    roomHealthStatus === 'congested'
                      ? 'bg-coral border-coral text-white'
                      : roomHealthStatus === 'moderate'
                      ? 'bg-amber-500/12 border-amber-500/30 text-amber-400'
                      : 'bg-emerald/12 border-emerald/25 text-emerald'
                  }`}
                >
                  <Activity className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-display font-bold text-ink">
                      Room Connection Health
                    </h2>
                    <span
                      className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                        roomHealthStatus === 'congested'
                          ? 'bg-coral text-white border-coral'
                          : roomHealthStatus === 'moderate'
                          ? 'bg-amber-500/12 text-amber-400 border-amber-500/30'
                          : 'bg-emerald/12 text-emerald border-emerald/25'
                      }`}
                    >
                      {roomHealthStatus === 'congested'
                        ? 'Congestion Warning'
                        : roomHealthStatus === 'moderate'
                        ? 'Moderate'
                        : 'Optimal Sync'}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Automated latency tracking and adaptive jitter buffer control
                  </p>
                </div>
              </div>

              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-canvas">
              {/* Top Quick Stats Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <div className="text-[11px] text-ink-muted font-medium">Avg Latency</div>
                  <div className="text-xl font-bold font-mono text-ink mt-1 flex items-baseline gap-1 tabular-nums">
                    <span>{avgLatency}</span>
                    <span className="text-xs text-ink-subtle font-normal">ms</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <div className="text-[11px] text-ink-muted font-medium">Congestion Limit</div>
                  <div className="text-xl font-bold font-mono text-ink mt-1 flex items-baseline gap-1 tabular-nums">
                    <span>{latencyThresholdMs}</span>
                    <span className="text-xs text-ink-subtle font-normal">ms</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <div className="text-[11px] text-ink-muted font-medium">Flagged Users</div>
                  <div
                    className={`text-xl font-bold font-mono mt-1 tabular-nums ${
                      congestedParticipants.length > 0 ? 'text-coral' : 'text-ink'
                    }`}
                  >
                    {congestedParticipants.length}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface border border-border">
                  <div className="text-[11px] text-ink-muted font-medium">Jitter Target</div>
                  <div className="text-xl font-bold font-mono text-ink mt-1 flex items-baseline gap-1 tabular-nums">
                    <span>{jitterStats.currentTargetMs}</span>
                    <span className="text-xs text-ink-subtle font-normal">ms</span>
                  </div>
                </div>
              </div>

              {/* Adaptive Jitter Buffer Control Card */}
              <div className="p-4 rounded-xl bg-surface border border-border space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-coral" />
                    <h3 className="text-xs font-display font-bold text-ink uppercase tracking-wider">
                      Adaptive Jitter Buffer Engine
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded border bg-surface-elevated text-ink-muted border-border">
                    Network: {jitterStats.qualityStatus.toUpperCase()}
                  </span>
                </div>

                <p className="text-xs text-ink-muted leading-relaxed">
                  Dynamically tunes the playout buffer on the receiver side to compensate for packet arrival variance without introducing stream lag or stutter.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSetJitterMode('adaptive')}
                    className={`p-2.5 rounded-lg border text-left transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                      jitterStats.mode === 'adaptive'
                        ? 'bg-coral border-coral text-white'
                        : 'bg-surface-elevated border-border text-ink hover:border-ink/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Zap className={`w-3.5 h-3.5 ${jitterStats.mode === 'adaptive' ? 'text-white' : 'text-coral'}`} />
                      <span>Adaptive Auto</span>
                    </div>
                    <div className="text-[10px] opacity-80 mt-0.5 font-mono tabular-nums">
                      Dynamic (35–180ms)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSetJitterMode('ultra-low')}
                    className={`p-2.5 rounded-lg border text-left transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                      jitterStats.mode === 'ultra-low'
                        ? 'bg-coral border-coral text-white'
                        : 'bg-surface-elevated border-border text-ink hover:border-ink/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Sliders className={`w-3.5 h-3.5 ${jitterStats.mode === 'ultra-low' ? 'text-white' : 'text-ink-muted'}`} />
                      <span>Ultra-Low Playout</span>
                    </div>
                    <div className="text-[10px] opacity-80 mt-0.5 font-mono tabular-nums">
                      Locked (35ms target)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSetJitterMode('stable')}
                    className={`p-2.5 rounded-lg border text-left transition-all duration-150 cursor-pointer active:scale-[0.98] ${
                      jitterStats.mode === 'stable'
                        ? 'bg-coral border-coral text-white'
                        : 'bg-surface-elevated border-border text-ink hover:border-ink/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <ShieldCheck className={`w-3.5 h-3.5 ${jitterStats.mode === 'stable' ? 'text-white' : 'text-ink-muted'}`} />
                      <span>High Stability</span>
                    </div>
                    <div className="text-[10px] opacity-80 mt-0.5 font-mono tabular-nums">
                      Buffered (150ms)
                    </div>
                  </button>
                </div>

                {/* Live Inbound Metrics */}
                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono text-ink bg-surface-elevated p-2.5 rounded-lg border border-border tabular-nums">
                  <div>
                    <span className="text-ink-subtle">Target:</span>{' '}
                    <span className="text-ink font-semibold">{jitterStats.currentTargetMs}ms</span>
                  </div>
                  <div>
                    <span className="text-ink-subtle">Jitter:</span>{' '}
                    <span className="text-ink font-semibold">{jitterStats.measuredJitterMs}ms</span>
                  </div>
                  <div>
                    <span className="text-ink-subtle">Loss:</span>{' '}
                    <span className="text-ink font-semibold">
                      {jitterStats.packetLossPercent}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Room Admin Controls (Threshold & Auto-monitor) */}
              {isCurrentUserAdmin && (
                <div className="p-4 rounded-xl bg-surface border border-border space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-display font-bold text-ink uppercase tracking-wider">
                        Automated Health Alert Settings
                      </h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Alert you instantly when any participant&apos;s latency causes connection congestion.
                      </p>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={isAutoMonitorEnabled}
                        onChange={(e) => onToggleAutoMonitor(e.target.checked)}
                        className="w-4 h-4 rounded accent-coral bg-canvas border-border cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-ink">Alerts Enabled</span>
                    </label>
                  </div>

                  <div>
                    <div className="text-xs text-ink-muted mb-2 font-medium">
                      Congestion Threshold (ms):
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[150, 250, 350, 500].map((threshold) => (
                        <button
                          key={threshold}
                          type="button"
                          onClick={() => onUpdateThreshold(threshold)}
                          className={`py-1.5 px-2 rounded-lg text-xs font-mono font-semibold border transition-all cursor-pointer active:scale-95 tabular-nums ${
                            latencyThresholdMs === threshold
                              ? 'bg-coral border-coral text-white'
                              : 'bg-surface-elevated border-border text-ink-muted hover:text-ink hover:border-ink/25'
                          }`}
                        >
                          {threshold}ms {threshold === 250 && '(Default)'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Participants Latency & Congestion Identification */}
              <div className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-1 px-1">
                  <h3 className="text-xs font-display font-bold text-ink-muted uppercase tracking-wider">
                    Participants Health ({participants.length})
                  </h3>
                  <div className="flex items-center gap-1 text-[10px] font-mono text-ink-subtle tabular-nums">
                    <Info className="w-3 h-3" />
                    <span>
                      Optimal &lt; 100ms &middot; Elevated &le; {latencyThresholdMs}ms &middot; High &gt; {latencyThresholdMs}ms
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {participants.map((p) => {
                    const isCreator = Boolean(p.isCreator);
                    const isAdmin = Boolean(p.isAdmin || p.isHost);
                    const isMe = p.id === currentUser?.id;
                    const lat = p.latencyMs || 20;
                    const isCongested = !isCreator && !isAdmin && lat > latencyThresholdMs;

                    return (
                      <div
                        key={p.id}
                        className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
                          isCongested
                            ? 'bg-coral/8 border-coral/40'
                            : 'bg-surface border-border'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-surface-elevated border border-border flex items-center justify-center shrink-0">
                            <AvatarIcon name={p.avatar} className="text-xl" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-xs text-ink truncate">
                                {p.name}
                              </span>
                              {isMe && (
                                <span className="text-[10px] text-ink-subtle font-normal">(You)</span>
                              )}
                              {isCreator ? (
                                <span className="text-[9px] font-bold text-ink bg-surface-elevated border border-border px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                                  <Crown className="w-2.5 h-2.5 text-coral" /> Creator
                                </span>
                              ) : isAdmin ? (
                                <span className="text-[9px] font-semibold text-white bg-coral px-1.5 py-0.5 rounded inline-flex items-center gap-1">
                                  <ShieldCheck className="w-2.5 h-2.5" /> Admin
                                </span>
                              ) : (
                                <span className="text-[9px] text-ink-subtle">Member</span>
                              )}
                            </div>

                            {/* Latency Bar visualization */}
                            <div className="flex items-center gap-2 mt-1.5">
                              <div className="w-24 sm:w-36 h-1.5 bg-surface-elevated rounded-full overflow-hidden border border-border">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    lat < 100
                                      ? 'bg-emerald'
                                      : lat <= latencyThresholdMs
                                      ? 'bg-amber-400'
                                      : 'bg-coral'
                                  }`}
                                  style={{ width: `${Math.min(100, (lat / 500) * 100)}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono font-bold text-ink tabular-nums">
                                {lat}ms
                              </span>

                              {isCongested && (
                                <span className="text-[9px] font-mono font-bold text-white bg-coral px-1.5 py-0.5 rounded">
                                  CONGESTION
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Actions: Assign/Revoke Admin & Kick (Creator is permanently protected) */}
                        {isCurrentUserAdmin && !isMe && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isCreator ? (
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-elevated border border-border text-[10px] font-medium text-ink-muted"
                                title="Room creator cannot be unassigned or removed"
                              >
                                <Lock className="w-3 h-3" />
                                Protected Creator
                              </span>
                            ) : (
                              <>
                                {onSetAdminAccess && (
                                  <button
                                    onClick={() => onSetAdminAccess(p.id, !isAdmin)}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                                      isAdmin
                                        ? 'bg-surface-elevated hover:border-ink/25 border border-border text-ink'
                                        : 'bg-coral hover:bg-coral-hover text-white'
                                    }`}
                                    title={isAdmin ? `Revoke admin access from ${p.name}` : `Assign admin access to ${p.name}`}
                                  >
                                    {isAdmin ? (
                                      <>
                                        <ShieldOff className="w-3.5 h-3.5" />
                                        <span>Revoke Admin</span>
                                      </>
                                    ) : (
                                      <>
                                        <ShieldPlus className="w-3.5 h-3.5" />
                                        <span>Make Admin</span>
                                      </>
                                    )}
                                  </button>
                                )}

                                <button
                                  onClick={() => {
                                    setKickCandidate({ id: p.id, name: p.name, latency: lat });
                                    setCustomKickReason(
                                      lat > latencyThresholdMs
                                        ? `High latency (${lat}ms > ${latencyThresholdMs}ms threshold) causing connection congestion`
                                        : 'Removed by room admin'
                                    );
                                  }}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                                    isCongested
                                      ? 'bg-coral hover:bg-coral-hover text-white'
                                      : 'bg-surface-elevated hover:border-ink/25 text-ink border border-border'
                                  }`}
                                  title="Kick user from room"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                  <span>Kick</span>
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Kick Confirmation Sub-modal */}
            <AnimatePresence>
              {kickCandidate && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-20 flex items-center justify-center p-4 backdrop-blur-md"
                  style={{ backgroundColor: 'var(--palette-backdrop)' }}
                >
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: 8 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 8 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="studio-card w-full max-w-md rounded-xl p-5 shadow-2xl space-y-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-coral/12 border border-coral/25 text-coral">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-display font-bold text-ink">
                          Kick &ldquo;{kickCandidate.name}&rdquo;?
                        </h4>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Current latency:{' '}
                          <span className="font-mono font-bold text-ink tabular-nums">
                            {kickCandidate.latency}ms
                          </span>
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs text-ink-muted block mb-1.5 font-medium">
                        Removal Reason:
                      </label>
                      <input
                        type="text"
                        value={customKickReason}
                        onChange={(e) => setCustomKickReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-canvas border border-border text-xs text-ink focus:outline-none focus:border-coral"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setKickCandidate(null)}
                        className="px-3.5 py-2 rounded-lg bg-surface-elevated hover:border-ink/25 border border-border text-ink text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmKick}
                        className="px-4 py-2 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                      >
                        <UserX className="w-4 h-4" />
                        <span>Confirm Kick</span>
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-border bg-surface flex items-center justify-between text-xs text-ink-muted">
              <div className="flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-ink-subtle" />
                <span>Active Sync &amp; Jitter Buffer Monitoring</span>
              </div>
              <button
                onClick={onClose}
                className="px-4 py-1.5 rounded-lg bg-coral hover:bg-coral-hover text-white text-xs font-semibold cursor-pointer transition-all active:scale-95"
              >
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
