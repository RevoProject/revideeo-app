/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import type { EffectParam, VideoEffect } from './types.js';

const range = (key: string, label: string, min: number, max: number, value: number, step = 0.01): EffectParam => ({ key, label, min, max, step, default: value });

const LUMA = 'const vec3 LUMA = vec3(0.299, 0.587, 0.114);';

// Gaussian blur along one axis. Colors are weighted by alpha so that transparent pixels do not bleed.
const blurPass = (axis: string) => `
vec4 effect(vec2 uv) {
  vec3 color = vec3(0.0);
  float alpha = 0.0;
  float total = 0.0;
  for (int i = -16; i <= 16; i++) {
    float x = float(i) / 16.0;
    float weight = exp(-x * x * 3.0);
    vec4 c = texture2D(uImage, uv + ${axis} * x * radius * uScale * uTexel);
    color += c.rgb * c.a * weight;
    alpha += c.a * weight;
    total += weight;
  }
  return vec4(color / max(alpha, 0.0001), alpha / total);
}`;

export const BUILTIN_EFFECTS: readonly VideoEffect[] = [
  {
    id: 'greenScreen',
    name: 'Green Screen',
    params: [
      { key: 'keyColor', label: 'Key color', type: 'color', default: '#00ff00' },
      range('similarity', 'Similarity', 0, 1, 0.4),
      range('smoothness', 'Smoothness', 0, 0.5, 0.08),
      range('spill', 'Spill removal', 0, 1, 0.5),
    ],
    passes: [`
${LUMA}
vec2 chroma(vec3 c) {
  return vec2(-0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b, 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b);
}
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  float d = distance(chroma(c.rgb), chroma(keyColor));
  float edge = similarity * 0.5;
  float keep = smoothstep(edge, edge + smoothness + 0.001, d);
  float nearKey = 1.0 - smoothstep(edge, edge + 0.25, d);
  return vec4(mix(c.rgb, vec3(dot(c.rgb, LUMA)), nearKey * spill), c.a * keep);
}`],
  },
  { id: 'blur', name: 'Blur', params: [range('radius', 'Radius', 0, 40, 8, 0.5)], passes: [blurPass('vec2(1.0, 0.0)'), blurPass('vec2(0.0, 1.0)')] },
  {
    id: 'colorCorrection',
    name: 'Color Correction',
    params: [range('saturation', 'Saturation', -1, 1, 0.2), range('temperature', 'Temperature', -1, 1, 0), range('tint', 'Tint', -1, 1, 0), range('hue', 'Hue', -180, 180, 0, 1)],
    passes: [`
${LUMA}
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  vec3 rgb = c.rgb + vec3(temperature, -tint, -temperature) * 0.15;
  float angle = radians(hue);
  vec3 axis = vec3(0.57735);
  rgb = rgb * cos(angle) + cross(axis, rgb) * sin(angle) + axis * dot(axis, rgb) * (1.0 - cos(angle));
  rgb = mix(vec3(dot(rgb, LUMA)), rgb, 1.0 + saturation);
  return vec4(clamp(rgb, 0.0, 1.0), c.a);
}`],
  },
  {
    id: 'brightnessContrast',
    name: 'Brightness / Contrast',
    params: [range('brightness', 'Brightness', -1, 1, 0.1), range('contrast', 'Contrast', -1, 1, 0.1)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  return vec4(clamp((c.rgb - 0.5) * (1.0 + contrast) + 0.5 + brightness * 0.5, 0.0, 1.0), c.a);
}`],
  },
  {
    id: 'sharpen',
    name: 'Sharpen',
    params: [range('amount', 'Amount', 0, 3, 1)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  vec2 d = uTexel * max(uScale, 1.0);
  vec3 around = texture2D(uImage, uv + vec2(d.x, 0.0)).rgb + texture2D(uImage, uv - vec2(d.x, 0.0)).rgb
    + texture2D(uImage, uv + vec2(0.0, d.y)).rgb + texture2D(uImage, uv - vec2(0.0, d.y)).rgb;
  return vec4(clamp(c.rgb + (c.rgb * 4.0 - around) * amount * 0.5, 0.0, 1.0), c.a);
}`],
  },
  {
    id: 'glow',
    name: 'Glow',
    params: [range('intensity', 'Intensity', 0, 2, 0.8), range('threshold', 'Threshold', 0, 1, 0.6), range('radius', 'Radius', 0, 60, 24, 1)],
    passes: [`
vec4 effect(vec2 uv) {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = -16; i <= 16; i++) {
    float x = float(i) / 16.0;
    float weight = exp(-x * x * 3.0);
    vec4 c = texture2D(uImage, uv + vec2(x * radius * uScale * uTexel.x, 0.0));
    sum += max(c.rgb - threshold, 0.0) * c.a * weight;
    total += weight;
  }
  return vec4(sum / total, 1.0);
}`, `
vec4 effect(vec2 uv) {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = -16; i <= 16; i++) {
    float x = float(i) / 16.0;
    float weight = exp(-x * x * 3.0);
    sum += texture2D(uImage, uv + vec2(0.0, x * radius * uScale * uTexel.y)).rgb * weight;
    total += weight;
  }
  vec4 base = texture2D(uSource, uv);
  vec3 light = clamp(sum / total * intensity * 2.0, 0.0, 1.0);
  return vec4(1.0 - (1.0 - base.rgb) * (1.0 - light), base.a);
}`],
  },
  {
    id: 'vignette',
    name: 'Vignette',
    params: [range('amount', 'Amount', 0, 1, 0.7), range('size', 'Size', 0, 1, 0.4), range('softness', 'Softness', 0.05, 1, 0.5)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  float d = length(uv - 0.5) * 1.41421;
  return vec4(c.rgb * (1.0 - smoothstep(size, size + softness, d) * amount), c.a);
}`],
  },
  {
    id: 'noiseReduction',
    name: 'Noise Reduction',
    params: [range('strength', 'Strength', 0, 1, 0.5)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  float tolerance = 0.02 + strength * 0.2;
  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      vec3 s = texture2D(uImage, uv + vec2(float(x), float(y)) * uTexel * max(uScale, 1.0)).rgb;
      vec3 diff = s - c.rgb;
      float weight = exp(-dot(diff, diff) / (tolerance * tolerance) - float(x * x + y * y) * 0.2);
      sum += s * weight;
      total += weight;
    }
  }
  return vec4(mix(c.rgb, sum / total, min(1.0, strength * 2.0)), c.a);
}`],
  },
  {
    id: 'blackWhite',
    name: 'Black & White',
    params: [range('amount', 'Amount', 0, 1, 1)],
    passes: [`
${LUMA}
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  return vec4(mix(c.rgb, vec3(dot(c.rgb, LUMA)), amount), c.a);
}`],
  },
  {
    id: 'sepia',
    name: 'Sepia',
    params: [range('amount', 'Amount', 0, 1, 0.8)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  vec3 toned = vec3(dot(c.rgb, vec3(0.393, 0.769, 0.189)), dot(c.rgb, vec3(0.349, 0.686, 0.168)), dot(c.rgb, vec3(0.272, 0.534, 0.131)));
  return vec4(mix(c.rgb, min(toned, 1.0), amount), c.a);
}`],
  },
  {
    id: 'invert',
    name: 'Invert',
    params: [range('amount', 'Amount', 0, 1, 1)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  return vec4(mix(c.rgb, 1.0 - c.rgb, amount), c.a);
}`],
  },
  {
    id: 'pixelate',
    name: 'Pixelate',
    params: [range('size', 'Size', 2, 80, 16, 1)],
    passes: [`
vec4 effect(vec2 uv) {
  vec2 block = size * uScale * uTexel;
  return texture2D(uImage, min((floor(uv / block) + 0.5) * block, vec2(1.0)));
}`],
  },
  {
    id: 'filmGrain',
    name: 'Film Grain',
    params: [range('amount', 'Amount', 0, 1, 0.3)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  vec2 p = floor(uv * uResolution / max(uScale, 1.0)) + mod(floor(uTime * 30.0), 97.0) * 17.0;
  float noise = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4(clamp(c.rgb + noise * amount * 0.4, 0.0, 1.0), c.a);
}`],
  },
  {
    id: 'chromaticAberration',
    name: 'Chromatic Aberration',
    params: [range('offset', 'Offset', 0, 30, 6, 0.5)],
    passes: [`
vec4 effect(vec2 uv) {
  vec4 c = texture2D(uImage, uv);
  vec2 shift = (uv - 0.5) * 2.0 * offset * uScale * uTexel;
  return vec4(texture2D(uImage, uv + shift).r, c.g, texture2D(uImage, uv - shift).b, c.a);
}`],
  },
];
