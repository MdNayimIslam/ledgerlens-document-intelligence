import { defineConfig } from 'vite';

export default defineConfig({
  worker: { format: 'es' },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4174' } },
});
