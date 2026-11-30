import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Comando, Contexto, Movimento, Pessoa, Produto } from '@origem/core';
import { comandasAbertas, driverNodeSqlite, executarComando, lerComanda, migrar, repo, type LinhaEvento, type SqlDriver } from '@origem/db';
import { PAGINA_EVENTOS, restaurarMovimentos, sincronizar, type Cadastros, type Remoto } from '../src';

const AGORA = '2026-11-28T20:00:00.000Z';
const produto: Produto = {
  id: 'p1', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
};
const ana: Pessoa = { id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA };
const autor: Autor = { pessoa: ana, gerente: null, origem: 'caixa', aparelho: 'caixa-1' };

class RemotoFalso implements Remoto {
  eventos = new Map<string, LinhaEvento>();
  movimentos = new Map<string, Movimento>();
  paginasPedidas: number[] = [];
  enviadosEmLotes: number[] = [];
  falhar: Error | null = null;
  async enviarMovimentos(ms: Movimento[]) { for (const m of ms) this.movimentos.set(`${m.lojaId}:${m.id}`, m); }
  async enviarCadastros(_c: Cadastros) {}
  async buscarCadastrosDesde(cursor: string) { return { insumos: [], produtos: [], regrasLeveN: [], configsLoja: [], clientes: [], fornecedores: [], codigosInsumo: [], cursor }; }
  async buscarMovimentos(desde: string | null, pagina: number) {
    return pagina === 0 ? [...this.movimentos.values()].filter((m) => desde === null || m.criadoEm > desde) : [];
  }
  async enviarEventos(linhas: LinhaEvento[]) {
    if (this.falhar) throw this.falhar;
    this.enviadosEmLotes.push(linhas.length);
    // ignoreDuplicates: o que já existe não é regravado
    for (const l of linhas) if (!this.eventos.has(`${l.loja_id}:${l.id}`)) this.eventos.set(`${l.loja_id}:${l.id}`, l);
  }
  async baixarEventos(lojaId: string, pagina: number, tamanho: number) {
    this.paginasPedidas.push(pagina);
    return [...this.eventos.values()].filter((l) => l.loja_id === lojaId)
      .sort((a, b) => a.criado_em.localeCompare(b.criado_em) || a.seq - b.seq)
      .slice(pagina * tamanho, (pagina + 1) * tamanho);
  }
}

