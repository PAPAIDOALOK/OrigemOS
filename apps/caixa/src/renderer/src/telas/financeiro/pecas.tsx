import { useEffect, useRef } from 'react';
import { reais } from '@origem/ui';

export function Traco({ d }: { d: string }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

export const TRACOS = {
  entrada: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16V8M8.5 11.5 12 8l3.5 3.5',
  saida: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v8M8.5 12.5 12 16l3.5-3.5',
  carteira: 'M3 7h16v12H3zM3 7l12-4v4M15 13h2',
  tendencia: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  avancar: 'M9 18l6-6-6-6',
  filtro: 'M3 7h10M17 7h4M15 5v4M3 17h4M11 17h10M9 15v4',
  mais: 'M12 5v14M5 12h14',
} as const;

/** Instante ISO → dd/mm/aaaa no dia de São Paulo (o da loja). */
export const dataDoInstante = (iso: string): string => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
/** AAAA-MM-DD → dd/mm/aaaa */
export const dataDoDia = (dia: string): string => dia.split('-').reverse().join('/');
/** "+ R$ 50,00" / "− R$ 40,00" (menos tipográfico, como no resto do Origem) */
export const comSinal = (centavos: number): string => (centavos < 0 ? `− ${reais(-centavos)}` : `+ ${reais(centavos)}`);
/** o valor do card: negativo com o menos tipográfico, sem "+" */
export const valorDoCard = (centavos: number): string => (centavos < 0 ? `− ${reais(-centavos)}` : reais(centavos));

export const NOME_ORIGEM = { caixa: 'Caixa', fiado: 'Fiado', fornecedores: 'Fornecedores', financeiro: 'Financeiro', recorrente: 'Recorrente' } as const;
export function SeloOrigem({ origem }: { origem: keyof typeof NOME_ORIGEM }) {
  return <span className={`fin-selo fin-origem-${origem}`}>{NOME_ORIGEM[origem]}</span>;
}

/** Lê ao montar, quando a chave muda e quando a janela volta a ter foco (sem polling); devolve o "ler de novo". */
export function useRecarregar(carregar: () => Promise<void>, chave: unknown): () => Promise<void> {
  const ref = useRef(carregar);
  ref.current = carregar;
  useEffect(() => {
    void ref.current();
    const aoFocar = () => { void ref.current(); };
    window.addEventListener('focus', aoFocar);
    return () => window.removeEventListener('focus', aoFocar);
  }, [chave]);
  return () => ref.current();
}
