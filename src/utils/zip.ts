// Minimal ZIP helpers, dependency-free.
//
// The backup feature needs to package the JSON manifest together with the
// cached audio files. Creating an archive uses the STORE method (no
// compression) so the browser stream stays fast and we never need a third-party
// library. Reading supports STORE and DEFLATE (via DecompressionStream), which
// covers both our own exports and standard ZIP files.

const LOCAL_FILE_HEADER = 0x04034b50;
const CENTRAL_DIR_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIR = 0x06054b50;

const STORE_METHOD = 0;
const DEFLATE_METHOD = 8;
const UTF8_FLAG = 0x0800;
const VERSION = 20;
const EOCD_MIN_SIZE = 22;
const MAX_COMMENT_SIZE = 0xffff;

export interface ZipInput {
  name: string;
  /** Returns the file contents, or null/undefined to skip this entry. */
  load: () => Promise<Blob | null | undefined>;
}

export interface ZipWriteProgress {
  current: number;
  total: number;
  name: string;
}

export interface ZipWriteResult {
  blob: Blob;
  /** Number of entries actually written (skipped entries are not counted). */
  written: number;
}

export interface ZipEntry {
  name: string;
  /** Reads and, if needed, decompresses the entry contents. */
  data: () => Promise<Blob>;
}

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable;

  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let k = 0; k < 8; k += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }

  crcTable = table;
  return table;
}

export function crc32(data: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;

  for (let i = 0; i < data.length; i += 1) {
    crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time:
      (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

function createLocalHeader(
  name: Uint8Array,
  size: number,
  crc: number,
  dosTime: number,
  dosDate: number
): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(30 + name.length);
  const view = new DataView(header.buffer);

  view.setUint32(0, LOCAL_FILE_HEADER, true);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, UTF8_FLAG, true);
  view.setUint16(8, STORE_METHOD, true);
  view.setUint16(10, dosTime, true);
  view.setUint16(12, dosDate, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, name.length, true);
  view.setUint16(28, 0, true);
  header.set(name, 30);

  return header;
}

function createCentralHeader(
  name: Uint8Array,
  size: number,
  crc: number,
  localOffset: number,
  dosTime: number,
  dosDate: number
): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(46 + name.length);
  const view = new DataView(header.buffer);

  view.setUint32(0, CENTRAL_DIR_HEADER, true);
  view.setUint16(4, VERSION, true);
  view.setUint16(6, VERSION, true);
  view.setUint16(8, UTF8_FLAG, true);
  view.setUint16(10, STORE_METHOD, true);
  view.setUint16(12, dosTime, true);
  view.setUint16(14, dosDate, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, name.length, true);
  view.setUint16(30, 0, true);
  view.setUint16(32, 0, true);
  view.setUint16(34, 0, true);
  view.setUint16(36, 0, true);
  view.setUint32(38, 0, true);
  view.setUint32(42, localOffset, true);
  header.set(name, 46);

  return header;
}

function createEndOfCentralDirectory(
  entryCount: number,
  centralSize: number,
  centralOffset: number
): Uint8Array<ArrayBuffer> {
  const record = new Uint8Array(EOCD_MIN_SIZE);
  const view = new DataView(record.buffer);

  view.setUint32(0, END_OF_CENTRAL_DIR, true);
  view.setUint16(4, 0, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, entryCount, true);
  view.setUint16(10, entryCount, true);
  view.setUint32(12, centralSize, true);
  view.setUint32(16, centralOffset, true);
  view.setUint16(20, 0, true);

  return record;
}

