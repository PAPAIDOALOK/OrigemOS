// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LIMITE_CACHE, QuadroFoto } from '../src/renderer/src/telas/minhaLoja/useFoto';
import type { ItemCatalogoBalcao } from '../src/shared/api';
import { CatalogoBalcao } from '../src/renderer/src/telas/minhaLoja/CatalogoBalcao';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());
const instalar = (fotoDoProduto: (id: string) => Promise<string | null>) => {
  const api = { fotoDoProduto: vi.fn(fotoDoProduto) };
  (window as unknown as { api: unknown }).api = api;
  return api;
};
const quadro = (id: string, quando = true) => render(<QuadroFoto produtoId={id} nome="Batata" quando={quando} classe="q" />);

describe('useFoto', () => {
  it('uma falha não fica guardada: a próxima vez pede de novo e a foto aparece', async () => {
    let chamadas = 0;
    const api = instalar(async () => { chamadas += 1; if (chamadas === 1) throw new Error('fora do ar'); return 'data:image/jpeg;base64,OK'; });
    const a = quadro('falha');
    await waitFor(() => expect(api.fotoDoProduto).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('B')).toBeTruthy());
    a.unmount();
    const b = quadro('falha');
    await waitFor(() => expect(b.container.querySelector('img')?.getAttribute('src')).toBe('data:image/jpeg;base64,OK'));
    expect(api.fotoDoProduto).toHaveBeenCalledTimes(2);
  });

  it('sem foto conhecida (quando false), nem chama o caixa', async () => {
    const api = instalar(async () => 'data:image/jpeg;base64,X');
    quadro('semfoto', false);
    await new Promise((r) => setTimeout(r, 20));
    expect(api.fotoDoProduto).not.toHaveBeenCalled();
    expect(screen.getByText('B')).toBeTruthy();
  });

  it('o cache guarda no máximo 200 fotos: a mais antiga sai e é pedida de novo', async () => {
    const api = instalar(async (id) => `data:image/jpeg;base64,${id}`);
    for (let k = 0; k <= LIMITE_CACHE; k += 1) {
      const r = quadro(`c${k}`);
      await waitFor(() => expect(r.container.querySelector('img')).toBeTruthy());
      r.unmount();
    }
    expect(api.fotoDoProduto).toHaveBeenCalledTimes(LIMITE_CACHE + 1);
    const recente = quadro(`c${LIMITE_CACHE}`);
    await waitFor(() => expect(recente.container.querySelector('img')).toBeTruthy());
    expect(api.fotoDoProduto).toHaveBeenCalledTimes(LIMITE_CACHE + 1); // ainda no cache
    recente.unmount();
    const velha = quadro('c0');
    await waitFor(() => expect(velha.container.querySelector('img')).toBeTruthy());
    expect(api.fotoDoProduto).toHaveBeenCalledTimes(LIMITE_CACHE + 2); // saiu e voltou
  });

  it('o Catálogo do balcão só pede a foto de quem tem', async () => {
    const item = (id: string, temFoto: boolean): ItemCatalogoBalcao => ({
      produtoId: id, nome: id, categoria: 'X', precoCentavos: 100, codigo: null, porPeso: false, esgotado: false, noBalcao: true, noOnline: true, temFoto,
    });
    const api = { ...instalar(async (id) => `data:image/jpeg;base64,${id}`), catalogoBalcao: vi.fn(async () => [item('cat-com', true), item('cat-sem', false)]) };
    (window as unknown as { api: unknown }).api = api;
    render(comTopo(<CatalogoBalcao />));
    await screen.findByText('cat-sem');
    await waitFor(() => expect(api.fotoDoProduto).toHaveBeenCalledTimes(1));
    expect(api.fotoDoProduto).toHaveBeenCalledWith('cat-com');
  });
});
