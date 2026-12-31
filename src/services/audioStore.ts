// Armazenamento local em IndexedDB para grava??es de ?udio (evita blobs grandes no Firestore)
const DB_NAME = 'juriscontrole_audio_db';
const DB_VERSION = 1;
const STORE_NAME = 'recordings';

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openAudioDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      cachedDbPromise = null;
      reject(new Error('IndexedDB indispon?vel neste navegador.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => { cachedDbPromise = null; };
      db.onversionchange = () => { try { db.close(); } catch { /* ignore */ } cachedDbPromise = null; };
      resolve(db);
    };
    request.onerror = () => {
      cachedDbPromise = null;
      reject(request.error ?? new Error('Falha ao abrir banco local de ?udio.'));
    };
  });
  return cachedDbPromise;
}

export async function saveAudioBlob(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id, blob, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao gravar ?udio localmente.'));
    });
  } catch {
    // Mant?m app funcional mesmo se o modo privado bloquear IndexedDB
  }
}

export async function getAudioBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openAudioDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const result = req.result as { blob?: Blob } | undefined;
        resolve(result?.blob ?? null);
      };
      req.onerror = () => reject(req.error ?? new Error('Falha ao ler ?udio local.'));
    });
    return blob;
  } catch {
    return null;
  }
}

export async function deleteAudioBlob(id: string): Promise<void> {
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao apagar ?udio local.'));
    });
  } catch {
    // Ignora falha local de remo??o
  }
}

export async function deleteAudioBlobs(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover ?udios locais.'));
    });
  } catch {
    // Ignora falha local de remo??o
  }
}

export async function getExistingAudioIds(ids: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  if (ids.length === 0) return found;
  try {
    const db = await openAudioDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        const req = store.getKey(id);
        req.onsuccess = () => {
          if (req.result !== undefined) {
            found.add(id);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignora falha ao consultar IndexedDB
  }
  return found;
}
