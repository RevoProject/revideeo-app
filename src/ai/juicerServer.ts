/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */
import { aiProviderRegistry } from './provider';

/** `disabled`: the server answers but has no AI configured. */
export type JuicerServerState = 'ready' | 'disabled' | 'unreachable';

/** Asks a server whether it can run Juicer and keeps the provider list in step with the answer. */
export async function syncJuicerProvider(server: { url: string; label: string }): Promise<JuicerServerState> {
  try {
    const response = await fetch(`${server.url}/api/juicer/status`, { signal: AbortSignal.timeout(3000) });
    const data = (await response.json()) as { enabled?: boolean; providerLabel?: string; modelName?: string };
    if (data.enabled) {
      aiProviderRegistry.registerServerProvider(server.url, data.providerLabel ?? server.label, data.modelName ?? 'AI');
      return 'ready';
    }
    aiProviderRegistry.removeServerProvider(server.url);
    return 'disabled';
  } catch {
    aiProviderRegistry.removeServerProvider(server.url);
    return 'unreachable';
  }
}
