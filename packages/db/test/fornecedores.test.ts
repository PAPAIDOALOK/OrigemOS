import { beforeEach, describe, expect, it } from 'vitest';
import type { Evento, Fornecedor } from '@origem/core';
import {
  acharCodigo, arquivarFornecedor, buscarFornecedorPorId, codigoAtualizadoEm, codigosAlteradosDesde, driverNodeSqlite,
  eventosCompras, fornecedorAtualizadoEm, fornecedorPorCnpj, fornecedoresAlteradosDesde, gravarEventos, listarFornecedores,
  marcarCodigosSincronizados, marcarFornecedoresSincronizados, migrar, reativarFornecedor, receberCodigo, receberFornecedor,
  salvarCodigo, salvarFornecedor, type CodigoInsumo, type SqlDriver,
} from '../src';

const AGORA = '2026-11-30T12:00:00Z';
const fornecedor = (over: Partial<Fornecedor> = {}): Fornecedor => ({
  id: 'f1', lojaId: 'L1', nome: 'Distribuidora Boa', cnpj: '11.222.333/0001-81', telefone: '(11) 3333-4444', celular: '',
  email: null, endereco: null, observacoes: '', arquivado: false, atualizadoEm: AGORA, ...over,
});
const codigo = (over: Partial<CodigoInsumo> = {}): CodigoInsumo => ({
  id: 'c1', lojaId: 'L1', tipo: 'ean', codigo: '7891234567895', insumoId: 'cerveja', embalagem: 'cx12', atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
});

/** Compra a prazo de 1 parcela (padrão R$ 1.320,00) do fornecedor. */
function compraAPrazo(compraId: string, fornecedorId: string | null, valorCentavos = 132000): void {
  gravarEventos(db, [{
    id: `ev-${compraId}`, lojaId: 'L1', comandaId: null, sessaoId: null, pessoaId: 'ana', aparelho: 'cel-1', criadoEm: AGORA,
    tipo: 'compra_lancada', compraId, fornecedorId, numeroPedido: null, nota: null, dataEntrada: '2026-11-30', itens: [],
    totalCentavos: valorCentavos, parcelas: [{ numero: 1, vencimento: '2026-12-15', valorCentavos }],
  } as unknown as Evento]);
}

describe('fornecedores', () => {
  it('grava CNPJ só com dígitos, telefone normalizado e referência vazia', () => {
    salvarFornecedor(db, fornecedor({
      telefone: '+55 (11) 3333-4444',
      endereco: { cep: '01001000', rua: 'Rua A', numero: '1', complemento: '', bairro: 'Centro', cidade: 'SP', uf: 'SP', referencia: 'perto' },
    }));
    const f = buscarFornecedorPorId(db, 'L1', 'f1')!;
    expect(f.cnpj).toBe('11222333000181');
    expect(f.telefone).toBe('1133334444');
    expect(f.endereco?.referencia).toBe('');
    salvarFornecedor(db, fornecedor({ id: 'f2', nome: 'Sem CNPJ', cnpj: '' }));
    expect(buscarFornecedorPorId(db, 'L1', 'f2')!.cnpj).toBeNull();
  });

  it('CNPJ repetido (com ou sem pontuação) é recusado com o nome do outro; arquivado libera', () => {
    salvarFornecedor(db, fornecedor());
    expect(() => salvarFornecedor(db, fornecedor({ id: 'f2', nome: 'Outra', cnpj: '11222333000181' })))
      .toThrow('Já existe um fornecedor com esse CNPJ: Distribuidora Boa');
    arquivarFornecedor(db, 'L1', 'f1', AGORA);
    salvarFornecedor(db, fornecedor({ id: 'f2', nome: 'Outra', cnpj: '11222333000181' }));
    expect(fornecedorPorCnpj(db, 'L1', '11.222.333/0001-81')?.id).toBe('f2');
    expect(() => reativarFornecedor(db, 'L1', 'f1', AGORA)).toThrow('Já existe um fornecedor com esse CNPJ: Outra');
  });

  it('fornecedorPorCnpj acha arquivado quando não há ativo', () => {
    salvarFornecedor(db, fornecedor());
    arquivarFornecedor(db, 'L1', 'f1', AGORA);
    expect(fornecedorPorCnpj(db, 'L1', '11222333000181')?.arquivado).toBe(true);
    expect(fornecedorPorCnpj(db, 'L2', '11222333000181')).toBeUndefined();
  });

  it('salvar mantém o arquivado gravado e valida', () => {
    salvarFornecedor(db, fornecedor({ arquivado: true }));
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.arquivado).toBe(false);
    arquivarFornecedor(db, 'L1', 'f1', AGORA);
    salvarFornecedor(db, fornecedor({ nome: 'Novo nome' }));
    expect(buscarFornecedorPorId(db, 'L1', 'f1')).toMatchObject({ nome: 'Novo nome', arquivado: true });
    expect(() => salvarFornecedor(db, fornecedor({ id: 'f9', cnpj: '11222333000182' }))).toThrow('CNPJ inválido');
  });

  it('lista em ordem pt-BR, ativos ou arquivados', () => {
    salvarFornecedor(db, fornecedor({ id: 'a', nome: 'Bruno', cnpj: null }));
    salvarFornecedor(db, fornecedor({ id: 'b', nome: 'álvaro', cnpj: null }));
    salvarFornecedor(db, fornecedor({ id: 'c', nome: 'Zé', cnpj: null }));
    arquivarFornecedor(db, 'L1', 'c', AGORA);
    expect(listarFornecedores(db, 'L1').map((f) => f.id)).toEqual(['b', 'a']);
    expect(listarFornecedores(db, 'L1', { arquivados: true }).map((f) => f.id)).toEqual(['c']);
  });

  it('arquivar com conta a pagar em aberto é recusado com o valor; estornada libera', () => {
    salvarFornecedor(db, fornecedor());
    compraAPrazo('cp1', 'f1');
    expect(() => arquivarFornecedor(db, 'L1', 'f1', AGORA)).toThrow('Este fornecedor tem R$ 1.320,00 a pagar. Pague antes de arquivar.');
    gravarEventos(db, [{
      id: 'ev-est', lojaId: 'L1', comandaId: null, sessaoId: null, pessoaId: 'ana', aparelho: 'cel-1', criadoEm: AGORA,
      tipo: 'compra_estornada', compraId: 'cp1',
    } as unknown as Evento]);
    expect(eventosCompras(db, 'L1').map((e) => e.tipo)).toEqual(['compra_lancada', 'compra_estornada']);
    arquivarFornecedor(db, 'L1', 'f1', AGORA);
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.arquivado).toBe(true);
    expect(() => arquivarFornecedor(db, 'L1', 'nada', AGORA)).toThrow('Fornecedor não encontrado');
  });

  it('conta de outro fornecedor não impede arquivar', () => {
    salvarFornecedor(db, fornecedor());
    compraAPrazo('cp1', 'outro');
    arquivarFornecedor(db, 'L1', 'f1', AGORA);
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.arquivado).toBe(true);
  });

  it('sincronização: alterados, marcar, receber', () => {
    salvarFornecedor(db, fornecedor());
    const sinc = () => db.get<{ s: number }>("SELECT sincronizado AS s FROM fornecedores WHERE id = 'f1'")!.s;
    expect(sinc()).toBe(0);
    expect(fornecedoresAlteradosDesde(db, '2026-01-01T00:00:00Z').map((f) => f.id)).toEqual(['f1']);
    expect(fornecedoresAlteradosDesde(db, AGORA)).toEqual([]);
    expect(fornecedorAtualizadoEm(db, 'L1', 'f1')).toBe(AGORA);
    marcarFornecedoresSincronizados(db, [{ id: 'f1', atualizadoEm: '2020-01-01T00:00:00Z' }]);
    expect(sinc()).toBe(0);
    marcarFornecedoresSincronizados(db, [{ id: 'f1', atualizadoEm: AGORA }]);
    expect(sinc()).toBe(1);
    expect(receberFornecedor(db, fornecedor({ id: 'f9', nome: 'Da nuvem', cnpj: '11.222.333/0001-81' }))).toBe(true);
    expect(db.get<{ s: number }>("SELECT sincronizado AS s FROM fornecedores WHERE id = 'f9'")!.s).toBe(1);
    expect(receberFornecedor(db, { ...fornecedor(), id: undefined } as unknown as Fornecedor)).toBe(false);
  });
});

