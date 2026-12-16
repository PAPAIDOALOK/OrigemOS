// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { criarCentral } from '../src/central';
import { criarFalso, type Falso, type Linha } from './fake';

afterEach(() => cleanup());

const planos: Linha[] = [
  { id: 'basico', nome: 'Básico', ordem: 1, preco_mensal: 8990, preco_semestral: 49900, preco_anual: 89900, frase: 'Para começar', itens: ['PDV', 'Comandas'], mais_escolhido: false },
  { id: 'pro', nome: 'Pro', ordem: 2, preco_mensal: 14990, preco_semestral: 79900, preco_anual: 139900, frase: '', itens: [], mais_escolhido: true },
];
const loja = (id: string, nome: string, extra: Linha = {}): Linha => ({
  id, nome, plano_id: 'basico', situacao_manual: null, teste_ate: null, pago_ate: null, ultimo_contato: null, versao_app: '1.0.0', criado_em: '2026-01-01T00:00:00Z', ...extra,
});
const lojas: Linha[] = [
  loja('l1', 'Porções do Zé', { teste_ate: '2099-01-01' }),
  loja('l2', 'Bar da Ana', { pago_ate: '2099-01-01' }),
  loja('l3', 'Lanches Vencidos', { pago_ate: '2000-01-01', ultimo_contato: new Date(Date.now() - 2 * 3600_000).toISOString() }),
  loja('l4', 'Loja Bloqueada', { situacao_manual: 'bloqueada', pago_ate: '2099-01-01' }),
];

function montar(extra: Record<string, Linha[]> = {}, sessao: { email: string } | null = { email: 'dono@x.com' }, antes?: (f: Falso) => void): Falso {
  const f = criarFalso({
    donos: [{ email: 'dono@x.com' }], planos, lojas_clientes: lojas, aparelhos: [], pagamentos: [], correcoes: [],
    config: [{ id: true, whatsapp_vendas: '5511999999999', contato: '', implementacao: null }], ...extra,
  }, sessao);
  antes?.(f);
  render(<App central={criarCentral(f.cliente)} />);
  return f;
}

describe('entrada', () => {
  it('sem sessão mostra Entrar', async () => {
    montar({}, null);
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeTruthy();
  });

  it('um e-mail que não é dono vê a mensagem', async () => {
    const f = montar({}, null);
    await userEvent.type(await screen.findByLabelText('E-mail'), 'intruso@x.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Esta conta não é de dono')).toBeTruthy();
    expect(f.sessao).toBeNull();
  });

  it('o dono entra e vê as lojas', async () => {
    const f = montar({}, null);
    await userEvent.type(await screen.findByLabelText('E-mail'), 'Dono@x.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Porções do Zé')).toBeTruthy();
    expect(f.sessao?.email).toBe('dono@x.com');
  });
});

describe('dono com a central fora do ar', () => {
  it('sessão aberta e erro ao ler donos: mostra o erro, não "não é de dono", e não desloga', async () => {
    const f = montar({}, { email: 'dono@x.com' }, (x) => { x.falhas['donos'] = 'Failed to fetch'; });
    expect(await screen.findByText('Failed to fetch')).toBeTruthy();
    expect(screen.queryByText('Esta conta não é de dono')).toBeNull();
    expect(f.sessao?.email).toBe('dono@x.com');
    delete f.falhas['donos'];
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Porções do Zé')).toBeTruthy();
  });

  it('entrar com erro ao ler donos: mostra o erro e não desloga', async () => {
    const f = montar({}, null, (x) => { x.falhas['donos'] = 'Failed to fetch'; });
    await userEvent.type(await screen.findByLabelText('E-mail'), 'dono@x.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Failed to fetch')).toBeTruthy();
    expect(screen.queryByText('Esta conta não é de dono')).toBeNull();
    expect(f.sessao?.email).toBe('dono@x.com');
  });
});

