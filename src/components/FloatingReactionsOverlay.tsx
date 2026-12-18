import React from 'react';
import type { FloatingReaction } from '../types';
import { ReactionIcon } from '../utils/icons';

interface FloatingReactionsOverlayProps {
  reactions: FloatingReaction[];
}

export const FloatingReactionsOverlay: React.FC<FloatingReactionsOverlayProps> = ({ reactions }) => {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-30">
      {reactions.map((r) => (
        <div
          key={r.id}
          style={{ left: `${r.x}%`, bottom: '24px' }}
          className="absolute flex flex-col items-center gap-1 reaction-particle"
        >
          <div className="w-12 h-12 rounded-full bg-surface-elevated/95 backdrop-blur-md border border-border flex items-center justify-center shadow-lg">
            <ReactionIcon name={r.emoji} className="text-2xl" />
          </div>
          <span className="text-[10px] text-ink bg-surface-elevated/95 backdrop-blur-sm border border-border px-2 py-0.5 rounded-md font-semibold shadow-sm">
            {r.senderName}
          </span>
        </div>
      ))}
    </div>
  );
};
