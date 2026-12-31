// Armazenamento local em IndexedDB para arquivos da Biblioteca de Documentos (evita blobs no Firestore)
const DB_NAME = 'juriscontrole_docs_db';
const DB_VERSION = 1;
const STORE_NAME = 'files';

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDocsDb(): Promise<IDBDatabase> {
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
      db.onclose = () => {
        cachedDbPromise = null;
      };
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        cachedDbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      cachedDbPromise = null;
      reject(request.error ?? new Error('Falha ao abrir biblioteca local.'));
    };
  });
  return cachedDbPromise;
}

export async function saveDocumentBlob(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ id, blob, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar documento localmente.'));
    });
  } catch {
    // Mant?m app funcional mesmo se modo privado bloquear IndexedDB
  }
}

export async function getDocumentBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDocsDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const result = req.result as { blob?: Blob } | undefined;
        resolve(result?.blob ?? null);
      };
      req.onerror = () => reject(req.error ?? new Error('Falha ao ler documento local.'));
    });
    return blob;
  } catch {
    return null;
  }
}

export async function deleteDocumentBlob(id: string): Promise<void> {
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao apagar documento local.'));
    });
  } catch {
    // Ignora falha local de remo??o
  }
}

export async function deleteDocumentBlobs(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openDocsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of ids) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover documentos locais.'));
    });
  } catch {
    // Ignora falha local de remo??o
  }
}
