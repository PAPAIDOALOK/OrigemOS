import type { ReactNode } from 'react';
import { num, reais } from '../../formato';
import { Icone } from '../fabricacao/Receita';

export type UnidadeQtd = 'g' | 'kg';

/** Gramas em kg para ler: 1500 → "1,5"; 679 → "0,679". */
export const textoKg = (gramas: number): string =>
  (gramas / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3, useGrouping: false });

/** O que foi digitado em "quantos?" em gramas inteiras (NaN se vazio ou inválido). */
export function gramasDe(texto: string, unidade: UnidadeQtd): number {
  if (texto.trim() === '') return NaN;
  const v = num(texto);
  if (!Number.isFinite(v)) return NaN;
  return Math.round(unidade === 'kg' ? v * 1000 : v);
}

/** Gramas escritas na unidade da tela ("" para zero). */
export const textoNaUnidade = (gramas: number, unidade: UnidadeQtd): string =>
  gramas <= 0 ? '' : unidade === 'kg' ? textoKg(gramas) : String(gramas);

/** Centavos como o campo mostra para editar: 4990 → "49,90". */
export const reaisParaCampo = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

/** "Falta o nome, o valor pago e o preço do quilo" (como o rodapé do print). */
export function textoFalta(itens: readonly string[]): string | null {
  if (itens.length === 0) return null;
  const lista = itens.length === 1 ? itens[0]! : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
  return `Falta ${lista}`;
}

/** Cabeça de seção do print: o título grande e o subtítulo apagado na mesma linha. */
export function CabecaSecao({ id, titulo, sub }: { id: string; titulo: string; sub: string }) {
  return <h4 id={id} className="pp-secao">{titulo}<span className="pp-secao-sub">{sub}</span></h4>;
}

/** A quantidade: − | quantos? | g kg | +. Anda de 1 kg (ou 100 g); trocar a unidade converte o número. */
export function Quantos({ texto, unidade, aoMudar }: {
  texto: string; unidade: UnidadeQtd; aoMudar: (texto: string, unidade: UnidadeQtd) => void;
}) {
  const atual = gramasDe(texto, unidade);
  const base = Number.isNaN(atual) ? 0 : atual;
  const passo = unidade === 'kg' ? 1000 : 100;
  const trocar = (u: UnidadeQtd) => {
    if (u === unidade) return;
    aoMudar(Number.isNaN(atual) ? texto : textoNaUnidade(atual, u), u);
  };
  return (
    <div className="pp-quantos">
      <button type="button" className="pp-mais-menos" aria-label="Menos" onClick={() => aoMudar(textoNaUnidade(Math.max(0, base - passo), unidade), unidade)}>−</button>
      <input aria-label="quantos?" placeholder="quantos?" inputMode="decimal" value={texto} onChange={(e) => aoMudar(e.target.value, unidade)} />
      <span className="pp-unidades">
        {(['g', 'kg'] as const).map((u) => (
          <button key={u} type="button" aria-pressed={u === unidade} className={u === unidade ? 'ativa' : ''} onClick={() => trocar(u)}>{u}</button>
        ))}
      </span>
      <button type="button" className="pp-mais-menos" aria-label="Mais" onClick={() => aoMudar(textoNaUnidade(base + passo, unidade), unidade)}>+</button>
    </div>
  );
}

/** Uma linha de preço com a chave: Balcão (kg) ligado; Loja online e Atacado desligados, em construção. */
export function LinhaPreco({ rotulo, chave, ligada, desligadaTitulo, children }: {
  rotulo: string; chave: string; ligada: boolean; desligadaTitulo?: string; children: ReactNode;
}) {
  return (
    <div className="pp-linha-preco">
      <input type="checkbox" role="switch" className="pp-chave" aria-label={chave} checked={ligada} disabled readOnly title={desligadaTitulo} />
      <span className={ligada ? 'pp-rotulo-preco' : 'pp-rotulo-preco desligado'}>{rotulo}</span>
      {children}
    </div>
  );
}

/**
 * As duas prévias do print: o card do catálogo (selo `Por quilo`, foto, "Fora do ar") e o perfil do produto (nome,
 * nº ao salvar, quanto entra no estoque, o preço por kg).
 */
export function PreviasPorPeso({ nome, precoKg, gramas, novo }: {
  nome: string; precoKg: number | null; gramas: number | null; novo: boolean;
}) {
  const nomeOuVazio = nome.trim() || 'Sem nome ainda';
  const preco = precoKg !== null && precoKg > 0 ? `${reais(precoKg)}/kg · fora do ar` : 'Sem preço · fora do ar';
  return (
    <div className="pp-previas">
      <section className="pp-previa-bloco" aria-label="Assim aparece no catálogo">
        <p className="fab-rotulo">Assim aparece no catálogo</p>
        <div className="fab-previa">
          <span className="fab-previa-foto">
            <span className="fab-previa-selo">Por quilo</span>
            <Icone nome="imagem" />
          </span>
          {nome.trim() && <span className="fab-previa-nome">{nome.trim()}</span>}
          <span className="fab-previa-status">Fora do ar</span>
        </div>
      </section>
      <section className="pp-previa-bloco" aria-label="Assim aparece no perfil do produto">
        <p className="fab-rotulo">Assim aparece no perfil do produto</p>
        <div className="pp-perfil">
          <div className="pp-perfil-topo">
            <span className="pp-perfil-foto"><Icone nome="imagem" /></span>
            <div>
              <p className="pp-perfil-nome">{nomeOuVazio}</p>
              {novo && (
                <span className="pp-chips">
                  <span className="pp-chip">nº ao salvar</span>
                  <span className="pp-chip estoque">{gramas !== null && gramas > 0 ? `${textoKg(gramas)} kg em estoque` : 'Sem estoque'}</span>
                </span>
              )}
            </div>
          </div>
          <div className="pp-perfil-preco">
            <span>Por quilo</span>
            <span className="pp-perfil-aviso">{preco}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
