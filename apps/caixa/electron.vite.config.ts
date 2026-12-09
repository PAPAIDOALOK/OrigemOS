import { cpSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

/**
 * O servidor da loja serve `out/garcom` (pastaGarcom = out/main/../garcom) , `out/painel` (em /painel/) e `out/cardapio` (em /cardapio/), em dev e no
 * app empacotado. A cada build do main copia `apps/garcom/dist`, `apps/painel/dist` e `apps/cardapio/dist`; sem o build, a pasta some e o
 * servidor mostra a página provisória.
 */
function copiarApps() {
  return {
    name: 'copiar-apps',
    closeBundle() {
      for (const app of ['garcom', 'painel', 'cardapio']) {
        const de = resolve(__dirname, `../${app}/dist`);
        const para = resolve(__dirname, `out/${app}`);
        rmSync(para, { recursive: true, force: true });
        if (existsSync(resolve(de, 'index.html'))) cpSync(de, para, { recursive: true });
      }
    },
  };
}

export default defineConfig({
  main: {
    // pacotes do workspace são TypeScript puro: entram no bundle em vez de ficarem como require
    plugins: [externalizeDepsPlugin({ exclude: ['@origem/core', '@origem/db', '@origem/impressao', '@origem/sync'] }), copiarApps()],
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
