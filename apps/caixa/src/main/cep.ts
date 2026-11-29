import type { Endereco } from '@origem/core';

export const MSG_SEM_INTERNET = 'Sem internet: preencha o endereço à mão';

interface RespostaViaCep {
  erro?: boolean | string; logradouro?: string; complemento?: string; bairro?: string; localidade?: string; uf?: string;
}

/**
 * Consulta o ViaCEP. Só o CEP vai na consulta (nenhum dado do cliente). Falha de rede, resposta ruim ou demora além de
 * `tempoMs` viram "Sem internet"; CEP que não existe vira "CEP não encontrado".
 */
export async function buscarCep(cep: string, fetchFn: typeof fetch = globalThis.fetch, tempoMs = 5000): Promise<Endereco> {
  const digitos = cep.replace(/\D/g, '');
  if (digitos.length !== 8) throw new Error('CEP inválido');

  const controle = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => { controle.abort(); rejeitar(new Error(MSG_SEM_INTERNET)); }, tempoMs);
  });
  let dados: RespostaViaCep;
  try {
    dados = await Promise.race([
      (async () => {
        const r = await fetchFn(`https://viacep.com.br/ws/${digitos}/json/`, { signal: controle.signal });
        if (!r.ok) throw new Error(MSG_SEM_INTERNET);
        return (await r.json()) as RespostaViaCep;
      })(),
      limite,
    ]);
  } catch {
    throw new Error(MSG_SEM_INTERNET);
  } finally {
    clearTimeout(timer);
  }
  if (typeof dados !== 'object' || dados === null) throw new Error(MSG_SEM_INTERNET);
  if (dados.erro === true || dados.erro === 'true') throw new Error('CEP não encontrado');
  const t = (v: unknown): string => (typeof v === 'string' ? v : '');
  return {
    cep: digitos, rua: t(dados.logradouro), numero: '', complemento: t(dados.complemento), bairro: t(dados.bairro),
    cidade: t(dados.localidade), uf: t(dados.uf), referencia: '',
  };
}
