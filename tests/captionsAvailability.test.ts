import { afterEach, describe, expect, it, vi } from 'vitest';
import { canTranscribe } from '../src/export/useTranscriptionServer';

const serve = (routes: Record<string, unknown>) => vi.stubGlobal('fetch', vi.fn(async (url: string) => {
  const body = routes[new URL(url).pathname];
  return { ok: body !== undefined, json: async () => body };
}));

describe('captions availability', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows the flag of the server', async () => {
    serve({ '/api/health': { modules: { transcribe: true } } });
    expect(await canTranscribe('http://server')).toBe(true);
    serve({ '/api/health': { modules: { transcribe: false } }, '/api/plugins': { plugins: [{ id: 'whisper-runtime', status: 'ready' }] } });
    expect(await canTranscribe('http://server')).toBe(false);
  });

  it('asks an older server for its plugins', async () => {
    serve({ '/api/health': { modules: {} }, '/api/plugins': { plugins: [{ id: 'whisper-runtime', status: 'ready' }] } });
    expect(await canTranscribe('http://server')).toBe(true);
    serve({ '/api/health': { modules: {} }, '/api/plugins': { plugins: [{ id: 'whisper-runtime', status: 'not-installed' }] } });
    expect(await canTranscribe('http://server')).toBe(false);
  });

  it('is off without a server', async () => {
    serve({});
    expect(await canTranscribe('http://server')).toBe(false);
  });
});
