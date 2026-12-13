/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

export interface EffectParam {
  /** Name of the uniform in the shader. */
  readonly key: string;
  readonly label: string;
  readonly type?: 'number' | 'color';
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  /** A number, or `#rrggbb` for colors. */
  readonly default: number | string;
}

export interface VideoEffect {
  readonly id: string;
  readonly name: string;
  readonly params: readonly EffectParam[];
  /**
   * GLSL ES 1.0 passes, run in order. Each defines `vec4 effect(vec2 uv)` and can read
   * `uImage` (previous pass), `uSource` (input of the effect), `uTexel`, `uResolution`,
   * `uTime` (seconds from the clip start), `uScale` (frame height / 720) and its params.
   */
  readonly passes: readonly string[];
}

/** One effect applied to a clip. */
export interface ClipEffect {
  readonly effectId: string;
  readonly params: Readonly<Record<string, number | string>>;
  readonly enabled?: boolean;
}
