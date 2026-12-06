import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: 'web',
  server: { fs: { allow: [fileURLToPath(new URL('.', import.meta.url))] } },
  build: { outDir: '../dist', emptyOutDir: true },
});
