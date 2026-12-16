import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// O painel do dono: um site estático (Cloudflare Pages, por exemplo). A URL e a chave anon da central vêm do
// `config.json` ao lado do index.html (copie `config.exemplo.json` e preencha).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
});
