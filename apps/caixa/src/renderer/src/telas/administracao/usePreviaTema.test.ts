// @vitest-environment jsdom
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { temaPadrao, variaveisDoTema } from '@origem/core';
import type { TemaDaLoja } from '../../../../shared/api';
import { CascaContexto } from '../../casca/contexto';
import { usePreviaTema } from './usePreviaTema';

const escolha = { ...temaPadrao(), versao: 'v1', versaoModo: null };
const salvo: TemaDaLoja = {
  escolha, aviso: null, logos: { claro: null, escuro: null }, historico: [], cupom: null,
  variaveis: { claro: variaveisDoTema(escolha, 'claro'), escuro: variaveisDoTema(escolha, 'escuro') },
};
const DA_PREVIA = { claro: { '--cor': '#111111' }, escuro: { '--cor': '#222222' }, aviso: 'cuidado' } as const;

function montar(recarregarTema = vi.fn(), tema: TemaDaLoja | null = salvo) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(CascaContexto.Provider, { value: { operador: null, sync: null, escuro: true, trocarTema: () => {}, tema, recarregarTema } }, children);
  return { recarregarTema, ...renderHook(() => usePreviaTema(), { wrapper }) };
}
const cor = () => document.documentElement.style.getPropertyValue('--cor');

describe('usePreviaTema', () => {
  let salvarTema: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    salvarTema = vi.fn().mockResolvedValue(undefined);
    (window as unknown as { api: unknown }).api = { salvarTema, variaveisDaPrevia: vi.fn().mockResolvedValue(DA_PREVIA) };
    document.documentElement.removeAttribute('style');
  });
  afterEach(() => { cleanup(); });

  it('mudou começa falso e fica verdadeiro depois de mudar', () => {
    const { result } = montar();
    expect(result.current.mudou).toBe(false);
    act(() => result.current.mudar({ paleta: 'bandana' }));
    expect(result.current.mudou).toBe(true);
    expect(result.current.rascunho.paleta).toBe('bandana');
  });

  it('a prévia vai para o :root e descartar volta ao tema salvo', async () => {
    const { result } = montar();
    act(() => result.current.mudar({ paleta: 'bandana' }));
    await waitFor(() => expect(cor()).toBe('#222222'));
    expect(result.current.aviso).toBe('cuidado');
    act(() => result.current.descartar());
    expect(cor()).toBe(salvo.variaveis.escuro['--cor']);
    expect(result.current.mudou).toBe(false);
    expect(result.current.aviso).toBeNull();
  });

  it('desmontar sem salvar também volta ao tema salvo', async () => {
    const { result, unmount } = montar();
    act(() => result.current.mudar({ paleta: 'bandana' }));
    await waitFor(() => expect(cor()).toBe('#222222'));
    unmount();
    expect(cor()).toBe(salvo.variaveis.escuro['--cor']);
  });

  for (const [nome, tema] of [['tema ainda não carregado (null)', null], ['loja sem tema salvo (versao null)', { ...salvo, escolha: { ...escolha, versao: null } }]] as const) {
    it(`${nome}: desmontar ou descartar a prévia tira as variáveis do :root (volta ao estilo.css)`, async () => {
      const a = montar(vi.fn(), tema);
      act(() => a.result.current.mudar({ paleta: 'bandana' }));
      await waitFor(() => expect(cor()).toBe('#222222'));
      a.unmount();
      expect(cor()).toBe('');
      const b = montar(vi.fn(), tema);
      act(() => b.result.current.mudar({ paleta: 'bandana' }));
      await waitFor(() => expect(cor()).toBe('#222222'));
      act(() => b.result.current.descartar());
      expect(cor()).toBe('');
    });
  }

  it('salvar manda só o que mudou, com um configId novo, e recarrega o tema', async () => {
    const { result, recarregarTema } = montar();
    act(() => result.current.mudar({ modo: 'claro' }));
    await act(() => result.current.salvar('1234'));
    expect(salvarTema).toHaveBeenCalledWith({ configId: expect.any(String), parcial: { modo: 'claro' } }, '1234');
    expect(recarregarTema).toHaveBeenCalled();
    act(() => result.current.mudar({ modo: 'escuro' }));
    await act(() => result.current.salvar('1234'));
    const [a, b] = salvarTema.mock.calls.map((c) => (c[0] as { configId: string }).configId);
    expect(a).not.toBe(b);
  });

  it('personalizada vai inteira (as 3 cores)', async () => {
    const { result } = montar();
    const personalizada = { destaque: '#112233', alerta: '#aa0000', tomFundo: '#001122' };
    act(() => result.current.mudar({ paleta: 'personalizada', personalizada }));
    await act(() => result.current.salvar('1234'));
    expect(salvarTema.mock.calls[0]![0].parcial).toEqual({ paleta: 'personalizada', personalizada });
  });

  it('erro de PIN mantém o rascunho e devolve o erro', async () => {
    salvarTema.mockRejectedValue(new Error('PIN inválido'));
    const { result, recarregarTema } = montar();
    act(() => result.current.mudar({ paleta: 'bandana' }));
    await expect(act(() => result.current.salvar('0000'))).rejects.toThrow('PIN inválido');
    expect(result.current.rascunho.paleta).toBe('bandana');
    expect(result.current.mudou).toBe(true);
    expect(recarregarTema).not.toHaveBeenCalled();
  });
});
