import { useRef, useState } from 'react';
import type { Endereco } from '@origem/core';
import { msgErro } from '@origem/ui';

const soDigitos = (t: string): string => t.replace(/\D/g, '');

/** 01001000 → 01001-000, formatando enquanto digita. */
export const fmtCep = (cep: string): string => {
  const d = soDigitos(cep).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

const ENDERECO_VAZIO: Endereco = { cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', referencia: '' };

/**
 * Endereço de um cadastro (cliente, fornecedor) com a busca de CEP: com 8 dígitos pergunta ao caixa e preenche rua,
 * bairro, cidade e UF; se outro CEP foi digitado no meio tempo, a resposta antiga é ignorada. `montar` devolve o endereço
 * limpo (sem espaços, UF maiúscula, CEP só dígitos) ou null quando está todo em branco.
 */
export function useEnderecoComCep(inicial: Endereco | null | undefined) {
  const [end, setEnd] = useState<Endereco>(() => {
    const e = { ...ENDERECO_VAZIO, ...(inicial ?? {}) };
    return { ...e, cep: fmtCep(e.cep) };
  });
  const [avisoCep, setAvisoCep] = useState<string | null>(null);
  const cepPedido = useRef('');

  const mudarEnd = (campo: keyof Endereco, valor: string) => setEnd((e) => ({ ...e, [campo]: valor }));

  async function mudarCep(valor: string) {
    const cep = fmtCep(valor);
    mudarEnd('cep', cep);
    setAvisoCep(null);
    const d = soDigitos(cep);
    if (d.length !== 8 || d === cepPedido.current) return;
    cepPedido.current = d;
    try {
      const achado = await window.api.buscarCep(d);
      if (cepPedido.current !== d) return; // já digitaram outro CEP
      setEnd((e) => ({
        ...e,
        rua: achado.rua || e.rua, bairro: achado.bairro || e.bairro, cidade: achado.cidade || e.cidade, uf: achado.uf || e.uf,
      }));
    } catch (err) {
      if (cepPedido.current === d) { setAvisoCep(msgErro(err)); cepPedido.current = ''; }
    }
  }

  function montar(): Endereco | null {
    const t = (s: string): string => s.trim();
    const endereco: Endereco = {
      cep: soDigitos(end.cep), rua: t(end.rua), numero: t(end.numero), complemento: t(end.complemento), bairro: t(end.bairro),
      cidade: t(end.cidade), uf: t(end.uf).toUpperCase(), referencia: t(end.referencia),
    };
    return Object.values(endereco).some((v) => v !== '') ? endereco : null;
  }

  return { end, mudarEnd, mudarCep, avisoCep, montar };
}
