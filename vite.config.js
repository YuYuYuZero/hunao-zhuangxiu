import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5188, host: true },
  preview: { port: 5189, host: true },
  build: { chunkSizeWarningLimit: 1200 },
});
