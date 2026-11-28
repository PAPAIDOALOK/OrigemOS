import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    // pacotes do workspace são TypeScript puro: entram no bundle em vez de ficarem como require
    plugins: [externalizeDepsPlugin({ exclude: ['@origem/core', '@origem/db', '@origem/impressao', '@origem/sync'] })],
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
