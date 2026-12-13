/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

// Content-deduplicated blob storage on top of IndexedDB.
// `media` and `exports` records hold a `blobId`; identical files share one entry in `blobs`.
// Records written before schema v3 hold the Blob inline and are migrated by compactStorage().

export type RecordStore = 'media' | 'exports';

interface BlobInfo {
  id: string;
  // Size and MIME type of the original (uncompressed) file.
  size: number;
  type: string;
  // Missing = compression not tried yet.
  encoding?: 'gzip' | 'identity';
}

type StoredRecord = Record<string, unknown> & { blob?: Blob; blobId?: string };

const COMPARE_CHUNK = 4 * 1024 * 1024;
const MIN_COMPRESS_BYTES = 1024 * 1024;
const MAX_COMPRESSED_RATIO = 0.9;

let dbPromise: Promise<IDBDatabase> | null = null;

export const openDb = (): Promise<IDBDatabase> => {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('revideeo', 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('media')) db.createObjectStore('media', { keyPath: 'key' });
      for (const name of ['exports', 'blobs', 'blobInfo']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Do not block a newer app version open in another tab.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
};

export const result = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export const completed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

// Writes run one at a time so that parallel puts of identical files are deduplicated.
let writeQueue: Promise<unknown> = Promise.resolve();

export const enqueueWrite = <T>(task: () => Promise<T>): Promise<T> => {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => undefined);
  return next;
};

// Blobs already known to be stored: lets autosave skip unchanged files without reading them.
const knownIds = new WeakMap<Blob, string>();

const gzip = (blob: Blob): Promise<Blob> => new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();

const gunzip = async (blob: Blob, type: string): Promise<Blob> => {
  const plain = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  return plain.slice(0, plain.size, type);
};

const sameBytes = async (a: Blob, b: Blob): Promise<boolean> => {
  if (a.size !== b.size) return false;
  for (let start = 0; start < a.size; start += COMPARE_CHUNK) {
    const [x, y] = await Promise.all(
      [a, b].map(async (blob) => new Uint8Array(await blob.slice(start, start + COMPARE_CHUNK).arrayBuffer())),
    );
    if (x.length !== y.length) return false;
    // Compare four bytes at a time; the loop below covers the remainder.
    const words = x.length >>> 2;
    const x32 = new Uint32Array(x.buffer, 0, words);
    const y32 = new Uint32Array(y.buffer, 0, words);
    for (let i = 0; i < words; i++) {
      if (x32[i] !== y32[i]) return false;
    }
    for (let i = words * 4; i < x.length; i++) {
      if (x[i] !== y[i]) return false;
    }
  }
  return true;
};

const readBlob = async (id: string): Promise<Blob | null> => {
  const db = await openDb();
  const tx = db.transaction(['blobs', 'blobInfo'], 'readonly');
  const [entry, info] = await Promise.all([
    result<{ blob: Blob } | undefined>(tx.objectStore('blobs').get(id)),
    result<BlobInfo | undefined>(tx.objectStore('blobInfo').get(id)),
  ]);
  if (!entry || !info) return null;
  const blob = info.encoding === 'gzip' ? await gunzip(entry.blob, info.type) : entry.blob;
  knownIds.set(blob, id);
  return blob;
};

export const resolveBlob = async (record: { blob?: Blob; blobId?: string } | undefined): Promise<Blob | null> => {
  if (!record) return null;
  if (record.blob) return record.blob;
  return record.blobId ? readBlob(record.blobId) : null;
};

const findStored = async (blob: Blob): Promise<string | undefined> => {
  const known = knownIds.get(blob);
  if (known) return known;
  const db = await openDb();
  const infos = await result<BlobInfo[]>(db.transaction('blobInfo', 'readonly').objectStore('blobInfo').getAll());
  for (const info of infos) {
    if (info.size !== blob.size || info.type !== blob.type) continue;
    const stored = await readBlob(info.id);
    if (stored && (await sameBytes(stored, blob))) return info.id;
  }
  return undefined;
};

