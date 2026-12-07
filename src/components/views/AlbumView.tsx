import React from 'react';
import { Play, Plus, Music, Camera, Trash2 } from 'lucide-react';
import { Album, Track, Playlist } from '../../types/music';
import { TrackList } from '../TrackList';
import { CoverArt } from '../CoverArt';
import { imageBlobToDataUrl } from '../../utils/imageUtils';

interface AlbumViewProps {
  album: Album;
  currentTrack?: Track | null;
  isPlaying: boolean;
  onTrackPlay: (track: Track, queue: Track[], index: number) => void;
  onTogglePlayPause: () => void;
  onPlayAlbum: (album: Album) => void;
  likedSongs: string[];
  onToggleLike: (trackId: string) => void;
  playlists: Playlist[];
  onAddAlbumToPlaylist: (playlistId: string, album: Album) => void;
  onSetAlbumCover: (albumId: string, coverArt: string) => void;
  onRemoveAlbum: (albumId: string) => void;
}

export function AlbumView({
  album,
  currentTrack,
  isPlaying,
  onTrackPlay,
  onTogglePlayPause,
  onPlayAlbum,
  likedSongs,
  onToggleLike,
  playlists,
  onAddAlbumToPlaylist,
  onSetAlbumCover,
  onRemoveAlbum,
}: AlbumViewProps) {
  const [showPlaylistMenu, setShowPlaylistMenu] = React.useState(false);
  const coverInputRef = React.useRef<HTMLInputElement>(null);

  const handleAddToPlaylist = (playlistId: string) => {
    onAddAlbumToPlaylist(playlistId, album);
    setShowPlaylistMenu(false);
  };

  const handleCoverSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const dataUrl = await imageBlobToDataUrl(file);
    if (dataUrl) {
      onSetAlbumCover(album.id, dataUrl);
    }
  };

  const handleRemoveAlbum = () => {
    const confirmed = window.confirm(
      `Retirer « ${album.name} » de la bibliothèque ?\n\nVos fichiers MP3 ne seront pas supprimés de votre ordinateur. Vous pourrez réimporter cet album en scannant à nouveau votre dossier.`
    );

    if (confirmed) {
      onRemoveAlbum(album.id);
    }
  };

  return (
    <div className="p-6">
      {/* Album Header */}
      <div className="flex items-center space-x-6 mb-8">
        <div className="relative w-48 h-48 flex-shrink-0 group">
          <CoverArt
            src={album.coverArt}
            alt={`Pochette de ${album.name}`}
            className="w-full h-full object-cover rounded-lg shadow-lg"
            fallback={
              <div className="w-full h-full bg-gradient-to-br from-gray-700 to-gray-800 rounded-lg flex items-center justify-center">
                <Music className="w-24 h-24 text-gray-400" />
              </div>
            }
          />

          <button
            onClick={() => coverInputRef.current?.click()}
            className="absolute inset-0 rounded-lg bg-black/50 flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
            aria-label={`Changer la pochette de ${album.name}`}
          >
            <Camera className="w-6 h-6 mb-2" />
            <span className="text-sm font-medium">Changer la pochette</span>
          </button>

          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={handleCoverSelected}
            className="hidden"
          />
        </div>
        
        <div className="flex-1">
          <p className="text-sm font-medium text-white uppercase tracking-wider">Album</p>
          <h1 className="text-4xl md:text-6xl font-bold text-white mb-2">{album.name}</h1>
          <p className="text-xl text-gray-300 mb-4">{album.artist}</p>
          <p className="text-gray-400">
            {album.tracks.length} {album.tracks.length === 1 ? 'titre' : 'titres'}
          </p>
          
          <div className="flex items-center space-x-4 mt-6">
            <button
              onClick={() => onPlayAlbum(album)}
              className="w-14 h-14 bg-green-500 rounded-full flex items-center justify-center hover:bg-green-400 hover:scale-105 transition-all"
            >
              <Play className="w-6 h-6 text-black ml-1" />
            </button>
            
            <div className="relative">
              <button
                onClick={() => setShowPlaylistMenu(!showPlaylistMenu)}
                className="flex items-center space-x-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-full transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Ajouter à une playlist</span>
              </button>
              
              {showPlaylistMenu && (
                <div className="absolute top-full left-0 mt-2 w-48 bg-gray-800 rounded-lg shadow-lg border border-gray-700 z-10">
                  <div className="p-2">
                    {playlists.length > 0 ? (
                      playlists.map((playlist) => (
                        <button
                          key={playlist.id}
                          onClick={() => handleAddToPlaylist(playlist.id)}
                          className="w-full text-left px-3 py-2 text-white hover:bg-gray-700 rounded transition-colors"
                        >
                          {playlist.name}
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-2 text-gray-400 text-sm">Aucune playlist disponible</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={handleRemoveAlbum}
              className="flex items-center space-x-2 px-4 py-2 bg-gray-800 hover:bg-red-700 text-gray-300 hover:text-white rounded-full transition-colors"
              title="Retirer cet album de la bibliothèque (les fichiers MP3 ne sont pas supprimés)"
            >
              <Trash2 className="w-4 h-4" />
              <span>Retirer de la bibliothèque</span>
            </button>
          </div>
        </div>
      </div>

      {/* Track List */}
      <div className="bg-gray-900 rounded-lg overflow-hidden">
        <TrackList
          tracks={album.tracks}
          currentTrack={currentTrack}
          isPlaying={isPlaying}
          onTrackPlay={onTrackPlay}
          onTogglePlayPause={onTogglePlayPause}
          likedSongs={likedSongs}
          onToggleLike={onToggleLike}
        />
      </div>
    </div>
  );
}