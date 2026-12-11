import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Servido pelo caixa (apps/caixa/src/main/servidor.ts) em /cardapio/ no Wi-Fi da loja; o build do caixa copia `dist`.
// Em dev (`pnpm --filter cardapio dev`) os pedidos /api e as fotos vão para o caixa rodando na mesma máquina.
// No modo `online` (`pnpm --filter cardapio build:online`) sai o site da loja online em `dist-online`, com caminhos
// relativos: o caixa copia para `out/cardapio-online` e o "Preparar o site" leva a pasta para o Cloudflare Pages.
export default defineConfig(({ mode }) => (mode === 'online'
  ? { base: './', plugins: [react()], build: { outDir: 'dist-online', emptyOutDir: true } }
  : {
    base: '/cardapio/',
    plugins: [react()],
    server: { proxy: { '/api': 'http://127.0.0.1:5000', '/cardapio/fotos': 'http://127.0.0.1:5000' } },
    build: { outDir: 'dist', emptyOutDir: true },
  }));
