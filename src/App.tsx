import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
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
import { SearchDialog } from './components/SearchDialog';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useLocalStorage } from './hooks/useLocalStorage';
import { QueueActionsProvider } from './contexts/QueueActionsContext';
import { Track, Playlist, ViewType, MusicLibrary, Album } from './types/music';
import { getAlbumId, groupTracksByAlbum } from './utils/albumUtils';
import { clearAudioFiles, deleteAudioFiles, getAudioFile, saveAudioFile } from './utils/audioStore';
import {
  BackupProgressCallback,
  createTrackFromBackup,
  exportLibraryBackup,
  ImportMode,
  readLibraryBackup,
} from './utils/backup';

const BASE_VIEWS: ViewType[] = ['home', 'library', 'liked', 'settings', 'queue'];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return target.isContentEditable;
}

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

/** Merges imported playlists by id; imported entries win over local ones. */
function mergePlaylists(current: Playlist[], incoming: Playlist[]): Playlist[] {
  const byId = new Map(current.map((playlist) => [playlist.id, playlist]));
  incoming.forEach((playlist) => byId.set(playlist.id, playlist));
  return Array.from(byId.values());
}

function uniqueIds(ids: string[]): string[] {
  return Array.from(new Set(ids));
}

function App() {
  const initialRoute = parseHash(window.location.hash);

  const [currentView, setCurrentView] = useState<ViewType>(initialRoute.view);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(initialRoute.playlistId);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>(initialRoute.albumId);
  const [selectedArtistName, setSelectedArtistName] = useState<string>(initialRoute.artistName);
  const [tracksReady, setTracksReady] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  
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
    addToQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    clearPlayback,
  } = useAudioPlayer(musicLibrary.tracks, tracksReady);

  const playerStateRef = useRef(playerState);
  playerStateRef.current = playerState;

  const queueActions = useMemo(
    () => ({
      playNext: (track: Track) => addToQueue(track, true),
      addToQueue: (track: Track) => addToQueue(track, false),
    }),
    [addToQueue]
  );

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

  const handleExportBackup = useCallback(
    (includeAudio: boolean, onProgress?: BackupProgressCallback) =>
      exportLibraryBackup(musicLibrary, { includeAudio, onProgress }),
    [musicLibrary]
  );

  const handleImportBackup = useCallback(
    async (file: File, mode: ImportMode, onProgress?: BackupProgressCallback) => {
      const { manifest, audioByTrackId } = await readLibraryBackup(file, onProgress);

      // Starting from scratch in replace mode avoids keeping stale audio copies.
      if (mode === 'replace') {
        await clearAudioFiles();
      }

      for (const [trackId, blob] of audioByTrackId) {
        await saveAudioFile(trackId, blob);
      }

      const importedTracks = manifest.tracks.map((backupTrack) =>
        createTrackFromBackup(backupTrack, audioByTrackId.get(backupTrack.id))
      );

      const existingIds = new Set(musicLibrary.tracks.map((track) => track.id));
      const added = importedTracks.filter((track) => !existingIds.has(track.id)).length;
      const updated = importedTracks.length - added;

      setMusicLibrary((prev) => {
        const byId = new Map<string, Track>();
        if (mode === 'merge') {
          prev.tracks.forEach((track) => byId.set(track.id, track));
        }

        importedTracks.forEach((track) => {
          const existing = byId.get(track.id);
          if (!existing) {
            byId.set(track.id, track);
            return;
          }

          // Keep locally playable audio when the backup only carries metadata.
          const keepLocalAudio = !audioByTrackId.has(track.id) && Boolean(existing.url);
          byId.set(track.id, {
            ...track,
            url: keepLocalAudio ? existing.url : track.url,
            file: keepLocalAudio ? existing.file : track.file,
            coverArt: track.coverArt || existing.coverArt,
          });
        });

        const albumCovers =
          mode === 'replace'
            ? { ...(manifest.albumCovers || {}) }
            : { ...prev.albumCovers, ...(manifest.albumCovers || {}) };

        const tracks = Array.from(byId.values()).map((track) => {
          const cover = albumCovers[getAlbumId(track)];
          return cover ? { ...track, coverArt: cover } : track;
        });

        return {
          tracks,
          playlists:
            mode === 'replace'
              ? manifest.playlists || []
              : mergePlaylists(prev.playlists, manifest.playlists || []),
          likedSongs:
            mode === 'replace'
              ? manifest.likedSongs || []
              : uniqueIds([...prev.likedSongs, ...(manifest.likedSongs || [])]),
          recentlyPlayed:
            mode === 'replace'
              ? manifest.recentlyPlayed || []
              : uniqueIds([
                  ...prev.recentlyPlayed,
                  ...(manifest.recentlyPlayed || []),
                ]).slice(0, 50),
          albumCovers,
        };
      });

      if (mode === 'replace') {
        clearPlayback();
        setSelectedAlbumId('');
        setSelectedPlaylistId('');
        setSelectedArtistName('');
        setCurrentView('library');
      }

      const localPlayableIds = new Set(
        musicLibrary.tracks.filter((track) => Boolean(track.url)).map((track) => track.id)
      );
      const withoutAudio = importedTracks.filter(
        (track) => !track.url && !(mode === 'merge' && localPlayableIds.has(track.id))
      ).length;

      return {
        trackCount: importedTracks.length,
        added,
        updated,
        playlistCount: (manifest.playlists || []).length,
        likedCount: (manifest.likedSongs || []).length,
        withoutAudio,
      };
    },
    [clearPlayback, musicLibrary, setMusicLibrary]
  );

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

  const handlePlaylistSelect = useCallback((playlistId: string) => {
    setSelectedPlaylistId(playlistId);
    setCurrentView('playlist');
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

  const handleSaveQueueAsPlaylist = useCallback(() => {
    if (playerState.queue.length === 0) return;

    const defaultName = `File d’attente - ${new Date().toLocaleDateString('fr-FR')}`;
    const name = window.prompt('Nom de la playlist :', defaultName);
    if (!name) return;

    const newPlaylist: Playlist = {
      id: `playlist-${Date.now()}`,
      name,
      tracks: playerState.queue.map((track) => track.id),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    setMusicLibrary(prev => ({
      ...prev,
      playlists: [...prev.playlists, newPlaylist],
    }));
  }, [playerState.queue, setMusicLibrary]);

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

  // Media Session: expose current track/controls to the OS and media keys.
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;

    const track = playerState.currentTrack;
    if (!track) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }

    const artwork: MediaImage[] = [];
    if (currentTrackCover) {
      artwork.push({ src: currentTrackCover, sizes: '512x512' });
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
      artwork,
    });
    navigator.mediaSession.playbackState = playerState.isPlaying ? 'playing' : 'paused';
  }, [playerState.currentTrack, playerState.isPlaying, currentTrackCover]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setActionHandler !== 'function') {
      return;
    }

    const bind = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Some actions are not supported by every browser.
      }
    };

    bind('play', () => {
      if (!playerStateRef.current.isPlaying) togglePlayPause();
    });
    bind('pause', () => {
      if (playerStateRef.current.isPlaying) togglePlayPause();
    });
    bind('previoustrack', () => playPrevious());
    bind('nexttrack', () => playNext());
    bind('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekTo(details.seekTime);
      }
    });
    bind('seekbackward', (details) => {
      const offset = details.seekOffset ?? 10;
      const state = playerStateRef.current;
      seekTo(Math.max(0, state.currentTime - offset));
    });
    bind('seekforward', (details) => {
      const offset = details.seekOffset ?? 10;
      const state = playerStateRef.current;
      seekTo(Math.min(state.duration || Infinity, state.currentTime + offset));
    });

    return () => {
      (['play', 'pause', 'previoustrack', 'nexttrack', 'seekto', 'seekbackward', 'seekforward'] as MediaSessionAction[]).forEach((action) => bind(action, null));
    };
  }, [togglePlayPause, playPrevious, playNext, seekTo]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') {
      return;
    }
    if (!playerState.currentTrack || !Number.isFinite(playerState.duration) || playerState.duration <= 0) {
      return;
    }

    try {
      navigator.mediaSession.setPositionState({
        duration: playerState.duration,
        playbackRate: 1,
        position: Math.min(playerState.currentTime, playerState.duration),
      });
    } catch {
      // Ignore invalid position state updates.
    }
  }, [playerState.currentTrack, playerState.currentTime, playerState.duration]);

  // Keyboard shortcuts (ignored while typing in form fields).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const state = playerStateRef.current;
      const key = event.key.toLowerCase();

      switch (key) {
        case ' ':
        case 'k':
          event.preventDefault();
          togglePlayPause();
          break;
        case 'arrowleft':
          event.preventDefault();
          if (event.shiftKey) {
            playPrevious();
          } else {
            seekTo(Math.max(0, state.currentTime - 5));
          }
          break;
        case 'arrowright':
          event.preventDefault();
          if (event.shiftKey) {
            playNext();
          } else {
            seekTo(Math.min(state.duration || Infinity, state.currentTime + 5));
          }
          break;
        case 'arrowup':
          event.preventDefault();
          setVolume(Math.min(1, state.volume + 0.05));
          break;
        case 'arrowdown':
          event.preventDefault();
          setVolume(Math.max(0, state.volume - 0.05));
          break;
        case 'j':
          event.preventDefault();
          seekTo(Math.max(0, state.currentTime - 10));
          break;
        case 'l':
          event.preventDefault();
          seekTo(Math.min(state.duration || Infinity, state.currentTime + 10));
          break;
        case 'm':
          event.preventDefault();
          toggleMute();
          break;
        case 's':
          event.preventDefault();
          toggleShuffle();
          break;
        case 'r':
          event.preventDefault();
          toggleRepeat();
          break;
        case 'n':
          event.preventDefault();
          playNext();
          break;
        case 'p':
          event.preventDefault();
          playPrevious();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [togglePlayPause, playPrevious, playNext, seekTo, setVolume, toggleMute, toggleShuffle, toggleRepeat]);

  // Global search shortcut: Ctrl/Cmd+K or "/" (when not typing in a field).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsSearchOpen(true);
        return;
      }

      if (
        event.key === '/' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isEditableTarget(event.target)
      ) {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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
            playlistsCount={musicLibrary.playlists.length}
            likedCount={musicLibrary.likedSongs.length}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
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
            currentIndex={playerState.queueIndex}
            currentTrack={playerState.currentTrack}
            isPlaying={playerState.isPlaying}
            onTrackPlay={handleTrackPlay}
            onTogglePlayPause={togglePlayPause}
            likedSongs={musicLibrary.likedSongs}
            onToggleLike={handleToggleLike}
            onRemoveFromQueue={removeFromQueue}
            onMoveQueueItem={moveQueueItem}
            onClearQueue={clearQueue}
            onSaveQueueAsPlaylist={handleSaveQueueAsPlaylist}
          />
        );
      default:
        return null;
    }
  };

  return (
    <QueueActionsProvider value={queueActions}>
      <div className="h-screen bg-black text-white flex flex-col">
        <div className="flex-1 flex overflow-hidden">
          <Sidebar
            currentView={currentView}
            onViewChange={setCurrentView}
            playlists={musicLibrary.playlists}
            onCreatePlaylist={handleCreatePlaylist}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylist={setSelectedPlaylistId}
            onOpenSearch={() => setIsSearchOpen(true)}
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

        <SearchDialog
          open={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          tracks={musicLibrary.tracks}
          albums={albums}
          playlists={musicLibrary.playlists}
          onPlayTrack={handleTrackPlay}
          onSelectAlbum={handleAlbumSelect}
          onSelectArtist={handleArtistSelect}
          onSelectPlaylist={handlePlaylistSelect}
        />
      </div>
    </QueueActionsProvider>
  );
}

export default App;
