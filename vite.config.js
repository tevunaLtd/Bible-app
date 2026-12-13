import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Whisper is first loaded from a module worker. Pre-bundle it during the
  // initial dev crawl so opening the settings page cannot trigger Vite's
  // late dependency discovery/full-page reload path.
  optimizeDeps: {
    include: ['@huggingface/transformers'],
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
