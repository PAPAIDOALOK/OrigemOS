import { defineConfig } from 'vitest/config';

// A suíte inteira roda em paralelo (um worker por arquivo): sob essa carga, telas e PINs (scrypt) passam dos
// 5 s e 1 s padrão. Os tempos maiores só valem quando algo demora; teste que passa não fica mais lento.
export default defineConfig({
  test: {
    name: 'caixa',
    testTimeout: 20_000,
    setupFiles: ['./test/tempos.ts'],
  },
});
