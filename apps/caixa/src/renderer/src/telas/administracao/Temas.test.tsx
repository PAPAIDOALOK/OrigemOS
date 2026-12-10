// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { temaPadrao, variaveisDoTema } from '@origem/core';
import type { TemaDaLoja } from '../../../../shared/api';
import { CascaContexto } from '../../casca/contexto';
import { Temas } from './Temas';
import { AbaPaletas } from './AbaPaletas';

const escolha = { ...temaPadrao(), versao: 'v1', versaoModo: null };
const tema: TemaDaLoja = {
  escolha, aviso: null, logos: { claro: null, escuro: null }, historico: [], cupom: null,
  variaveis: { claro: variaveisDoTema(escolha, 'claro'), escuro: variaveisDoTema(escolha, 'escuro') },
};

describe('aba Temas', () => {
  const salvarTema = vi.fn().mockResolvedValue(undefined);
  const recarregarTema = vi.fn();
  beforeEach(() => {
    salvarTema.mockClear(); recarregarTema.mockClear();
    (window as unknown as { api: unknown }).api = { salvarTema, variaveisDaPrevia: vi.fn().mockResolvedValue({ claro: tema.variaveis.claro, escuro: tema.variaveis.escuro, aviso: null }) };
  });
  afterEach(() => cleanup());

  it('Salvar só habilita depois de mudar e pede o PIN do gerente', async () => {
    const u = userEvent.setup();
    render(
      <CascaContexto.Provider value={{ operador: null, sync: null, escuro: true, trocarTema: () => {}, tema, recarregarTema }}>
        <Temas abas={[{ id: 'paletas', rotulo: 'Paletas', conteudo: <AbaPaletas /> }]} />
      </CascaContexto.Provider>,
    );
    expect(screen.getByText('Temas & Personalização')).toBeTruthy();
    const salvar = screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Gerar tema com IA/ }) as HTMLButtonElement).disabled).toBe(true);
    await u.click(screen.getByRole('button', { name: 'Bandana Azul' }));
    expect(salvar.disabled).toBe(false);
    await u.click(salvar);
    await u.type(screen.getByLabelText('PIN do gerente'), '1234');
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(salvarTema).toHaveBeenCalledWith({ configId: expect.any(String), parcial: { paleta: 'bandana' } }, '1234'));
    expect(recarregarTema).toHaveBeenCalled();
  });

  it('a raiz do Temas tem `tela temas` (botões e campos com o visual padrão do telas.css)', () => {
    const { container } = render(
      <CascaContexto.Provider value={{ operador: null, sync: null, escuro: true, trocarTema: () => {}, tema, recarregarTema }}>
        <Temas abas={[{ id: 'paletas', rotulo: 'Paletas', conteudo: <AbaPaletas /> }]} />
      </CascaContexto.Provider>,
    );
    const raiz = screen.getByRole('region', { name: 'Temas' });
    expect(raiz.classList.contains('tela')).toBe(true);
    expect(raiz.classList.contains('temas')).toBe(true);
    expect(container.querySelectorAll('.tela')).toHaveLength(1); // só a raiz: nada de `.tela` dentro de outra
  });
});
