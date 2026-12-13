/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

// Thumbnails of videos, kept between sessions. A database of its own: it can be lost or
// deleted at any time without touching projects, and needs no upgrade of theirs.

import { Sha256 } from '../sha256';

const DATABASE = 'revideeo-previews';
const STORE = 'thumbnails';
/** About 100 kB each. The longest unused go first. */
const LIMIT = 200;
const SAMPLE = 64 * 1024;

interface Entry {
  key: string;
  thumbnails: string[];
  usedAt: number;
}

const request = <T>(source: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    source.onsuccess = () => resolve(source.result);
    source.onerror = () => reject(source.error);
  });

let database: Promise<IDBDatabase> | null = null;

const open = (): Promise<IDBDatabase> => {
  database ??= new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('usedAt', 'usedAt');
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  return database;
};

const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);

/** Recognises a file by its size and both ends, without reading all of it. */
export const previewKey = async (blob: Blob): Promise<string> => {
  const hash = new Sha256();
  for (const part of [blob.slice(0, SAMPLE), blob.slice(Math.max(0, blob.size - SAMPLE))]) {
    hash.update(new Uint8Array(await part.arrayBuffer()));
  }
  return `${blob.size}:${hash.hex()}`;
};

export const readThumbnails = async (key: string): Promise<string[] | null> => {
  try {
    const entry = await request<Entry | undefined>((await store('readonly')).get(key));
    if (!entry) return null;
    (await store('readwrite')).put({ ...entry, usedAt: Date.now() });
    return entry.thumbnails;
  } catch {
    return null;
  }
};

export const writeThumbnails = async (key: string, thumbnails: string[]): Promise<void> => {
  try {
    await request((await store('readwrite')).put({ key, thumbnails, usedAt: Date.now() } satisfies Entry));
    const entries = await store('readwrite');
    let excess = (await request(entries.count())) - LIMIT;
    if (excess <= 0) return;
    const oldest = entries.index('usedAt').openKeyCursor();
    oldest.onsuccess = () => {
      const cursor = oldest.result;
      if (!cursor || excess-- <= 0) return;
      entries.delete(cursor.primaryKey);
      cursor.continue();
    };
  } catch {
    // Without the cache the thumbnails are simply made again next time.
  }
};
