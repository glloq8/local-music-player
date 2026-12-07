import { useState, useCallback, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { Player } from './components/Player';
import { HomeView } from './components/views/HomeView';
import { LibraryView } from './components/views/LibraryView';
import { LikedSongsView } from './components/views/LikedSongsView';
import { SettingsView } from './components/views/SettingsView';
import { PlaylistView } from './components/views/PlaylistView';
import { AlbumView } from './components/views/AlbumView';
import { ArtistView } from './components/views/ArtistView';
import { NowPlayingView } from './components/views/NowPlayingView';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useLocalStorage } from './hooks/useLocalStorage';
import { Track, Playlist, ViewType, MusicLibrary, Album } from './types/music';
import { getAlbumId, groupTracksByAlbum } from './utils/albumUtils';
import { deleteAudioFiles, getAudioFile, saveAudioFile } from './utils/audioStore';

const BASE_VIEWS: ViewType[] = ['home', 'library', 'liked', 'settings', 'queue'];

interface Route {
  view: ViewType;
  albumId: string;
  playlistId: string;
  artistName: string;
}

function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [segment, ...rest] = raw.split('/');
  const id = decodeURIComponent(rest.join('/'));

  if (segment === 'album' && id) {
    return { view: 'album', albumId: id, playlistId: '', artistName: '' };
  }
  if (segment === 'playlist' && id) {
    return { view: 'playlist', albumId: '', playlistId: id, artistName: '' };
  }
  if (segment === 'artist' && id) {
    return { view: 'artist', albumId: '', playlistId: '', artistName: id };
  }
  if (BASE_VIEWS.includes(segment as ViewType)) {
    return { view: segment as ViewType, albumId: '', playlistId: '', artistName: '' };
  }
  return { view: 'home', albumId: '', playlistId: '', artistName: '' };
}

function buildHash(view: ViewType, albumId: string, playlistId: string, artistName: string): string {
  if (view === 'album' && albumId) {
    return `#/album/${encodeURIComponent(albumId)}`;
  }
  if (view === 'playlist' && playlistId) {
    return `#/playlist/${encodeURIComponent(playlistId)}`;
  }
  if (view === 'artist' && artistName) {
    return `#/artist/${encodeURIComponent(artistName)}`;
  }
  return `#/${view}`;
}

