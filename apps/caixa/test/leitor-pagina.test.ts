// @vitest-environment jsdom
// A página do leitor no celular (HTML + JS servidos pelo caixa) rodando no jsdom, com câmera, BarcodeDetector e fetch
// de mentira.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGINA_LEITOR_HTML, PAGINA_LEITOR_JS } from '../src/main/leitorPagina';

type Resp = { status: number; corpo: unknown };
let respostas: Resp[];
let fetchMock: ReturnType<typeof vi.fn>;

function abrir(hash = '#t=TOKEN_abc-123') {
  window.history.replaceState(null, '', `/leitor${hash}`);
  const corpo = /<body>([\s\S]*)<\/body>/.exec(PAGINA_LEITOR_HTML)![1]!;
  document.body.innerHTML = corpo;
  new Function(PAGINA_LEITOR_JS)();
}
const resultado = () => document.getElementById('resultado')!;
const esperar = () => vi.advanceTimersByTimeAsync(0);
const corpoDe = (i: number) => JSON.parse((fetchMock.mock.calls[i]![1] as RequestInit).body as string) as { codigo: string; comandoId: string };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
  localStorage.clear();
  respostas = [];
  fetchMock = vi.fn(async () => {
    const r = respostas.shift() ?? { status: 200, corpo: { numero: 123, de: 'novo', para: 'em_preparo', texto: 'Pedido 123 → Em preparo' } };
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.corpo };
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  delete (window as { BarcodeDetector?: unknown }).BarcodeDetector;
  document.body.innerHTML = '';
});

describe('celular sem BarcodeDetector', () => {
  it('mostra o campo do número; Avançar manda o código com o token no Authorization e mostra o resultado grande', async () => {
    abrir();
    const form = document.getElementById('manual')!;
    expect(form.hidden).toBe(false);
    expect((document.getElementById('camera') as HTMLVideoElement).hidden).toBe(true);
    expect(form.textContent).toContain('Este celular não lê código de barras pela câmera. Digite o número do pedido.');
    // o token sai da barra de endereço e fica guardado no celular
    expect(location.hash).toBe('');
    expect(localStorage.getItem('origem.leitor.token')).toBe('TOKEN_abc-123');

    (document.getElementById('numero') as HTMLInputElement).value = '123';
    form.querySelector('button')!.click();
    await esperar();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('/api/leitor/avancar');
    expect((init.headers as Record<string, string>)['authorization']).toBe('Bearer TOKEN_abc-123');
    expect(corpoDe(0).codigo).toBe('123');
    expect(corpoDe(0).comandoId).toMatch(/^[0-9a-f-]{32,36}$/);
    expect(resultado().textContent).toBe('Pedido 123 → Em preparo');
    expect(resultado().className).toBe('ok');
  });

  it('erro do caixa aparece no lugar do resultado; 401 para o leitor', async () => {
    abrir();
    respostas.push({ status: 422, corpo: { erro: 'Pedido 9 não encontrado' } });
    (document.getElementById('numero') as HTMLInputElement).value = '9';
    document.getElementById('manual')!.querySelector('button')!.click();
    await esperar();
    expect([resultado().textContent, resultado().className]).toEqual(['Pedido 9 não encontrado', 'erro']);

    respostas.push({ status: 401, corpo: { erro: 'QR code inválido — leia de novo no caixa' } });
    (document.getElementById('numero') as HTMLInputElement).value = '9';
    document.getElementById('manual')!.querySelector('button')!.click();
    await esperar();
    expect(resultado().textContent).toBe('QR code inválido — leia de novo no caixa');
    expect(document.getElementById('manual')!.hidden).toBe(true);
  });

  it('texto que não é número não vai ao caixa', async () => {
    abrir();
    (document.getElementById('numero') as HTMLInputElement).value = 'abc';
    document.getElementById('manual')!.querySelector('button')!.click();
    await esperar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(resultado().textContent).toBe('Digite só os números do pedido');
  });

  it('aberto sem token (nem no QR nem guardado): avisa para ler o QR de novo', () => {
    abrir('');
    expect(resultado().textContent).toBe('QR code inválido — leia de novo no caixa');
    expect(document.getElementById('manual')!.hidden).toBe(true);
  });

  it('reaberto depois sem o fragmento: usa o token guardado no celular', async () => {
    localStorage.setItem('origem.leitor.token', 'GUARDADO');
    abrir('');
    (document.getElementById('numero') as HTMLInputElement).value = '5';
    document.getElementById('manual')!.querySelector('button')!.click();
    await esperar();
    expect(((fetchMock.mock.calls[0]![1] as RequestInit).headers as Record<string, string>)['authorization']).toBe('Bearer GUARDADO');
  });
});

describe('celular com BarcodeDetector', () => {
  it('abre a câmera traseira, lê CODE128 sem parar e ignora o mesmo código por 3 s', async () => {
    let leituras: { rawValue: string }[][] = [];
    const formatos = vi.fn();
    (window as { BarcodeDetector?: unknown }).BarcodeDetector = Object.assign(
      function BarcodeDetector(this: unknown, o: unknown) {
        formatos(o);
        return { detect: async () => leituras.shift() ?? [] };
      },
      { getSupportedFormats: async () => ['qr_code', 'code_128'] },
    );
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] }));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
    HTMLMediaElement.prototype.play = vi.fn(async () => {});

    leituras = [[{ rawValue: '000123' }], [{ rawValue: '000123' }], [{ rawValue: 'texto' }]];
    abrir();
    await esperar();
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' }, audio: false });
    expect(formatos).toHaveBeenCalledWith({ formats: ['code_128'] });
    expect(document.getElementById('manual')!.hidden).toBe(true);
    expect((document.getElementById('camera') as HTMLVideoElement).hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(1000); // várias leituras do mesmo código
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(corpoDe(0).codigo).toBe('000123');
    expect(resultado().textContent).toBe('Pedido 123 → Em preparo');

    await vi.advanceTimersByTimeAsync(3000);
    leituras = [[{ rawValue: '000123' }]];
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledTimes(2); // depois de 3 s, o mesmo papel conta de novo
    leituras = [[{ rawValue: '000124' }]];
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(corpoDe(1).comandoId).not.toBe(corpoDe(2).comandoId);
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  });

  it('BarcodeDetector sem CODE128: mostra o campo', async () => {
    (window as { BarcodeDetector?: unknown }).BarcodeDetector = Object.assign(function () { return {}; }, { getSupportedFormats: async () => ['qr_code'] });
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: vi.fn() }, configurable: true });
    abrir();
    await esperar();
    expect(document.getElementById('manual')!.hidden).toBe(false);
    delete (navigator as { mediaDevices?: unknown }).mediaDevices;
  });
});
