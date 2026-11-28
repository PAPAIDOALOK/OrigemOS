// Fila de comandos do celular: guarda no Storage e reenvia a cada 2 s, em ordem, até o caixa aceitar.
// Cada comando ganha um comandoId na entrada: reenviar (ou recarregar a página) não duplica no caixa.
import type { Comando } from '@origem/core';
import { ErroHttp } from './cliente';

const CHAVE = 'origem.fila';
export const INTERVALO_FILA_MS = 2000;

export type EstadoFila = 'ok' | 'enviando' | 'sem_conexao';

export interface Fila {
  adicionar(cmd: Comando): void;
  pendentes(): Comando[];
  estado(): EstadoFila;
  /** chamado a cada mudança (entrou, saiu, mudou o estado) */
  assinar(fn: () => void): () => void;
  /** o caixa recusou (regra de negócio, comanda inexistente): o comando saiu da fila */
  aoRecusar(fn: (cmd: Comando, mensagem: string) => void): () => void;
  /** tenta enviar já (ex.: depois de entrar com o PIN); devolve quando a rodada acaba */
  tentarAgora(): Promise<void>;
  parar(): void;
}

interface Pendente { comandoId: string; comando: Comando }

/**
 * Recusa definitiva: o caixa respondeu e o comando nunca vai passar (422 regra, 400/413 formato, 404 comanda).
 * Fica na fila: sem rede, 401 (sessão expirou: entra de novo e segue), 403 (aparelho), 429, 503 (restaurando) e 5xx.
 */
const recusado = (e: unknown): e is ErroHttp => e instanceof ErroHttp && [400, 404, 409, 413, 422].includes(e.status);

export function criarFila(
  enviar: (cmd: Comando, comandoId: string) => Promise<void>, armazenamento: Storage, intervaloMs = INTERVALO_FILA_MS,
): Fila {
  const ouvintes = new Set<() => void>();
  const recusas = new Set<(cmd: Comando, mensagem: string) => void>();
  let falhou = false;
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
          falhou = true;
          avisar();
          return;
        }
        tirar(primeiro.comandoId);
        for (const fn of recusas) fn(primeiro.comando, e.message);
        continue;
      }
      tirar(primeiro.comandoId);
    }
    falhou = false;
    avisar();
  }

  function tirar(comandoId: string): void {
    gravar(ler().filter((p) => p.comandoId !== comandoId));
    falhou = false;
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
      return falhou ? 'sem_conexao' : 'enviando';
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
