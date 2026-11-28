// Fila de comandos do celular: guarda no Storage e reenvia a cada 2 s, em ordem, até o caixa aceitar.
// Cada comando ganha um comandoId na entrada: reenviar (ou recarregar a página) não duplica no caixa.
import type { Comando } from '@origem/core';
import { ErroHttp } from './cliente';

const CHAVE = 'origem.fila';
export const INTERVALO_FILA_MS = 2000;

export type EstadoFila = 'ok' | 'enviando' | 'sem_conexao';

/**
 * Última falha do primeiro da fila. `rede`: o caixa nem respondeu. `sessao`: 401, falta entrar com o PIN (espera, nunca
 * conta para descartar). Senão é a resposta de erro do caixa (5xx, 403, 429, 503…) e `seguidas` conta quantas vezes seguidas.
 */
export interface FalhaFila { comandoId: string; mensagem: string; rede: boolean; sessao: boolean; seguidas: number }
/** Depois de tantas respostas de erro seguidas do caixa para o mesmo comando, o app oferece descartá-lo. */
export const FALHAS_PARA_DESCARTAR = 5;

export interface Fila {
  adicionar(cmd: Comando): void;
  pendentes(): Comando[];
  estado(): EstadoFila;
  falha(): FalhaFila | null;
  /** começa a contar do zero (ex.: o garçom acabou de entrar com o PIN) */
  esquecerFalha(): void;
  /** tira só este comando da fila (o garçom confirmou que desiste dele) */
  descartar(comandoId: string): void;
  /** chamado a cada mudança (entrou, saiu, mudou o estado) */
  assinar(fn: () => void): () => void;
  /**
   * O caixa recusou (regra de negócio, comanda inexistente): o comando saiu da fila. Se era um `abrir`, os comandos
   * da mesma comanda que esperavam saem junto (`junto`), num aviso só.
   */
  aoRecusar(fn: (cmd: Comando, mensagem: string, junto: Comando[]) => void): () => void;
  /** tenta enviar já (ex.: depois de entrar com o PIN); devolve quando a rodada acaba */
  tentarAgora(): Promise<void>;
  parar(): void;
}

interface Pendente { comandoId: string; comando: Comando }

/**
 * Recusa definitiva: o caixa respondeu e o comando nunca vai passar (422 regra, 400/413 formato, 404 comanda).
 * Fica na fila: sem rede, 401 (sessão expirou: entra de novo e segue), 403 (aparelho), 429, 503 (restaurando) e 5xx.
 */
const recusado = (e: unknown): e is ErroHttp => e instanceof ErroHttp && [400, 404, 413, 422].includes(e.status);

export function criarFila(
  enviar: (cmd: Comando, comandoId: string) => Promise<void>, armazenamento: Storage, intervaloMs = INTERVALO_FILA_MS,
): Fila {
  const ouvintes = new Set<() => void>();
  const recusas = new Set<(cmd: Comando, mensagem: string, junto: Comando[]) => void>();
  let falha: FalhaFila | null = null;
  let rodada: Promise<void> | null = null;
  let parado = false;

  function ler(): Pendente[] {
    try {
      const l = JSON.parse(armazenamento.getItem(CHAVE) ?? '[]') as unknown;
      return Array.isArray(l) ? (l as Pendente[]) : [];
    } catch {
      return [];
    }
  }
  function gravar(l: Pendente[]): void {
    if (l.length === 0) armazenamento.removeItem(CHAVE);
    else armazenamento.setItem(CHAVE, JSON.stringify(l));
  }
  const avisar = () => { for (const fn of ouvintes) fn(); };

  async function processar(): Promise<void> {
    while (!parado) {
      const primeiro = ler()[0];
      if (!primeiro) break;
      try {
        await enviar(primeiro.comando, primeiro.comandoId);
      } catch (e) {
        if (!recusado(e)) {
          const rede = !(e instanceof ErroHttp) || e.status === 0;
          const sessao = !rede && e.status === 401;
          const antes = falha !== null && falha.comandoId === primeiro.comandoId ? falha.seguidas : 0;
          falha = {
            comandoId: primeiro.comandoId, rede, sessao, mensagem: e instanceof Error ? e.message : String(e),
            seguidas: rede || sessao ? 0 : antes + 1,
          };
          avisar();
          return;
        }
        const { comando } = primeiro;
        const sai = (p: Pendente) => p.comandoId === primeiro.comandoId || (comando.tipo === 'abrir' && p.comando.comandaId === comando.comandaId);
        const antes = ler();
        gravar(antes.filter((p) => !sai(p)));
        falha = null;
        avisar();
        const junto = antes.filter((p) => sai(p) && p.comandoId !== primeiro.comandoId).map((p) => p.comando);
        for (const fn of recusas) fn(comando, e.message, junto);
        continue;
      }
      tirar(primeiro.comandoId);
    }
    falha = null;
    avisar();
  }

  function tirar(comandoId: string): void {
    gravar(ler().filter((p) => p.comandoId !== comandoId));
    if (falha?.comandoId === comandoId) falha = null;
    avisar();
  }

  function tentarAgora(): Promise<void> {
    if (parado) return Promise.resolve();
    rodada ??= processar().finally(() => { rodada = null; });
    return rodada;
  }

  const timer = setInterval(() => {
    if (ler().length > 0) void tentarAgora();
  }, intervaloMs);

  return {
    adicionar(cmd) {
      gravar([...ler(), { comandoId: crypto.randomUUID(), comando: cmd }]);
      avisar();
      void tentarAgora();
    },
    pendentes: () => ler().map((p) => p.comando),
    estado() {
      if (ler().length === 0) return 'ok';
      return falha ? 'sem_conexao' : 'enviando';
    },
    falha: () => (ler().length === 0 ? null : falha),
    esquecerFalha() {
      falha = null;
      avisar();
    },
    descartar(comandoId) {
      tirar(comandoId);
      void tentarAgora();
    },
    assinar(fn) {
      ouvintes.add(fn);
      return () => void ouvintes.delete(fn);
    },
    aoRecusar(fn) {
      recusas.add(fn);
      return () => void recusas.delete(fn);
    },
    tentarAgora,
    parar() {
      parado = true;
      clearInterval(timer);
    },
  };
}
