import { extractFile } from './browser-runtime.mjs';

self.onmessage = async ({ data }) => {
  const { id } = data;
  try {
    const result = await extractFile(data, progress => self.postMessage({ id, progress }));
    self.postMessage({ id, result });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error || 'Processing failed.') });
  }
};
