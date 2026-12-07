import { ListMusic } from 'lucide-react';
import { Track } from '../../types/music';
import { TrackList } from '../TrackList';

interface NowPlayingViewProps {
  queue: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  onTrackPlay: (track: Track, queue: Track[], index: number) => void;
  onTogglePlayPause: () => void;
  likedSongs: string[];
  onToggleLike: (trackId: string) => void;
}

export function NowPlayingView({
  queue,
  currentTrack,
  isPlaying,
  onTrackPlay,
  onTogglePlayPause,
  likedSongs,
  onToggleLike,
}: NowPlayingViewProps) {
  return (
    <div className="p-6">
      <div className="flex items-center space-x-6 mb-8">
        <div className="w-48 h-48 bg-gradient-to-br from-green-700 to-gray-900 rounded-lg flex items-center justify-center">
          <ListMusic className="w-24 h-24 text-white" />
        </div>
        <div>
          <p className="text-sm font-medium text-white uppercase tracking-wider">Lecture</p>
          <h1 className="text-5xl md:text-6xl font-bold text-white mb-4">File d’attente</h1>
          <p className="text-gray-400">
            {queue.length} {queue.length === 1 ? 'titre' : 'titres'}
            {currentTrack ? ` • En cours : ${currentTrack.title}` : ''}
          </p>
        </div>
      </div>

      {queue.length > 0 ? (
        <div className="bg-gray-900 rounded-lg overflow-hidden">
          <TrackList
            tracks={queue}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            onTrackPlay={onTrackPlay}
            onTogglePlayPause={onTogglePlayPause}
            likedSongs={likedSongs}
            onToggleLike={onToggleLike}
          />
        </div>
      ) : (
        <div className="text-center py-12">
          <ListMusic className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <p className="text-gray-400 text-lg mb-2">Aucun titre en cours de lecture</p>
          <p className="text-gray-500">
            Lancez un album, un artiste ou un titre pour remplir la file d’attente.
          </p>
        </div>
      )}
    </div>
  );
}
