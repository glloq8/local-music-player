import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search, X, Music, Disc3, User, ListMusic } from 'lucide-react';
import { Album, Playlist, Track } from '../types/music';
import { CoverArt } from './CoverArt';

interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
  tracks: Track[];
  albums: Album[];
  playlists: Playlist[];
  onPlayTrack: (track: Track, queue: Track[], index: number) => void;
  onSelectAlbum: (albumId: string) => void;
  onSelectArtist: (artistName: string) => void;
  onSelectPlaylist: (playlistId: string) => void;
}

/** Lowercase + strip accents so "É" matches "e". */
function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

interface ResultRowProps {
  index: number;
  active: boolean;
  onActivate: () => void;
  onHover: () => void;
  children: ReactNode;
}

function ResultRow({ index, active, onActivate, onHover, children }: ResultRowProps) {
  return (
    <button
      type="button"
      data-search-index={index}
      onMouseEnter={onHover}
      onClick={onActivate}
      className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors ${
        active ? 'bg-gray-800' : 'hover:bg-gray-800/60'
      }`}
    >
      {children}
    </button>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">
      {children}
    </div>
  );
}

export function SearchDialog({
  open,
  onClose,
  tracks,
  albums,
  playlists,
  onPlayTrack,
  onSelectAlbum,
  onSelectArtist,
  onSelectPlaylist,
}: SearchDialogProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const normalizedQuery = useMemo(() => normalize(query.trim()), [query]);

  const matchingTracks = useMemo(() => {
    if (!normalizedQuery) return [];
    return tracks
      .filter((track) =>
        normalize(`${track.title} ${track.artist} ${track.album}`).includes(normalizedQuery)
      )
      .slice(0, 8);
  }, [tracks, normalizedQuery]);

  const matchingAlbums = useMemo(() => {
    if (!normalizedQuery) return [];
    return albums
      .filter((album) => normalize(`${album.name} ${album.artist}`).includes(normalizedQuery))
      .slice(0, 6);
  }, [albums, normalizedQuery]);

  const matchingArtists = useMemo(() => {
    if (!normalizedQuery) return [];
    const names = new Set<string>();
    tracks.forEach((track) => {
      if (track.artist) names.add(track.artist);
    });
    return Array.from(names)
      .filter((name) => normalize(name).includes(normalizedQuery))
      .slice(0, 6);
  }, [tracks, normalizedQuery]);

  const matchingPlaylists = useMemo(() => {
    if (!normalizedQuery) return [];
    return playlists
      .filter((playlist) => normalize(playlist.name).includes(normalizedQuery))
      .slice(0, 6);
  }, [playlists, normalizedQuery]);

  const totalResults =
    matchingTracks.length + matchingAlbums.length + matchingArtists.length + matchingPlaylists.length;

  // Reset state whenever the dialog opens.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [normalizedQuery]);

  // Keep the keyboard selection visible in the scrollable results list.
  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(
      `[data-search-index="${activeIndex}"]`
    );
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open, totalResults]);

  const activateByFlatIndex = (flatIndex: number) => {
    let cursor = flatIndex;

    if (cursor < matchingTracks.length) {
      const index = cursor;
      onPlayTrack(matchingTracks[index], matchingTracks, index);
      onClose();
      return;
    }
    cursor -= matchingTracks.length;

    if (cursor < matchingAlbums.length) {
      onSelectAlbum(matchingAlbums[cursor].id);
      onClose();
      return;
    }
    cursor -= matchingAlbums.length;

    if (cursor < matchingArtists.length) {
      onSelectArtist(matchingArtists[cursor]);
      onClose();
      return;
    }
    cursor -= matchingArtists.length;

    if (cursor < matchingPlaylists.length) {
      onSelectPlaylist(matchingPlaylists[cursor].id);
      onClose();
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }

    if (totalResults === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % totalResults);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + totalResults) % totalResults);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activateByFlatIndex(activeIndex);
    }
  };

  if (!open) return null;

  const albumOffset = matchingTracks.length;
  const artistOffset = albumOffset + matchingAlbums.length;
  const playlistOffset = artistOffset + matchingArtists.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-24"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Recherche globale"
        className="w-full max-w-2xl bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-800">
          <Search className="w-5 h-5 text-gray-400 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Rechercher des titres, albums, artistes, playlists…"
            aria-label="Rechercher dans la bibliothèque"
            className="flex-1 bg-transparent text-white placeholder-gray-500 focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-white transition-colors"
            aria-label="Fermer la recherche"
            title="Fermer (Échap)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="max-h-[60vh] overflow-y-auto py-1">
          {!normalizedQuery ? (
            <p className="px-4 py-8 text-sm text-gray-400 text-center">
              Commencez à taper pour rechercher dans votre bibliothèque.
              <span className="block mt-2 text-gray-500">Ctrl+K ou / pour ouvrir la recherche</span>
            </p>
          ) : totalResults === 0 ? (
            <p className="px-4 py-8 text-sm text-gray-400 text-center">
              Aucun résultat pour « {query.trim()} ».
            </p>
          ) : (
            <>
              {matchingTracks.length > 0 && (
                <div>
                  <SectionTitle>Titres</SectionTitle>
                  {matchingTracks.map((track, index) => (
                    <ResultRow
                      key={`track-${track.id}`}
                      index={index}
                      active={activeIndex === index}
                      onHover={() => setActiveIndex(index)}
                      onActivate={() => {
                        onPlayTrack(track, matchingTracks, index);
                        onClose();
                      }}
                    >
                      <div className="w-9 h-9 flex-shrink-0 rounded overflow-hidden bg-gray-800 flex items-center justify-center">
                        <CoverArt
                          src={track.coverArt}
                          alt={`Pochette de ${track.album}`}
                          className="w-full h-full object-cover"
                          fallback={<Music className="w-4 h-4 text-gray-500" />}
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{track.title}</p>
                        <p className="text-xs text-gray-400 truncate">
                          {track.artist} • {track.album}
                        </p>
                      </div>
                    </ResultRow>
                  ))}
                </div>
              )}

              {matchingAlbums.length > 0 && (
                <div>
                  <SectionTitle>Albums</SectionTitle>
                  {matchingAlbums.map((album, index) => {
                    const flatIndex = albumOffset + index;
                    return (
                      <ResultRow
                        key={`album-${album.id}`}
                        index={flatIndex}
                        active={activeIndex === flatIndex}
                        onHover={() => setActiveIndex(flatIndex)}
                        onActivate={() => {
                          onSelectAlbum(album.id);
                          onClose();
                        }}
                      >
                        <div className="w-9 h-9 flex-shrink-0 rounded overflow-hidden bg-gray-800 flex items-center justify-center">
                          <CoverArt
                            src={album.coverArt}
                            alt={`Pochette de ${album.name}`}
                            className="w-full h-full object-cover"
                            fallback={<Disc3 className="w-4 h-4 text-gray-500" />}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{album.name}</p>
                          <p className="text-xs text-gray-400 truncate">
                            Album • {album.artist}
                          </p>
                        </div>
                      </ResultRow>
                    );
                  })}
                </div>
              )}

              {matchingArtists.length > 0 && (
                <div>
                  <SectionTitle>Artistes</SectionTitle>
                  {matchingArtists.map((name, index) => {
                    const flatIndex = artistOffset + index;
                    return (
                      <ResultRow
                        key={`artist-${name}`}
                        index={flatIndex}
                        active={activeIndex === flatIndex}
                        onHover={() => setActiveIndex(flatIndex)}
                        onActivate={() => {
                          onSelectArtist(name);
                          onClose();
                        }}
                      >
                        <div className="w-9 h-9 flex-shrink-0 rounded-full bg-gray-800 flex items-center justify-center">
                          <User className="w-4 h-4 text-gray-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{name}</p>
                          <p className="text-xs text-gray-400">Artiste</p>
                        </div>
                      </ResultRow>
                    );
                  })}
                </div>
              )}

              {matchingPlaylists.length > 0 && (
                <div>
                  <SectionTitle>Playlists</SectionTitle>
                  {matchingPlaylists.map((playlist, index) => {
                    const flatIndex = playlistOffset + index;
                    return (
                      <ResultRow
                        key={`playlist-${playlist.id}`}
                        index={flatIndex}
                        active={activeIndex === flatIndex}
                        onHover={() => setActiveIndex(flatIndex)}
                        onActivate={() => {
                          onSelectPlaylist(playlist.id);
                          onClose();
                        }}
                      >
                        <div className="w-9 h-9 flex-shrink-0 rounded bg-gray-800 flex items-center justify-center">
                          <ListMusic className="w-4 h-4 text-gray-400" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {playlist.name}
                          </p>
                          <p className="text-xs text-gray-400">
                            Playlist • {playlist.tracks.length}{' '}
                            {playlist.tracks.length === 1 ? 'titre' : 'titres'}
                          </p>
                        </div>
                      </ResultRow>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2 border-t border-gray-800 text-xs text-gray-500 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>↑ ↓ naviguer</span>
          <span>Entrée ouvrir</span>
          <span>Échap fermer</span>
        </div>
      </div>
    </div>
  );
}