function shuffleTracks<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function App() {
  const initialRoute = parseHash(window.location.hash);

  const [currentView, setCurrentView] = useState<ViewType>(initialRoute.view);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(initialRoute.playlistId);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>(initialRoute.albumId);
  const [selectedArtistName, setSelectedArtistName] = useState<string>(initialRoute.artistName);
  const [tracksReady, setTracksReady] = useState(false);
  
  const [musicLibrary, setMusicLibrary] = useLocalStorage<MusicLibrary>('musicLibrary', {
    tracks: [],
    playlists: [],
    likedSongs: [],
    recentlyPlayed: [],
    albumCovers: {},
  });

  const albumCovers = musicLibrary.albumCovers || {};

  const {
    playerState,
    playTrack,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    toggleRepeat,
    clearPlayback,
  } = useAudioPlayer(musicLibrary.tracks, tracksReady);

  // Restore the audio files saved in IndexedDB and attach fresh object URLs.
  useEffect(() => {
    let cancelled = false;

    const rehydrateAudio = async () => {
      const urlsById = new Map<string, string>();

      await Promise.all(
        musicLibrary.tracks.map(async (track) => {
          const blob = await getAudioFile(track.id);
          if (blob) {
            urlsById.set(track.id, URL.createObjectURL(blob));
          }
        })
      );

      if (cancelled) return;

      if (urlsById.size > 0) {
        setMusicLibrary(prev => ({
          ...prev,
          tracks: prev.tracks.map(track =>
            urlsById.has(track.id)
              ? { ...track, url: urlsById.get(track.id)! }
              : track
          ),
        }));
      }

      setTracksReady(true);
    };

    void rehydrateAudio();

    return () => {
      cancelled = true;
    };
    // Runs once on mount: the initial library is read synchronously from localStorage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the URL hash in sync with the current view (refresh keeps the same page).
  useEffect(() => {
    const nextHash = buildHash(currentView, selectedAlbumId, selectedPlaylistId, selectedArtistName);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, [currentView, selectedAlbumId, selectedPlaylistId, selectedArtistName]);

  // React to browser back/forward navigation and manual hash edits.
  useEffect(() => {
    const handleHashChange = () => {
      const route = parseHash(window.location.hash);
      setCurrentView(route.view);
      setSelectedAlbumId(route.albumId);
      setSelectedPlaylistId(route.playlistId);
      setSelectedArtistName(route.artistName);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleLoadTracks = useCallback((tracks: Track[]) => {
    let added = 0;
    let updated = 0;

    // Copy the audio bytes into IndexedDB so they survive a page reload.
    tracks.forEach(track => {
      if (track.file instanceof Blob) {
        void saveAudioFile(track.id, track.file);
      }
    });

    setMusicLibrary(prev => {
      const tracksById = new Map(prev.tracks.map(track => [track.id, track]));

      tracks.forEach(track => {
        if (tracksById.has(track.id)) {
          updated += 1;
        } else {
          added += 1;
        }
        // Replace existing entries so a rescan refreshes the File/object URL
        // instead of creating a duplicate.
        tracksById.set(track.id, track);
      });

      const customCovers = prev.albumCovers || {};

      return {
        ...prev,
        tracks: Array.from(tracksById.values()).map(track => {
          const customCover = customCovers[getAlbumId(track)];
          return customCover ? { ...track, coverArt: customCover } : track;
        }),
      };
    });

    return { added, updated };
  }, [setMusicLibrary]);

  const handleSetAlbumCover = useCallback((albumId: string, coverArt: string) => {
    setMusicLibrary(prev => ({
      ...prev,
      albumCovers: { ...(prev.albumCovers || {}), [albumId]: coverArt },
      tracks: prev.tracks.map(track =>
        getAlbumId(track) === albumId ? { ...track, coverArt } : track
      ),
    }));
  }, [setMusicLibrary]);

  const handleRemoveAlbum = useCallback((albumId: string) => {
    const removedTrackIds = new Set(
      musicLibrary.tracks.filter((track) => getAlbumId(track) === albumId).map((track) => track.id)
    );

    if (removedTrackIds.size === 0) return;

    // Remove only the app's cached audio copies (never the user's MP3 files on disk).
    void deleteAudioFiles(Array.from(removedTrackIds));

    setMusicLibrary((prev) => {
      const { [albumId]: _removedCover, ...remainingCovers } = prev.albumCovers || {};

      return {
        ...prev,
        tracks: prev.tracks.filter((track) => !removedTrackIds.has(track.id)),
        playlists: prev.playlists.map((playlist) => ({
          ...playlist,
          tracks: playlist.tracks.filter((trackId) => !removedTrackIds.has(trackId)),
        })),
        likedSongs: prev.likedSongs.filter((trackId) => !removedTrackIds.has(trackId)),
        recentlyPlayed: prev.recentlyPlayed.filter((trackId) => !removedTrackIds.has(trackId)),
        albumCovers: remainingCovers,
      };
    });

    if (selectedAlbumId === albumId) {
      setSelectedAlbumId('');
      setCurrentView('library');
    }

    const isPlayingRemovedAlbum =
      (playerState.currentTrack ? removedTrackIds.has(playerState.currentTrack.id) : false) ||
      playerState.queue.some((track) => removedTrackIds.has(track.id));

    if (isPlayingRemovedAlbum) {
      clearPlayback();
    }
  }, [
    clearPlayback,
    musicLibrary.tracks,
    playerState.currentTrack,
    playerState.queue,
    selectedAlbumId,
    setMusicLibrary,
  ]);

  const handleTrackPlay = useCallback((track: Track, queue: Track[], index: number) => {
    playTrack(track, queue, index);
    
    // Add to recently played
    setMusicLibrary(prev => ({
      ...prev,
      recentlyPlayed: [
        track.id,
        ...prev.recentlyPlayed.filter(id => id !== track.id)
      ].slice(0, 50),
    }));
  }, [playTrack, setMusicLibrary]);

  const handleToggleLike = useCallback((trackId: string) => {
    setMusicLibrary(prev => ({
      ...prev,
      likedSongs: prev.likedSongs.includes(trackId)
        ? prev.likedSongs.filter(id => id !== trackId)
        : [...prev.likedSongs, trackId],
    }));
  }, [setMusicLibrary]);

  const handleCreatePlaylist = useCallback(() => {
    const name = prompt('Nom de la playlist :');
    if (!name) return;

    const newPlaylist: Playlist = {
      id: `playlist-${Date.now()}`,
      name,
      tracks: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    setMusicLibrary(prev => ({
      ...prev,
      playlists: [...prev.playlists, newPlaylist],
    }));

    setSelectedPlaylistId(newPlaylist.id);
    setCurrentView('playlist');
  }, [setMusicLibrary]);

  const handleUpdatePlaylist = useCallback((updatedPlaylist: Playlist) => {
    setMusicLibrary(prev => ({
      ...prev,
      playlists: prev.playlists.map(p => 
        p.id === updatedPlaylist.id ? updatedPlaylist : p
      ),
    }));
  }, [setMusicLibrary]);

  const handleDeletePlaylist = useCallback((playlistId: string) => {
    setMusicLibrary(prev => ({
      ...prev,
      playlists: prev.playlists.filter(p => p.id !== playlistId),
    }));
    setSelectedPlaylistId('');
    setCurrentView('home');
  }, [setMusicLibrary]);

  const handleAlbumSelect = useCallback((albumId: string) => {
    setSelectedAlbumId(albumId);
    setCurrentView('album');
  }, []);

  const handleArtistSelect = useCallback((artistName: string) => {
    setSelectedArtistName(artistName);
    setCurrentView('artist');
  }, []);

  const handlePlayAlbum = useCallback((album: Album) => {
    if (album.tracks.length > 0) {
      handleTrackPlay(album.tracks[0], album.tracks, 0);
    }
  }, [handleTrackPlay]);

  const handlePlayArtist = useCallback((artistTracks: Track[], shuffle = false) => {
    if (artistTracks.length === 0) return;
    const queue = shuffle ? shuffleTracks(artistTracks) : artistTracks;
    handleTrackPlay(queue[0], queue, 0);
  }, [handleTrackPlay]);

  const handleAddToPlaylist = useCallback((playlistId: string, trackId: string) => {
    setMusicLibrary(prev => ({
      ...prev,
      playlists: prev.playlists.map(p => 
        p.id === playlistId 
          ? { ...p, tracks: [...p.tracks, trackId], updatedAt: new Date() }
          : p
      ),
    }));
  }, [setMusicLibrary]);

  const handleRemoveFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setMusicLibrary(prev => ({
      ...prev,
      playlists: prev.playlists.map(p => 
        p.id === playlistId 
          ? { ...p, tracks: p.tracks.filter(id => id !== trackId), updatedAt: new Date() }
          : p
      ),
    }));
  }, [setMusicLibrary]);

  const handleAddAlbumToPlaylist = useCallback((playlistId: string, album: Album) => {
    const trackIds = album.tracks.map(track => track.id);
    setMusicLibrary(prev => ({
      ...prev,
      playlists: prev.playlists.map(p => 
        p.id === playlistId 
          ? { ...p, tracks: [...p.tracks, ...trackIds], updatedAt: new Date() }
          : p
      ),
    }));
  }, [setMusicLibrary]);

  const recentTracks = musicLibrary.tracks
    .filter(track => musicLibrary.recentlyPlayed.includes(track.id))
    .sort(
      (a, b) =>
        musicLibrary.recentlyPlayed.indexOf(a.id) - musicLibrary.recentlyPlayed.indexOf(b.id)
    );

  const selectedPlaylist = musicLibrary.playlists.find(p => p.id === selectedPlaylistId);

  const albums = groupTracksByAlbum(musicLibrary.tracks, albumCovers);
  const selectedAlbum = albums.find(album => album.id === selectedAlbumId);
  const selectedArtistAlbums = selectedArtistName
    ? albums.filter((album) => album.artist === selectedArtistName)
    : [];

  const currentTrackCover = playerState.currentTrack
    ? albums.find(album => album.id === getAlbumId(playerState.currentTrack!))?.coverArt
      || playerState.currentTrack.coverArt
    : undefined;

  useEffect(() => {
    const defaultTitle = 'Lecteur de musique local';

    if (playerState.currentTrack) {
      document.title = `${playerState.currentTrack.title} - ${playerState.currentTrack.artist}`;
      return;
    }

    document.title = defaultTitle;
  }, [playerState.currentTrack]);

  const renderCurrentView = () => {
    switch (currentView) {
      case 'home':
        return (
          <HomeView
            recentTracks={recentTracks}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            likedSongs={musicLibrary.likedSongs}
            onToggleLike={handleToggleLike}
          />
        );
      case 'library':
        return (
          <LibraryView
            tracks={musicLibrary.tracks}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            likedSongs={musicLibrary.likedSongs}
            onToggleLike={handleToggleLike}
            onAlbumSelect={handleAlbumSelect}
            onArtistSelect={handleArtistSelect}
            selectedArtistName={selectedArtistName}
            albumCovers={albumCovers}
            onSetAlbumCover={handleSetAlbumCover}
          />
        );
      case 'liked':
        return (
          <LikedSongsView
            tracks={musicLibrary.tracks}
            likedSongs={musicLibrary.likedSongs}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            onToggleLike={handleToggleLike}
          />
        );
      case 'settings':
        return (
          <SettingsView
            onLoadTracks={handleLoadTracks}
            tracksCount={musicLibrary.tracks.length}
          />
        );
      case 'playlist':
        return selectedPlaylist ? (
          <PlaylistView
            playlist={selectedPlaylist}
            tracks={musicLibrary.tracks}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            likedSongs={musicLibrary.likedSongs}
            onToggleLike={handleToggleLike}
            onUpdatePlaylist={handleUpdatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onAddToPlaylist={handleAddToPlaylist}
            onRemoveFromPlaylist={handleRemoveFromPlaylist}
          />
        ) : (
          <div className="p-6">
            <p className="text-gray-400">Playlist introuvable</p>
          </div>
        );
      case 'album':
        return selectedAlbum ? (
          <AlbumView
            album={selectedAlbum}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            onPlayAlbum={handlePlayAlbum}
            likedSongs={musicLibrary.likedSongs}
            onToggleLike={handleToggleLike}
            playlists={musicLibrary.playlists}
            onAddAlbumToPlaylist={handleAddAlbumToPlaylist}
            onSetAlbumCover={handleSetAlbumCover}
            onRemoveAlbum={handleRemoveAlbum}
          />
        ) : (
          <div className="p-6">
            <p className="text-gray-400">Album introuvable</p>
          </div>
        );
      case 'artist':
        return selectedArtistName && selectedArtistAlbums.length > 0 ? (
          <ArtistView
            artistName={selectedArtistName}
            albums={selectedArtistAlbums}
            onAlbumClick={handleAlbumSelect}
            onPlayAlbum={handlePlayAlbum}
            onSetAlbumCover={handleSetAlbumCover}
            onPlayArtist={handlePlayArtist}
          />
        ) : (
          <div className="p-6">
            <p className="text-gray-400">Artiste introuvable</p>
          </div>
        );
      case 'queue':
        return (
          <NowPlayingView
            queue={playerState.queue}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            likedSongs={musicLibrary.likedSongs}
            onToggleLike={handleToggleLike}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="h-screen bg-black text-white flex flex-col">
      <div className="flex-1 flex overflow-hidden">
        <Sidebar
          currentView={currentView}
          onViewChange={setCurrentView}
          playlists={musicLibrary.playlists}
          onCreatePlaylist={handleCreatePlaylist}
          selectedPlaylistId={selectedPlaylistId}
          onSelectPlaylist={setSelectedPlaylistId}
        />
        
        <main className="flex-1 overflow-y-auto bg-gradient-to-b from-gray-900 to-black">
          {renderCurrentView()}
        </main>
      </div>
      
      <Player
        playerState={playerState}
        onTogglePlayPause={togglePlayPause}
        onPlayNext={playNext}
        onPlayPrevious={playPrevious}
        onSeek={seekTo}
        onVolumeChange={setVolume}
        onToggleMute={toggleMute}
        onToggleShuffle={toggleShuffle}
        onToggleRepeat={toggleRepeat}
        likedSongs={musicLibrary.likedSongs}
        onToggleLike={handleToggleLike}
        coverArt={currentTrackCover}
        onOpenQueue={() => setCurrentView('queue')}
      />
    </div>
  );
}

export default App;