describe('códigos aprendidos', () => {
  it('salvar duas vezes o mesmo código mantém o id e troca o insumo', () => {
    salvarCodigo(db, codigo());
    salvarCodigo(db, codigo({ id: 'c2', insumoId: 'chopp', embalagem: null, atualizadoEm: '2026-11-30T13:00:00Z' }));
    expect(acharCodigo(db, 'L1', 'ean', '7891234567895')).toEqual(
      codigo({ id: 'c1', insumoId: 'chopp', embalagem: null, atualizadoEm: '2026-11-30T13:00:00Z' }),
    );
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM codigos_insumo')!.n).toBe(1);
    expect(acharCodigo(db, 'L1', 'fornecedor', '7891234567895')).toBeUndefined();
    expect(acharCodigo(db, 'L2', 'ean', '7891234567895')).toBeUndefined();
  });

  it('sincronização: alterados, marcar, receber', () => {
    salvarCodigo(db, codigo({ tipo: 'fornecedor', codigo: '11222333000181:ABC' }));
    const sinc = () => db.get<{ s: number }>("SELECT sincronizado AS s FROM codigos_insumo WHERE id = 'c1'")!.s;
    expect(codigosAlteradosDesde(db, '2026-01-01T00:00:00Z').map((c) => c.id)).toEqual(['c1']);
    expect(codigosAlteradosDesde(db, AGORA)).toEqual([]);
    expect(codigoAtualizadoEm(db, 'L1', 'c1')).toBe(AGORA);
    marcarCodigosSincronizados(db, [{ id: 'c1', atualizadoEm: AGORA }]);
    expect(sinc()).toBe(1);
    expect(receberCodigo(db, codigo({ id: 'c7', codigo: '999', atualizadoEm: '2026-12-01T00:00:00Z' }))).toBe(true);
    expect(acharCodigo(db, 'L1', 'ean', '999')?.id).toBe('c7');
    // versão mais velha da nuvem não desfaz a local
    expect(receberCodigo(db, codigo({ id: 'c8', codigo: '999', insumoId: 'velho', atualizadoEm: '2026-11-01T00:00:00Z' }))).toBe(false);
    expect(acharCodigo(db, 'L1', 'ean', '999')?.insumoId).toBe('cerveja');
    expect(receberCodigo(db, { ...codigo(), tipo: 'x' } as unknown as CodigoInsumo)).toBe(false);
  });
});
