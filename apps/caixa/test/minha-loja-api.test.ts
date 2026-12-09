import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, salvarMesa, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { htmlCartaz, htmlQrsMesas, textoWifi } from '../src/main/cartaz';
import { semearPessoas } from './fixtures/pessoas';

// 09/12/2026 12:00 em São Paulo (quarta-feira)
const AGORA = '2026-12-09T15:00:00.000Z';
const T = '2026-01-01T00:00:00Z';

const produto = (id: string, nome: string, over: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome, categoria: 'PORÇÕES', precoCentavos: 4500, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: T, ...over,
});

describe('Minha loja › Balcão pela ponte', () => {
  let db: SqlDriver;
  let api: ApiCaixa;
  let endereco: string | null;
  const salvarPdf = vi.fn(async (_html: string, _nome: string) => 'C:/cartaz.pdf');
  const salvarPng = vi.fn(async (_html: string, _nome: string) => 'C:/cartaz.png');
  const textosQr: string[] = [];
  const qr = vi.fn(async (texto: string) => { textosQr.push(texto); return `data:image/png;base64,QR${textosQr.length}`; });
  const abrirExterno = vi.fn(async (_url: string) => {});
  const montar = () => criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, {
    salvarPdf, salvarPng, qr, abrirExterno, endereco: () => endereco,
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(AGORA));
    db = driverNodeSqlite(':memory:');
    migrar(db);
    semearPessoas(db);
    endereco = 'http://192.168.0.10:5000';
    textosQr.length = 0;
    for (const f of [salvarPdf, salvarPng, qr, abrirExterno]) f.mockClear();
    for (let n = 1; n <= 7; n += 1) salvarMesa(db, { id: `m${n}`, lojaId: 'origem', numero: n, nome: null, ativo: true, atualizadoEm: T });
    api = montar();
    await api.entrarOperador('1234');
  });
  afterEach(() => { vi.useRealTimers(); });

  it('sem operador, tudo pede o PIN', async () => {
    const sem = montar();
    for (const c of [sem.minhaLoja(), sem.qrsDasMesas(), sem.catalogoBalcao(), sem.desempenhoBalcao('ultimos_7'), sem.pedidosBalcaoAbertos(),
      sem.abrirCardapioBalcao(), sem.imprimirCartaz(), sem.imprimirQrsDasMesas(), sem.baixarCartaz(),
      sem.configurarMinhaLoja({ configId: 'x', parcial: { lojaOnlineLigada: true } }),
      sem.definirVisibilidade({ visId: 'v', produtoId: 'p', balcao: false }), sem.trocarQrsDasMesas('t', '9999')]) {
      await expect(c).rejects.toThrow(/PIN/);
    }
    expect(salvarPdf).not.toHaveBeenCalled();
  });

  it('o texto do QR do Wi-Fi escapa a barra, o ponto e vírgula, a vírgula, os dois pontos e as aspas', () => {
    expect(textoWifi('Casa', 'abc123')).toBe('WIFI:T:WPA;S:Casa;P:abc123;;');
    expect(textoWifi('Bar;do,Zé', 'a:b\\c"d')).toBe(String.raw`WIFI:T:WPA;S:Bar\;do\,Zé;P:a\:b\\c\"d;;`);
  });

  it('minhaLoja: o endereço, o QR do cardápio, o status do horário e o padrão do cartaz', async () => {
    const d = await api.minhaLoja();
    expect(d).toMatchObject({
      endereco: 'http://192.168.0.10:5000', urlBalcao: 'http://192.168.0.10:5000/cardapio/', qrWifi: null, enderecoMudou: false,
      status: { aberto: true, texto: 'Balcão aberto · hoje 24 horas' },
    });
    expect(d.config.balcao.cartaz.subtitulo).toBe('Aponte a câmera e peça aqui no balcão');
    expect(textosQr).toEqual(['http://192.168.0.10:5000/cardapio/']);
    endereco = null;
    expect(await api.minhaLoja()).toMatchObject({ endereco: null, urlBalcao: null, qrBalcao: null });
  });

  it('o Wi-Fi e o horário pedem o PIN de um gerente; título e subtítulo, o operador muda', async () => {
    const wifi = { balcao: { wifi: { rede: 'Casa', senha: 'abc123' } } };
    await expect(api.configurarMinhaLoja({ configId: 'w0', parcial: wifi })).rejects.toThrow(/gerente/i);
    await expect(api.configurarMinhaLoja({ configId: 'w0', parcial: wifi }, '1234')).rejects.toThrow(/gerente/i);
    const c = await api.configurarMinhaLoja({ configId: 'w1', parcial: wifi }, '9999');
    expect(c.balcao.wifi).toEqual({ rede: 'Casa', senha: 'abc123' });
    const fechado = { 0: { modo: 'fechado' as const, inicio: '08:00', fim: '18:00' } };
    await expect(api.configurarMinhaLoja({ configId: 'h0', parcial: { balcao: { horario: fechado } } })).rejects.toThrow(/gerente/i);
    const c2 = await api.configurarMinhaLoja({ configId: 'c1', parcial: { balcao: { cartaz: { titulo: 'Peça aqui', subtitulo: 'Sem fila' } } } });
    expect(c2.balcao.cartaz).toEqual({ titulo: 'Peça aqui', subtitulo: 'Sem fila' });
    expect(c2.balcao.wifi).toEqual({ rede: 'Casa', senha: 'abc123' });
    // com Wi-Fi, a aba traz o QR dele
    textosQr.length = 0;
    expect((await api.minhaLoja()).qrWifi).not.toBeNull();
    expect(textosQr).toContain('WIFI:T:WPA;S:Casa;P:abc123;;');
  });

  it('o cartaz tem dois QRs com Wi-Fi e um sem; imprimir grava o endereço e o aviso aparece quando ele muda', async () => {
    expect(await api.imprimirCartaz()).toBe('C:/cartaz.pdf');
    const semWifi = salvarPdf.mock.calls[0]![0];
    expect(semWifi.match(/<img class="qr"/g)).toHaveLength(1);
    expect(salvarPdf.mock.calls[0]![1]).toBe('Cartaz do balcão.pdf');
    expect((await api.minhaLoja()).enderecoMudou).toBe(false);

    await api.configurarMinhaLoja({ configId: 'w1', parcial: { balcao: { wifi: { rede: 'Casa', senha: 'abc123' } } } }, '9999');
    await api.imprimirCartaz();
    const comWifi = salvarPdf.mock.calls[1]![0];
    expect(comWifi.match(/<img class="qr"/g)).toHaveLength(2);
    expect(comWifi).toContain('1. Conecte no Wi-Fi');
    expect(comWifi).toContain('2. Peça aqui');
    expect(comWifi).toContain('Peça pelo celular');
    expect(comWifi).toContain('Aponte a câmera e peça aqui no balcão');
    expect(textosQr).toContain('WIFI:T:WPA;S:Casa;P:abc123;;');
    expect(textosQr.filter((t) => t === 'http://192.168.0.10:5000/cardapio/').length).toBeGreaterThanOrEqual(2);

    endereco = 'http://192.168.0.77:5000';
    expect((await api.minhaLoja()).enderecoMudou).toBe(true);
    await api.baixarCartaz();
    expect(salvarPng.mock.calls[0]![1]).toBe('Cartaz do balcão.png');
    expect((await api.minhaLoja()).enderecoMudou).toBe(false);
  });

  it('cancelar o "Salvar como" não grava o endereço impresso', async () => {
    salvarPdf.mockResolvedValueOnce(null as unknown as string);
    expect(await api.imprimirCartaz()).toBeNull();
    endereco = 'http://192.168.0.77:5000';
    expect((await api.minhaLoja()).enderecoMudou).toBe(false);
  });

  it('sem o servidor no ar, o cartaz e os QRs das mesas recusam', async () => {
    endereco = null;
    await expect(api.imprimirCartaz()).rejects.toThrow('Servidor da loja não está no ar');
    await expect(api.qrsDasMesas()).rejects.toThrow('Servidor da loja não está no ar');
    expect(salvarPdf).not.toHaveBeenCalled();
  });

  it('os QRs das mesas levam o token de cada uma; a folha traz 6 por página; trocar pede gerente e muda os tokens', async () => {
    const antes = await api.qrsDasMesas();
    expect(antes.map((m) => m.nome)).toEqual(['Mesa 1', 'Mesa 2', 'Mesa 3', 'Mesa 4', 'Mesa 5', 'Mesa 6', 'Mesa 7']);
    expect(antes[0]!.url).toMatch(/^http:\/\/192\.168\.0\.10:5000\/cardapio\/\?m=[A-Za-z0-9_-]{20,}$/);
    expect(new Set(antes.map((m) => m.url)).size).toBe(7);

    await api.imprimirQrsDasMesas();
    const html = salvarPdf.mock.calls[0]![0];
    expect(html.match(/<section class="folha">/g)).toHaveLength(2);
    expect(html.match(/<img class="qr"/g)).toHaveLength(7);
    expect(html).toContain('Mesa 7');
    expect(html).toContain('Aponte a câmera e peça');
    expect(salvarPdf.mock.calls[0]![1]).toBe('QRs das mesas.pdf');

    await expect(api.trocarQrsDasMesas('t1', '1234')).rejects.toThrow(/gerente/i);
    expect((await api.qrsDasMesas())[0]!.url).toBe(antes[0]!.url);
    await api.trocarQrsDasMesas('t1', '9999');
    const depois = await api.qrsDasMesas();
    expect(depois[0]!.url).not.toBe(antes[0]!.url);
    await api.trocarQrsDasMesas('t1', '9999');
    expect((await api.qrsDasMesas())[0]!.url).toBe(depois[0]!.url);
  });

  it('o catálogo do balcão lista os ativos; o interruptor grava a visibilidade e o produto por peso é marcado', async () => {
    repo.salvarProduto(db, produto('p1', 'Batata Frita'));
    repo.salvarProduto(db, produto('p2', 'Picanha', { ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: 'b1' } } }));
    repo.salvarProduto(db, produto('p3', 'Antigo', { ativo: false }));
    const antes = await api.catalogoBalcao();
    expect(antes.map((i) => [i.nome, i.noBalcao, i.porPeso])).toEqual([['Batata Frita', true, false], ['Picanha', true, true]]);
    await api.definirVisibilidade({ visId: 'v1', produtoId: 'p1', balcao: false });
    await api.definirVisibilidade({ visId: 'v1', produtoId: 'p1', balcao: false });
    expect((await api.catalogoBalcao()).find((i) => i.produtoId === 'p1')).toMatchObject({ noBalcao: false, noOnline: true });
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'cardapio_visibilidade'")!.n).toBe(1);
  });

  it('o desempenho do balcão traz os 7 dias e os pedidos abertos; abrir usa o navegador', async () => {
    const d = await api.desempenhoBalcao('ultimos_7');
    expect(d).toMatchObject({ pedidos: 0, retirados: 0, faturamentoCentavos: 0, ticketCentavos: null, mesas: { pedidos: 0, centavos: 0 } });
    expect(d.porDia).toHaveLength(7);
    expect(await api.pedidosBalcaoAbertos()).toBe(0);
    await api.abrirCardapioBalcao();
    expect(abrirExterno).toHaveBeenCalledWith('http://192.168.0.10:5000/cardapio/');
  });
});

describe('o HTML do cartaz e da folha das mesas', () => {
  it('o texto vem escapado e o PDF não roda scripts', () => {
    const h = htmlCartaz({ titulo: 'Peça <já>', subtitulo: 'A & B', qrBalcao: 'data:image/png;base64,A', qrWifi: null, rede: null });
    expect(h).toContain('Peça &lt;já&gt;');
    expect(h).toContain('A &amp; B');
    expect(h).not.toContain('<script');
    expect(h).toContain('@page { size: A4');
    expect(htmlQrsMesas([{ nome: 'Mesa <1>', qrDataUrl: 'data:image/png;base64,A' }])).toContain('Mesa &lt;1&gt;');
  });
});
