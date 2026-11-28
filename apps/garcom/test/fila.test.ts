import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Comando } from '@origem/core';
import { ErroHttp, MSG_SEM_CONEXAO } from '../src/cliente';
import { criarFila, type Fila } from '../src/fila';

/** Storage em memória: o mesmo objeto passado a dois `criarFila` simula recarregar a página. */
function memoria(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const abrir: Comando = { tipo: 'abrir', comandaId: 'c1', mesaId: 'm4', cartao: null };
const lancar: Comando = {
  tipo: 'lancar', comandaId: 'c1', loteId: 'l1',
  itens: [{ id: 'i1', produtoId: 'lata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }],
};

const filas: Fila[] = [];
const nova = (...a: Parameters<typeof criarFila>): Fila => {
  const f = criarFila(...a);
  filas.push(f);
  return f;
};
afterEach(() => {
  for (const f of filas.splice(0)) f.parar();
  vi.useRealTimers();
});

describe('fila de comandos do celular', () => {
  it('rede cai no 1º envio: fica sem conexão e guarda; recarregou e a rede voltou: envia uma vez', async () => {
    const storage = memoria();
    const caiu = vi.fn((_c: Comando, _id: string) => Promise.reject(new ErroHttp(0, MSG_SEM_CONEXAO)));
    const f1 = nova(caiu, storage);
    f1.adicionar(abrir);
    await f1.tentarAgora();
    expect(caiu).toHaveBeenCalledTimes(1);
    expect(f1.estado()).toBe('sem_conexao');
    expect(f1.pendentes()).toEqual([abrir]);
    f1.parar();

    const voltou = vi.fn((_c: Comando, _id: string) => Promise.resolve());
    const f2 = nova(voltou, storage);
    expect(f2.pendentes()).toEqual([abrir]);
    await Promise.all([f2.tentarAgora(), f2.tentarAgora()]);
    await f2.tentarAgora();
    expect(voltou).toHaveBeenCalledTimes(1);
    expect(voltou.mock.calls[0]![0]).toEqual(abrir);
    // o mesmo comandoId da primeira tentativa: reenviar não duplica no caixa
    expect(voltou.mock.calls[0]![1]).toEqual(expect.any(String));
    expect(voltou.mock.calls[0]![1]).toBe(caiu.mock.calls[0]![1]);
    expect(f2.pendentes()).toEqual([]);
    expect(f2.estado()).toBe('ok');
    expect(nova(voltou, storage).pendentes()).toEqual([]);
  });

  it('422 sai da fila e devolve a mensagem; o próximo segue', async () => {
    const enviar = vi.fn((c: Comando) => (c.tipo === 'abrir'
      ? Promise.reject(new ErroHttp(422, 'Mesa já tem comanda aberta'))
      : Promise.resolve()));
    const f = nova(enviar, memoria());
    const recusas: [Comando, string, Comando[]][] = [];
    f.aoRecusar((c, m, junto) => recusas.push([c, m, junto]));
    const outra: Comando = { ...lancar, comandaId: 'c2', loteId: 'l2' };
    f.adicionar(abrir);
    f.adicionar(outra);
    await f.tentarAgora();
    expect(recusas).toEqual([[abrir, 'Mesa já tem comanda aberta', []]]);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(f.pendentes()).toEqual([]);
    expect(f.estado()).toBe('ok');
  });

  it('mantém na ordem e não pula: falhou o primeiro, o segundo espera', async () => {
    const enviar = vi.fn(() => Promise.reject(new ErroHttp(503, 'Restaurando dados da nuvem…')));
    const f = nova(enviar, memoria());
    f.adicionar(abrir);
    f.adicionar(lancar);
    await f.tentarAgora();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(f.pendentes()).toEqual([abrir, lancar]);
    expect(f.estado()).toBe('sem_conexao');
  });

  it('401 (sessão expirou) mantém o comando e nunca conta para descartar', async () => {
    let erro = new ErroHttp(500, 'Erro no servidor da loja');
    const f = nova(() => Promise.reject(erro), memoria());
    f.adicionar(abrir);
    for (let i = 0; i < 3; i++) await f.tentarAgora();
    expect(f.falha()).toMatchObject({ seguidas: 3 });
    erro = new ErroHttp(401, 'Entre com seu PIN');
    for (let i = 0; i < 8; i++) await f.tentarAgora();
    expect(f.pendentes()).toEqual([abrir]);
    expect(f.falha()).toMatchObject({ rede: false, sessao: true, seguidas: 0 });
    erro = new ErroHttp(500, 'Erro no servidor da loja');
    await f.tentarAgora();
    expect(f.falha()).toMatchObject({ sessao: false, seguidas: 1 });
    f.esquecerFalha();
    expect(f.falha()).toBeNull();
    expect(f.estado()).toBe('enviando');
  });

  it('reenvia a cada 2 s até dar certo', async () => {
    vi.useFakeTimers();
    let falhas = 2;
    const enviar = vi.fn(() => (falhas-- > 0 ? Promise.reject(new ErroHttp(0, MSG_SEM_CONEXAO)) : Promise.resolve()));
    const f = nova(enviar, memoria());
    const avisos = vi.fn();
    f.assinar(avisos);
    f.adicionar(abrir);
    await vi.advanceTimersByTimeAsync(0);
    expect(enviar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(enviar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enviar).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(enviar).toHaveBeenCalledTimes(3);
    expect(f.pendentes()).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(enviar).toHaveBeenCalledTimes(3);
    expect(avisos).toHaveBeenCalled();
  });

  it('abrir recusado leva junto os comandos da mesma comanda, numa recusa só', async () => {
    const enviar = vi.fn((c: Comando) => (c.tipo === 'abrir' ? Promise.reject(new ErroHttp(422, 'Mesa 4 já tem comanda aberta')) : Promise.resolve()));
    const f = nova(enviar, memoria());
    const recusas: [Comando, string, Comando[]][] = [];
    f.aoRecusar((c, m, junto) => recusas.push([c, m, junto]));
    const troca: Comando = { tipo: 'trocar_mesa', comandaId: 'c1', mesaId: 'm5' };
    const outra: Comando = { ...lancar, comandaId: 'c2', loteId: 'l2' };
    f.adicionar(abrir);
    f.adicionar(lancar);
    f.adicionar(outra);
    f.adicionar(troca);
    await f.tentarAgora();
    expect(recusas).toEqual([[abrir, 'Mesa 4 já tem comanda aberta', [lancar, troca]]]);
    expect(enviar.mock.calls.map((c) => c[0])).toEqual([abrir, outra]);
    expect(f.pendentes()).toEqual([]);
  });

  it('sem rede: a falha é de rede; o caixa respondeu erro: guarda a mensagem e conta as vezes seguidas', async () => {
    let erro = new ErroHttp(0, MSG_SEM_CONEXAO);
    const f = nova(() => Promise.reject(erro), memoria());
    f.adicionar(abrir);
    await f.tentarAgora();
    expect(f.falha()).toMatchObject({ rede: true, mensagem: MSG_SEM_CONEXAO });
    erro = new ErroHttp(500, 'Erro no servidor da loja');
    for (let i = 0; i < 4; i++) await f.tentarAgora();
    expect(f.falha()).toMatchObject({ rede: false, mensagem: 'Erro no servidor da loja', seguidas: 4 });
    erro = new ErroHttp(403, 'Aparelho não cadastrado: peça acesso de novo');
    await f.tentarAgora();
    expect(f.falha()).toMatchObject({ rede: false, mensagem: 'Aparelho não cadastrado: peça acesso de novo', seguidas: 5 });
    erro = new ErroHttp(0, MSG_SEM_CONEXAO);
    await f.tentarAgora();
    expect(f.falha()).toMatchObject({ rede: true, seguidas: 0 });
  });

  it('descartar tira só aquele comando e a fila segue', async () => {
    const enviar = vi.fn((c: Comando) => (c.tipo === 'abrir' ? Promise.reject(new ErroHttp(503, 'Restaurando dados da nuvem…')) : Promise.resolve()));
    const f = nova(enviar, memoria());
    const outra: Comando = { ...lancar, comandaId: 'c2', loteId: 'l2' };
    f.adicionar(abrir);
    f.adicionar(outra);
    await f.tentarAgora();
    const { comandoId } = f.falha()!;
    f.descartar(comandoId);
    await f.tentarAgora();
    expect(f.pendentes()).toEqual([]);
    expect(enviar.mock.calls.map((c) => c[0])).toEqual([abrir, outra]);
    expect(f.falha()).toBeNull();
  });
});
