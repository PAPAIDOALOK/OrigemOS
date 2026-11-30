import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Insumo, Movimento } from '@origem/core';
import { driverNodeSqlite, migrar, repo, salvarPessoa, type SqlDriver } from '@origem/db';
import type { Remoto } from '@origem/sync';
import { criarApi } from '../src/main/api';
import { iniciarSync, type Sincronizador } from '../src/main/sync';
import { MSG_RESTAURANDO } from '../src/shared/api';

const cred = { url: 'https://x.supabase.co', chave: 'k', email: 'e@x', senha: 's' };
const cerveja: Insumo = {
  id: 'cerveja', lojaId: 'origem', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-03-01T00:00:00.000Z',
};
const entradaRemota: Movimento = {
  id: 'r1', lojaId: 'origem', insumoId: 'cerveja', parte: 'principal', quantidade: 24, tipo: 'entrada',
  custoUnitarioCentavos: 250, custoTotalCentavos: 6000, referencia: null, aparelho: 'antigo', criadoEm: '2026-03-01T10:00:00.000Z',
};

function remotoFalso(): Remoto & { enviados: Movimento[] } {
  const enviados: Movimento[] = [];
  return {
    enviados,
    async enviarMovimentos(ms) { enviados.push(...ms); },
    async enviarCadastros() {},
    async buscarCadastrosDesde(cursor) { return { insumos: [cerveja], produtos: [], regrasLeveN: [], configsLoja: [], clientes: [], fornecedores: [], codigosInsumo: [], cursor }; },
    async buscarMovimentos(_desde, pagina) { return pagina === 0 ? [entradaRemota] : []; },
    async enviarEventos() {},
    async baixarEventos() { return []; },
  };
}

let db: SqlDriver;
let sync: Sincronizador | null = null;
beforeEach(() => { db = driverNodeSqlite(':memory:'); migrar(db); });
afterEach(() => { sync?.parar(); sync = null; });

describe('iniciarSync: restauração na reinstalação', () => {
  it('banco vazio: bloqueia registros até puxar cadastros e movimentos da nuvem, que não voltam a subir', async () => {
    const remoto = remotoFalso();
    let liberar: () => void = () => undefined;
    const rede = new Promise<void>((r) => { liberar = r; }); // a nuvem só responde quando o teste mandar
    sync = iniciarSync(db, cred, { conectar: async () => { await rede; return remoto; }, intervaloMs: 1e9 });
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'novo' }, sync.estado);
    expect(sync.estado().restaurando).toBe(true);
    expect((await api.estadoSync()).restaurando).toBe(true);
    await expect(api.registrarEntrada({ insumoId: 'cerveja', embalagem: null, quantidade: 1, custoTotalCentavos: 100 }))
      .rejects.toThrow(MSG_RESTAURANDO);
    await expect(api.registrarPerda({ insumoId: 'cerveja', parte: 'principal', quantidade: 1, motivo: 'x' })).rejects.toThrow(MSG_RESTAURANDO);
    await expect(api.registrarContagem([])).rejects.toThrow(MSG_RESTAURANDO);
    await expect(api.registrarVenda({ id: 'v', produtoId: 'p', quantidade: 1, escolhas: {} })).rejects.toThrow(MSG_RESTAURANDO);

    liberar();
    await sync.primeira;
    expect(sync.estado()).toMatchObject({ restaurando: false, erro: null });
    expect(repo.listarInsumos(db, 'origem')).toEqual([cerveja]);
    expect((await api.saldos())[0]).toMatchObject({ insumoId: 'cerveja', principal: 24 });
    expect(remoto.enviados).toEqual([]); // o restaurado já está na nuvem
    await api.registrarEntrada({ insumoId: 'cerveja', embalagem: null, quantidade: 1, custoTotalCentavos: 100 });
    expect((await api.saldos())[0]?.principal).toBe(25);
  });

  it('sem rede: continua restaurando (registros bloqueados) e mostra o erro', async () => {
    sync = iniciarSync(db, cred, { conectar: async () => { throw new Error('sem rede'); }, intervaloMs: 1e9 });
    await sync.primeira;
    expect(sync.estado()).toMatchObject({ ativo: true, restaurando: true, erro: 'sem rede' });
  });

  it('banco só com eventos (cardápio sem ficha) e sem rede: não restaura e aceita comandos', async () => {
    const api0 = criarApi(db, { lojaId: 'origem', aparelho: 'pc' });
    salvarPessoa(db, { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-03-01T00:00:00.000Z' }, '1234');
    await api0.entrarOperador('1234');
    await api0.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 });
    expect(repo.temMovimentos(db)).toBe(false);

    // reinício: sync configurado, nuvem fora do ar
    sync = iniciarSync(db, cred, { conectar: async () => { throw new Error('sem rede'); }, intervaloMs: 1e9 });
    expect(sync.estado().restaurando).toBe(false);
    await sync.primeira;
    expect(sync.estado()).toMatchObject({ restaurando: false, erro: 'sem rede' });
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'pc' }, sync.estado);
    await api.entrarOperador('1234');
    await api.executarComando({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 7 });
    await api.executarComandoCaixa({ tipo: 'sangria', valorCentavos: 100, motivo: 'banco' }, 'sg1');
    expect((await api.comandasAbertas()).map((c) => c.id)).toEqual(['c1']);
  });

  it('banco com movimentos não restaura; sem credenciais nada muda', async () => {
    repo.inserirMovimentos(db, [{ ...entradaRemota, id: 'local' }]);
    const remoto = remotoFalso();
    let pediu = false;
    remoto.buscarMovimentos = async () => { pediu = true; return []; };
    sync = iniciarSync(db, cred, { conectar: async () => remoto, intervaloMs: 1e9 });
    expect(sync.estado().restaurando).toBe(false);
    await sync.primeira;
    expect(pediu).toBe(false);

    const vazio = driverNodeSqlite(':memory:');
    migrar(vazio);
    expect(iniciarSync(vazio, null).estado()).toEqual({ ativo: false, ultimo: null, erro: null, restaurando: false });
  });
});
