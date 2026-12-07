// Persistent audio storage backed by IndexedDB.
// MP3 files are copied here during a folder scan so playback keeps working
// after a page reload (object URLs do not survive a reload).

const DB_NAME = 'glloqify-audio';
const DB_VERSION = 1;
const STORE_NAME = 'audio-files';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB n’est pas disponible dans ce navigateur.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Impossible d’ouvrir le stockage audio.'));
  });

  return dbPromise;
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const request = action(transaction.objectStore(STORE_NAME));

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        transaction.onabort = () => reject(transaction.error);
      })
  );
}

export async function saveAudioFile(trackId: string, blob: Blob): Promise<void> {
  try {
    await runTransaction('readwrite', (store) => store.put(blob, trackId));
  } catch (error) {
    console.warn(`Impossible d’enregistrer le fichier audio « ${trackId} » :`, error);
  }
}

export async function getAudioFile(trackId: string): Promise<Blob | undefined> {
  try {
    const result = await runTransaction<unknown>('readonly', (store) => store.get(trackId));
    return result instanceof Blob ? result : undefined;
  } catch (error) {
    console.warn(`Impossible de lire le fichier audio « ${trackId} » :`, error);
    return undefined;
  }
}

export async function deleteAudioFiles(trackIds: string[]): Promise<void> {
  if (trackIds.length === 0) return;

  try {
    await openDatabase().then(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const transaction = db.transaction(STORE_NAME, 'readwrite');
          const store = transaction.objectStore(STORE_NAME);
          trackIds.forEach((trackId) => store.delete(trackId));
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
          transaction.onabort = () => reject(transaction.error);
        })
    );
  } catch (error) {
    console.warn('Impossible de supprimer les fichiers audio :', error);
  }
}

export async function clearAudioFiles(): Promise<void> {
  try {
    await runTransaction('readwrite', (store) => store.clear());
  } catch (error) {
    console.warn('Impossible de vider le stockage audio :', error);
  }
}
