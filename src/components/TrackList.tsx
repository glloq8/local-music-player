import { useState } from 'react';
import { Play, Pause, Heart, Music, MoreHorizontal, ListStart, ListPlus } from 'lucide-react';
import { Track } from '../types/music';
import { formatTime } from '../utils/audioUtils';
import { CoverArt } from './CoverArt';
import { useQueueActions } from '../contexts/QueueActionsContext';

interface TrackListProps {
  tracks: Track[];
  currentTrack?: Track | null;
  isPlaying: boolean;
  onTrackPlay: (track: Track, queue: Track[], index: number) => void;
  onTogglePlayPause: () => void;
  likedSongs: string[];
  onToggleLike: (trackId: string) => void;
  showIndex?: boolean;
}

export function TrackList({
  tracks,
  currentTrack,
  isPlaying,
  onTrackPlay,
  onTogglePlayPause,
  likedSongs,
  onToggleLike,
  showIndex = true,
}: TrackListProps) {
  const queueActions = useQueueActions();
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const handleTrackClick = (track: Track, index: number) => {
    if (currentTrack?.id === track.id) {
      onTogglePlayPause();
    } else {
      onTrackPlay(track, tracks, index);
    }
  };

  const handleQueueAction = (action: (track: Track) => void, track: Track) => {
    action(track);
    setOpenMenuId(null);
  };

  return (
    <div className="space-y-1">
      {/* Header */}
      <div className="grid grid-cols-12 gap-4 px-4 py-2 text-xs font-medium text-gray-400 uppercase tracking-wider border-b border-gray-800">
        <div className="col-span-1 text-center">{showIndex ? '#' : 'N°'}</div>
        <div className="col-span-5">Titre</div>
        <div className="col-span-3">Album</div>
        <div className="col-span-1 text-center">Actions</div>
        <div className="col-span-1 text-center">
          <Heart className="w-4 h-4 mx-auto" />
        </div>
        <div className="col-span-1 text-right">Durée</div>
      </div>

      {/* Track List */}
      {tracks.map((track, index) => {
        const isCurrentTrack = currentTrack?.id === track.id;
        const isLiked = likedSongs.includes(track.id);
        const isMenuOpen = openMenuId === track.id;

        return (
          <div
            key={track.id}
            className="grid grid-cols-12 gap-4 px-4 py-2 rounded-md hover:bg-gray-800 group transition-colors cursor-pointer"
            onClick={() => handleTrackClick(track, index)}
          >
            {/* Index/Play Button */}
            <div className="col-span-1 flex items-center justify-center">
              {isCurrentTrack ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlayPause();
                  }}
                  className="text-green-500"
                  aria-label={isPlaying ? 'Mettre en pause' : 'Lire'}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                </button>
              ) : (
                <>
                  <span className="text-gray-400 group-hover:hidden text-sm">
                    {showIndex ? index + 1 : (track.trackNumber || '')}
                  </span>
                  <Play className="w-4 h-4 text-white hidden group-hover:block" />
                </>
              )}
            </div>

            {/* Cover, Title & Artist */}
            <div className="col-span-5 flex items-center space-x-3 min-w-0">
              <div className="w-9 h-9 flex-shrink-0 rounded overflow-hidden bg-gray-800 flex items-center justify-center">
                <CoverArt
                  src={track.coverArt}
                  alt={`Pochette de ${track.album}`}
                  className="w-full h-full object-cover"
                  fallback={<Music className="w-4 h-4 text-gray-500" />}
                />
              </div>
              <div className="flex flex-col justify-center min-w-0">
                <div
                  className={`font-medium truncate ${
                    isCurrentTrack ? 'text-green-500' : 'text-white'
                  }`}
                >
                  {track.title}
                </div>
                <div className="text-sm text-gray-400 truncate">{track.artist}</div>
              </div>
            </div>

            {/* Album */}
            <div className="col-span-3 flex items-center">
              <span className="text-gray-400 text-sm truncate">{track.album}</span>
            </div>

            {/* Queue Actions */}
            <div
              className="col-span-1 relative flex items-center justify-center"
              onClick={(event) => event.stopPropagation()}
            >
              {queueActions && (
                <>
                  <button
                    onClick={() => setOpenMenuId(isMenuOpen ? null : track.id)}
                    className={`p-1 rounded transition-colors ${
                      isMenuOpen ? 'text-white bg-gray-700' : 'text-gray-500 hover:text-white'
                    }`}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                    aria-label={`Actions pour ${track.title}`}
                    title="Actions"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>

                  {isMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setOpenMenuId(null)}
                        aria-hidden="true"
                      />
                      <div
                        role="menu"
                        aria-label={`Actions pour ${track.title}`}
                        className="absolute right-0 top-full mt-1 w-56 bg-gray-800 border border-gray-700 rounded-md shadow-xl z-30 py-1"
                      >
                        <button
                          role="menuitem"
                          onClick={() => handleQueueAction(queueActions.playNext, track)}
                          className="w-full flex items-center space-x-2 px-3 py-2 text-sm text-gray-200 hover:bg-gray-700 transition-colors"
                        >
                          <ListStart className="w-4 h-4" />
                          <span>Lire ensuite</span>
                        </button>
                        <button
                          role="menuitem"
                          onClick={() => handleQueueAction(queueActions.addToQueue, track)}
                          className="w-full flex items-center space-x-2 px-3 py-2 text-sm text-gray-200 hover:bg-gray-700 transition-colors"
                        >
                          <ListPlus className="w-4 h-4" />
                          <span>Ajouter à la file d’attente</span>
                        </button>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            {/* Like Button */}
            <div className="col-span-1 flex items-center justify-center">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLike(track.id);
                }}
                className={`transition-colors ${
                  isLiked ? 'text-green-500' : 'text-gray-400 hover:text-white'
                }`}
                aria-label={isLiked ? 'Retirer des titres aimés' : 'Ajouter aux titres aimés'}
                title={isLiked ? 'Retirer des titres aimés' : 'Ajouter aux titres aimés'}
              >
                <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
              </button>
            </div>

            {/* Duration */}
            <div className="col-span-1 flex items-center justify-end">
              <span className="text-gray-400 text-sm">
                {formatTime(track.duration)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
