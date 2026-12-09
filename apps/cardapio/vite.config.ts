import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Servido pelo caixa (apps/caixa/src/main/servidor.ts) em /cardapio/ no Wi-Fi da loja; o build do caixa copia `dist`.
// Em dev (`pnpm --filter cardapio dev`) os pedidos /api e as fotos vão para o caixa rodando na mesma máquina.
export default defineConfig({
  base: '/cardapio/',
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:5000', '/cardapio/fotos': 'http://127.0.0.1:5000' } },
  build: { outDir: 'dist', emptyOutDir: true },
});
