// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ATACADO_PADRAO, type Pessoa, type Produto } from '@origem/core';
import { Atacado } from '../src/renderer/src/telas/Atacado';
import { Cadastros } from '../src/renderer/src/telas/Cadastros';
import { FichaEditor } from '../src/renderer/src/telas/FichaEditor';

afterEach(() => cleanup());

const base = { lojaId: 'origem', atualizadoEm: '2026-01-01T00:00:00Z' };
const lata: Produto = {
  ...base, id: 'lata', nome: 'Lata', categoria: 'Bar', precoCentavos: 500, codigo: null, faixasPreco: [], combo: null, promocao: null, ficha: { fixos: [], grupos: [] }, ativo: true,
};
const pessoa = (id: string, nome: string, extra: Partial<Pessoa> = {}): Pessoa => ({ ...base, id, nome, gerente: false, ativo: true, ...extra });

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    salvarProduto: vi.fn(async () => {}),
    listarPessoas: vi.fn(async () => [pessoa('g', 'Gil', { gerente: true })]),
    salvarPessoa: vi.fn(async () => {}),
    listarMesas: vi.fn(async () => []), salvarMesa: vi.fn(async () => {}),
    aparelhosPendentes: vi.fn(async () => []), aprovarAparelho: vi.fn(async () => {}), rejeitarAparelho: vi.fn(async () => {}),
    aparelhosAprovados: vi.fn(async () => []), revogarAparelho: vi.fn(async () => {}),
    listarImpressoras: vi.fn(async () => []), salvarImpressora: vi.fn(async () => {}), imprimirTeste: vi.fn(async () => {}),
    removerImpressora: vi.fn(async () => {}),
    listarProdutos: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []), definirCategoriasCozinha: vi.fn(async () => {}),
    entrarOperador: vi.fn(async () => pessoa('g', 'Gil', { gerente: true })),
    listarInsumos: vi.fn(async () => []), custosBase: vi.fn(async () => ({})),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', descontoMaximoPercentual: 0, atacado: ATACADO_PADRAO, atacadoParaTodos: true, atualizadoEm: null })),
    salvarConfigLoja: vi.fn(async () => {}),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('Atacado', () => {
  it('adiciona a faixa "a partir de 6" a R$ 4,50 e salva', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Atacado produto={lata} aoFechar={() => {}} />);
    await user.type(screen.getByLabelText('A partir de'), '6');
    await user.type(screen.getByLabelText('Preço unitário (R$)'), '4,50');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    expect(api.salvarProduto).toHaveBeenCalledWith(expect.objectContaining({ id: 'lata', faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }] }));
  });

  it('guarda as faixas em ordem de "a partir de"', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Atacado produto={{ ...lata, faixasPreco: [{ aPartirDe: 12, precoUnitarioCentavos: 400 }] }} aoFechar={() => {}} />);
    await user.type(screen.getByLabelText('A partir de'), '6');
    await user.type(screen.getByLabelText('Preço unitário (R$)'), '4,50');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    expect(api.salvarProduto).toHaveBeenCalledWith(expect.objectContaining({
      faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }, { aPartirDe: 12, precoUnitarioCentavos: 400 }],
    }));
  });

  it('preço da faixa maior que o normal: erro, sem salvar', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Atacado produto={lata} aoFechar={() => {}} />);
    await user.type(screen.getByLabelText('A partir de'), '6');
    await user.type(screen.getByLabelText('Preço unitário (R$)'), '6,00');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    expect((await screen.findByRole('alert')).textContent).toBe('O preço da faixa deve ser menor que o normal');
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });

  it('mesmo "a partir de" duas vezes: erro; quantidade menor que 2 também', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Atacado produto={{ ...lata, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }] }} aoFechar={() => {}} />);
    await user.type(screen.getByLabelText('A partir de'), '6');
    await user.type(screen.getByLabelText('Preço unitário (R$)'), '4,00');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Já existe uma faixa a partir de 6');
    await user.clear(screen.getByLabelText('A partir de'));
    await user.type(screen.getByLabelText('A partir de'), '1');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    expect((await screen.findByRole('alert')).textContent).toBe('A quantidade deve ser um número inteiro a partir de 2');
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });

  it('remove uma faixa', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Atacado produto={{ ...lata, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }] }} aoFechar={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Remover faixa a partir de 6' }));
    expect(api.salvarProduto).toHaveBeenCalledWith(expect.objectContaining({ faixasPreco: [] }));
  });

  it('sem gerente logado mostra o motivo e oferece entrar como gerente', async () => {
    const user = userEvent.setup();
    const api = instalar({ salvarProduto: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }) });
    render(<Atacado produto={lata} aoFechar={() => {}} />);
    await user.type(screen.getByLabelText('A partir de'), '6');
    await user.type(screen.getByLabelText('Preço unitário (R$)'), '4,50');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Precisa do PIN de um gerente');
    await user.click(screen.getByRole('button', { name: 'Entrar como gerente' }));
    await user.type(screen.getByLabelText('PIN do gerente'), '9999');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(api.entrarOperador).toHaveBeenCalledWith('9999', { exigirGerente: true });
  });
});

