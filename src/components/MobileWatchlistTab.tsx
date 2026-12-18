import React from 'react';
import { YouTubeSearchLibrary } from './YouTubeSearchLibrary';

interface MobileWatchlistTabProps {
  isHost: boolean;
  currentVideoId: string;
  onSelectVideo: (videoId: string, title?: string, author?: string) => void;
}

export const MobileWatchlistTab: React.FC<MobileWatchlistTabProps> = ({
  isHost,
  currentVideoId,
  onSelectVideo,
}) => {
  return (
    <YouTubeSearchLibrary
      isHost={isHost}
      currentVideoId={currentVideoId}
      onSelectVideo={onSelectVideo}
      variant="panel"
      autoFocus={true}
    />
  );
};
