// pnpm central:funcoes
// Copia a lógica pura da licença do core para as Edge Functions da central (Deno não enxerga o monorepo). A cópia é
// byte a byte: um teste em supabase/central/test confere que as duas não se afastaram.
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = new URL('../../', import.meta.url);

/** Os arquivos copiados (origem no core → destino em `_shared`). */
export const COPIAS: readonly { de: string; para: string }[] = [
  { de: 'packages/core/src/licenca/licenca.ts', para: 'supabase/central/functions/_shared/licenca.ts' },
];

export function copiarFuncoes(): void {
  for (const { de, para } of COPIAS) copyFileSync(fileURLToPath(new URL(de, raiz)), fileURLToPath(new URL(para, raiz)));
}

// só copia quando é rodado direto (e não quando importado)
if (process.argv[1] && /copiar-funcoes\.[cm]?[jt]s$/.test(process.argv[1])) {
  copiarFuncoes();
  for (const { de, para } of COPIAS) console.log(`${de} → ${para}`);
}
