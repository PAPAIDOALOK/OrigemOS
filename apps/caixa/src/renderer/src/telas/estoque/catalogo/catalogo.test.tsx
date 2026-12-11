// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Produto, ProdutoDoCatalogo } from '@origem/core';
import { comTopo } from '../../../../../../test/topo-de-teste';
import { Estoque } from '../Estoque';
import { DoCatalogo } from './DoCatalogo';
import { JanelaDoProduto } from './JanelaDoProduto';
import { esvaziarCacheDeFotos, LIMITE_CACHE_CATALOGO, pedirFoto } from './useFotoDoCatalogo';
import type { PreenchimentoDoCatalogo } from '../../preenchimentoDoCatalogo';

const item = (o: Partial<ProdutoDoCatalogo> & Pick<ProdutoDoCatalogo, 'codigo' | 'nome'>): ProdutoDoCatalogo => ({
  marca: 'Marca', volume: '350 ml', teorAlcoolico: null, setor: 'Bebidas', categoria: 'Cervejas', pacote: null, foto: true, fonte: 'prints', ...o,
});
const amstel = item({ codigo: '7896045505319', nome: 'Amstel', marca: 'amstel', volume: '269 ml', teorAlcoolico: 4.6, pacote: { quantidade: 12, codigo: null } });
const brahma = item({ codigo: '7891149000005', nome: 'Brahma Chopp', marca: 'Brahma', pacote: { quantidade: 12, codigo: '7891149000012' } });
const guarana = item({ codigo: '7891991010061', nome: 'Guaraná Antárctica', marca: 'Antarctica', categoria: 'Refrigerantes', fonte: 'off', foto: false });
const bombom = item({ codigo: '7891000100103', nome: 'Bombom Sonho de Valsa', marca: 'Lacta', setor: 'Mercearia', categoria: 'Chocolates', volume: '1 un' });
const marlboro = item({ codigo: '7891234567895', nome: 'Marlboro Box', marca: 'Marlboro', setor: 'Tabacaria', categoria: 'Cigarros', volume: '20 un' });

/** cerca de 2.000 itens: os de verdade e o resto de enchimento (códigos que não importam) */
function catalogoGrande(): ProdutoDoCatalogo[] {
  const enchimento: ProdutoDoCatalogo[] = [];
  for (let k = 0; k < 1995; k += 1) {
    enchimento.push(item({
      codigo: `78900${String(k).padStart(8, '0')}`, nome: `Produto ${k}`, marca: 'Qualquer', foto: false,
      ...(k % 3 === 0 ? { setor: 'Mercearia', categoria: 'Biscoitos' } : k % 3 === 1 ? { categoria: 'Refrigerantes' } : {}),
    }));
  }
  return [amstel, brahma, guarana, bombom, marlboro, ...enchimento];
}

const produtoDaLoja = (o: Partial<Produto>): Produto => ({
  id: 'p', lojaId: 'origem', nome: 'Produto', categoria: 'Cervejas', precoCentavos: 500, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...o,
});

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    catalogo: vi.fn(async () => ({ produtos: catalogoGrande(), naLoja: [] as string[] })),
    fotoDoCatalogo: vi.fn(async (c: string) => `data:image/jpeg;base64,${c}`),
    listarProdutos: vi.fn(async () => [] as Produto[]),
    acharCodigoBarras: vi.fn(async () => null),
    cadastrarDoCatalogo: vi.fn(async () => ({ aviso: null as string | null })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => esvaziarCacheDeFotos());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const nenhum = () => undefined;
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const pagina = (p: Partial<React.ComponentProps<typeof DoCatalogo>> = {}) =>
  render(<DoCatalogo aoCadastrar={nenhum} aoVer={nenhum} {...p} />);

