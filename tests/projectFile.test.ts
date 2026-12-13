// @vitest-environment node
// Node has real Blob streams; jsdom's Blob does not.
import { describe, expect, it } from 'vitest';
import { createProjectFile, readProjectFile, sha256Hex } from '../src/storage';
import { Sha256 } from '../src/sha256';
import type { StoredProject } from '../src/types';

const project: StoredProject = {
  id: 'p', name: 'Zażółć "projekt"', savedAt: 1, config: { resolutionLabel: '480p', orientation: '16:9' },
  clips: [], assets: [], trackCount: 1, markers: [], trackSettings: [],
};

const bytes = (length: number) => Uint8Array.from({ length }, (_, i) => (i * 31 + (i >> 9)) & 255);

// The format as written before streaming: one JSON.stringify over data URLs.
const legacyFile = (media: Record<string, Blob>, data: Record<string, Uint8Array>) => async () => {
  const base = {
    app: 'revideeo', version: 1, format: 'reevproj', name: project.name, config: project.config,
    clips: [], assets: [], trackCount: 1, markers: [], trackSettings: [],
    media: Object.fromEntries(Object.entries(media).map(
      ([id, blob]) => [id, `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(data[id]).toString('base64')}`],
    )),
  };
  return JSON.stringify({ ...base, checksum: await sha256Hex(JSON.stringify(base, null, 2)) }, null, 2);
};

// Sizes cover empty, short and multi-chunk entries, and every base64 padding.
const data = { empty: bytes(0), short: bytes(5), long: bytes(5 * 1024 * 1024 + 1), codecs: bytes(3000) };
const media = {
  empty: new Blob([data.empty], { type: 'video/mp4' }),
  short: new Blob([data.short]),
  long: new Blob([data.long], { type: 'video/webm' }),
  codecs: new Blob([data.codecs], { type: 'video/webm;codecs="vp9,opus"' }),
};

const expectSameMedia = async (result: Record<string, Blob>) => {
  expect(Object.keys(result)).toEqual(Object.keys(media));
  for (const [id, blob] of Object.entries(media)) {
    expect(result[id].type).toBe(blob.type);
    expect(Buffer.from(await result[id].arrayBuffer()).equals(Buffer.from(data[id as keyof typeof data]))).toBe(true);
  }
};

describe('.reevproj streaming', () => {
  it('hashes data given in pieces like data given at once', async () => {
    const input = bytes(1000);
    const hash = new Sha256();
    for (let i = 0; i < input.length; i += 37) hash.update(input.subarray(i, i + 37));
    const whole = await crypto.subtle.digest('SHA-256', input);
    expect(hash.hex()).toBe(Buffer.from(whole).toString('hex'));
  });

  it('writes exactly the same file as before', async () => {
    const file = await createProjectFile(project, media);
    expect(await file.text()).toBe(await legacyFile(media, data)());
  });

  it('reads back what it wrote and reports progress up to 100%', async () => {
    const written: number[] = [];
    const read: number[] = [];
    const file = await createProjectFile(project, media, (p) => written.push(p));
    const result = await readProjectFile(file, (p) => read.push(p));
    expect(result.project.name).toBe(project.name);
    await expectSameMedia(result.media);
    for (const progress of [written, read]) {
      expect(progress.at(-1)).toBe(1);
      expect(progress).toEqual([...progress].sort((a, b) => a - b));
    }
  });

  it('reads reformatted files with escaped slashes', async () => {
    const compact = JSON.stringify(JSON.parse(await legacyFile(media, data)())).replaceAll('/', '\\/');
    await expectSameMedia((await readProjectFile(new Blob([compact]))).media);
  });

  it('rejects changed media and truncated files', async () => {
    const text = await (await createProjectFile(project, { short: media.short })).text();
    const changed = text.replace(';base64,AB', ';base64,BA');
    expect(changed).not.toBe(text);
    await expect(readProjectFile(new Blob([changed]))).rejects.toThrow('Suma kontrolna');
    await expect(readProjectFile(new Blob([text.slice(0, -40)]))).rejects.toThrow(SyntaxError);
  });
});