describe('Entrar como gerente', () => {
  it('PIN que não é de gerente não troca o operador', async () => {
    const user = userEvent.setup();
    const vendo = vi.fn();
    window.addEventListener('operador:mudou', vendo);
    const api = instalar({
      salvarProduto: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }),
      entrarOperador: vi.fn(async () => { throw new Error('Este PIN não é de gerente'); }),
    });
    render(<Atacado produto={lata} aoFechar={() => {}} />);
    await user.type(screen.getByLabelText('A partir de'), '6');
    await user.type(screen.getByLabelText('Preço unitário (R$)'), '4,50');
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    await user.click(await screen.findByRole('button', { name: 'Entrar como gerente' }));
    await user.type(screen.getByLabelText('PIN do gerente'), '1111');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Este PIN não é de gerente')).toBeTruthy();
    expect(api.entrarOperador).toHaveBeenCalled();
    expect(vendo).not.toHaveBeenCalled();
    window.removeEventListener('operador:mudou', vendo);
  });
});

describe('FichaEditor sem gerente', () => {
  it('mostra a mensagem e o botão Entrar como gerente', async () => {
    const user = userEvent.setup();
    instalar({ salvarProduto: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }) });
    render(<FichaEditor produto={lata} aoFechar={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
    expect(await screen.findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
  });
});

describe('Cadastros', () => {
  it('sem gerente ativo mostra "Cadastre o primeiro gerente"', async () => {
    instalar({ listarPessoas: vi.fn(async () => []) });
    render(<Cadastros parte="equipe" />);
    expect(await screen.findByText('Cadastre o primeiro gerente')).toBeTruthy();
  });

  it('sem gerente, Administração não mostra o aviso (cadastrar gerente é em Equipe)', async () => {
    instalar({ listarPessoas: vi.fn(async () => []) });
    render(<Cadastros parte="administracao" />);
    expect(await screen.findByText('Impressoras')).toBeTruthy();
    expect(screen.queryByText('Cadastre o primeiro gerente')).toBeNull();
  });

  it('com gerente não mostra o aviso', async () => {
    instalar();
    render(<Cadastros parte="equipe" />);
    await screen.findByText(/^Gil \(gerente\)/);
    expect(screen.queryByText('Cadastre o primeiro gerente')).toBeNull();
  });

  it('cria garçom com PIN e marca gerente', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Cadastros parte="equipe" />);
    await user.type(await screen.findByLabelText('Nome da pessoa'), 'Bia');
    await user.type(screen.getByLabelText('PIN'), '4321');
    await user.click(screen.getByLabelText('Gerente'));
    await user.click(screen.getByRole('button', { name: 'Salvar pessoa' }));
    expect(api.salvarPessoa).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Bia', gerente: true, ativo: true, lojaId: 'origem' }), '4321');
  });

  it('mostra o erro de último gerente ao desativar', async () => {
    const user = userEvent.setup();
    instalar({ salvarPessoa: vi.fn(async () => { throw new Error('Precisa ficar pelo menos um gerente ativo'); }) });
    render(<Cadastros parte="equipe" />);
    await user.click(await screen.findByRole('button', { name: 'Desativar Gil' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Precisa ficar pelo menos um gerente ativo');
  });

  it('edita pessoa sem mudar o PIN (null)', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Cadastros parte="equipe" />);
    await user.click(await screen.findByRole('button', { name: 'Editar Gil' }));
    const nome = screen.getByLabelText('Nome da pessoa');
    await user.clear(nome);
    await user.type(nome, 'Gilberto');
    await user.click(screen.getByRole('button', { name: 'Salvar pessoa' }));
    expect(api.salvarPessoa).toHaveBeenCalledWith(expect.objectContaining({ id: 'g', nome: 'Gilberto', gerente: true }), null);
  });

  it('cria mesas de 1 até 20 em lote, pulando as que já existem', async () => {
    const user = userEvent.setup();
    const api = instalar({ listarMesas: vi.fn(async () => [{ ...base, id: 'm3', numero: 3, nome: null, ativo: true }]) });
    render(<Cadastros parte="administracao" />);
    await user.type(await screen.findByLabelText('Até a mesa'), '20');
    await user.click(screen.getByRole('button', { name: 'Criar mesas de 1 até 20' }));
    const numeros = (api.salvarMesa.mock.calls as unknown as [{ numero: number }][]).map((c) => c[0].numero);
    expect(numeros).toHaveLength(19);
    expect(numeros).not.toContain(3);
    expect(Math.min(...numeros)).toBe(1);
    expect(Math.max(...numeros)).toBe(20);
    expect((api.salvarMesa.mock.calls as unknown as unknown[][])[0]![0]).toMatchObject({ lojaId: 'origem', ativo: true, nome: null });
  });

  it('aprova e rejeita aparelho pendente, mostrando quando pediu', async () => {
    const user = userEvent.setup();
    const api = instalar({ aparelhosPendentes: vi.fn(async () => [{ id: 'a1', nome: 'Celular do João', criadoEm: '2026-11-28T20:15:00Z' }]) });
    render(<Cadastros parte="administracao" />);
    const li = (await screen.findByText(/Celular do João/)).closest('li')!;
    expect(li.textContent).toMatch(/\d{2}:\d{2}/);
    await user.click(within(li).getByRole('button', { name: 'Aprovar' }));
    expect(api.aprovarAparelho).toHaveBeenCalledWith('a1', 'Celular do João');
    await user.click(within(li).getByRole('button', { name: 'Rejeitar' }));
    expect(api.rejeitarAparelho).toHaveBeenCalledWith('a1');
  });

  it('lista os aparelhos aprovados e revoga só depois de confirmar', async () => {
    const user = userEvent.setup();
    const api = instalar({ aparelhosAprovados: vi.fn(async () => [{ id: 'a9', nome: 'Celular da Bia', criadoEm: '2026-11-28T20:15:00Z' }]) });
    render(<Cadastros parte="administracao" />);
    const li = (await screen.findByText(/Celular da Bia/)).closest('li')!;
    await user.click(within(li).getByRole('button', { name: 'Revogar Celular da Bia' }));
    expect(api.revogarAparelho).not.toHaveBeenCalled();
    expect(screen.getByText(/Revogar o acesso de Celular da Bia\?/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(api.revogarAparelho).not.toHaveBeenCalled();
    await user.click(within(li).getByRole('button', { name: 'Revogar Celular da Bia' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar revogar' }));
    expect(api.revogarAparelho).toHaveBeenCalledWith('a9');
  });

  it('remove impressora só depois de confirmar', async () => {
    const user = userEvent.setup();
    const existente = { id: 'i1', lojaId: 'origem', nome: 'Cozinha velha', tipo: 'rede', endereco: '192.168.0.60', largura: 80, papel: 'cozinha', gaveta: false };
    const api = instalar({ listarImpressoras: vi.fn(async () => [existente]) });
    render(<Cadastros parte="administracao" />);
    await user.click(await screen.findByRole('button', { name: 'Remover impressora Cozinha velha' }));
    expect(api.removerImpressora).not.toHaveBeenCalled();
    expect(screen.getByText(/Remover a impressora Cozinha velha\?/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar remover' }));
    expect(api.removerImpressora).toHaveBeenCalledWith('i1');
  });

  it('cadastra impressora de rede e imprime teste', async () => {
    const user = userEvent.setup();
    const existente = { id: 'i1', lojaId: 'origem', nome: 'Balcão', tipo: 'rede', endereco: '192.168.0.60', largura: 80, papel: 'caixa', gaveta: true };
    const api = instalar({ listarImpressoras: vi.fn(async () => [existente]) });
    render(<Cadastros parte="administracao" />);
    await user.type(await screen.findByLabelText('Nome da impressora'), 'Cozinha');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'rede');
    await user.type(screen.getByLabelText('Endereço (IP ou nome)'), '192.168.0.50');
    await user.click(screen.getByRole('button', { name: 'Salvar impressora' }));
    expect(api.salvarImpressora).toHaveBeenCalledWith(expect.objectContaining({
      nome: 'Cozinha', tipo: 'rede', endereco: '192.168.0.50', largura: 80, papel: 'cozinha', gaveta: false, lojaId: 'origem',
    }));
    await user.click(screen.getByRole('button', { name: 'Imprimir teste Balcão' }));
    expect(api.imprimirTeste).toHaveBeenCalledWith('i1');
  });

  it('categorias da cozinha: Porções e Lanche marcadas por padrão', async () => {
    const user = userEvent.setup();
    const prod = (id: string, categoria: string): Produto => ({ ...lata, id, categoria });
    const api = instalar({ listarProdutos: vi.fn(async () => [prod('a', 'Porções'), prod('b', 'Lanche'), prod('c', 'Bar'), prod('d', 'Bar')]) });
    render(<Cadastros parte="administracao" />);
    const porcoes = (await screen.findByLabelText('Porções')) as HTMLInputElement;
    expect(porcoes.checked).toBe(true);
    expect((screen.getByLabelText('Lanche') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Bar') as HTMLInputElement).checked).toBe(false);
    await user.click(screen.getByLabelText('Bar'));
    await user.click(screen.getByRole('button', { name: 'Salvar categorias' }));
    expect([...((api.definirCategoriasCozinha.mock.calls as unknown as string[][][])[0]![0]!)].sort()).toEqual(['Bar', 'Lanche', 'Porções']);
  });

  it('categorias salvas valem em vez do padrão', async () => {
    const prod = (id: string, categoria: string): Produto => ({ ...lata, id, categoria });
    instalar({ listarProdutos: vi.fn(async () => [prod('a', 'Porções'), prod('c', 'Bar')]), categoriasCozinha: vi.fn(async () => ['Bar']) });
    render(<Cadastros parte="administracao" />);
    expect(((await screen.findByLabelText('Bar')) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Porções') as HTMLInputElement).checked).toBe(false);
  });

  it('sem gerente logado, o erro de cadastro oferece Entrar como gerente', async () => {
    const user = userEvent.setup();
    instalar({ salvarMesa: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }) });
    render(<Cadastros parte="administracao" />);
    await user.type(await screen.findByLabelText('Até a mesa'), '2');
    await user.click(screen.getByRole('button', { name: 'Criar mesas de 1 até 2' }));
    expect(await screen.findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
    expect((screen.getByLabelText('Até a mesa') as HTMLInputElement).value).toBe('2');
  });
});

describe('Administração: atacado no horário e limite de desconto', () => {
  it('Só no horário manda o modo, Das e às, mantendo o fuso gravado', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Cadastros parte="administracao" />);
    const secao = (await screen.findByText('Atacado no horário')).closest('fieldset') as HTMLElement;
    await user.click(await within(secao).findByRole('radio', { name: 'Só no horário' }));
    await user.clear(within(secao).getByLabelText('Das'));
    await user.type(within(secao).getByLabelText('Das'), '10:00');
    await user.clear(within(secao).getByLabelText('às'));
    await user.type(within(secao).getByLabelText('às'), '18:30');
    await user.click(within(secao).getByRole('button', { name: 'Salvar horário' }));
    expect(api.salvarConfigLoja).toHaveBeenCalledWith({ atacado: { modo: 'horario', inicio: '10:00', fim: '18:30', fuso: 'America/Sao_Paulo' } });
    expect(await screen.findByText('Horário do atacado salvo')).toBeTruthy();
  });

  it('Sempre manda o modo sempre; horário recusado mostra o erro do caixa', async () => {
    const user = userEvent.setup();
    const api = instalar({
      lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', descontoMaximoPercentual: 0, atacado: { ...ATACADO_PADRAO, modo: 'horario' }, atacadoParaTodos: true, atualizadoEm: null })),
      salvarConfigLoja: vi.fn(async () => { throw new Error('Horário de atacado inválido'); }),
    });
    render(<Cadastros parte="administracao" />);
    const secao = (await screen.findByText('Atacado no horário')).closest('fieldset') as HTMLElement;
    await user.clear(await within(secao).findByLabelText('Das'));
    await user.type(within(secao).getByLabelText('Das'), '25:00');
    await user.click(within(secao).getByRole('button', { name: 'Salvar horário' }));
    expect(await screen.findByText('Horário de atacado inválido')).toBeTruthy();
    await user.click(within(secao).getByRole('radio', { name: 'Sempre' }));
    await user.click(within(secao).getByRole('button', { name: 'Salvar horário' }));
    // o '25:00' digitado e escondido não vai: fica o horário gravado
    expect(api.salvarConfigLoja).toHaveBeenLastCalledWith({ atacado: { ...ATACADO_PADRAO, modo: 'sempre' } });
  });

  it('Sempre com o horário gravado inválido (veio da nuvem) manda o horário padrão', async () => {
    const user = userEvent.setup();
    const api = instalar({
      lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', descontoMaximoPercentual: 0, atacado: { modo: 'horario', inicio: '25:00', fim: '', fuso: 'Lugar/Nenhum' }, atacadoParaTodos: true, atualizadoEm: null })),
    });
    render(<Cadastros parte="administracao" />);
    const secao = (await screen.findByText('Atacado no horário')).closest('fieldset') as HTMLElement;
    await user.click(await within(secao).findByRole('radio', { name: 'Sempre' }));
    await user.click(within(secao).getByRole('button', { name: 'Salvar horário' }));
    expect(api.salvarConfigLoja).toHaveBeenCalledWith({ atacado: { ...ATACADO_PADRAO, modo: 'sempre' } });
  });

  it('Desconto máximo sem gerente (%) manda o número; sem gerente oferece Entrar como gerente', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Cadastros parte="administracao" />);
    const campo = await screen.findByLabelText('Desconto máximo sem gerente (%)');
    expect((campo as HTMLInputElement).value).toBe('0');
    await user.clear(campo);
    await user.type(campo, '10');
    await user.click(screen.getByRole('button', { name: 'Salvar limite' }));
    expect(api.salvarConfigLoja).toHaveBeenCalledWith({ descontoMaximoPercentual: 10 });
    expect(await screen.findByText('Limite de desconto salvo')).toBeTruthy();

    api.salvarConfigLoja.mockImplementationOnce(async () => { throw new Error('Precisa do PIN de um gerente'); });
    await user.click(screen.getByRole('button', { name: 'Salvar limite' }));
    expect(await screen.findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
  });
});
