import { useState } from 'react';
import {
  ListMusic,
  Pause,
  Music,
  Heart,
  GripVertical,
  ChevronUp,
  ChevronDown,
  X,
  Save,
  ListX,
} from 'lucide-react';
import { Track } from '../../types/music';
import { formatTime } from '../../utils/audioUtils';
import { CoverArt } from '../CoverArt';

interface NowPlayingViewProps {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  isPlaying: boolean;
  onTrackPlay: (track: Track, queue: Track[], index: number) => void;
  onTogglePlayPause: () => void;
  likedSongs: string[];
  onToggleLike: (trackId: string) => void;
  onRemoveFromQueue: (index: number) => void;
  onMoveQueueItem: (from: number, to: number) => void;
  onClearQueue: () => void;
  onSaveQueueAsPlaylist: () => void;
}

export function NowPlayingView({
  queue,
  currentIndex,
  currentTrack,
  isPlaying,
  onTrackPlay,
  onTogglePlayPause,
  likedSongs,
  onToggleLike,
  onRemoveFromQueue,
  onMoveQueueItem,
  onClearQueue,
  onSaveQueueAsPlaylist,
}: NowPlayingViewProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const handleTrackClick = (track: Track, index: number) => {
    if (currentIndex === index && currentTrack?.id === track.id) {
      onTogglePlayPause();
    } else {
      onTrackPlay(track, queue, index);
    }
  };

  const handleDragStart = (event: React.DragEvent<HTMLSpanElement>, index: number) => {
    setDragIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>, index: number) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>, index: number) => {
    event.preventDefault();
    const from = dragIndex ?? Number(event.dataTransfer.getData('text/plain'));
    if (Number.isInteger(from) && from >= 0 && from !== index) {
      onMoveQueueItem(from, index);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleClearQueue = () => {
    if (window.confirm('Vider la file d’attente ? Le titre en cours continuera de jouer.')) {
      onClearQueue();
    }
  };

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

          {queue.length > 0 && (
            <div className="flex items-center space-x-3 mt-6">
              <button
                onClick={onSaveQueueAsPlaylist}
                className="flex items-center space-x-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-full transition-colors"
                aria-label="Enregistrer la file d’attente comme playlist"
                title="Enregistrer la file d’attente comme playlist"
              >
                <Save className="w-4 h-4" />
                <span>Enregistrer comme playlist</span>
              </button>
              <button
                onClick={handleClearQueue}
                className="flex items-center space-x-2 px-4 py-2 bg-gray-800 hover:bg-red-700 text-gray-300 hover:text-white rounded-full transition-colors"
                aria-label="Vider la file d’attente"
                title="Vider la file d’attente (le titre en cours reste)"
              >
                <ListX className="w-4 h-4" />
                <span>Vider la file</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {queue.length > 0 ? (
        <div className="bg-gray-900 rounded-lg overflow-hidden">
          <div className="grid grid-cols-12 gap-4 px-4 py-2 text-xs font-medium text-gray-400 uppercase tracking-wider border-b border-gray-800">
            <div className="col-span-1 text-center">#</div>
            <div className="col-span-6">Titre</div>
            <div className="col-span-2">Album</div>
            <div className="col-span-1 text-right">Durée</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>

          <div className="space-y-1 py-1">
            {queue.map((track, index) => {
              const isCurrentTrack =
                currentTrack?.id === track.id && index === currentIndex;
              const isLiked = likedSongs.includes(track.id);
              const isDragOver = dragOverIndex === index && dragIndex !== null && dragIndex !== index;

              return (
                <div
                  key={`${track.id}-${index}`}
                  draggable={false}
                  onDragOver={(event) => handleDragOver(event, index)}
                  onDrop={(event) => handleDrop(event, index)}
                  className={`grid grid-cols-12 gap-4 px-4 py-2 rounded-md group transition-colors cursor-pointer ${
                    isDragOver ? 'bg-gray-700 ring-1 ring-green-500' : 'hover:bg-gray-800'
                  }`}
                  onClick={() => handleTrackClick(track, index)}
                >
                  {/* Drag handle + index */}
                  <div className="col-span-1 flex items-center justify-center space-x-1">
                    <span
                      draggable
                      onDragStart={(event) => handleDragStart(event, index)}
                      onDragEnd={handleDragEnd}
                      className="cursor-grab active:cursor-grabbing text-gray-600 hover:text-gray-300"
                      aria-label={`Déplacer ${track.title}`}
                      title="Glisser pour déplacer"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>
                    {isCurrentTrack && isPlaying ? (
                      <Pause className="w-4 h-4 text-green-500" />
                    ) : (
                      <span className="text-sm text-gray-400 w-4 text-center">{index + 1}</span>
                    )}
                  </div>

                  {/* Cover + title */}
                  <div className="col-span-6 flex items-center space-x-3 min-w-0">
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
                  <div className="col-span-2 flex items-center">
                    <span className="text-gray-400 text-sm truncate">{track.album}</span>
                  </div>

                  {/* Duration */}
                  <div className="col-span-1 flex items-center justify-end">
                    <span className="text-gray-400 text-sm">{formatTime(track.duration)}</span>
                  </div>

                  {/* Actions */}
                  <div
                    className="col-span-2 flex items-center justify-end space-x-1"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <button
                      onClick={() => onMoveQueueItem(index, index - 1)}
                      disabled={index === 0}
                      className="p-1 text-gray-400 hover:text-white disabled:opacity-30 disabled:hover:text-gray-400 transition-colors"
                      aria-label={`Monter ${track.title}`}
                      title="Monter"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onMoveQueueItem(index, index + 1)}
                      disabled={index === queue.length - 1}
                      className="p-1 text-gray-400 hover:text-white disabled:opacity-30 disabled:hover:text-gray-400 transition-colors"
                      aria-label={`Descendre ${track.title}`}
                      title="Descendre"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onToggleLike(track.id)}
                      className={`p-1 transition-colors ${
                        isLiked ? 'text-green-500' : 'text-gray-400 hover:text-white'
                      }`}
                      aria-label={isLiked ? 'Retirer des titres aimés' : 'Ajouter aux titres aimés'}
                      title={isLiked ? 'Retirer des titres aimés' : 'Ajouter aux titres aimés'}
                    >
                      <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                    </button>
                    <button
                      onClick={() => onRemoveFromQueue(index)}
                      className="p-1 text-gray-400 hover:text-red-400 transition-colors"
                      aria-label={`Retirer ${track.title} de la file d’attente`}
                      title="Retirer de la file d’attente"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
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
