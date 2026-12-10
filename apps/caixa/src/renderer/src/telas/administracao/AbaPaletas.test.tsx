// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen } from '@testing-library/react';
import { temaPadrao, variaveisDoTema } from '@origem/core';
import type { TemaDaLoja } from '../../../../shared/api';
import { CascaContexto } from '../../casca/contexto';
import { Temas } from './Temas';
import { AbaPaletas } from './AbaPaletas';

const escolha = { ...temaPadrao(), paleta: 'personalizada' as const, personalizada: { destaque: '#22aa55', alerta: '#cc2233', tomFundo: '#101820' }, versao: 'v1', versaoModo: null };
const tema: TemaDaLoja = {
  escolha, aviso: null, logos: { claro: null, escuro: null }, historico: [], cupom: null,
  variaveis: { claro: variaveisDoTema(escolha, 'claro'), escuro: variaveisDoTema(escolha, 'escuro') },
};

describe('AbaPaletas: Minha paleta', () => {
  beforeEach(() => {
    (window as unknown as { api: unknown }).api = { variaveisDaPrevia: vi.fn().mockResolvedValue({ claro: tema.variaveis.claro, escuro: tema.variaveis.escuro, aviso: null }) };
  });
  afterEach(() => cleanup());

  function montar() {
    render(
      <CascaContexto.Provider value={{ operador: null, sync: null, escuro: true, trocarTema: () => {}, tema, recarregarTema: () => {} }}>
        <Temas abas={[{ id: 'paletas', rotulo: 'Paletas', conteudo: <AbaPaletas /> }]} />
      </CascaContexto.Provider>,
    );
  }

  it('escolher uma paleta pronta mantém a Minha paleta; Remover a apaga', async () => {
    const u = userEvent.setup();
    montar();
    expect(screen.getByRole('button', { name: 'Minha paleta' })).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Bandana Azul' }));
    expect(screen.getByRole('button', { name: 'Bandana Azul' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Minha paleta' }).getAttribute('aria-pressed')).toBe('false');
    await u.click(screen.getByRole('button', { name: 'Mais opções de Minha paleta' }));
    await u.click(screen.getByRole('menuitem', { name: 'Remover' }));
    expect(screen.queryByRole('button', { name: 'Minha paleta' })).toBeNull();
  });
});