// Deletes blobs that no record points to. Must run inside a transaction covering all four stores.
export const collectGarbage = async (tx: IDBTransaction): Promise<void> => {
  const [media, exports, ids] = await Promise.all([
    result<StoredRecord[]>(tx.objectStore('media').getAll()),
    result<StoredRecord[]>(tx.objectStore('exports').getAll()),
    result(tx.objectStore('blobInfo').getAllKeys()),
  ]);
  const used = new Set([...media, ...exports].map((record) => record.blobId));
  for (const id of ids) {
    if (used.has(id as string)) continue;
    tx.objectStore('blobs').delete(id);
    tx.objectStore('blobInfo').delete(id);
  }
};

export const BLOB_STORES = ['media', 'exports', 'blobs', 'blobInfo'];

// Call through enqueueWrite().
export const writeRecord = async (
  store: RecordStore,
  key: string,
  fields: Record<string, unknown>,
  blob: Blob,
  newId: () => string,
  onlyIfInline = false,
): Promise<void> => {
  const match = await findStored(blob);
  const db = await openDb();
  const tx = db.transaction(BLOB_STORES, 'readwrite');
  const done = completed(tx);
  const records = tx.objectStore(store);
  const current = await result<StoredRecord | undefined>(records.get(key));
  if (onlyIfInline && !current?.blob) return done;
  const exists = match !== undefined && (await result(tx.objectStore('blobInfo').count(match))) > 0;
  const blobId = exists ? match : newId();
  if (!exists) {
    tx.objectStore('blobs').add({ id: blobId, blob });
    tx.objectStore('blobInfo').add({ id: blobId, size: blob.size, type: blob.type } satisfies BlobInfo);
  }
  const record: StoredRecord = { ...fields, blobId };
  delete record.blob;
  records.put(record);
  if (current?.blobId && current.blobId !== blobId) await collectGarbage(tx);
  await done;
  knownIds.set(blob, blobId);
};

const migrateInlineRecords = async (newId: () => string): Promise<void> => {
  const db = await openDb();
  for (const store of ['media', 'exports'] as const) {
    const keys = await result(db.transaction(store, 'readonly').objectStore(store).getAllKeys());
    for (const key of keys as string[]) {
      await enqueueWrite(async () => {
        const record = await result<StoredRecord | undefined>(db.transaction(store, 'readonly').objectStore(store).get(key));
        if (record?.blob) await writeRecord(store, key, record, record.blob, newId, true);
      }).catch((err) => console.warn('Storage migration skipped a record', key, err));
    }
  }
};

const compressBlob = async (id: string): Promise<void> => {
  const db = await openDb();
  const read = db.transaction(['blobs', 'blobInfo'], 'readonly');
  const [entry, info] = await Promise.all([
    result<{ blob: Blob } | undefined>(read.objectStore('blobs').get(id)),
    result<BlobInfo | undefined>(read.objectStore('blobInfo').get(id)),
  ]);
  if (!entry || !info || info.encoding) return;

  let packed: Blob | null = null;
  if (info.size >= MIN_COMPRESS_BYTES) {
    const candidate = await gzip(entry.blob);
    // The original is replaced, so make sure it can be restored byte for byte first.
    if (candidate.size < info.size * MAX_COMPRESSED_RATIO && (await sameBytes(await gunzip(candidate, info.type), entry.blob))) {
      packed = candidate;
    }
  }

  const tx = db.transaction(['blobs', 'blobInfo'], 'readwrite');
  const done = completed(tx);
  if ((await result(tx.objectStore('blobInfo').count(id))) > 0) {
    if (packed) tx.objectStore('blobs').put({ id, blob: packed });
    tx.objectStore('blobInfo').put({ ...info, encoding: packed ? 'gzip' : 'identity' } satisfies BlobInfo);
  }
  await done;
};

// Background maintenance: move inline blobs to shared entries, then compress what benefits.
// Safe to interrupt; the next run continues where this one stopped.
export const compactBlobs = async (newId: () => string): Promise<void> => {
  await migrateInlineRecords(newId);
  if (typeof CompressionStream === 'undefined') return;
  const db = await openDb();
  const ids = await result(db.transaction('blobInfo', 'readonly').objectStore('blobInfo').getAllKeys());
  for (const id of ids as string[]) {
    await compressBlob(id).catch((err) => console.warn('Storage compression skipped a file', id, err));
  }
};
