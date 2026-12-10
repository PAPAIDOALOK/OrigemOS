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

/** O que o Nominatim devolveu para o endereço: o ponto no mapa e o nome do lugar. */
export interface Localizacao { lat: number; lng: number; rotulo: string }

export const USER_AGENT = 'OrigemCaixa/1.0';

/**
 * Procura o endereço no Nominatim (OpenStreetMap) e devolve o primeiro resultado, ou null se não achar. Só o texto do
 * endereço vai na consulta, com um User-Agent genérico. Falha de rede, resposta ruim ou demora viram "Sem internet".
 */
export async function geocodificar(consulta: string, fetchFn: typeof fetch = globalThis.fetch, tempoMs = 8000): Promise<Localizacao | null> {
  const q = consulta.trim();
  if (q === '') return null;
  const controle = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => { controle.abort(); rejeitar(new Error(MSG_SEM_INTERNET)); }, tempoMs);
  });
  let lista: unknown;
  try {
    lista = await Promise.race([
      (async () => {
        const r = await fetchFn(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`,
          { signal: controle.signal, headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'pt-BR' } },
        );
        if (!r.ok) throw new Error(MSG_SEM_INTERNET);
        return (await r.json()) as unknown;
      })(),
      limite,
    ]);
  } catch {
    throw new Error(MSG_SEM_INTERNET);
  } finally {
    clearTimeout(timer);
  }
  if (!Array.isArray(lista)) throw new Error(MSG_SEM_INTERNET);
  const p = lista[0] as { lat?: unknown; lon?: unknown; display_name?: unknown } | undefined;
  const lat = Number(p?.lat);
  const lng = Number(p?.lon);
  if (!p || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, rotulo: typeof p.display_name === 'string' ? p.display_name : q };
}

/** O endereço (ou o CEP) da loja vira um ponto no mapa: o CEP passa pelo ViaCEP e o endereço pelo Nominatim. Null se não achar. */
export async function localizarEndereco(texto: string, fetchFn: typeof fetch = globalThis.fetch): Promise<Localizacao | null> {
  const t = texto.trim();
  if (t === '') throw new Error('Informe o endereço ou o CEP da loja');
  if (/^\d{5}-?\d{3}$/.test(t)) {
    const e = await buscarCep(t, fetchFn);
    const achado = await geocodificar([e.rua, e.bairro, e.cidade, e.uf].filter(Boolean).join(', '), fetchFn);
    return achado ?? (e.cidade ? geocodificar(`${e.cidade}, ${e.uf}`, fetchFn) : null);
  }
  return geocodificar(t, fetchFn);
}
