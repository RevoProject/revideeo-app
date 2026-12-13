/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

import { readProjectFile } from './storage';

// Decoding and verifying a large project takes seconds; here it does not freeze the page.
self.onmessage = async (event: MessageEvent<Blob>) => {
  let reported = 0;
  try {
    const result = await readProjectFile(event.data, (progress) => {
      if (progress - reported < 0.01 && progress < 1) return;
      reported = progress;
      self.postMessage({ progress });
    });
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
