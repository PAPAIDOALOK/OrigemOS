import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Servido pelo caixa (apps/caixa/src/main/servidor.ts) na raiz do Wi-Fi da loja; o build do caixa copia `dist`.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
