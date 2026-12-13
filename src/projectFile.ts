/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

// Streaming reader and writer of the .reevproj format: JSON with media embedded as base64 data URLs.
// A browser string holds about 512 MB at most, so neither the file nor one media entry
// may ever exist as a single string (JSON.stringify throws "Invalid string length").

import { Sha256 } from './sha256';

export type ProgressListener = (progress: number) => void;

// One media entry: `header` is the part of the data URL before ";base64,", without "data:".
export interface MediaEntry {
  header: string;
  blob: Blob;
}

// A multiple of 3, so that base64 pieces can be concatenated.
const ENCODE_CHUNK = 3 * 256 * 1024;
const READ_CHUNK = 4 * 1024 * 1024;
const DECODE_CHUNK = 1024 * 1024;
const HEADER_LIMIT = 4096;
const QUOTE = 34;
const BACKSLASH = 92;
const SLASH = 47;
const MARKER = '\u0000media:';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Base64Bytes = Uint8Array & { toBase64?: () => string };
type Base64Constructor = typeof Uint8Array & { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> };

const toBase64 = (bytes: Base64Bytes): string => {
  if (bytes.toBase64) return bytes.toBase64();
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => {
  const native = (Uint8Array as Base64Constructor).fromBase64;
  if (native) return native(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

// Writes the same text as JSON.stringify({ ...base, media }, null, 2), in pieces and without
// the closing "\n}", so that the caller can append the checksum.
export const writeProjectJson = async (
  base: object,
  media: [string, MediaEntry][],
  emit: (bytes: Uint8Array<ArrayBuffer>) => void,
  onProgress?: ProgressListener,
): Promise<void> => {
  const write = (text: string) => emit(encoder.encode(text));
  const total = media.reduce((sum, [, entry]) => sum + entry.blob.size, 0);
  let done = 0;
  write(`${JSON.stringify({ ...base, media: {} }, null, 2).slice(0, -'{}\n}'.length)}{`);
  for (const [index, [sourceId, { header, blob }]] of media.entries()) {
    write(`${index ? ',' : ''}\n    ${JSON.stringify(sourceId)}: "data:${JSON.stringify(header).slice(1, -1)};base64,`);
    for (let start = 0; start < blob.size; start += ENCODE_CHUNK) {
      const bytes = new Uint8Array(await blob.slice(start, start + ENCODE_CHUNK).arrayBuffer());
      write(toBase64(bytes));
      done += bytes.length;
      onProgress?.(done / total);
    }
    write('"');
  }
  write(media.length ? '\n  }' : '}');
};

export const createProjectBlob = async (
  base: object,
  media: Record<string, Blob>,
  onProgress?: ProgressListener,
): Promise<Blob> => {
  const hash = new Sha256();
  const parts: Blob[] = [];
  const entries = Object.entries(media).map(
    ([id, blob]): [string, MediaEntry] => [id, { header: blob.type || 'application/octet-stream', blob }],
  );
  // Each piece becomes a Blob at once, which lets the browser move it out of memory.
  await writeProjectJson(base, entries, (bytes) => {
    hash.update(bytes);
    parts.push(new Blob([bytes]));
  }, onProgress);
  const checksum = hash.update(encoder.encode('\n}')).hex();
  parts.push(new Blob([`,\n  "checksum": "${checksum}"\n}`]));
  onProgress?.(1);
  return new Blob(parts, { type: 'application/json' });
};

// Base64 text arriving in pieces, decoded into a Blob.
class MediaDecoder {
  private parts: Blob[] = [];
  private rest = '';

  private header: string;

  constructor(header: string) {
    this.header = header;
  }

  push(text: string): void {
    this.rest += text;
    // Collect small pieces, so that each Blob part holds a reasonable amount.
    if (this.rest.length < DECODE_CHUNK) return;
    const whole = this.rest.length - (this.rest.length % 4);
    this.parts.push(new Blob([fromBase64(this.rest.slice(0, whole))]));
    this.rest = this.rest.slice(whole);
  }

  finish(): MediaEntry {
    if (this.rest) this.parts.push(new Blob([fromBase64(this.rest)]));
    const type = this.header === 'application/octet-stream' ? '' : this.header;
    return { header: this.header, blob: new Blob(this.parts, { type }) };
  }
}

// Returns a decoder once `text` (a JSON string without quotes) starts with a data URL header.
const openDataUrl = (text: string): MediaDecoder | null => {
  const match = /^data:((?:[^\\]|\\.)*?);base64,/.exec(text);
  if (!match) return null;
  const media = new MediaDecoder(JSON.parse(`"${match[1]}"`) as string);
  media.push(text.slice(match[0].length).replaceAll('\\/', '/'));
  return media;
};

const concat = (parts: Uint8Array[]): string => {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return decoder.decode(bytes);
};

// Parses the file, decoding media on the way. In the returned payload each media value
// is a key of `media`.
export const parseProjectJson = async (
  file: Blob,
  onProgress?: ProgressListener,
): Promise<{ payload: unknown; media: Map<string, MediaEntry> }> => {
  const skeleton: Uint8Array[] = [];
  const media = new Map<string, MediaEntry>();
  let depth = 0;
  let lastKey = '';
  let inMedia = false;
  let inString = false;
  let escaped = false;
  let text: Uint8Array[] = [];
  let textLength = 0;
  let headerChecked = false;
  let data: MediaDecoder | null = null;

  const append = (bytes: Uint8Array) => {
    if (data) {
      data.push(decoder.decode(bytes));
      return;
    }
    text.push(bytes.slice());
    textLength += bytes.length;
    if (inMedia && depth === 2 && !headerChecked && textLength >= HEADER_LIMIT) {
      headerChecked = true;
      data = openDataUrl(concat(text));
      if (data) text = [];
    }
  };

  const endString = () => {
    if (!data && inMedia && depth === 2) {
      // Short values never reached the limit above. Keys do not start with "data:".
      data = openDataUrl(concat(text));
    }
    if (data) {
      const id = `${MARKER}${media.size}`;
      media.set(id, data.finish());
      skeleton.push(encoder.encode(JSON.stringify(id)));
    } else {
      if (depth === 1) lastKey = concat(text);
      skeleton.push(encoder.encode('"'), ...text, encoder.encode('"'));
    }
    inString = false;
    data = null;
    text = [];
    textLength = 0;
    headerChecked = false;
  };

  for (let position = 0; position < file.size; position += READ_CHUNK) {
    const chunk = new Uint8Array(await file.slice(position, position + READ_CHUNK).arrayBuffer());
    let i = 0;
    // Remembered between escapes, so that the chunk is not searched again after each one.
    let nextQuote = -1;
    while (i < chunk.length) {
      if (!inString) {
        const quote = chunk.indexOf(QUOTE, i);
        const outside = chunk.slice(i, quote < 0 ? chunk.length : quote);
        for (const byte of outside) {
          if (byte === 123 /* { */ || byte === 91 /* [ */) {
            if (depth === 1) inMedia = lastKey === 'media';
            depth++;
          } else if (byte === 125 /* } */ || byte === 93 /* ] */) {
            depth--;
          }
        }
        skeleton.push(outside);
        if (quote < 0) break;
        inString = true;
        i = quote + 1;
      } else if (escaped) {
        // Base64 needs no escapes; some JSON writers still escape "/".
        if (data && chunk[i] !== SLASH) throw new SyntaxError('Invalid base64 data');
        append(chunk.subarray(i, i + 1));
        escaped = false;
        i++;
      } else {
        if (nextQuote < i) {
          const found = chunk.indexOf(QUOTE, i);
          nextQuote = found < 0 ? chunk.length : found;
        }
        let end = nextQuote;
        const backslash = chunk.subarray(i, end).indexOf(BACKSLASH);
        if (backslash >= 0) end = i + backslash;
        append(chunk.subarray(i, end));
        if (backslash >= 0) {
          if (!data) append(chunk.subarray(end, end + 1));
          escaped = true;
          i = end + 1;
        } else if (end < chunk.length) {
          endString();
          i = end + 1;
        } else {
          i = chunk.length;
        }
      }
    }
    onProgress?.(Math.min(1, (position + chunk.length) / file.size));
  }
  if (inString) throw new SyntaxError('Unexpected end of JSON input');
  return { payload: JSON.parse(concat(skeleton)), media };
};
