import { useState, useRef, useEffect, useCallback } from 'react';
import { Track, PlayerState } from '../types/music';

const PLAYER_STORAGE_KEY = 'playerState';

interface PersistedPlayerState {
  currentTrackId: string | null;
  queueIds: string[];
  queueIndex: number;
  currentTime: number;
  volume: number;
  isMuted: boolean;
  isShuffled: boolean;
  repeatMode: 'off' | 'all' | 'one';
}

const defaultPersistedState: PersistedPlayerState = {
  currentTrackId: null,
  queueIds: [],
  queueIndex: 0,
  currentTime: 0,
  volume: 1,
  isMuted: false,
  isShuffled: false,
  repeatMode: 'off',
};

function loadPersistedState(): PersistedPlayerState {
  try {
    const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
    if (!raw) return defaultPersistedState;

    const parsed = JSON.parse(raw) as Partial<PersistedPlayerState>;
    return {
      currentTrackId: parsed.currentTrackId ?? null,
      queueIds: Array.isArray(parsed.queueIds) ? parsed.queueIds : [],
      queueIndex: typeof parsed.queueIndex === 'number' ? parsed.queueIndex : 0,
      currentTime: typeof parsed.currentTime === 'number' ? parsed.currentTime : 0,
      volume: typeof parsed.volume === 'number' ? parsed.volume : 1,
      isMuted: Boolean(parsed.isMuted),
      isShuffled: Boolean(parsed.isShuffled),
      repeatMode:
        parsed.repeatMode === 'all' || parsed.repeatMode === 'one' ? parsed.repeatMode : 'off',
    };
  } catch (error) {
    console.warn('Impossible de lire l’état du lecteur :', error);
    return defaultPersistedState;
  }
}

function writePersistedState(state: PersistedPlayerState): void {
  try {
    window.localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.warn('Impossible d’enregistrer l’état du lecteur :', error);
  }
}

function clampVolume(volume: number): number {
  return Math.max(0, Math.min(1, volume));
}

