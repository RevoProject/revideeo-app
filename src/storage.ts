/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import type { AppSettings, MediaAssetMeta, StoredClip, StoredProject, TimelineMarker, TrackSettings } from './types';
import type { VideoExportFormat } from './export/videoExporter';
import { serializeName } from './export/videoExporter';
import { BLOB_STORES, collectGarbage, compactBlobs, completed, enqueueWrite, openDb, resolveBlob, result, writeRecord } from './blobStore';
import { createProjectBlob, type MediaEntry, parseProjectJson, type ProgressListener, writeProjectJson } from './projectFile';
import { Sha256 } from './sha256';

const PROJECTS_KEY = 'revideeo:projects';
const SETTINGS_KEY = 'revideeo:settings';

const DEFAULT_SETTINGS: AppSettings = { autoSaveIntervalMinutes: 5, language: 'pl', renderServers: [], mobileRenderEnabled: false };

// --- localStorage: project metadata ---

export const listProjects = (): StoredProject[] => {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredProject[]) : [];
  } catch {
    return [];
  }
};

export const upsertProject = (project: StoredProject): void => {
  const projects = listProjects();
  const rest = projects.filter((p) => p.id !== project.id);
  const updated = { ...project, savedAt: Date.now() };
  localStorage.setItem(PROJECTS_KEY, JSON.stringify([updated, ...rest]));
};

export const deleteProject = (id: string): void => {
  const projects = listProjects();
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects.filter((p) => p.id !== id)));
};

export const getSettings = (): AppSettings => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      autoSaveIntervalMinutes: parsed.autoSaveIntervalMinutes ?? DEFAULT_SETTINGS.autoSaveIntervalMinutes,
      language: parsed.language ?? DEFAULT_SETTINGS.language,
      renderServers: Array.isArray(parsed.renderServers)
        ? parsed.renderServers.filter((s) => s && typeof s.url === 'string' && s.url.trim())
        : DEFAULT_SETTINGS.renderServers,
      mobileRenderEnabled: parsed.mobileRenderEnabled ?? DEFAULT_SETTINGS.mobileRenderEnabled,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const saveSettings = (settings: AppSettings): void => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
};

// --- IndexedDB: ostatnie eksporty (Bloby) ---

export interface RecentExport {
  id: string;
  name: string;
  format: VideoExportFormat;
  // Not loaded by listRecentExports(); use getRecentExportBlob().
  blob?: Blob;
  createdAt: number;
  size: number;
  // False/undefined = not yet manually downloaded from list (counts toward badge).
  downloaded?: boolean;
}

export const addRecentExport = async (exp: RecentExport & { blob: Blob }): Promise<void> =>
  enqueueWrite(() => writeRecord('exports', exp.id, { ...exp }, exp.blob, generateId));

export const listRecentExports = async (limit = 30): Promise<RecentExport[]> => {
  const db = await openDb();
  const all = await result<(RecentExport & { blobId?: string })[]>(db.transaction('exports', 'readonly').objectStore('exports').getAll());
  return all
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit)
    .map(({ id, name, format, createdAt, size, downloaded }) => ({ id, name, format, createdAt, size, downloaded }));
};

export const getRecentExportBlob = async (id: string): Promise<Blob | null> => {
  const db = await openDb();
  return resolveBlob(await result(db.transaction('exports', 'readonly').objectStore('exports').get(id)));
};

export const deleteRecentExport = async (id: string): Promise<void> =>
  enqueueWrite(async () => {
    const db = await openDb();
    const tx = db.transaction(BLOB_STORES, 'readwrite');
    const done = completed(tx);
    tx.objectStore('exports').delete(id);
    await collectGarbage(tx);
    await done;
  });

export const markRecentExportDownloaded = async (id: string): Promise<void> =>
  enqueueWrite(async () => {
    const db = await openDb();
    const tx = db.transaction('exports', 'readwrite');
    const done = completed(tx);
    const store = tx.objectStore('exports');
    const record = await result(store.get(id));
    if (record) store.put({ ...record, downloaded: true });
    await done;
  });

// --- IndexedDB: video files (blobs) ---

const mediaKey = (projectId: string, sourceId: string) => `${projectId}:${sourceId}`;

export const putMedia = async (projectId: string, sourceId: string, blob: Blob): Promise<void> => {
  const key = mediaKey(projectId, sourceId);
  return enqueueWrite(() => writeRecord('media', key, { key }, blob, generateId));
};

export const getMedia = async (projectId: string, sourceId: string): Promise<Blob | null> => {
  const db = await openDb();
  return resolveBlob(await result(db.transaction('media', 'readonly').objectStore('media').get(mediaKey(projectId, sourceId))));
};

const deleteMediaExcept = async (projectId: string, keepSourceIds: Iterable<string>): Promise<void> =>
  enqueueWrite(async () => {
    const keep = new Set([...keepSourceIds].map((sourceId) => mediaKey(projectId, sourceId)));
    const db = await openDb();
    const tx = db.transaction(BLOB_STORES, 'readwrite');
    const done = completed(tx);
    const store = tx.objectStore('media');
    const keys = await result(store.getAllKeys(IDBKeyRange.bound(`${projectId}:`, `${projectId}:\uffff`)));
    const stale = keys.filter((key) => !keep.has(key as string));
    stale.forEach((key) => store.delete(key));
    if (stale.length > 0) await collectGarbage(tx);
    await done;
  });

export const deleteProjectMedia = (projectId: string): Promise<void> => deleteMediaExcept(projectId, []);

// Removes files of assets that are no longer part of a saved project.
export const pruneProjectMedia = (projectId: string, keepSourceIds: Iterable<string>): Promise<void> =>
  deleteMediaExcept(projectId, keepSourceIds);