describe('Lojas', () => {
  it('o filtro Vencidas mostra só as vencidas', async () => {
    montar();
    expect(await screen.findByText('Porções do Zé')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Vencidas' }));
    expect(screen.getByText('Lanches Vencidos')).toBeTruthy();
    expect(screen.queryByText('Porções do Zé')).toBeNull();
    expect(screen.queryByText('Bar da Ana')).toBeNull();
    expect(screen.queryByText('Loja Bloqueada')).toBeNull();
  });

  it('mostra situação, último contato e filtra por busca e por Bloqueadas', async () => {
    montar();
    const linha = (await screen.findByText('Lanches Vencidos')).closest('tr')!;
    expect(within(linha).getByText('Vencida')).toBeTruthy();
    expect(within(linha).getByText('há 2 h')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Bloqueadas' }));
    expect(screen.getByText('Loja Bloqueada')).toBeTruthy();
    expect(screen.queryByText('Bar da Ana')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Todas' }));
    await userEvent.type(screen.getByLabelText('Buscar loja'), 'ana');
    expect(screen.getByText('Bar da Ana')).toBeTruthy();
    expect(screen.queryByText('Porções do Zé')).toBeNull();
  });
});

describe('Nova loja', () => {
  it('chama nova_loja e mostra o código uma vez', async () => {
    const f = montar();
    f.rpcs['nova_loja'] = () => ({ loja_id: 'novo', codigo: 'ORIG-ABCD-2345' });
    await userEvent.click(await screen.findByRole('button', { name: 'Nova loja' }));
    await userEvent.type(screen.getByLabelText('Nome da loja'), '  Pastelaria  ');
    await userEvent.selectOptions(screen.getByLabelText('Plano'), 'pro');
    await userEvent.click(screen.getByRole('button', { name: 'Criar loja' }));
    expect(await screen.findByText('ORIG-ABCD-2345')).toBeTruthy();
    expect(f.chamadas.find((c) => c.nome === 'nova_loja')?.args).toEqual({ p_nome: 'Pastelaria', p_plano_id: 'pro', p_dias_teste: 7 });
    const zap = screen.getByRole('link', { name: 'Mandar no WhatsApp' }) as HTMLAnchorElement;
    expect(zap.href.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(zap.href)).toContain('ORIG-ABCD-2345');
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Nova loja' }));
    expect(screen.queryByText('ORIG-ABCD-2345')).toBeNull();
  });
});

describe('Nova loja sem planos carregados', () => {
  it('Criar loja fica desligado enquanto os planos carregam', async () => {
    montar({}, { email: 'dono@x.com' }, (x) => x.travadas.add('planos'));
    await userEvent.click(await screen.findByRole('button', { name: 'Nova loja' }));
    await userEvent.type(screen.getByLabelText('Nome da loja'), 'Pastelaria');
    expect((screen.getByRole('button', { name: 'Criar loja' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem plano cadastrado não cria (o plano é obrigatório) e não há a opção "Sem plano"', async () => {
    const f = montar({ planos: [] });
    await userEvent.click(await screen.findByRole('button', { name: 'Nova loja' }));
    await userEvent.type(screen.getByLabelText('Nome da loja'), 'Pastelaria');
    expect(await screen.findByText('Cadastre um plano antes de criar a loja')).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Sem plano' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Criar loja' }) as HTMLButtonElement).disabled).toBe(true);
    expect(f.chamadas.some((c) => c.nome === 'nova_loja')).toBe(false);
  });

  it('erro ao carregar os planos aparece e Criar loja fica desligado', async () => {
    montar({}, { email: 'dono@x.com' }, (x) => { x.falhas['planos'] = 'Failed to fetch'; });
    await userEvent.click(await screen.findByRole('button', { name: 'Nova loja' }));
    await userEvent.type(screen.getByLabelText('Nome da loja'), 'Pastelaria');
    expect(await screen.findByText('Failed to fetch')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Criar loja' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Loja', () => {
  async function abrir(f?: Falso) {
    const fa = f ?? montar();
    await userEvent.click(await screen.findByText('Bar da Ana'));
    await screen.findByRole('heading', { name: 'Bar da Ana' });
    return fa;
  }

  it('registrar pagamento chama registrar_pagamento com centavos', async () => {
    const f = await abrir();
    await userEvent.selectOptions(screen.getByLabelText('Período'), 'semestral');
    const valor = screen.getByLabelText('Valor (R$)');
    await userEvent.clear(valor);
    await userEvent.type(valor, '499,90');
    const data = screen.getByLabelText('Pago em');
    await userEvent.clear(data);
    await userEvent.type(data, '2026-12-10');
    await userEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }));
    await waitFor(() => expect(f.chamadas.find((c) => c.nome === 'registrar_pagamento')).toBeTruthy());
    expect(f.chamadas.find((c) => c.nome === 'registrar_pagamento')?.args).toEqual({
      p_loja_id: 'l2', p_valor_centavos: 49990, p_periodo: 'semestral', p_pago_em: '2026-12-10',
    });
  });

  it('gerar novo código pede confirmação e mostra o código uma vez', async () => {
    const f = await abrir();
    f.rpcs['novo_codigo'] = () => 'ORIG-ZZZZ-9999';
    await userEvent.click(screen.getByRole('button', { name: 'Gerar novo código' }));
    expect(f.chamadas.some((c) => c.nome === 'novo_codigo')).toBe(false);
    expect(screen.getByText(/vão precisar do código novo/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Sim, gerar novo código' }));
    expect(await screen.findByText('ORIG-ZZZZ-9999')).toBeTruthy();
    expect(f.chamadas.find((c) => c.nome === 'novo_codigo')?.args).toEqual({ p_loja_id: 'l2' });
  });

  it('cancelar a confirmação não chama nada', async () => {
    const f = await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Gerar novo código' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(f.chamadas.some((c) => c.nome === 'novo_codigo')).toBe(false);
  });

  it('bloquear, corrigir pago até e mudar plano usam os nomes certos', async () => {
    const f = await abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.nome === 'bloquear')).toBe(true));
    expect(f.chamadas.find((c) => c.nome === 'bloquear')?.args).toEqual({ p_loja_id: 'l2' });

    await userEvent.type(screen.getByLabelText('Nova data'), '2027-01-31');
    await userEvent.type(screen.getByLabelText('Motivo'), 'cortesia');
    await userEvent.click(screen.getByRole('button', { name: 'Corrigir pago até' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.nome === 'corrigir_pago_ate')).toBe(true));
    expect(f.chamadas.find((c) => c.nome === 'corrigir_pago_ate')?.args).toEqual({ p_loja_id: 'l2', p_data: '2027-01-31', p_motivo: 'cortesia' });

    await userEvent.selectOptions(screen.getByLabelText('Trocar para o plano'), 'pro');
    await userEvent.click(screen.getByRole('button', { name: 'Mudar plano' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.tipo === 'update')).toBe(true));
    expect(f.chamadas.find((c) => c.tipo === 'update')).toMatchObject({ tabela: 'lojas_clientes', args: { dados: { plano_id: 'pro' }, filtros: [['id', 'l2']] } });
  });

  it('lista o histórico e os aparelhos', async () => {
    montar({
      pagamentos: [{ id: 'p1', loja_id: 'l2', valor_centavos: 8990, periodo: 'mensal', pago_em: '2026-12-01', ate: '2027-01-01', criado_em: '2026-12-01T10:00:00Z' }],
      correcoes: [{ id: 'c1', loja_id: 'l2', de: '2027-01-01', para: '2027-02-01', motivo: 'Erro de digitação', em: '2026-12-02T10:00:00Z' }],
      aparelhos: [{ id: 'a1', loja_id: 'l2', nome: 'Caixa 1', ativado_em: '2026-12-01T10:00:00Z', ultimo_contato: null }],
    });
    await userEvent.click(await screen.findByText('Bar da Ana'));
    expect(await screen.findByText('R$ 89,90')).toBeTruthy();
    expect(screen.getByText('Erro de digitação')).toBeTruthy();
    expect(screen.getByText('Caixa 1')).toBeTruthy();
  });
});

describe('Planos', () => {
  it('salva os preços em centavos e os itens como lista', async () => {
    const f = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Planos' }));
    const cartao = (await screen.findByDisplayValue('Básico')).closest('section')!;
    const q = within(cartao);
    const mensal = q.getByLabelText('Mensal (R$)');
    await userEvent.clear(mensal);
    await userEvent.type(mensal, '99,90');
    const itens = q.getByLabelText('Itens (um por linha)');
    await userEvent.clear(itens);
    await userEvent.type(itens, 'PDV{Enter}Comandas{Enter}{Enter}Relatórios');
    await userEvent.click(q.getByLabelText('Mais escolhido'));
    await userEvent.click(q.getByRole('button', { name: 'Salvar plano' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.tipo === 'upsert')).toBe(true));
    const dados = (f.chamadas.find((c) => c.tipo === 'upsert')!.args as { dados: Linha }).dados;
    expect(dados).toMatchObject({
      id: 'basico', nome: 'Básico', ordem: 1, preco_mensal: 9990, preco_semestral: 49900, preco_anual: 89900,
      itens: ['PDV', 'Comandas', 'Relatórios'], mais_escolhido: true,
    });
  });

  it('novo plano com o nome de um que já existe não sobrescreve: avisa', async () => {
    const f = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Planos' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Novo plano' }));
    const cartao = within(screen.getByRole('region', { name: 'Novo plano' }));
    await userEvent.type(cartao.getByLabelText('Nome'), 'PRO');
    await userEvent.click(cartao.getByRole('button', { name: 'Salvar plano' }));
    expect(await cartao.findByText('Já existe um plano com esse nome')).toBeTruthy();
    expect(f.chamadas.some((c) => c.tipo === 'upsert')).toBe(false);
    expect(f.tabelas['planos']!.find((p) => p['id'] === 'pro')).toMatchObject({ nome: 'Pro', preco_mensal: 14990 });
  });

  it('novo plano com nome novo é inserido', async () => {
    const f = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Planos' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Novo plano' }));
    const cartao = within(screen.getByRole('region', { name: 'Novo plano' }));
    await userEvent.type(cartao.getByLabelText('Nome'), 'Premium Plus');
    await userEvent.click(cartao.getByRole('button', { name: 'Salvar plano' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.tipo === 'insert' && c.tabela === 'planos')).toBe(true));
    expect((f.chamadas.find((c) => c.tipo === 'insert')!.args as { dados: Linha }).dados).toMatchObject({ id: 'premium-plus', nome: 'Premium Plus' });
  });

  it('salva o cartão de implementação', async () => {
    const f = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Planos' }));
    await userEvent.type(await screen.findByLabelText('Título da implementação'), 'Implementação feita por nós');
    await userEvent.type(screen.getByLabelText('Texto da implementação'), 'Cadastramos tudo');
    await userEvent.type(screen.getByLabelText('Preço da implementação (R$)'), '300');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar implementação' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.tipo === 'update' && c.tabela === 'config')).toBe(true));
    expect(f.chamadas.find((c) => c.tabela === 'config')?.args).toMatchObject({
      dados: { implementacao: { titulo: 'Implementação feita por nós', texto: 'Cadastramos tudo', precoCentavos: 30000 } },
    });
  });
});

describe('Configuração', () => {
  it('salva o WhatsApp de vendas', async () => {
    const f = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Configuração' }));
    const campo = await screen.findByLabelText('WhatsApp de vendas');
    expect((campo as HTMLInputElement).value).toBe('5511999999999');
    await userEvent.clear(campo);
    await userEvent.type(campo, '(11) 98888-7777');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.tabela === 'config')).toBe(true));
    expect(f.chamadas.find((c) => c.tabela === 'config')?.args).toMatchObject({ dados: { whatsapp_vendas: '11988887777' } });
  });
});
