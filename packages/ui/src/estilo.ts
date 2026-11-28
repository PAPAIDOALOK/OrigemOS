import type { Produto } from '@origem/core';

/** alvo de toque mínimo de 44 px: estes componentes rodam também no celular */
export const BOTAO = { minHeight: 44 } as const;
/** rótulo de opção (radio/checkbox): precisa ser flex para o minHeight valer */
export const OPCAO = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 } as const;

/** nomes das opções escolhidas, na ordem dos grupos da ficha; ex.: "Vodka, Red Bull" */
export function textoEscolhas(p: Produto, escolhas: Record<string, string[]>): string {
  const nomes: string[] = [];
  for (const g of p.ficha.grupos) {
    for (const oId of escolhas[g.id] ?? []) nomes.push(g.opcoes.find((o) => o.id === oId)?.nome ?? oId);
  }
  return nomes.join(', ');
}
