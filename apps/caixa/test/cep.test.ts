import { describe, expect, it, vi } from 'vitest';
import { buscarCep, geocodificar, localizarEndereco } from '../src/main/cep';

const resposta = (corpo: unknown, ok = true) => ({ ok, json: async () => corpo }) as Response;
const viacep = {
  cep: '01310-100', logradouro: 'Avenida Paulista', complemento: 'lado ímpar', bairro: 'Bela Vista', localidade: 'São Paulo', uf: 'SP',
};

describe('buscarCep', () => {
  it('consulta só o CEP no ViaCEP e devolve o endereço', async () => {
    const falso = vi.fn(async () => resposta(viacep));
    const e = await buscarCep('01310-100', falso as unknown as typeof fetch);
    expect(falso).toHaveBeenCalledTimes(1);
    expect((falso.mock.calls[0] as unknown[])[0]).toBe('https://viacep.com.br/ws/01310100/json/');
    expect(e).toEqual({
      cep: '01310100', rua: 'Avenida Paulista', numero: '', complemento: 'lado ímpar', bairro: 'Bela Vista',
      cidade: 'São Paulo', uf: 'SP', referencia: '',
    });
  });

  it('CEP com menos ou mais de 8 dígitos é inválido, sem consultar', async () => {
    const falso = vi.fn();
    await expect(buscarCep('1234567', falso as unknown as typeof fetch)).rejects.toThrow('CEP inválido');
    await expect(buscarCep('', falso as unknown as typeof fetch)).rejects.toThrow('CEP inválido');
    expect(falso).not.toHaveBeenCalled();
  });

  it('{erro:true} é CEP não encontrado', async () => {
    const falso = async () => resposta({ erro: true });
    await expect(buscarCep('99999999', falso as unknown as typeof fetch)).rejects.toThrow('CEP não encontrado');
  });

  it('rede que falha, resposta ruim e demora viram "Sem internet"', async () => {
    const msg = 'Sem internet: preencha o endereço à mão';
    await expect(buscarCep('01310100', (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch)).rejects.toThrow(msg);
    await expect(buscarCep('01310100', (async () => resposta({}, false)) as unknown as typeof fetch)).rejects.toThrow(msg);
    await expect(buscarCep('01310100', (async () => ({ ok: true, json: async () => { throw new Error('x'); } })) as unknown as typeof fetch))
      .rejects.toThrow(msg);
    const lento = ((_u: string, init?: RequestInit) => new Promise((_ok, no) => {
      init?.signal?.addEventListener('abort', () => no(new DOMException('abortado', 'AbortError')));
    })) as unknown as typeof fetch;
    await expect(buscarCep('01310100', lento, 20)).rejects.toThrow(msg);
  });

  it('demora mesmo se o fetch ignorar o sinal de cancelamento', async () => {
    const teimoso = (() => new Promise(() => {})) as unknown as typeof fetch;
    await expect(buscarCep('01310100', teimoso, 20)).rejects.toThrow('Sem internet: preencha o endereço à mão');
  });
});

const achado = [{ lat: '-23.5614', lon: '-46.6559', display_name: 'Avenida Paulista, São Paulo' }];

describe('geocodificar (Nominatim)', () => {
  it('manda só o endereço, com User-Agent genérico, e devolve o primeiro ponto', async () => {
    const falso = vi.fn(async (_u: string, _i?: RequestInit) => resposta(achado));
    const l = await geocodificar('Avenida Paulista, 1000', falso as unknown as typeof fetch);
    expect(l).toEqual({ lat: -23.5614, lng: -46.6559, rotulo: 'Avenida Paulista, São Paulo' });
    const [url, init] = falso.mock.calls[0]!;
    expect(url).toBe('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=Avenida%20Paulista%2C%201000');
    expect((init!.headers as Record<string, string>)['User-Agent']).toBe('OrigemCaixa/1.0');
  });

  it('lista vazia é "não achou" (null); texto vazio nem consulta', async () => {
    expect(await geocodificar('Lugar nenhum', (async () => resposta([])) as unknown as typeof fetch)).toBeNull();
    const falso = vi.fn();
    expect(await geocodificar('  ', falso as unknown as typeof fetch)).toBeNull();
    expect(falso).not.toHaveBeenCalled();
  });

  it('rede, resposta ruim e lixo viram "Sem internet"', async () => {
    const msg = 'Sem internet: preencha o endereço à mão';
    await expect(geocodificar('x', (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch)).rejects.toThrow(msg);
    await expect(geocodificar('x', (async () => resposta([], false)) as unknown as typeof fetch)).rejects.toThrow(msg);
    await expect(geocodificar('x', (async () => resposta({ erro: 1 })) as unknown as typeof fetch)).rejects.toThrow(msg);
    expect(await geocodificar('x', (async () => resposta([{ lat: 'abc', lon: '1' }])) as unknown as typeof fetch)).toBeNull();
  });
});

describe('localizarEndereco', () => {
  it('o CEP passa pelo ViaCEP e a rua pelo Nominatim', async () => {
    const urls: string[] = [];
    const falso = async (u: string) => { urls.push(u); return u.includes('viacep') ? resposta(viacep) : resposta(achado); };
    const l = await localizarEndereco('01310-100', falso as unknown as typeof fetch);
    expect(l?.lat).toBe(-23.5614);
    expect(urls[0]).toContain('viacep.com.br/ws/01310100');
    expect(decodeURIComponent(urls[1]!)).toContain('q=Avenida Paulista, Bela Vista, São Paulo, SP');
  });

  it('endereço escrito vai direto ao Nominatim; vazio é recusado', async () => {
    const urls: string[] = [];
    const falso = async (u: string) => { urls.push(u); return resposta(achado); };
    await localizarEndereco('Rua A, 10, Santos', falso as unknown as typeof fetch);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('nominatim.openstreetmap.org');
    await expect(localizarEndereco(' ', falso as unknown as typeof fetch)).rejects.toThrow('Informe o endereço ou o CEP da loja');
  });
});
