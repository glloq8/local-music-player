import { MusicLibrary, Playlist, Track } from '../types/music';
import { getAudioFile } from './audioStore';
import { createZip, readZip, ZipInput } from './zip';

const BACKUP_APP_ID = 'glloqify-library';
const BACKUP_VERSION = 1;
const MANIFEST_NAME = 'library.json';

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'webm'];

export type ImportMode = 'merge' | 'replace';

export interface BackupProgress {
  phase: 'reading' | 'writing';
  current: number;
  total: number;
  label: string;
}

export type BackupProgressCallback = (progress: BackupProgress) => void;

/** A track as stored inside the backup (without browser-only File/object URL). */
export interface BackupTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  trackNumber?: number;
  coverArt?: string;
  mimeType?: string;
  fileName?: string;
  lastModified?: number;
  /** Path of the audio payload inside the archive, when included. */
  audioFile?: string;
}

export interface BackupManifest {
  app: typeof BACKUP_APP_ID;
  version: number;
  exportedAt: string;
  includesAudio: boolean;
  tracks: BackupTrack[];
  playlists: Playlist[];
  likedSongs: string[];
  recentlyPlayed: string[];
  albumCovers: Record<string, string>;
}

export interface BackupExportResult {
  blob: Blob;
  fileName: string;
  trackCount: number;
  playlistCount: number;
  likedCount: number;
  audioCount: number;
}

export interface ImportedBackup {
  manifest: BackupManifest;
  /** Audio payloads keyed by track id. */
  audioByTrackId: Map<string, Blob>;
}

function getAudioExtension(fileName: string | undefined): string {
  if (!fileName) return 'mp3';
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex < 0) return 'mp3';

  const extension = fileName.slice(dotIndex + 1).toLowerCase();
  return AUDIO_EXTENSIONS.includes(extension) ? extension : 'mp3';
}

function formatDateForFileName(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isZipEntry(entry: string): boolean {
  return entry.startsWith('audio/');
}

/** Packages the whole library (metadata + optional audio files) into a ZIP blob. */
export async function exportLibraryBackup(
  library: MusicLibrary,
  options: {
    includeAudio: boolean;
    onProgress?: BackupProgressCallback;
  }
): Promise<BackupExportResult> {
  const { includeAudio, onProgress } = options;
  const tracks: BackupTrack[] = [];
  const audioInputs: ZipInput[] = [];
  const audioLabels = new Map<string, string>();

  library.tracks.forEach((track, index) => {
    const backupTrack: BackupTrack = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      trackNumber: track.trackNumber,
      coverArt: track.coverArt,
      mimeType: track.file?.type || 'audio/mpeg',
      fileName: track.file?.name,
      lastModified: track.file?.lastModified,
    };

    if (includeAudio) {
      const audioFile = `audio/${String(index + 1).padStart(5, '0')}.${getAudioExtension(
        track.file?.name
      )}`;
      backupTrack.audioFile = audioFile;
      audioLabels.set(audioFile, track.title);
      audioInputs.push({
        name: audioFile,
        load: () => getAudioFile(track.id),
      });
    }

    tracks.push(backupTrack);
  });

  const manifest: BackupManifest = {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    includesAudio: includeAudio,
    tracks,
    playlists: library.playlists,
    likedSongs: library.likedSongs,
    recentlyPlayed: library.recentlyPlayed,
    albumCovers: library.albumCovers || {},
  };

  const manifestBlob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
  const inputs: ZipInput[] = [
    { name: MANIFEST_NAME, load: async () => manifestBlob },
    ...audioInputs,
  ];

  const { blob, written } = await createZip(inputs, (progress) => {
    onProgress?.({
      phase: 'writing',
      current: progress.current,
      total: progress.total,
      label: audioLabels.get(progress.name) || progress.name,
    });
  });

  return {
    blob,
    fileName: `glloqify-sauvegarde-${formatDateForFileName(new Date())}.glloqify`,
    trackCount: tracks.length,
    playlistCount: library.playlists.length,
    likedCount: library.likedSongs.length,
    // The manifest itself is always written first.
    audioCount: Math.max(0, written - 1),
  };
}

/** Reads a backup archive and loads every audio payload it contains. */
export async function readLibraryBackup(
  file: Blob,
  onProgress?: BackupProgressCallback
): Promise<ImportedBackup> {
  const entries = await readZip(file);
  const manifestEntry = entries.find((entry) => entry.name === MANIFEST_NAME);

  if (!manifestEntry) {
    throw new Error('Le fichier ne contient pas de manifeste glloqify (library.json).');
  }

  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(await (await manifestEntry.data()).text()) as BackupManifest;
  } catch {
    throw new Error('Le manifeste de la sauvegarde est illisible.');
  }

  if (manifest.app !== BACKUP_APP_ID || typeof manifest.version !== 'number') {
    throw new Error('Ce fichier n’est pas une sauvegarde glloqify.');
  }
  if (manifest.version > BACKUP_VERSION) {
    throw new Error('Cette sauvegarde provient d’une version plus récente de glloqify.');
  }
  if (!Array.isArray(manifest.tracks)) {
    throw new Error('Le manifeste de la sauvegarde est incomplet.');
  }

  const audioEntries = new Map(
    entries.filter((entry) => isZipEntry(entry.name)).map((entry) => [entry.name, entry])
  );

  const audioByTrackId = new Map<string, Blob>();
  const total = manifest.tracks.length;
  let processed = 0;

  for (const track of manifest.tracks) {
    if (!track.audioFile) continue;

    const entry = audioEntries.get(track.audioFile);
    processed += 1;

    if (!entry) {
      onProgress?.({ phase: 'reading', current: processed, total, label: track.title });
      continue;
    }

    const data = await entry.data();
    const type = track.mimeType || data.type || 'audio/mpeg';
    audioByTrackId.set(track.id, new Blob([data], { type }));
    onProgress?.({ phase: 'reading', current: processed, total, label: track.title });
  }

  return { manifest, audioByTrackId };
}

/** Rebuilds a playable Track from a backup entry, restoring its audio URL. */
export function createTrackFromBackup(track: BackupTrack, audio?: Blob): Track {
  const {
    audioFile: _audioFile,
    mimeType,
    fileName,
    lastModified,
    ...metadata
  } = track;

  if (!audio) {
    return {
      ...metadata,
      // Imported tracks may not carry audio until the folder is scanned again.
      file: null as unknown as File,
      url: '',
    };
  }

  const type = mimeType || audio.type || 'audio/mpeg';
  const file = new File([audio], fileName || `${metadata.title || 'titre'}.mp3`, {
    type,
    lastModified: lastModified ?? Date.now(),
  });

  return {
    ...metadata,
    file,
    url: URL.createObjectURL(file),
  };
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Give the browser time to start the download before releasing the URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
