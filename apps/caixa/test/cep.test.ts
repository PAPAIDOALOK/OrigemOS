import { describe, expect, it, vi } from 'vitest';
import { buscarCep } from '../src/main/cep';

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
