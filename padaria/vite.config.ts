import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// base relativa: funciona no GitHub Pages em qualquer subpasta.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../precificacao', emptyOutDir: true },
  test: { environment: 'node' },
} as never);
