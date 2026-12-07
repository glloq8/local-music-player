import React from 'react';
import { Camera, Play, Music } from 'lucide-react';
import { Album } from '../types/music';
import { CoverArt } from './CoverArt';
import { imageBlobToDataUrl } from '../utils/imageUtils';

interface AlbumGridProps {
  albums: Album[];
  onAlbumClick: (album: Album) => void;
  onPlayAlbum: (album: Album) => void;
  onSetAlbumCover: (albumId: string, coverArt: string) => void;
}

export function AlbumGrid({
  albums,
  onAlbumClick,
  onPlayAlbum,
  onSetAlbumCover,
}: AlbumGridProps) {
  const handleCoverSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
    albumId: string
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const dataUrl = await imageBlobToDataUrl(file);
    if (dataUrl) {
      onSetAlbumCover(albumId, dataUrl);
    }
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
      {albums.map((album) => (
        <div
          key={album.id}
          className="bg-gray-800 p-4 rounded-lg hover:bg-gray-700 transition-colors cursor-pointer group"
          onClick={() => onAlbumClick(album)}
        >
          <div className="relative mb-4">
            <CoverArt
              src={album.coverArt}
              alt={`Pochette de ${album.name}`}
              className="w-full aspect-square object-cover rounded-md"
              fallback={
                <div className="w-full aspect-square bg-gray-600 rounded-md flex items-center justify-center">
                  <Music className="w-8 h-8 text-gray-400" />
                </div>
              }
            />

            <label
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.currentTarget.click();
                }
              }}
              tabIndex={0}
              role="button"
              aria-label={`Changer la pochette de ${album.name}`}
              title="Changer la pochette de l’album"
              className="absolute top-2 right-2 w-8 h-8 bg-black/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-black/80 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-white" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => handleCoverSelected(event, album.id)}
              />
            </label>

            <button
              onClick={(event) => {
                event.stopPropagation();
                onPlayAlbum(album);
              }}
              className="absolute bottom-2 right-2 w-10 h-10 bg-green-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-green-400 hover:scale-105"
              aria-label={`Lire ${album.name}`}
              title={`Lire ${album.name}`}
            >
              <Play className="w-5 h-5 text-black ml-0.5" />
            </button>
          </div>

          <div>
            <h3 className="font-semibold text-white truncate mb-1">{album.name}</h3>
            <p className="text-sm text-gray-400 truncate">{album.artist}</p>
            <p className="text-xs text-gray-500 mt-1">
              {album.tracks.length} {album.tracks.length === 1 ? 'titre' : 'titres'}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
