/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { readProjectFile } from './storage';
import type { ProgressListener } from './projectFile';

type ProjectContents = Awaited<ReturnType<typeof readProjectFile>>;

/** `readProjectFile` in a worker, or on this thread where a worker cannot start. */
export const readProjectInBackground = (file: Blob, onProgress?: ProgressListener): Promise<ProjectContents> => {
  if (typeof Worker === 'undefined') return readProjectFile(file, onProgress);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./projectReader.worker.ts', import.meta.url), { type: 'module' });
    const settle = (done: () => void) => {
      worker.terminate();
      done();
    };
    worker.onmessage = ({ data }: MessageEvent<{ progress?: number; result?: ProjectContents; error?: string }>) => {
      if (data.result) settle(() => resolve(data.result!));
      else if (data.error !== undefined) settle(() => reject(new Error(data.error)));
      else onProgress?.(data.progress ?? 0);
    };
    worker.onerror = () => settle(() => readProjectFile(file, onProgress).then(resolve, reject));
    worker.postMessage(file);
  });
};
