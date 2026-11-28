import { cpSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

/**
 * O servidor da loja serve `out/garcom` (pastaGarcom = out/main/../garcom), em dev e no app empacotado.
 * A cada build do main copia `apps/garcom/dist`; sem build do garçom, a pasta some e o servidor mostra a página provisória.
 */
function copiarGarcom() {
  return {
    name: 'copiar-garcom',
    closeBundle() {
      const de = resolve(__dirname, '../garcom/dist');
      const para = resolve(__dirname, 'out/garcom');
      rmSync(para, { recursive: true, force: true });
      if (existsSync(resolve(de, 'index.html'))) cpSync(de, para, { recursive: true });
    },
  };
}

export default defineConfig({
  main: {
    // pacotes do workspace são TypeScript puro: entram no bundle em vez de ficarem como require
    plugins: [externalizeDepsPlugin({ exclude: ['@origem/core', '@origem/db', '@origem/impressao', '@origem/sync'] }), copiarGarcom()],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    // preload em sandbox precisa ser CommonJS
    build: { rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } } },
  },
  renderer: {
    resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
    plugins: [react()],
  },
});
