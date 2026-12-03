import { pesoDigitadoEmGramas, precoPorPeso, promocaoVigente, textoDoItemPorPeso, textoDoPeso, type Produto } from '@origem/core';
import { reais } from './formato';
import { BOTAO } from './estilo';

export type UnidadePeso = 'g' | 'kg';
/** O que está escrito em "Quanto pesou?" e em que unidade. */
export interface PesoDigitado { texto: string; unidade: UnidadePeso }

export const PESO_VAZIO: PesoDigitado = { texto: '', unidade: 'kg' };

/** O que foi digitado, em gramas inteiras ("0,679" ou "0.679" kg → 679; "679" g → 679). NaN se vazio ou inválido. */
export function gramasDigitadas(p: PesoDigitado): number {
  return pesoDigitadoEmGramas(p.texto, p.unidade);
}

/** Acima disto (50 kg), o peso pede confirmação antes de lançar: um erro de digitação não vira uma venda enorme. */
export const PESO_PEDE_CONFIRMACAO_GRAMAS = 50_000;

/** "Confirmar 60 kg?" */
export const textoConfirmarPeso = (gramas: number): string => `Confirmar ${textoDasGramas(gramas, 'kg')} kg?`;

/** Gramas escritas na unidade: 679 → "0,679" (kg) ou "679" (g). */
export function textoDasGramas(gramas: number, unidade: UnidadePeso): string {
  return unidade === 'kg'
    ? (gramas / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3, useGrouping: false })
    : String(gramas);
}

/** O preço do quilo que vale agora: o da promoção vigente, senão o de balcão (como o servidor cobra). */
export function precoDoQuilo(p: Produto, em = new Date().toISOString()): number {
  return promocaoVigente(p.promocao, em) ? p.promocao!.precoCentavos : p.precoCentavos;
}

/**
 * O texto do peso de um item ("0,679 kg × R$ 59,90/kg"): pelo retrato, se tem (item já lançado); senão (item que
 * ainda vai ser enviado), pelo preço do quilo de agora. Item que não é por peso: ''.
 */
export function textoPeso(
  i: { pesoGramas?: number; produtoId: string; retrato?: Parameters<typeof textoDoItemPorPeso>[0]['retrato'] }, produtos: Map<string, Produto>,
): string {
  if (i.pesoGramas === undefined) return '';
  if (i.retrato) return textoDoItemPorPeso(i, produtos) ?? '';
  const p = produtos.get(i.produtoId);
  return textoDoPeso(i.pesoGramas, p ? precoDoQuilo(p) : 0);
}

/**
 * "Quanto pesou?": o campo do peso com g | kg (kg de saída; trocar converte o número), o preço do quilo ("R$ 59,90/kg")
 * e o preço do peso, calculado na hora.
 */
export function QuantoPesou({ precoKgCentavos, valor, aoMudar, autoFocus = false }: {
  precoKgCentavos: number; valor: PesoDigitado; aoMudar: (v: PesoDigitado) => void; autoFocus?: boolean;
}) {
  const gramas = gramasDigitadas(valor);
  const trocar = (u: UnidadePeso) => {
    if (u === valor.unidade) return;
    aoMudar({ texto: Number.isNaN(gramas) ? valor.texto : textoDasGramas(gramas, u), unidade: u });
  };
  return (
    <fieldset className="opcoes quanto-pesou">
      <legend>Quanto pesou?</legend>
      <div className="quanto-pesou-campo" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input type="text" aria-label="Peso" inputMode="decimal" autoComplete="off" placeholder={valor.unidade === 'kg' ? '0,000' : '0'}
          style={BOTAO} autoFocus={autoFocus} value={valor.texto} onChange={(e) => aoMudar({ ...valor, texto: e.target.value })} />
        {(['g', 'kg'] as const).map((u) => (
          <button key={u} type="button" style={BOTAO} aria-pressed={u === valor.unidade} className={u === valor.unidade ? 'ativa' : ''}
            onClick={() => trocar(u)}>{u}</button>
        ))}
      </div>
      <p className="quanto-pesou-kg" style={{ margin: '8px 0 0', color: 'var(--apagado)' }}>{`${reais(precoKgCentavos)}/kg`}</p>
      {gramas > 0 && <p className="quanto-pesou-preco">Preço: <output aria-label="Preço">{reais(precoPorPeso(precoKgCentavos, gramas))}</output></p>}
    </fieldset>
  );
}
