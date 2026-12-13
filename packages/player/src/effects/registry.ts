/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { BUILTIN_EFFECTS } from './builtins.js';
import type { ClipEffect, VideoEffect } from './types.js';

const builtinIds = new Set(BUILTIN_EFFECTS.map((effect) => effect.id));
const definitions = new Map<string, VideoEffect>(BUILTIN_EFFECTS.map((effect) => [effect.id, effect]));
const listeners = new Set<() => void>();
let snapshot: readonly VideoEffect[] = BUILTIN_EFFECTS;

const changed = () => {
  snapshot = [...definitions.values()];
  for (const listener of listeners) listener();
};

/** All known effects: built in, imported from files and registered by plugins. */
export const effectRegistry = {
  list: (): readonly VideoEffect[] => snapshot,
  get: (id: string): VideoEffect | undefined => definitions.get(id),
  isBuiltin: (id: string): boolean => builtinIds.has(id),
  register(effect: VideoEffect): boolean {
    if (builtinIds.has(effect.id)) return false;
    definitions.set(effect.id, effect);
    changed();
    return true;
  },
  unregister(id: string): void {
    if (!builtinIds.has(id) && definitions.delete(id)) changed();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

export const defaultEffect = (effect: VideoEffect): ClipEffect => ({
  effectId: effect.id,
  params: Object.fromEntries(effect.params.map((param) => [param.key, param.default])),
});

export const activeEffects = (effects: readonly ClipEffect[] | undefined): readonly ClipEffect[] =>
  effects?.filter((effect) => effect.enabled !== false) ?? [];
