import type { Balanca } from '@origem/core';

/** Traços dos ícones da aba Balança (24×24, só contorno, como os do Estoque). */
const TRACOS = {
  balanca: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z',
  joinha: 'M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.1 21H7',
  olho: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  barras: 'M4 5v14M7 5v14M10 5v14M14 5v14M17 5v14M20 5v14',
  baixar: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  subir: 'M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  seta: 'M6 15l6-6 6 6',
  mais: 'M12 5v14M5 12h14',
} as const;

export function IconeBal({ nome }: { nome: keyof typeof TRACOS }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={TRACOS[nome]} /></svg>;
}

/** Os três tipos, com os textos dos cartões do print. */
export const TIPOS: readonly { id: Balanca['tipo']; titulo: string; texto: string; icone: 'barras' | 'olho' }[] = [
  { id: 'peso', titulo: 'Imprime etiqueta com o peso', texto: 'O código de barras carrega quanto pesou. O caixa lê e multiplica pelo preço daqui.', icone: 'barras' },
  { id: 'preco', titulo: 'Imprime etiqueta com o preço', texto: 'O código de barras carrega o total em reais. O caixa lê e cobra aquilo.', icone: 'barras' },
  { id: 'visor', titulo: 'Só mostra o peso no visor', texto: 'Sem etiqueta. No caixa, tocar no item pergunta o peso, e quem digita é o operador.', icone: 'olho' },
];
export const tituloDoTipo = (t: Balanca['tipo']): string => TIPOS.find((x) => x.id === t)!.titulo;

export const PREFIXOS: readonly string[] = ['2', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29'];
export const textoPrefixo = (p: string): string => (p === '2' ? '2 (qualquer)' : p);

/** Uma parte do desenho da etiqueta: os dígitos, o rótulo embaixo e o tom (prefixo e verificador apagados). */
export interface ParteEtiqueta { digitos: string; rotulo: string; tom: 'apagado' | 'produto' | 'valor' }

/**
 * O desenho da etiqueta, como no print: os números grandes em cima, cada um com o traço e o rótulo embaixo. Os números
 * vêm todos antes dos rótulos (grade de 4 colunas), então o texto do desenho começa com o código inteiro.
 */
export function DesenhoEtiqueta({ partes, rotulo, pequeno = false }: { partes: readonly ParteEtiqueta[]; rotulo: string; pequeno?: boolean }) {
  return (
    <div className={`bal-etiqueta${pequeno ? ' pequeno' : ''}`} role="img" aria-label={rotulo}>
      {partes.map((p, k) => <span key={`d${k}`} className={`bal-dig ${p.tom}`}>{p.digitos}</span>)}
      {partes.map((p, k) => <span key={`r${k}`} className={`bal-rot ${p.tom}`}>{p.rotulo}</span>)}
    </div>
  );
}