/** Builds a ZIP blob from the given inputs, reading one file at a time. */
export async function createZip(
  inputs: ZipInput[],
  onProgress?: (progress: ZipWriteProgress) => void
): Promise<ZipWriteResult> {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const centralParts: BlobPart[] = [];
  const { time: dosTime, date: dosDate } = getDosDateTime(new Date());

  let offset = 0;
  let written = 0;

  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index];
    let blob: Blob | null | undefined = null;

    try {
      blob = await input.load();
    } catch {
      blob = null;
    }

    if (blob) {
      const data = new Uint8Array(await blob.arrayBuffer());
      const checksum = crc32(data);
      const name = encoder.encode(input.name);
      const header = createLocalHeader(name, data.length, checksum, dosTime, dosDate);

      parts.push(header, new Blob([data]));
      centralParts.push(
        createCentralHeader(name, data.length, checksum, offset, dosTime, dosDate)
      );

      offset += header.length + data.length;
      written += 1;
    }

    onProgress?.({ current: index + 1, total: inputs.length, name: input.name });
  }

  const central = new Blob(centralParts);
  parts.push(
    central,
    createEndOfCentralDirectory(written, central.size, offset)
  );

  return { blob: new Blob(parts, { type: 'application/zip' }), written };
}

async function readBytes(blob: Blob, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

function findEndOfCentralDirectory(tail: Uint8Array): number {
  for (let index = tail.length - EOCD_MIN_SIZE; index >= 0; index -= 1) {
    if (
      tail[index] === 0x50 &&
      tail[index + 1] === 0x4b &&
      tail[index + 2] === 0x05 &&
      tail[index + 3] === 0x06
    ) {
      return index;
    }
  }
  return -1;
}

function createZipEntry(
  file: Blob,
  name: string,
  method: number,
  compressedSize: number,
  localOffset: number
): ZipEntry {
  let dataPromise: Promise<Blob> | null = null;

  const readData = async (): Promise<Blob> => {
    const localHeader = await readBytes(file, localOffset, localOffset + 30);
    const view = new DataView(
      localHeader.buffer,
      localHeader.byteOffset,
      localHeader.byteLength
    );
    const nameLength = view.getUint16(26, true);
    const extraLength = view.getUint16(28, true);
    const dataStart = localOffset + 30 + nameLength + extraLength;
    const raw = file.slice(dataStart, dataStart + compressedSize);

    if (method === STORE_METHOD) return raw;
    if (method === DEFLATE_METHOD) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Ce navigateur ne sait pas décompresser cette sauvegarde.');
      }
      const stream = raw
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).blob();
    }

    throw new Error(`Méthode de compression ZIP non prise en charge (${method}).`);
  };

  return {
    name,
    data: () => {
      if (!dataPromise) dataPromise = readData();
      return dataPromise;
    },
  };
}

/** Lists the entries of a ZIP blob. Contents are read lazily via `entry.data()`. */
export async function readZip(file: Blob): Promise<ZipEntry[]> {
  if (file.size < EOCD_MIN_SIZE) {
    throw new Error('Le fichier de sauvegarde est vide ou incomplet.');
  }

  const tailStart = Math.max(0, file.size - (EOCD_MIN_SIZE + MAX_COMMENT_SIZE));
  const tail = await readBytes(file, tailStart, file.size);
  const eocdIndex = findEndOfCentralDirectory(tail);

  if (eocdIndex < 0) {
    throw new Error('Ce fichier n’est pas une sauvegarde glloqify valide (archive ZIP).');
  }

  const eocd = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  const entryCount = eocd.getUint16(eocdIndex + 10, true);
  const centralSize = eocd.getUint32(eocdIndex + 12, true);
  const centralOffset = eocd.getUint32(eocdIndex + 16, true);

  const central = await readBytes(file, centralOffset, centralOffset + centralSize);
  const view = new DataView(central.buffer, central.byteOffset, central.byteLength);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];

  let position = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(position, true) !== CENTRAL_DIR_HEADER) {
      throw new Error('Le fichier de sauvegarde est endommagé.');
    }

    const method = view.getUint16(position + 10, true);
    const compressedSize = view.getUint32(position + 20, true);
    const nameLength = view.getUint16(position + 28, true);
    const extraLength = view.getUint16(position + 30, true);
    const commentLength = view.getUint16(position + 32, true);
    const localOffset = view.getUint32(position + 42, true);
    const name = decoder.decode(
      central.subarray(position + 46, position + 46 + nameLength)
    );

    entries.push(
      createZipEntry(file, name, method, compressedSize, localOffset)
    );

    position += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}
