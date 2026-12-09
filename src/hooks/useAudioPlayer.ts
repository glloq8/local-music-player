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

  /** Stop playback and empty the whole queue. */
  const stopPlayback = useCallback(() => {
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

  /**
   * Add a track to the queue. When `playNext` is true it is inserted right
   * after the current track, otherwise it is appended at the end.
   */
  const addToQueue = useCallback((track: Track, playNext = false) => {
    const state = playerStateRef.current;

    // Nothing is playing yet: start this track immediately.
    if (!state.currentTrack) {
      playTrack(track, [track], 0);
      return;
    }

    setPlayerState(prev => {
      const queue = [...prev.queue];
      const insertIndex = playNext
        ? Math.min(prev.queueIndex + 1, queue.length)
        : queue.length;
      queue.splice(insertIndex, 0, track);
      return { ...prev, queue };
    });
  }, [playTrack]);

  /** Remove the queue entry at `index`; advances playback if it was the current one. */
  const removeFromQueue = useCallback((index: number) => {
    const state = playerStateRef.current;
    const audio = audioRef.current;
    if (!audio || index < 0 || index >= state.queue.length) return;

    if (index === state.queueIndex) {
      const newQueue = state.queue.filter((_, i) => i !== index);

      if (newQueue.length === 0) {
        stopPlayback();
        return;
      }

      const nextIndex = Math.min(index, newQueue.length - 1);
      const nextTrack = newQueue[nextIndex];

      audio.src = nextTrack.url;
      audio.load();
      if (state.isPlaying) {
        audio.play().catch(console.error);
      }

      setPlayerState(prev => ({
        ...prev,
        currentTrack: nextTrack,
        queue: newQueue,
        queueIndex: nextIndex,
        currentTime: 0,
        duration: nextTrack.duration || 0,
        isPlaying: state.isPlaying,
      }));
      return;
    }

    setPlayerState(prev => {
      const queue = prev.queue.filter((_, i) => i !== index);
      return {
        ...prev,
        queue,
        queueIndex: index < prev.queueIndex ? prev.queueIndex - 1 : prev.queueIndex,
      };
    });
  }, [stopPlayback]);

  /** Move a queue entry (drag & drop / move buttons), keeping the current index in sync. */
  const moveQueueItem = useCallback((from: number, to: number) => {
    setPlayerState(prev => {
      if (
        from === to ||
        from < 0 ||
        to < 0 ||
        from >= prev.queue.length ||
        to >= prev.queue.length
      ) {
        return prev;
      }

      const queue = [...prev.queue];
      const [moved] = queue.splice(from, 1);
      queue.splice(to, 0, moved);

      let queueIndex = prev.queueIndex;
      if (prev.queueIndex === from) {
        queueIndex = to;
      } else if (from < prev.queueIndex && to >= prev.queueIndex) {
        queueIndex -= 1;
      } else if (from > prev.queueIndex && to <= prev.queueIndex) {
        queueIndex += 1;
      }

      return { ...prev, queue, queueIndex };
    });
  }, []);

  /** Empty the queue but keep the current track playing. */
  const clearQueue = useCallback(() => {
    setPlayerState(prev => ({
      ...prev,
      queue: prev.currentTrack ? [prev.currentTrack] : [],
      queueIndex: prev.currentTrack ? 0 : -1,
    }));
  }, []);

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

  const clearPlayback = stopPlayback;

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
    addToQueue,
    removeFromQueue,
    moveQueueItem,
    clearQueue,
    clearPlayback,
  };
}