describe('página Do catálogo Origem', () => {
  it('mostra o título, o texto, a busca, os créditos ao Open Food Facts e as pílulas com as contagens certas', async () => {
    fakeApi();
    pagina();
    expect(await screen.findByRole('heading', { name: 'Do catálogo Origem' })).toBeTruthy();
    expect(screen.getByText('Seu catálogo já está pronto. Toque num produto e diga só quanto pagou, por quanto vende e quantos entraram.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Nome, marca ou código de barras')).toBeTruthy();
    expect(screen.getByText('Fotos e dados de produtos: Open Food Facts (openfoodfacts.org), licença ODbL e CC BY-SA')).toBeTruthy();
    // 1 Amstel + 1 Brahma + 1 Guaraná + 665 (k%3=1) refrigerantes + 665 (k%3=2) cervejas… conta feita sobre o próprio catálogo
    const todos = catalogoGrande();
    const n = (f: (p: ProdutoDoCatalogo) => boolean) => todos.filter(f).length;
    expect(botao('Todos os setores')).toBeTruthy();
    expect(botao(`Bebidas (${n((p) => p.setor === 'Bebidas')})`)).toBeTruthy();
    expect(botao(`Mercearia (${n((p) => p.setor === 'Mercearia')})`)).toBeTruthy();
    expect(botao('Tabacaria (1)')).toBeTruthy();
  });

  it('escolher Bebidas mostra só as categorias de bebida, com as contagens da categoria', async () => {
    fakeApi();
    const user = userEvent.setup();
    pagina();
    await screen.findByRole('heading', { name: 'Do catálogo Origem' });
    const todos = catalogoGrande();
    expect(screen.getByRole('button', { name: /^Chocolates \(/ })).toBeTruthy();
    await user.click(botao(/^Bebidas \(/));
    expect(screen.queryByRole('button', { name: /^Chocolates \(/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Cigarros \(/ })).toBeNull();
    expect(botao(`Cervejas (${todos.filter((p) => p.categoria === 'Cervejas').length})`)).toBeTruthy();
    expect(botao(`Refrigerantes (${todos.filter((p) => p.categoria === 'Refrigerantes').length})`)).toBeTruthy();
    expect(botao('Todos')).toBeTruthy();
  });

  it('agrupa os cartões por categoria, com o título "Cervejas N" (nome e contagem) e mostra aos poucos, de 60 em 60', async () => {
    fakeApi();
    const user = userEvent.setup();
    pagina();
    await screen.findByRole('heading', { name: 'Do catálogo Origem' });
    const cervejas = catalogoGrande().filter((p) => p.categoria === 'Cervejas').length;
    expect(screen.getByRole('heading', { level: 3, name: `Cervejas ${cervejas}` })).toBeTruthy();
    expect(document.querySelectorAll('.cat-cartao').length).toBe(60);
    await user.click(botao('Mostrar mais'));
    expect(document.querySelectorAll('.cat-cartao').length).toBe(120);
  });

  it('com "Todos os setores", setores e categorias seguem a ordem do bar (cerveja primeiro), não a contagem nem o alfabeto', async () => {
    const muitos = (categoria: string, setor: string, n: number, base: number) => Array.from({ length: n }, (_, k) =>
      item({ codigo: `78911${String(base + k).padStart(8, '0')}`, nome: `${categoria} ${k}`, setor, categoria, foto: false }));
    fakeApi({
      catalogo: vi.fn(async () => ({
        produtos: [
          ...muitos('Biscoitos', 'Mercearia', 9, 0), ...muitos('Chocolates', 'Mercearia', 2, 100), ...muitos('Limpeza', 'Limpeza', 3, 200),
          ...muitos('Águas', 'Bebidas', 5, 300), ...muitos('Energéticos', 'Bebidas', 4, 400), ...muitos('Cervejas', 'Bebidas', 1, 500),
          ...muitos('Refrigerantes', 'Bebidas', 2, 600), ...muitos('Cigarros', 'Tabacaria', 1, 700),
        ],
        naLoja: [] as string[],
      })),
    });
    pagina();
    await screen.findByRole('heading', { name: 'Do catálogo Origem' });
    const nomes = (grupo: string) => within(screen.getByRole('group', { name: grupo })).getAllByRole('button')
      .map((b) => (b.textContent ?? '').replace(/ \(\d+\)$/, ''));
    expect(nomes('Setores')).toEqual(['Todos os setores', 'Bebidas', 'Tabacaria', 'Mercearia', 'Limpeza']);
    const ordem = ['Cervejas', 'Refrigerantes', 'Energéticos', 'Águas', 'Cigarros', 'Chocolates', 'Biscoitos', 'Limpeza'];
    expect(nomes('Categorias')).toEqual(['Todos', ...ordem]);
    const titulos = screen.getAllByRole('heading', { level: 3 }).map((h) => (h.textContent ?? '').replace(/ \d+$/, ''));
    expect(titulos).toEqual(ordem);
  });

  it('o cartão de um item do Open Food Facts avisa para conferir o código; o dos prints não', async () => {
    fakeApi({ catalogo: vi.fn(async () => ({ produtos: [amstel, guarana], naLoja: [] as string[] })) });
    pagina();
    const cartaoOff = (await screen.findByText('Guaraná Antárctica')).closest('.cat-cartao') as HTMLElement;
    const cartaoPrints = screen.getByText('Amstel').closest('.cat-cartao') as HTMLElement;
    expect(within(cartaoOff).getByText('Confira o código com a embalagem')).toBeTruthy();
    expect(within(cartaoPrints).queryByText('Confira o código com a embalagem')).toBeNull();
  });

  it('UPC-A: o código de 12 dígitos do catálogo bate com o mesmo gravado na loja com 0 na frente ("Já na loja" e "Ver")', async () => {
    const monster = item({ codigo: '070847022305', nome: 'Monster Ultra', categoria: 'Energéticos', fonte: 'off' });
    const aoVer = vi.fn();
    fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [monster], naLoja: ['0070847022305'] })),
      listarProdutos: vi.fn(async () => [produtoDaLoja({ id: 'p-monster', codigo: '0070847022305' })]),
    });
    const user = userEvent.setup();
    pagina({ aoVer });
    expect(await screen.findByText('Já na loja')).toBeTruthy();
    await user.click(botao('Ver'));
    await waitFor(() => expect(aoVer).toHaveBeenCalledWith('p-monster'));
  });

  it('UPC-A: o "Ver" acha a embalagem gravada com 13 dígitos pelo código de 12 do catálogo', async () => {
    const monster = item({ codigo: '070847022305', nome: 'Monster Ultra', categoria: 'Energéticos', fonte: 'off' });
    const aoVer = vi.fn();
    const api = fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [monster], naLoja: ['0070847022305'] })),
      listarProdutos: vi.fn(async () => [produtoDaLoja({ id: 'p-monster', ficha: { fixos: [{ insumoId: 'i-m', quantidade: 1 }], grupos: [] } })]),
      acharCodigoBarras: vi.fn(async (c: string) => (c === '0070847022305' ? { insumoId: 'i-m' } : null)),
    });
    const user = userEvent.setup();
    pagina({ aoVer });
    await user.click(await screen.findByRole('button', { name: 'Ver' }));
    await waitFor(() => expect(aoVer).toHaveBeenCalledWith('p-monster'));
    expect(api.acharCodigoBarras).toHaveBeenCalledWith('0070847022305');
  });

  it('buscar "amstel" e buscar o código acham o produto, sem diferenciar acento nem maiúscula', async () => {
    fakeApi();
    const user = userEvent.setup();
    pagina();
    await screen.findByRole('heading', { name: 'Do catálogo Origem' });
    const busca = screen.getByPlaceholderText('Nome, marca ou código de barras');
    await user.type(busca, 'AMSTEL');
    expect(await screen.findByText('Amstel')).toBeTruthy();
    expect(document.querySelectorAll('.cat-cartao').length).toBe(1);
    await user.clear(busca);
    await user.type(busca, '7896045505319');
    expect(await screen.findByText('Amstel')).toBeTruthy();
    expect(document.querySelectorAll('.cat-cartao').length).toBe(1);
    await user.clear(busca);
    await user.type(busca, 'guarana antartica');
    expect(screen.queryByText('Guaraná Antárctica')).toBeNull();
    await user.clear(busca);
    await user.type(busca, 'GUARANÁ');
    expect(await screen.findByText('Guaraná Antárctica')).toBeTruthy();
    await user.clear(busca);
    await user.type(busca, 'xyzxyz');
    expect(screen.getByText('Nenhum produto encontrado')).toBeTruthy();
  });

  it('um item que já está na loja mostra "Já na loja" e "Ver", e o "Ver" abre o produto da loja', async () => {
    fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [amstel, brahma], naLoja: [amstel.codigo] })),
      listarProdutos: vi.fn(async () => [produtoDaLoja({ id: 'p-amstel', codigo: amstel.codigo })]),
    });
    const aoVer = vi.fn();
    const user = userEvent.setup();
    pagina({ aoVer });
    await screen.findByText('Amstel');
    expect(screen.getAllByText('Já na loja')).toHaveLength(1);
    await user.click(botao('Ver'));
    await waitFor(() => expect(aoVer).toHaveBeenCalledWith('p-amstel'));
  });

  it('"Ver" de um item que só bate com a embalagem abre o produto cuja ficha usa o insumo', async () => {
    fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [brahma], naLoja: [brahma.pacote!.codigo!] })),
      listarProdutos: vi.fn(async () => [produtoDaLoja({ id: 'p-brahma', codigo: null, ficha: { fixos: [{ insumoId: 'i1', quantidade: 1 }], grupos: [] } })]),
      acharCodigoBarras: vi.fn(async () => ({ insumoId: 'i1', embalagem: 'Pacote de 12' })),
    });
    const aoVer = vi.fn();
    const user = userEvent.setup();
    pagina({ aoVer });
    await screen.findByText('Brahma Chopp');
    await user.click(botao('Ver'));
    await waitFor(() => expect(aoVer).toHaveBeenCalledWith('p-brahma'));
  });

  it('mostra o recado do cadastro e continua com o cartão marcado', async () => {
    fakeApi({ catalogo: vi.fn(async () => ({ produtos: [amstel], naLoja: [amstel.codigo] })) });
    pagina({ recado: 'Amstel cadastrado na loja' });
    expect((await screen.findByRole('status')).textContent).toBe('Amstel cadastrado na loja');
    expect(screen.getByText('Já na loja')).toBeTruthy();
  });

  it('com catalogo() devolvendo null, mostra "Catálogo indisponível nesta instalação"', async () => {
    fakeApi({ catalogo: vi.fn(async () => null) });
    pagina();
    expect(await screen.findByText('Catálogo indisponível nesta instalação')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Nome, marca ou código de barras')).toBeNull();
  });

  it('com catalogo() falhando, também mostra que está indisponível', async () => {
    fakeApi({ catalogo: vi.fn(async () => { throw new Error('quebrou'); }) });
    pagina();
    expect(await screen.findByText('Catálogo indisponível nesta instalação')).toBeTruthy();
  });

  it('a foto só é pedida quando o cartão aparece na tela; sem foto no catálogo, mostra a inicial', async () => {
    const visiveis: Array<() => void> = [];
    vi.stubGlobal('IntersectionObserver', class {
      cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) { this.cb = cb; }
      observe(alvo: Element) { visiveis.push(() => this.cb([{ isIntersecting: true, target: alvo } as IntersectionObserverEntry], this as unknown as IntersectionObserver)); }
      unobserve() { /* nada */ }
      disconnect() { /* nada */ }
    });
    const api = fakeApi({ catalogo: vi.fn(async () => ({ produtos: [bombom, guarana], naLoja: [] })) });
    pagina();
    await screen.findByText('Bombom Sonho de Valsa', {}, { timeout: 10_000 });
    expect(api.fotoDoCatalogo).not.toHaveBeenCalled();
    visiveis.forEach((v) => v());
    await waitFor(() => expect(api.fotoDoCatalogo).toHaveBeenCalledWith(bombom.codigo), { timeout: 10_000 }); // folga para a suíte inteira em paralelo
    // o Guaraná não tem foto no catálogo: nem pede, e aparece a inicial
    expect(api.fotoDoCatalogo).not.toHaveBeenCalledWith(guarana.codigo);
    expect(screen.getByText('G', { selector: '.cat-foto' })).toBeTruthy();
  });

  it('o cache de fotos guarda no máximo 300 (FIFO): a mais antiga sai e é pedida de novo, a última segue guardada', async () => {
    expect(LIMITE_CACHE_CATALOGO).toBe(300);
    const api = fakeApi();
    for (let k = 0; k <= LIMITE_CACHE_CATALOGO; k += 1) await pedirFoto(`c${k}`); // 301 códigos diferentes
    expect(api.fotoDoCatalogo).toHaveBeenCalledTimes(301);
    await pedirFoto(`c${LIMITE_CACHE_CATALOGO}`);
    expect(api.fotoDoCatalogo).toHaveBeenCalledTimes(301); // a última ainda está no cache
    await pedirFoto('c0');
    expect(api.fotoDoCatalogo.mock.calls.filter(([c]) => c === 'c0')).toHaveLength(2); // a primeira saiu e foi pedida de novo
  });

  it('com IntersectionObserver (como no Electron), a foto guardada já sai na primeira renderização, antes de o cartão aparecer', async () => {
    vi.stubGlobal('IntersectionObserver', class {
      observe() { /* nunca dispara: o cartão ainda não "apareceu" */ }
      unobserve() { /* nada */ }
      disconnect() { /* nada */ }
    });
    const api = fakeApi({ catalogo: vi.fn(async () => ({ produtos: [bombom], naLoja: [] })) });
    await pedirFoto(bombom.codigo);
    const { container } = pagina();
    await screen.findByText('Bombom Sonho de Valsa');
    expect(container.querySelector('img.cat-foto')).toBeTruthy();
    expect(container.querySelector('span.cat-foto')).toBeNull();
    expect(api.fotoDoCatalogo).toHaveBeenCalledTimes(1);
  });

  it('uma foto já guardada aparece na hora, sem passar pela inicial', async () => {
    const api = fakeApi({ catalogo: vi.fn(async () => ({ produtos: [bombom], naLoja: [] })) });
    await pedirFoto(bombom.codigo);
    const { container } = pagina();
    await screen.findByText('Bombom Sonho de Valsa');
    expect(container.querySelector('img.cat-foto')).toBeTruthy();
    expect(container.querySelector('span.cat-foto')).toBeNull();
    expect(api.fotoDoCatalogo).toHaveBeenCalledTimes(1);
  });
});

