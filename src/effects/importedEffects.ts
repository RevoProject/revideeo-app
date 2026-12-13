/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { effectRegistry, getEffectEngine, parseEffect, parseEffectFile, type VideoEffect } from '@revideeo/player';

const STORAGE_KEY = 'revideeo:effects';
const imported = new Set<string>();

const readStored = (): VideoEffect[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(list) ? list.flatMap((item) => { try { return [parseEffect(item)]; } catch { return []; } }) : [];
  } catch {
    return [];
  }
};

const writeStored = (effects: VideoEffect[]) => localStorage.setItem(STORAGE_KEY, JSON.stringify(effects));

/** Registers the effects imported earlier. Call once at startup. */
export const loadImportedEffects = (): void => {
  for (const effect of readStored()) {
    if (effectRegistry.register(effect)) imported.add(effect.id);
  }
};

export const isImportedEffect = (id: string): boolean => imported.has(id);

/** Adds an effect from a `.revfx.json` file, replacing one with the same id. Throws with a readable message. */
export const importEffectFile = (text: string): VideoEffect => {
  const effect = parseEffectFile(text);
  if (effectRegistry.isBuiltin(effect.id)) throw new Error(`The id "${effect.id}" belongs to a built-in effect`);
  const compileError = getEffectEngine()?.compileError(effect);
  if (compileError) throw new Error(compileError);
  writeStored([...readStored().filter((item) => item.id !== effect.id), effect]);
  imported.add(effect.id);
  effectRegistry.register(effect);
  return effect;
};

export const removeImportedEffect = (id: string): void => {
  writeStored(readStored().filter((item) => item.id !== id));
  imported.delete(id);
  effectRegistry.unregister(id);
};

export const EFFECT_TEMPLATE = JSON.stringify({
  format: 'revideeo-effect',
  id: 'my.duotone',
  name: 'Duotone',
  params: [
    { key: 'shadows', label: 'Shadows', type: 'color', default: '#1b1464' },
    { key: 'highlights', label: 'Highlights', type: 'color', default: '#ffd166' },
    { key: 'amount', label: 'Amount', min: 0, max: 1, step: 0.01, default: 1 },
  ],
  fragment: 'vec4 effect(vec2 uv) {\n  vec4 c = texture2D(uImage, uv);\n  float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));\n  return vec4(mix(c.rgb, mix(shadows, highlights, luma), amount), c.a);\n}',
}, null, 2);
