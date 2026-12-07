import { Track } from '../types/music';
import { imageBlobToDataUrl } from './imageUtils';

// Access jsmediatags from global window object
declare global {
  interface Window {
    jsmediatags: any;
  }
}

const jsmediatags = window.jsmediatags;

export function formatTime(seconds: number): string {
  if (isNaN(seconds)) return '0:00';
  
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
}

function getAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    let settled = false;

    const finish = (duration: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(duration);
    };

    audio.preload = 'metadata';
    audio.src = url;
    audio.addEventListener('loadedmetadata', () => finish(audio.duration || 0), { once: true });
    audio.addEventListener('error', () => finish(0), { once: true });
  });
}

async function readEmbeddedCoverArt(picture: any): Promise<string | undefined> {
  if (!picture?.data) return undefined;

  try {
    const byteArray = new Uint8Array(picture.data);
    const blob = new Blob([byteArray], { type: picture.format || 'image/jpeg' });
    return await imageBlobToDataUrl(blob);
  } catch (error) {
    console.warn('Could not read embedded cover art:', error);
    return undefined;
  }
}

function parseFilenameMetadata(file: File, duration: number): Partial<Track> {
  const fileName = file.name.replace(/\.[^/.]+$/, '');
  const parts = fileName.split(' - ');

  return {
    title: parts.length >= 2 ? parts[1].trim() : fileName,
    artist: parts.length >= 2 ? parts[0].trim() : 'Unknown Artist',
    album: 'Unknown Album',
    duration,
  };
}

export async function extractMetadataFromFile(file: File): Promise<Partial<Track>> {
  const duration = await getAudioDuration(file);

  if (!jsmediatags?.read) {
    return parseFilenameMetadata(file, duration);
  }

  return new Promise((resolve) => {
    try {
      jsmediatags.read(file, {
        onSuccess: async (tag: any) => {
          const tags = tag?.tags || {};
          const coverArt = await readEmbeddedCoverArt(tags.picture);

          resolve({
            title: tags.title || extractTitleFromFilename(file.name),
            artist: tags.artist || 'Unknown Artist',
            album: tags.album || 'Unknown Album',
            duration,
            trackNumber: tags.track ? parseInt(tags.track.toString()) : undefined,
            coverArt,
          });
        },
        onError: () => {
          resolve(parseFilenameMetadata(file, duration));
        },
      });
    } catch (error) {
      console.warn('Could not read ID3 tags:', error);
      resolve(parseFilenameMetadata(file, duration));
    }
  });
}

function extractTitleFromFilename(filename: string): string {
  const nameWithoutExt = filename.replace(/\.[^/.]+$/, '');
  const parts = nameWithoutExt.split(' - ');
  return parts.length >= 2 ? parts[1].trim() : nameWithoutExt;
}

export async function createTrackFromFile(
  file: File,
  folderCoverArt?: string
): Promise<Track> {
  const metadata = await extractMetadataFromFile(file);
  const url = URL.createObjectURL(file);

  return {
    id: `${file.name}-${file.lastModified}`,
    title: metadata.title || file.name,
    artist: metadata.artist || 'Unknown Artist',
    album: metadata.album || 'Unknown Album',
    duration: metadata.duration || 0,
    trackNumber: metadata.trackNumber,
    file,
    url,
    // Folder artwork wins over embedded ID3 artwork.
    coverArt: folderCoverArt || metadata.coverArt,
  };
}

export function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}