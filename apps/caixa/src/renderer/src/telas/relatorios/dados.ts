import { useEffect, useRef, useState } from 'react';
import type { FormaPagamento, PeriodoEscolhido } from '@origem/core';
import { msgErro } from '@origem/ui';

const fmtDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});
const fmtHora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hour12: false });

/** Instante ISO → "05/12/2026 17:00" no relógio da loja (America/Sao_Paulo). */
export const dataHora = (iso: string): string => fmtDataHora.format(new Date(iso)).replace(',', '');
/** Instante ISO → "17:00" no relógio da loja. */
export const hora = (iso: string): string => fmtHora.format(new Date(iso));
/** AAAA-MM-DD → dd/mm/aaaa */
export const dataDoDia = (dia: string): string => dia.split('-').reverse().join('/');
/** centésimos de ponto percentual → "55,56%" (null: "—") */
export const percentual = (centesimos: number | null): string =>
  (centesimos === null ? '—' : `${(centesimos / 100).toFixed(2).replace('.', ',')}%`);

export const NOME_FORMA: Record<FormaPagamento, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', fiado: 'Fiado' };

/** Minutos → "12 min" ou "1h 05min" (de 60 em diante); null: "—". */
export const tempo = (minutos: number | null): string => {
  if (minutos === null) return '—';
  if (minutos < 60) return `${minutos} min`;
  return `${Math.floor(minutos / 60)}h ${String(minutos % 60).padStart(2, '0')}min`;
};

/** Valor ÷ total em centésimos de ponto percentual (12,5% = 1250); null sem total. */
export const centesimosDe = (valor: number, total: number): number | null => (total === 0 ? null : Math.round((valor * 10000) / total));

/** "N registro(s)", como no print. */
export const registros = (n: number): string => `${n} registro(s)`;

/**
 * Os dados de uma aba para o período escolhido: lê ao montar e quando o período muda. A resposta de um período velho
 * que chega depois não toma o lugar da do novo, e os dados do período anterior somem assim que o período muda (até o
 * novo chegar, `dados` é null): nada de mostrar ou exportar números velhos com o nome do período novo. `versao`: mudar
 * lê de novo (ex.: depois de salvar as taxas), com a mesma regra.
 */
export function useRelatorio<T>(
  ler: (p: PeriodoEscolhido) => Promise<T>, escolhido: PeriodoEscolhido, versao = 0,
): { dados: T | null; erro: string | null } {
  const [lido, setLido] = useState<{ chave: string; dados: T } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const lerRef = useRef(ler);
  lerRef.current = ler;
  const periodo = JSON.stringify(escolhido);
  const chave = `${periodo}#${versao}`;
  useEffect(() => {
    let vivo = true;
    setErro(null);
    Promise.resolve().then(() => lerRef.current(JSON.parse(periodo) as PeriodoEscolhido))
      .then((d) => { if (vivo) setLido({ chave, dados: d }); }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [chave, periodo]);
  return { dados: lido !== null && lido.chave === chave ? lido.dados : null, erro };
}