export const compactStorage = (): Promise<void> => compactBlobs(generateId);

// --- Export / import .reevproj file to disk (JSON + checksum) ---

export interface ExportFile {
  app: 'revideeo';
  version: 1;
  format: 'reevproj';
  checksum: string;
  name: string;
  config: StoredProject['config'];
  clips: StoredClip[];
  assets: MediaAssetMeta[];
  trackCount: number;
  markers?: TimelineMarker[];
  trackSettings?: TrackSettings[];
  media: Record<string, string>;
}

export const sha256Hex = async (text: string): Promise<string> => new Sha256().update(new TextEncoder().encode(text)).hex();

export const createProjectFile = (
  project: StoredProject,
  media: Record<string, Blob>,
  onProgress?: ProgressListener,
): Promise<Blob> => {
  // The key order is part of the checksum; `media` and `checksum` are appended after these.
  const base: Omit<ExportFile, 'checksum' | 'media'> = {
    app: 'revideeo',
    version: 1,
    format: 'reevproj',
    name: project.name,
    config: project.config,
    clips: project.clips,
    assets: project.assets,
    trackCount: project.trackCount,
    markers: project.markers ?? [],
    trackSettings: project.trackSettings ?? [],
  };
  return createProjectBlob(base, media, onProgress);
};

export const exportProjectFile = async (
  project: StoredProject,
  media: Record<string, Blob>,
  onProgress?: ProgressListener,
): Promise<void> => {
  const blob = await createProjectFile(project, media, onProgress);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const fileNameBase = serializeName(project.name);
  const noAssets = Object.keys(media).length === 0;
  anchor.href = url;
  anchor.download = `${fileNameBase}${noAssets ? '_noassets' : ''}.reevproj`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking at once can cut off the download of a large file.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

const NATIVE_HASH_LIMIT = 768 * 1024 * 1024;

// Checksum of the file as it lies on disk, without its "checksum" entry. Null if it has none at its end.
const hashOfFile = async (file: Blob): Promise<string | null> => {
  const tail = await file.slice(Math.max(0, file.size - 200)).text();
  const entry = /,\n {2}"checksum": "[0-9a-f]{64}"\n}$/i.exec(tail);
  if (!entry) return null;
  // The entry is plain ASCII, so its length is the same in bytes.
  const end = file.size - (tail.length - entry.index);
  // The browser's own SHA-256 is several times faster than ours, but takes the file in one piece.
  if (file.size <= NATIVE_HASH_LIMIT && typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const bytes = await new Blob([file.slice(0, end), '\n}']).arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    } catch {
      // Not enough memory for one piece: hash it in parts below.
    }
  }
  const hash = new Sha256();
  for (let start = 0; start < end; start += 4 * 1024 * 1024) {
    hash.update(new Uint8Array(await file.slice(start, Math.min(end, start + 4 * 1024 * 1024)).arrayBuffer()));
  }
  return hash.update(new TextEncoder().encode('\n}')).hex();
};

export const readProjectFile = async (
  file: Blob,
  onProgress?: ProgressListener,
): Promise<{ project: StoredProject; media: Record<string, Blob> }> => {
  // Reading is the first half of the work, verifying the checksum the second.
  const parsed = await parseProjectJson(file, (progress) => onProgress?.(progress / 2));
  const payload = parsed.payload as ExportFile;
  if (payload.app !== 'revideeo' || payload.format !== 'reevproj' || !payload.checksum || !payload.clips || !payload.media) {
    throw new Error('To nie jest plik projektu ReVideeo (.reevproj)');
  }
  const { checksum, media: values, ...base } = payload;
  const entries = Object.entries(values).map(([sourceId, value]): [string, MediaEntry] => {
    const entry = parsed.media.get(value);
    if (!entry) throw new Error('To nie jest plik projektu ReVideeo (.reevproj)');
    return [sourceId, entry];
  });
  const expected = checksum.toLowerCase();
  if ((await hashOfFile(file)) !== expected) {
    // The file was not written byte for byte as we write it (reformatted, for example):
    // check the text the checksum was made of, which means encoding all media again.
    const hash = new Sha256();
    await writeProjectJson(base, entries, (bytes) => hash.update(bytes), (progress) => onProgress?.(0.5 + progress / 2));
    if (hash.update(new TextEncoder().encode('\n}')).hex() !== expected) {
      throw new Error('Suma kontrolna projektu się nie zgadza.');
    }
  }
  onProgress?.(1);
  return {
    project: {
      id: generateId(), name: payload.name || 'Projekt z serwera renderu', savedAt: Date.now(), config: payload.config,
      clips: payload.clips.map((clip) => ({ ...clip, trackIndex: clip.trackIndex ?? 0 })), assets: payload.assets ?? [],
      trackCount: payload.trackCount ?? 3, markers: payload.markers ?? [], trackSettings: payload.trackSettings ?? [],
    },
    media: Object.fromEntries(entries.map(([sourceId, entry]) => [sourceId, entry.blob])),
  };
};

// UUID v4 generated via crypto.getRandomValues — also works in insecure
// contexts (http on LAN), where crypto.randomUUID is unavailable.
export const generateId = (): string => {
  const c = typeof crypto !== 'undefined' ? crypto : undefined;
  if (c && typeof c.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
    return (
      hex.slice(0, 4).join('') +
      '-' +
      hex.slice(4, 6).join('') +
      '-' +
      hex.slice(6, 8).join('') +
      '-' +
      hex.slice(8, 10).join('') +
      '-' +
      hex.slice(10, 16).join('')
    );
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
};
