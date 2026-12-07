const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'];

// Matches common cover file names such as cover.jpg, folder.jpg, front-cover.png,
// album-art.jpg, artwork.webp, etc.
const COVER_BASENAME_PATTERN = /^(cover|folder|front|album|albumart|artwork|art|thumb)([-_ .].*)?$/i;

const COVER_MAX_SIZE = 500;
const COVER_QUALITY = 0.8;

function getExtension(filename: string): string {
  const dotIndex = filename.lastIndexOf('.');
  return dotIndex >= 0 ? filename.slice(dotIndex + 1).toLowerCase() : '';
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return IMAGE_EXTENSIONS.includes(getExtension(file.name));
}

export function isCoverImageFile(file: File): boolean {
  if (!isImageFile(file)) return false;

  const baseName = file.name.replace(/\.[^/.]+$/, '').trim();
  return COVER_BASENAME_PATTERN.test(baseName);
}

/** Returns the directory of a webkitRelativePath, e.g. "Music/Album/01.mp3" -> "Music/Album". */
export function getDirectoryPath(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash >= 0 ? normalized.slice(0, lastSlash) : '';
}

export function blobToDataUrl(blob: Blob): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(blob);
  });
}

/**
 * Converts an image File/Blob to a data URL, downscaling it so the artwork can
 * be persisted in localStorage without quickly filling the storage quota.
 */
export async function imageBlobToDataUrl(
  blob: Blob,
  maxSize: number = COVER_MAX_SIZE
): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.max(bitmap.width, bitmap.height) > maxSize
      ? maxSize / Math.max(bitmap.width, bitmap.height)
      : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return blobToDataUrl(blob);
    }

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', COVER_QUALITY);
  } catch {
    // Fall back to the original bytes if the browser cannot decode/resize it.
    return blobToDataUrl(blob);
  }
}