let db: SqlDriver;
let remoto: RemotoFalso;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${String(9999 - ++n)}` }); // ids em ordem contrária à gravação; criado_em sempre igual
const exec = (cmd: Comando) => executarComando(db, cmd, autor, ctx());
const pendentes = (d: SqlDriver = db) => d.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos WHERE sincronizado = 0')!.n;
const total = (d: SqlDriver) => d.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos')!.n;
const novoBanco = (): SqlDriver => { const d = driverNodeSqlite(':memory:'); migrar(d); return d; };

function abrirComandaComItem(comandaId: string, cartao: number): void {
  exec({ tipo: 'abrir', comandaId, mesaId: null, cartao });
  exec({
    tipo: 'lancar', comandaId, loteId: `lote-${comandaId}`,
    itens: [{ id: `item-${comandaId}`, produtoId: 'p1', quantidade: 2, escolhas: {}, observacao: '', escolhasCombo: null }],
  });
}

beforeEach(() => {
  n = 0;
  db = novoBanco();
  remoto = new RemotoFalso();
  repo.salvarProduto(db, produto);
});

describe('sincronizar: eventos', () => {
  it('envia os eventos pendentes e marca como sincronizados', async () => {
    abrirComandaComItem('c1', 1);
    const quantos = total(db);
    expect(quantos).toBeGreaterThan(0);
    expect(pendentes()).toBe(quantos);
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(remoto.eventos.size).toBe(quantos);
    expect(pendentes()).toBe(0);
    const linha = [...remoto.eventos.values()].find((l) => l.tipo === 'comanda_aberta')!;
    expect(linha).toMatchObject({ loja_id: 'L1', comanda_id: 'c1', pessoa_id: 'ana', aparelho: 'caixa-1' });
    expect(() => JSON.parse(linha.dados)).not.toThrow();
  });

  it('reenviar não duplica no remoto nem localmente', async () => {
    abrirComandaComItem('c1', 1);
    await sincronizar(db, remoto, AGORA);
    const quantos = remoto.eventos.size;
    db.run('UPDATE eventos SET sincronizado = 0');
    await sincronizar(db, remoto, AGORA);
    expect(remoto.eventos.size).toBe(quantos);
    expect(total(db)).toBe(quantos);
    expect(pendentes()).toBe(0);
  });

  it('remoto falha: nada marcado e erro preenchido; depois envia', async () => {
    abrirComandaComItem('c1', 1);
    remoto.falhar = new Error('sem rede');
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBe('sem rede');
    expect(pendentes()).toBe(total(db));
    remoto.falhar = null;
    expect((await sincronizar(db, remoto, AGORA)).erro).toBeNull();
    expect(pendentes()).toBe(0);
  });

  it('só envia os que ainda estão pendentes', async () => {
    abrirComandaComItem('c1', 1);
    await sincronizar(db, remoto, AGORA);
    const antes = total(db);
    abrirComandaComItem('c2', 2);
    const novos = total(db) - antes;
    remoto.enviadosEmLotes = [];
    await sincronizar(db, remoto, AGORA);
    expect(remoto.enviadosEmLotes).toEqual([novos]);
  });
});

describe('restaurarMovimentos: eventos', () => {
  it('reinstalação restaura os eventos e comandasAbertas volta igual, sem reenviar', async () => {
    abrirComandaComItem('c1', 1);
    abrirComandaComItem('c2', 2);
    await sincronizar(db, remoto, AGORA);
    const antes = comandasAbertas(db, 'L1');
    expect(antes.map((c) => c.id)).toEqual(['c1', 'c2']);

    const novo = novoBanco();
    const r = await restaurarMovimentos(novo, remoto, 'L1');
    expect(r.pulou).toBe(false);
    expect(total(novo)).toBe(total(db));
    expect(pendentes(novo)).toBe(0);
    expect(comandasAbertas(novo, 'L1')).toEqual(antes);

    remoto.enviadosEmLotes = [];
    await sincronizar(novo, remoto, AGORA);
    expect(remoto.enviadosEmLotes).toEqual([]);
  });

  it('empate de criado_em com ids em ordem contrária: a ordem e o estado sobrevivem à reinstalação', async () => {
    abrirComandaComItem('c1', 1);
    abrirComandaComItem('c2', 2);
    exec({ tipo: 'juntar', comandaId: 'c1', paraComandaId: 'c2', novosIds: { 'item-c1': 'item-junto' } });
    await sincronizar(db, remoto, AGORA);
    const ordem = (d: SqlDriver) => d.all<{ id: string }>('SELECT id FROM eventos ORDER BY seq').map((r) => r.id);
    const ids = ordem(db);
    expect(ids).not.toEqual([...ids].sort()); // ids não acompanham a gravação

    const novo = novoBanco();
    await restaurarMovimentos(novo, remoto, 'L1');
    expect(ordem(novo)).toEqual(ids);
    for (const c of ['c1', 'c2']) expect(lerComanda(novo, 'L1', c)).toEqual(lerComanda(db, 'L1', c));
    expect(lerComanda(novo, 'L1', 'c1')?.situacao).toBe('fechada');
    expect(lerComanda(novo, 'L1', 'c2')?.itens.map((i) => i.id)).toEqual(lerComanda(db, 'L1', 'c2')!.itens.map((i) => i.id));
    expect(comandasAbertas(novo, 'L1')).toEqual(comandasAbertas(db, 'L1'));
  });

  it('pagina os eventos e só restaura os da loja', async () => {
    for (let i = 0; i < PAGINA_EVENTOS + 3; i++) {
      const id = `e${String(i).padStart(5, '0')}`;
      remoto.eventos.set(`L1:${id}`, {
        id, seq: i + 1, loja_id: 'L1', comanda_id: null, sessao_id: 's1', tipo: 'caixa_aberto', dados: '{}', pessoa_id: 'ana',
        aparelho: 'caixa-1', criado_em: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
      });
    }
    remoto.eventos.set('L2:x', { ...remoto.eventos.get('L1:e00000')!, id: 'x', loja_id: 'L2' });
    const novo = novoBanco();
    await restaurarMovimentos(novo, remoto, 'L1');
    expect(remoto.paginasPedidas).toEqual([0, 1]);
    expect(total(novo)).toBe(PAGINA_EVENTOS + 3);
  });

  it('com movimentos locais não restaura (pulou)', async () => {
    abrirComandaComItem('c1', 1);
    await sincronizar(db, remoto, AGORA);
    const outro = novoBanco();
    repo.inserirMovimentos(outro, [{
      id: 'm1', lojaId: 'L1', insumoId: 'x', parte: 'principal', quantidade: 1, tipo: 'entrada', custoUnitarioCentavos: 1,
      custoTotalCentavos: 1, referencia: null, aparelho: 'A', criadoEm: AGORA,
    }]);
    expect(await restaurarMovimentos(outro, remoto, 'L1')).toEqual({ restaurados: 0, pulou: true });
    expect(total(outro)).toBe(0);
    expect(remoto.paginasPedidas).toEqual([]);
  });

  it('com eventos locais (sem nenhum movimento) não restaura: nunca mistura com um banco em uso', async () => {
    remoto.movimentos.set('L1:r1', {
      id: 'r1', lojaId: 'L1', insumoId: 'x', parte: 'principal', quantidade: 1, tipo: 'entrada', custoUnitarioCentavos: 1,
      custoTotalCentavos: 1, referencia: null, aparelho: 'A', criadoEm: AGORA,
    });
    abrirComandaComItem('c1', 1); // o produto não tem ficha: só eventos, nenhum movimento
    expect(repo.temMovimentos(db)).toBe(false);
    expect(repo.bancoVazio(db)).toBe(false);
    const eventosAntes = total(db);
    expect(await restaurarMovimentos(db, remoto, 'L1')).toEqual({ restaurados: 0, pulou: true });
    expect(total(db)).toBe(eventosAntes);
    expect(repo.temMovimentos(db)).toBe(false);
  });

  it('banco marcado como restaurado não restaura de novo, mesmo sem nada gravado', async () => {
    const novo = novoBanco();
    expect(repo.bancoVazio(novo)).toBe(true);
    await restaurarMovimentos(novo, remoto, 'L1'); // nuvem vazia: marca
    expect(repo.bancoVazio(novo)).toBe(false);
    expect(await restaurarMovimentos(novo, remoto, 'L1')).toEqual({ restaurados: 0, pulou: true });
  });

  it('gravar evento ou movimento local marca o banco como em uso', () => {
    const a = novoBanco();
    repo.salvarProduto(a, produto);
    executarComando(a, { tipo: 'abrir', comandaId: 'c9', mesaId: null, cartao: 9 }, autor, ctx());
    expect(a.get<{ valor: string }>('SELECT valor FROM sync_estado WHERE chave = ?', ['restaurado'])?.valor).toBe('sim');
    const b = novoBanco();
    repo.inserirMovimentos(b, [{
      id: 'm1', lojaId: 'L1', insumoId: 'x', parte: 'principal', quantidade: 1, tipo: 'entrada', custoUnitarioCentavos: 1,
      custoTotalCentavos: 1, referencia: null, aparelho: 'A', criadoEm: AGORA,
    }]);
    expect(b.get<{ valor: string }>('SELECT valor FROM sync_estado WHERE chave = ?', ['restaurado'])?.valor).toBe('sim');
  });

  it('falha ao baixar eventos não grava nada', async () => {
    abrirComandaComItem('c1', 1);
    await sincronizar(db, remoto, AGORA);
    remoto.baixarEventos = () => Promise.reject(new Error('caiu'));
    const novo = novoBanco();
    await expect(restaurarMovimentos(novo, remoto, 'L1')).rejects.toThrow('caiu');
    expect(total(novo)).toBe(0);
    expect(novo.get('SELECT 1 FROM sync_estado WHERE chave = ?', ['restaurado'])).toBeUndefined();
  });
});
