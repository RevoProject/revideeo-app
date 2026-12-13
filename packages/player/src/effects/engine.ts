/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { effectRegistry } from './registry.js';
import type { ClipEffect, VideoEffect } from './types.js';

const VERTEX = `
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const COPY = 'vec4 effect(vec2 uv) { return texture2D(uImage, uv); }';

const fragmentSource = (effect: Pick<VideoEffect, 'params'>, body: string) => `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uImage;
uniform sampler2D uSource;
uniform vec2 uResolution;
uniform vec2 uTexel;
uniform float uTime;
uniform float uScale;
${effect.params.map((param) => `uniform ${param.type === 'color' ? 'vec3' : 'float'} ${param.key};`).join('\n')}
#line 1
${body}
void main() { gl_FragColor = effect(vUv); }`;

const hexColor = (value: string): [number, number, number] => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1] ?? '000000';
  return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
};

interface Program {
  program: WebGLProgram;
  locations: Map<string, WebGLUniformLocation | null>;
}

interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
}

/** Runs effect shaders on a shared WebGL canvas. The preview and the export both use it. */
export class EffectEngine {
  readonly canvas = document.createElement('canvas');
  private readonly gl: WebGLRenderingContext;
  private readonly programs = new Map<string, Program | string>();
  private readonly input: WebGLTexture;
  private readonly targets: Target[];
  private width = 0;
  private height = 0;
  private staging: HTMLCanvasElement | null = null;

  constructor() {
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, depth: false });
    if (!gl) throw new Error('WebGL is not available');
    this.gl = gl;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // One triangle that covers the whole viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.input = this.createTexture();
    this.targets = [0, 1, 2].map(() => {
      const texture = this.createTexture();
      const framebuffer = gl.createFramebuffer()!;
      return { texture, framebuffer };
    });
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  private createTexture(): WebGLTexture {
    const gl = this.gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  }

  private shader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader error');
    return shader;
  }

  private program(effect: Pick<VideoEffect, 'params'>, body: string): Program | string {
    const source = fragmentSource(effect, body);
    let entry = this.programs.get(source);
    if (entry === undefined) {
      const gl = this.gl;
      try {
        const program = gl.createProgram()!;
        gl.attachShader(program, this.shader(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, this.shader(gl.FRAGMENT_SHADER, source));
        gl.bindAttribLocation(program, 0, 'position');
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Link error');
        entry = { program, locations: new Map() };
      } catch (error) {
        entry = error instanceof Error ? error.message : String(error);
      }
      this.programs.set(source, entry);
    }
    return entry;
  }

  /** The compiler message for an effect that does not build, otherwise null. */
  compileError(effect: VideoEffect): string | null {
    for (const body of effect.passes) {
      const program = this.program(effect, body);
      if (typeof program === 'string') return program;
    }
    return null;
  }

  private resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    const gl = this.gl;
    this.width = this.canvas.width = width;
    this.height = this.canvas.height = height;
    for (const target of this.targets) {
      gl.bindTexture(gl.TEXTURE_2D, target.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
    }
  }

  private draw(entry: Program, image: WebGLTexture, source: WebGLTexture, framebuffer: WebGLFramebuffer | null, time: number, effect?: VideoEffect, values?: ClipEffect['params']): void {
    const gl = this.gl;
    const at = (name: string) => {
      if (!entry.locations.has(name)) entry.locations.set(name, gl.getUniformLocation(entry.program, name));
      return entry.locations.get(name)!;
    };
    gl.useProgram(entry.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.uniform1i(at('uImage'), 0);
    gl.uniform1i(at('uSource'), 1);
    gl.uniform2f(at('uResolution'), this.width, this.height);
    gl.uniform2f(at('uTexel'), 1 / this.width, 1 / this.height);
    gl.uniform1f(at('uTime'), time);
    gl.uniform1f(at('uScale'), this.height / 720);
    for (const param of effect?.params ?? []) {
      const value = values?.[param.key] ?? param.default;
      if (param.type === 'color') gl.uniform3f(at(param.key), ...hexColor(String(value)));
      else gl.uniform1f(at(param.key), Number(value));
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Draws `source` through the effects and returns the shared canvas, which must be
   * copied before the next call. Unknown and broken effects are skipped.
   */
  apply(source: TexImageSource, width: number, height: number, effects: readonly ClipEffect[], time: number): HTMLCanvasElement {
    const gl = this.gl;
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.resize(Math.max(1, Math.min(max, Math.round(width))), Math.max(1, Math.min(max, Math.round(height))));
    let image = source;
    // WebGL ignores the flip setting for ImageBitmap, so copy it to a canvas first.
    if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
      this.staging ??= document.createElement('canvas');
      this.staging.width = source.width;
      this.staging.height = source.height;
      this.staging.getContext('2d')!.drawImage(source, 0, 0);
      image = this.staging;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.input);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

    let current = this.input;
    for (const applied of effects) {
      const effect = effectRegistry.get(applied.effectId);
      if (!effect) continue;
      const programs = effect.passes.map((body) => this.program(effect, body));
      if (programs.some((program) => typeof program === 'string')) continue;
      const effectInput = current;
      for (const program of programs as Program[]) {
        const target = this.targets.find((item) => item.texture !== current && item.texture !== effectInput)!;
        this.draw(program, current, effectInput, target.framebuffer, time, effect, applied.params);
        current = target.texture;
      }
    }
    this.draw(this.program({ params: [] }, COPY) as Program, current, current, null, time);
    return this.canvas;
  }
}

let shared: EffectEngine | null = null;

/** The shared engine, or null where WebGL is not available. */
export const getEffectEngine = (): EffectEngine | null => {
  if (!shared || shared.lost) {
    try {
      shared = new EffectEngine();
    } catch {
      shared = null;
    }
  }
  return shared;
};
