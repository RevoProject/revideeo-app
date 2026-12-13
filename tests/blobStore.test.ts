// @vitest-environment node
// Node has real Blob streams and structured clone; jsdom's Blob supports neither.
import { describe, expect, it } from 'vitest';
import { openDb, result } from '../src/blobStore';
import {
  addRecentExport, compactStorage, deleteProjectMedia, deleteRecentExport, getMedia, getRecentExportBlob,
  listRecentExports, markRecentExportDownloaded, pruneProjectMedia, putMedia,
} from '../src/storage';

const file = (text: string, type = 'video/mp4') => new Blob([text], { type });
const big = (seed: string) => file(seed.repeat(2 * 1024 * 1024));

const all = async <T>(store: string): Promise<T[]> => {
  const db = await openDb();
  return result<T[]>(db.transaction(store, 'readonly').objectStore(store).getAll());
};
const blobCount = async () => (await all('blobs')).length;
const reset = async () => {
  const db = await openDb();
  for (const name of ['media', 'exports', 'blobs', 'blobInfo']) {
    await result(db.transaction(name, 'readwrite').objectStore(name).clear());
  }
};

describe('deduplicated blob storage', () => {
  it('stores identical files once, also when saved in parallel', async () => {
    await reset();
    await Promise.all([putMedia('p1', 'a', file('same')), putMedia('p2', 'b', file('same'))]);
    await addRecentExport({ id: 'e1', name: 'x', format: 'mp4', blob: file('same'), createdAt: 1, size: 4 });
    expect(await blobCount()).toBe(1);
  });

  it('keeps a shared file until the last reference is gone', async () => {
    await reset();
    await putMedia('p1', 'a', file('same'));
    await putMedia('p2', 'b', file('same'));
    await deleteProjectMedia('p1');
    expect(await (await getMedia('p2', 'b'))!.text()).toBe('same');
    await deleteProjectMedia('p2');
    expect(await blobCount()).toBe(0);
  });

  it('drops the old file when an asset is replaced or removed', async () => {
    await reset();
    await putMedia('p1', 'a', file('old'));
    await putMedia('p1', 'a', file('new'));
    await putMedia('p1', 'b', file('unused'));
    await pruneProjectMedia('p1', ['a']);
    expect(await getMedia('p1', 'b')).toBeNull();
    expect(await (await getMedia('p1', 'a'))!.text()).toBe('new');
    expect(await blobCount()).toBe(1);
  });

  it('migrates inline records and compresses them without changing their content', async () => {
    await reset();
    const db = await openDb();
    await result(db.transaction('media', 'readwrite').objectStore('media').put({ key: 'p1:a', blob: big('a') }));
    await result(db.transaction('media', 'readwrite').objectStore('media').put({ key: 'p2:a', blob: big('a') }));
    await compactStorage();
    await compactStorage();
    const [entry] = await all<{ blob: Blob }>('blobs');
    expect(await blobCount()).toBe(1);
    expect(entry.blob.size).toBeLessThan(100_000);
    const restored = (await getMedia('p2', 'a'))!;
    expect(restored.type).toBe('video/mp4');
    expect(await restored.text()).toBe('a'.repeat(2 * 1024 * 1024));
    // A fresh copy of a compressed file is still recognised.
    await putMedia('p3', 'a', big('a'));
    expect(await blobCount()).toBe(1);
  });

  it('lists exports without loading files and keeps their date when marked downloaded', async () => {
    await reset();
    await addRecentExport({ id: 'e1', name: 'x', format: 'mp4', blob: file('render'), createdAt: 42, size: 6 });
    await markRecentExportDownloaded('e1');
    const [listed] = await listRecentExports();
    expect(listed).toMatchObject({ createdAt: 42, downloaded: true });
    expect(listed.blob).toBeUndefined();
    expect(await (await getRecentExportBlob('e1'))!.text()).toBe('render');
    await deleteRecentExport('e1');
    expect(await blobCount()).toBe(0);
  });
});
