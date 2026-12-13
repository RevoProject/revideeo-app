/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { useEffect, useState } from 'react';

const CHECK_INTERVAL_MS = 10_000;
const CHECK_TIMEOUT_MS = 2500;
/** A busy server may miss a check; one miss must not take the feature away. */
const MISSES_ALLOWED = 1;

const getJson = async <T>(url: string): Promise<T | null> => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS), cache: 'no-store' });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
};

export const canTranscribe = async (url: string): Promise<boolean> => {
  const health = await getJson<{ modules?: { transcribe?: boolean } }>(`${url}/api/health`);
  if (!health) return false;
  if (typeof health.modules?.transcribe === 'boolean') return health.modules.transcribe;
  // Servers from before that flag only say which plugins are installed.
  const list = await getJson<{ plugins?: { id: string; status: string }[] }>(`${url}/api/plugins`);
  return list?.plugins?.some((plugin) => plugin.id === 'whisper-runtime' && plugin.status === 'ready') ?? false;
};

/** The first of the servers, in the order given, that can transcribe. Null while there is none. */
export const useTranscriptionServer = (urls: string[]): string | null => {
  const [server, setServer] = useState<string | null>(null);
  const key = urls.join('|');

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    let misses = 0;
    let current: string | null = null;
    const candidates = key ? key.split('|') : [];
    const check = async () => {
      const able = await Promise.all(candidates.map(canTranscribe));
      if (cancelled) return;
      const found = candidates.find((_, index) => able[index]) ?? null;
      if (found || ++misses > MISSES_ALLOWED) {
        if (found) misses = 0;
        current = found;
      }
      setServer(current);
      timer = window.setTimeout(() => void check(), CHECK_INTERVAL_MS);
    };
    void check();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key]);

  return server && urls.includes(server) ? server : null;
};