export function useAudioPlayer(tracks: Track[] = [], tracksReady = true) {
  const persistedRef = useRef<PersistedPlayerState>(loadPersistedState());
  const persisted = persistedRef.current;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const didRestoreRef = useRef(false);

  const [playerState, setPlayerState] = useState<PlayerState>(() => ({
    currentTrack: null,
    isPlaying: false,
    currentTime: persisted.currentTime,
    duration: 0,
    volume: clampVolume(persisted.volume),
    isMuted: persisted.isMuted,
    isShuffled: persisted.isShuffled,
    repeatMode: persisted.repeatMode,
    queue: [],
    queueIndex: -1,
  }));

  // Expose the latest state to stable callbacks (persistence, media events).
  const playerStateRef = useRef(playerState);
  playerStateRef.current = playerState;

  const persistNow = useCallback((time?: number) => {
    const audio = audioRef.current;
    const state = playerStateRef.current;
    const currentTime =
      typeof time === 'number'
        ? time
        : audio && Number.isFinite(audio.currentTime)
          ? audio.currentTime
          : state.currentTime;

    writePersistedState({
      currentTrackId: state.currentTrack?.id ?? null,
      queueIds: state.queue.map((track) => track.id),
      queueIndex: state.queueIndex,
      currentTime,
      volume: state.volume,
      isMuted: state.isMuted,
      isShuffled: state.isShuffled,
      repeatMode: state.repeatMode,
    });
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.volume = clampVolume(persisted.volume);
    audio.muted = persisted.isMuted;
    audioRef.current = audio;

    const handleTimeUpdate = () => {
      setPlayerState(prev => ({
        ...prev,
        currentTime: audio.currentTime,
      }));
    };

    const handleLoadedMetadata = () => {
      setPlayerState(prev => ({
        ...prev,
        duration: Number.isFinite(audio.duration) ? audio.duration : prev.duration,
      }));
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleLoadedMetadata);

    // Persist the playback position regularly, and right before the page closes.
    // Skip writes until the previous session has been restored, otherwise the
    // empty initial state would overwrite the saved track/queue.
    const saveInterval = window.setInterval(() => {
      if (didRestoreRef.current) persistNow();
    }, 2000);
    const handlePageHide = () => {
      if (didRestoreRef.current) persistNow();
    };
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleLoadedMetadata);
      window.clearInterval(saveInterval);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      audio.pause();
    };
  }, [persistNow, persisted.isMuted, persisted.volume]);

  // Persist the meaningful player settings whenever they change.
  const currentTrackId = playerState.currentTrack?.id ?? null;
  useEffect(() => {
    // Never overwrite the saved session before it has been restored.
    if (!didRestoreRef.current) return;
    persistNow();
  }, [
    currentTrackId,
    playerState.queue,
    playerState.queueIndex,
    playerState.volume,
    playerState.isMuted,
    playerState.isShuffled,
    playerState.repeatMode,
    persistNow,
  ]);

  // Restore the previous session once the library (and its blob URLs) is ready.
  useEffect(() => {
    if (didRestoreRef.current || !tracksReady) return;
    didRestoreRef.current = true;

    if (!persisted.currentTrackId) return;

    const audio = audioRef.current;
    if (!audio) return;

    const restoredQueue = persisted.queueIds
      .map(id => tracks.find(track => track.id === id))
      .filter((track): track is Track => Boolean(track));

    const currentTrack = tracks.find(track => track.id === persisted.currentTrackId);
    if (!currentTrack) return;

    const queue = restoredQueue.length > 0 ? restoredQueue : [currentTrack];
    const queueIndex = Math.max(
      0,
      queue.findIndex(track => track.id === currentTrack.id)
    );

    const restoreTime = Math.max(0, persisted.currentTime);

    audio.src = currentTrack.url;
    audio.volume = clampVolume(persisted.volume);
    audio.muted = persisted.isMuted;
    audio.load();

    const applyRestoreTime = () => {
      if (restoreTime > 0 && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(restoreTime, Math.max(0, audio.duration - 0.25));
      }
    };

    if (audio.readyState >= 1) {
      applyRestoreTime();
    } else {
      audio.addEventListener('loadedmetadata', applyRestoreTime, { once: true });
    }

    setPlayerState(prev => ({
      ...prev,
      currentTrack,
      queue,
      queueIndex,
      currentTime: restoreTime,
      duration: currentTrack.duration || prev.duration,
      isPlaying: false,
    }));
  }, [tracksReady, tracks, persisted]);

  const playTrack = useCallback((track: Track, queue: Track[] = [], startIndex: number = 0) => {
    if (!audioRef.current) return;

    // A deliberate user action takes precedence over session restoration.
    didRestoreRef.current = true;

    const audio = audioRef.current;
    audio.src = track.url;
    audio.load();

    setPlayerState(prev => ({
      ...prev,
      currentTrack: track,
      queue: queue.length > 0 ? queue : [track],
      queueIndex: startIndex,
      isPlaying: true,
      currentTime: 0,
    }));

    audio.play().catch(console.error);
  }, []);

  const togglePlayPause = useCallback(() => {
    if (!audioRef.current || !playerState.currentTrack) return;

    const audio = audioRef.current;
    
    if (playerState.isPlaying) {
      audio.pause();
    } else {
      if (!audio.src) {
        audio.src = playerState.currentTrack.url;
      }
      audio.play().catch(console.error);
    }

    setPlayerState(prev => ({
      ...prev,
      isPlaying: !prev.isPlaying,
    }));

    persistNow(audio.currentTime);
  }, [playerState.isPlaying, playerState.currentTrack, persistNow]);

  const playNext = useCallback(() => {
    if (playerState.queue.length === 0) return false;

    let nextIndex = playerState.queueIndex + 1;
    
    if (nextIndex >= playerState.queue.length) {
      if (playerState.repeatMode === 'all') {
        nextIndex = 0;
      } else {
        return false;
      }
    }

    const nextTrack = playerState.queue[nextIndex];
    if (nextTrack) {
      playTrack(nextTrack, playerState.queue, nextIndex);
      return true;
    }
    return false;
  }, [playerState.queue, playerState.queueIndex, playerState.repeatMode, playTrack]);

  // Rebind the "ended" listener whenever the queue/repeat mode changes so it
  // always advances using the current player state instead of a stale closure.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleEnded = () => {
      if (playerState.repeatMode === 'one') {
        audio.currentTime = 0;
        void audio.play();
        return;
      }

      if (!playNext()) {
        setPlayerState(prev => ({ ...prev, isPlaying: false }));
      }
    };

    audio.addEventListener('ended', handleEnded);
    return () => audio.removeEventListener('ended', handleEnded);
  }, [playNext, playerState.repeatMode]);

  const playPrevious = useCallback(() => {
    if (playerState.queue.length === 0) return;

    let prevIndex = playerState.queueIndex - 1;
    
    if (prevIndex < 0) {
      if (playerState.repeatMode === 'all') {
        prevIndex = playerState.queue.length - 1;
      } else {
        return;
      }
    }

    const prevTrack = playerState.queue[prevIndex];
    if (prevTrack) {
      playTrack(prevTrack, playerState.queue, prevIndex);
    }
  }, [playerState.queue, playerState.queueIndex, playerState.repeatMode, playTrack]);

  const seekTo = useCallback((time: number) => {
    if (!audioRef.current) return;
    
    audioRef.current.currentTime = time;
    setPlayerState(prev => ({
      ...prev,
      currentTime: time,
    }));
    persistNow(time);
  }, [persistNow]);

  const setVolume = useCallback((volume: number) => {
    if (!audioRef.current) return;
    
    const clampedVolume = clampVolume(volume);
    audioRef.current.volume = clampedVolume;
    
    setPlayerState(prev => ({
      ...prev,
      volume: clampedVolume,
      isMuted: clampedVolume === 0,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    if (!audioRef.current) return;
    
    const newMutedState = !playerState.isMuted;
    audioRef.current.muted = newMutedState;
    
    setPlayerState(prev => ({
      ...prev,
      isMuted: newMutedState,
    }));
  }, [playerState.isMuted]);

  const toggleShuffle = useCallback(() => {
    setPlayerState(prev => ({
      ...prev,
      isShuffled: !prev.isShuffled,
    }));
  }, []);

  const toggleRepeat = useCallback(() => {
    setPlayerState(prev => ({
      ...prev,
      repeatMode: prev.repeatMode === 'off' ? 'all' : prev.repeatMode === 'all' ? 'one' : 'off',
    }));
  }, []);

  const clearPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    setPlayerState(prev => ({
      ...prev,
      currentTrack: null,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      queue: [],
      queueIndex: -1,
    }));
  }, []);

  return {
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
  };
}