describe('janela do produto', () => {
  const abrir = (p: ProdutoDoCatalogo, aoCadastrar: (x: PreenchimentoDoCatalogo) => void = nenhum) => {
    fakeApi();
    return render(<JanelaDoProduto produto={p} aoFechar={nenhum} aoCadastrar={aoCadastrar} />);
  };

  it('mostra as duas colunas (UNIDADE e PACOTE DE N) e os dados do produto', () => {
    abrir(amstel);
    const janela = screen.getByRole('dialog', { name: /Amstel/ });
    expect(within(janela).getByText('UNIDADE')).toBeTruthy();
    expect(within(janela).getByText('PACOTE DE 12')).toBeTruthy();
    expect(within(janela).getByText('7896045505319')).toBeTruthy();
    expect(within(janela).getByLabelText('Levar a unidade')).toBeTruthy();
    expect(within(janela).getByLabelText('Levar o pacote')).toBeTruthy();
    for (const rotulo of ['Marca', 'Volume', 'Teor alcoólico', 'Setor']) expect(within(janela).getByText(rotulo)).toBeTruthy();
    expect(within(janela).getByText('Bebidas · Cervejas')).toBeTruthy();
    expect(within(janela).getByText('4,6%')).toBeTruthy();
    expect(within(janela).getByText('Cadastrar leva a ficha para o seu estoque: você diz o preço, quanto pagou e quantos entraram.')).toBeTruthy();
  });

  it('um pacote sem código pede "Bipe o código do pacote"; um pacote com código mostra o código', () => {
    const a = abrir(amstel);
    expect(screen.getByLabelText('Bipe o código do pacote')).toBeTruthy();
    a.unmount();
    abrir(brahma);
    expect(screen.queryByLabelText('Bipe o código do pacote')).toBeNull();
    expect(screen.getByText('7891149000012')).toBeTruthy();
  });

  it('"Levar a unidade" já vem marcada; sem nenhuma caixa marcada, "Cadastrar na loja" fica desabilitado', async () => {
    const user = userEvent.setup();
    abrir(amstel);
    expect((screen.getByLabelText('Levar a unidade') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Levar o pacote') as HTMLInputElement).checked).toBe(false);
    expect(botao('Cadastrar na loja').disabled).toBe(false);
    await user.click(screen.getByLabelText('Levar a unidade')); // o dono desmarca
    expect(botao('Cadastrar na loja').disabled).toBe(true);
    await user.click(screen.getByLabelText('Levar o pacote'));
    expect(botao('Cadastrar na loja').disabled).toBe(false);
  });

  it('"Cadastrar na loja" entrega o preenchimento certo (só a unidade)', async () => {
    const aoCadastrar = vi.fn();
    const user = userEvent.setup();
    abrir(amstel, aoCadastrar);
    await user.click(botao('Cadastrar na loja'));
    expect(aoCadastrar).toHaveBeenCalledWith({
      nome: 'Amstel', categoria: 'Cervejas', codigo: '7896045505319', conferirCodigo: false, pacote: null, levarUnidade: true, codigoFoto: '7896045505319',
    });
  });

  it('com o pacote marcado, leva o pacote com o código bipado; um código errado trava o botão', async () => {
    const aoCadastrar = vi.fn();
    const user = userEvent.setup();
    abrir(amstel, aoCadastrar);
    await user.click(screen.getByLabelText('Levar a unidade')); // desmarca: só o pacote
    await user.click(screen.getByLabelText('Levar o pacote'));
    await user.type(screen.getByLabelText('Bipe o código do pacote'), '7896045505310');
    expect(screen.getByText('Código inválido (confira os números)')).toBeTruthy();
    expect(botao('Cadastrar na loja').disabled).toBe(true);
    await user.clear(screen.getByLabelText('Bipe o código do pacote'));
    await user.type(screen.getByLabelText('Bipe o código do pacote'), '7896045505311');
    // 7896045505311 (o do print) também tem o dígito errado
    expect(botao('Cadastrar na loja').disabled).toBe(true);
    await user.clear(screen.getByLabelText('Bipe o código do pacote'));
    await user.type(screen.getByLabelText('Bipe o código do pacote'), '7896045505302');
    expect(botao('Cadastrar na loja').disabled).toBe(false);
    await user.click(botao('Cadastrar na loja'));
    expect(aoCadastrar).toHaveBeenCalledWith(expect.objectContaining({
      levarUnidade: false, pacote: { quantidade: 12, codigo: '7896045505302' }, codigo: '7896045505319',
    }));
  });

  it('sem bipar, o pacote sem código vai com código nulo; o pacote com código leva o do catálogo', async () => {
    const aoCadastrar = vi.fn();
    const user = userEvent.setup();
    const a = abrir(amstel, aoCadastrar);
    await user.click(screen.getByLabelText('Levar o pacote'));
    await user.click(botao('Cadastrar na loja'));
    expect(aoCadastrar).toHaveBeenLastCalledWith(expect.objectContaining({ pacote: { quantidade: 12, codigo: null } }));
    a.unmount();
    abrir(brahma, aoCadastrar);
    await user.click(screen.getByLabelText('Levar o pacote'));
    await user.click(botao('Cadastrar na loja'));
    expect(aoCadastrar).toHaveBeenLastCalledWith(expect.objectContaining({ levarUnidade: true, pacote: { quantidade: 12, codigo: '7891149000012' } }));
  });

  it('um código errado em "Bipe o código do pacote" só trava quando "Levar o pacote" está marcado', async () => {
    const aoCadastrar = vi.fn();
    const user = userEvent.setup();
    abrir(amstel, aoCadastrar);
    await user.type(screen.getByLabelText('Bipe o código do pacote'), '123');
    expect(screen.queryByText('Código inválido (confira os números)')).toBeNull();
    expect(botao('Cadastrar na loja').disabled).toBe(false);
    await user.click(botao('Cadastrar na loja'));
    expect(aoCadastrar).toHaveBeenCalledWith(expect.objectContaining({ levarUnidade: true, pacote: null }));
    await user.click(screen.getByLabelText('Levar o pacote'));
    expect(screen.getByText('Código inválido (confira os números)')).toBeTruthy();
    expect(botao('Cadastrar na loja').disabled).toBe(true);
  });

  it('abre com o foco na janela (primeira caixa), e o Escape fecha na hora', async () => {
    fakeApi();
    const aoFechar = vi.fn();
    const user = userEvent.setup();
    render(<JanelaDoProduto produto={amstel} aoFechar={aoFechar} aoCadastrar={nenhum} />);
    expect(document.activeElement).toBe(screen.getByLabelText('Levar a unidade'));
    await user.keyboard('{Escape}');
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });

  it('um item do Open Food Facts mostra o aviso e pede conferência; um dos prints não', async () => {
    const aoCadastrar = vi.fn();
    const user = userEvent.setup();
    const a = abrir(guarana, aoCadastrar);
    expect(screen.getByText('Confira o código com a embalagem')).toBeTruthy();
    expect(screen.queryByText('PACOTE DE 12')).toBeNull();
    await user.click(botao('Cadastrar na loja'));
    expect(aoCadastrar).toHaveBeenCalledWith(expect.objectContaining({ conferirCodigo: true, codigoFoto: null }));
    a.unmount();
    abrir(amstel);
    expect(screen.queryByText('Confira o código com a embalagem')).toBeNull();
  });
});

describe('Estoque: Do catálogo Origem', () => {
  it('Cadastrar na loja abre o cadastro preenchido; ao salvar, volta ao catálogo com o recado e o cartão marcado', async () => {
    let naLoja: string[] = [];
    const api = fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [amstel, bombom], naLoja })),
      cadastrarDoCatalogo: vi.fn(async () => { naLoja = [amstel.codigo]; return { aviso: null }; }),
      listarInsumos: vi.fn(async () => []),
      saldos: vi.fn(async () => []),
      custosBase: vi.fn(async () => ({})),
      sessaoAberta: vi.fn(async () => null),
    });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
    await user.click(botao('Do catálogo Origem'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Do catálogo Origem');
    await user.click(await screen.findByRole('button', { name: 'Abrir Amstel' }));
    await user.click(botao('Cadastrar na loja'));
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Amstel');
    await user.type(screen.getByLabelText(/Preço/), '6');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(api.cadastrarDoCatalogo).toHaveBeenCalledTimes(1));
    expect((await screen.findByRole('status')).textContent).toBe('Amstel cadastrado na loja');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Do catálogo Origem');
    expect(await screen.findByText('Já na loja')).toBeTruthy();
  });

  it('cancelar o cadastro volta ao catálogo sem gravar nada', async () => {
    const api = fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [amstel], naLoja: [] })),
      cadastrarDoCatalogo: vi.fn(async () => ({ aviso: null })),
    });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
    await user.click(botao('Do catálogo Origem'));
    await user.click(await screen.findByRole('button', { name: 'Abrir Amstel' }));
    await user.click(botao('Cadastrar na loja'));
    await user.click(botao('Cancelar'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Do catálogo Origem');
    expect(api.cadastrarDoCatalogo).not.toHaveBeenCalled();
  });

  it('a busca e as pílulas continuam ao voltar de um cadastro cancelado', async () => {
    fakeApi({ catalogo: vi.fn(async () => ({ produtos: [amstel, guarana, bombom], naLoja: [] })) });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
    await user.click(botao('Do catálogo Origem'));
    await user.click(await screen.findByRole('button', { name: /^Bebidas \(/ }));
    await user.type(screen.getByPlaceholderText('Nome, marca ou código de barras'), 'amstel');
    await user.click(screen.getByRole('button', { name: 'Abrir Amstel' }));
    await user.click(botao('Cadastrar na loja'));
    await user.click(botao('Cancelar'));
    expect((screen.getByPlaceholderText('Nome, marca ou código de barras') as HTMLInputElement).value).toBe('amstel');
    expect(screen.getByRole('button', { name: /^Bebidas \(/ }).getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('.cat-cartao').length).toBe(1);
  });

  it('a busca e as pílulas continuam ao voltar de "Ver"', async () => {
    fakeApi({
      catalogo: vi.fn(async () => ({ produtos: [amstel, guarana], naLoja: [amstel.codigo] })),
      listarProdutos: vi.fn(async () => [produtoDaLoja({ id: 'p-amstel', codigo: amstel.codigo })]),
      listarInsumos: vi.fn(async () => []),
      saldos: vi.fn(async () => []),
      custosBase: vi.fn(async () => ({})),
    });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
    await user.click(botao('Do catálogo Origem'));
    await user.click(await screen.findByRole('button', { name: /^Bebidas \(/ }));
    await user.type(screen.getByPlaceholderText('Nome, marca ou código de barras'), 'amstel');
    await user.click(botao('Ver'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Produto'));
    await user.click(screen.getAllByRole('button', { name: 'Voltar' })[0]!); // o "‹" do topo (a ficha tem o seu)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Do catálogo Origem');
    expect((screen.getByPlaceholderText('Nome, marca ou código de barras') as HTMLInputElement).value).toBe('amstel');
    expect(screen.getByRole('button', { name: /^Bebidas \(/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
