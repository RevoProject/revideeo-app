/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import type { EffectParam, VideoEffect } from './types.js';

export const EFFECT_FILE_FORMAT = 'revideeo-effect';

const RESERVED = new Set(['uImage', 'uSource', 'uResolution', 'uTexel', 'uTime', 'uScale', 'vUv', 'effect', 'main']);
const MAX_PARAMS = 12;
const MAX_PASSES = 4;
const MAX_SOURCE = 20_000;

const fail = (message: string): never => { throw new Error(message); };

const parseParam = (raw: unknown): EffectParam => {
  const param = (raw ?? {}) as Record<string, unknown>;
  const key = param.key;
  if (typeof key !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(key) || key.startsWith('gl_') || RESERVED.has(key)) return fail(`Invalid parameter key: ${String(key)}`);
  const label = typeof param.label === 'string' ? param.label.slice(0, 40) : key;
  if (param.type === 'color') {
    if (typeof param.default !== 'string' || !/^#[0-9a-f]{6}$/i.test(param.default)) return fail(`Parameter ${key}: the default color must be #rrggbb`);
    return { key, label, type: 'color', default: param.default };
  }
  const { min = 0, max = 1, step = 0.01 } = param;
  const value = param.default ?? min;
  if (![min, max, step, value].every((item) => typeof item === 'number' && Number.isFinite(item))) return fail(`Parameter ${key}: min, max, step and default must be numbers`);
  if ((min as number) >= (max as number) || (step as number) <= 0) return fail(`Parameter ${key}: needs min < max and step > 0`);
  return { key, label, min: min as number, max: max as number, step: step as number, default: value as number };
};

/** Checks an effect given by a file or a plugin. Throws with a readable message. */
export const parseEffect = (raw: unknown): VideoEffect => {
  const data = (raw ?? {}) as Record<string, unknown>;
  const { id, name } = data;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._:-]{1,63}$/i.test(id)) return fail('Invalid effect id');
  if (typeof name !== 'string' || !name.trim()) return fail('The effect needs a name');
  const params = data.params ?? [];
  if (!Array.isArray(params) || params.length > MAX_PARAMS) return fail(`params must be a list of at most ${MAX_PARAMS}`);
  const passes = data.passes ?? [data.fragment];
  if (!Array.isArray(passes) || passes.length < 1 || passes.length > MAX_PASSES) return fail(`An effect needs 1 to ${MAX_PASSES} passes`);
  for (const body of passes) {
    if (typeof body !== 'string' || body.length > MAX_SOURCE || !/vec4\s+effect\s*\(/.test(body)) return fail('Each shader must define vec4 effect(vec2 uv)');
  }
  const parsed = params.map(parseParam);
  if (new Set(parsed.map((param) => param.key)).size !== parsed.length) return fail('Parameter keys must be unique');
  return { id, name: name.trim().slice(0, 60), params: parsed, passes: passes as string[] };
};

export const parseEffectFile = (text: string): VideoEffect => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail('The file is not valid JSON');
  }
  if ((data as { format?: unknown } | null)?.format !== EFFECT_FILE_FORMAT) return fail(`The "format" field must be "${EFFECT_FILE_FORMAT}"`);
  return parseEffect(data);
};
