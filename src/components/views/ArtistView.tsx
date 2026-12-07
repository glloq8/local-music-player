import { Play, Shuffle, User } from 'lucide-react';
import { Album, Track } from '../../types/music';
import { AlbumGrid } from '../AlbumGrid';
import { CoverArt } from '../CoverArt';

interface ArtistViewProps {
  artistName: string;
  albums: Album[];
  onAlbumClick: (albumId: string) => void;
  onPlayAlbum: (album: Album) => void;
  onSetAlbumCover: (albumId: string, coverArt: string) => void;
  onPlayArtist: (tracks: Track[], shuffle?: boolean) => void;
}

export function ArtistView({
  artistName,
  albums,
  onAlbumClick,
  onPlayAlbum,
  onSetAlbumCover,
  onPlayArtist,
}: ArtistViewProps) {
  const tracks = albums.flatMap((album) => album.tracks);
  const coverArt = albums.find((album) => album.coverArt)?.coverArt;

  return (
    <div className="p-6">
      <div className="flex items-center space-x-6 mb-8">
        <div className="w-48 h-48 flex-shrink-0">
          <CoverArt
            src={coverArt}
            alt={`Pochette de ${artistName}`}
            className="w-full h-full object-cover rounded-full shadow-lg"
            fallback={
              <div className="w-full h-full bg-gradient-to-br from-gray-700 to-gray-800 rounded-full flex items-center justify-center">
                <User className="w-24 h-24 text-gray-400" />
              </div>
            }
          />
        </div>

        <div className="flex-1">
          <p className="text-sm font-medium text-white uppercase tracking-wider">Artiste</p>
          <h1 className="text-4xl md:text-6xl font-bold text-white mb-2">{artistName}</h1>
          <p className="text-gray-400">
            {albums.length} {albums.length === 1 ? 'album' : 'albums'} • {tracks.length}{' '}
            {tracks.length === 1 ? 'titre' : 'titres'}
          </p>

          <div className="flex items-center space-x-4 mt-6">
            <button
              onClick={() => onPlayArtist(tracks)}
              className="w-14 h-14 bg-green-500 rounded-full flex items-center justify-center hover:bg-green-400 hover:scale-105 transition-all"
              aria-label={`Lire tous les titres de ${artistName}`}
              title="Tout lire"
            >
              <Play className="w-6 h-6 text-black ml-1" />
            </button>

            <button
              onClick={() => onPlayArtist(tracks, true)}
              className="flex items-center space-x-2 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-full transition-colors"
              aria-label={`Lire ${artistName} en mode aléatoire`}
              title="Lecture aléatoire"
            >
              <Shuffle className="w-4 h-4" />
              <span>Lecture aléatoire</span>
            </button>
          </div>
        </div>
      </div>

      <h2 className="text-2xl font-semibold text-white mb-4">Albums</h2>
      {albums.length > 0 ? (
        <AlbumGrid
          albums={albums}
          onAlbumClick={(album) => onAlbumClick(album.id)}
          onPlayAlbum={onPlayAlbum}
          onSetAlbumCover={onSetAlbumCover}
        />
      ) : (
        <p className="text-gray-400">Aucun album pour cet artiste.</p>
      )}
    </div>
  );
}
