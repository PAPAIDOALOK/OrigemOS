import { cpSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

/**
 * O servidor da loja serve `out/garcom` (pastaGarcom = out/main/../garcom) , `out/painel` (em /painel/) e `out/cardapio` (em /cardapio/), em dev e no
 * app empacotado. A cada build do main copia `apps/garcom/dist`, `apps/painel/dist` e `apps/cardapio/dist`; sem o build, a pasta some e o
 * servidor mostra a página provisória. Copia também o site da loja online (`apps/cardapio/dist-online`) para `out/cardapio-online`, que o
 * "Preparar o site" leva para a pasta do dono.
 */
function copiarApps() {
  return {
    name: 'copiar-apps',
    closeBundle() {
      const apps = [['garcom/dist', 'garcom'], ['painel/dist', 'painel'], ['cardapio/dist', 'cardapio'], ['cardapio/dist-online', 'cardapio-online']];
      for (const [origem, destino] of apps) {
        const de = resolve(__dirname, `../${origem}`);
        const para = resolve(__dirname, `out/${destino}`);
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
