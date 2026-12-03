import { useSyncExternalStore } from 'react';

/** O leitor Kanban fica ativo por computador: guardado no próprio aparelho, não na loja. */
export const CHAVE_LEITOR = 'origem.leitorKanban';
/** Teclas do leitor chegam com menos que isto entre uma e outra; mais devagar é gente digitando. */
export const INTERVALO_LEITURA_MS = 50;
/** O número do pedido no papel tem 6 dígitos; menos de 4 não é leitura. */
export const MIN_DIGITOS_LEITURA = 4;
/** Disparado na janela depois de cada leitura que avançou um pedido (o quadro aberto lê de novo). */
export const EVENTO_PEDIDO_LIDO = 'origem:pedido-lido';

/** `ativo`: ligado neste computador. `escutando`: ativo e sem pausa (qualquer ação manual pausa). */
export interface EstadoLeitor { ativo: boolean; escutando: boolean }

const lerGuardado = (): boolean => { try { return localStorage.getItem(CHAVE_LEITOR) === 'ativo'; } catch { return false; } };

let estado: EstadoLeitor = { ativo: lerGuardado(), escutando: lerGuardado() };
const ouvintes = new Set<() => void>();
function mudar(novo: EstadoLeitor) {
  if (novo.ativo === estado.ativo && novo.escutando === estado.escutando) return;
  estado = novo;
  for (const o of ouvintes) o();
}

export function ativarLeitor(): void {
  try { localStorage.setItem(CHAVE_LEITOR, 'ativo'); } catch { /* sem Storage: vale até fechar */ }
  mudar({ ativo: true, escutando: true });
}
export function desativarLeitor(): void {
  try { localStorage.removeItem(CHAVE_LEITOR); } catch { /* sem Storage */ }
  mudar({ ativo: false, escutando: false });
}
export function pausarLeitor(): void { if (estado.ativo) mudar({ ativo: true, escutando: false }); }
export function reativarLeitor(): void { if (estado.ativo) mudar({ ativo: true, escutando: true }); }
/** Lê de novo o que está guardado neste computador (ao abrir, ativo já começa escutando). */
export function relerLeitor(): void { const a = lerGuardado(); mudar({ ativo: a, escutando: a }); }

export function useEstadoLeitor(): EstadoLeitor {
  return useSyncExternalStore((o) => { ouvintes.add(o); return () => { ouvintes.delete(o); }; }, () => estado);
}
