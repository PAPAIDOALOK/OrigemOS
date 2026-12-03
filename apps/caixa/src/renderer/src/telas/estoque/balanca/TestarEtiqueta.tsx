import { useId, useState } from 'react';
import { lerEtiqueta, pesoPorValor, precoPorPeso, promocaoVigente, textoDoPeso, type Balanca, type Produto } from '@origem/core';
import { reais } from '../../formato';

/** O preço do quilo que o caixa usa agora: o da promoção vigente, senão o de balcão. */
function precoKgAgora(p: Produto): number {
  return promocaoVigente(p.promocao, new Date().toISOString()) ? p.promocao!.precoCentavos : p.precoCentavos;
}

/** O resultado do teste: o produto com peso e preço (ou o valor da etiqueta), o motivo do erro, ou que não é de balança. */
function resultado(codigo: string, balancas: Balanca[], produtos: readonly Produto[]) {
  const l = lerEtiqueta(codigo, balancas, produtos);
  if (l === null) return <p className="bal-teste erro-teste" role="status">Não é etiqueta de balança</p>;
  if (!l.ok) return <p className="bal-teste erro-teste" role="status">{l.motivo}</p>;
  const p = produtos.find((x) => x.id === l.produtoId)!;
  return (
    <div className="bal-teste ok" role="status">
      <strong>{p.nome}</strong>
      {l.tipo === 'peso' ? (
        <>
          <span>{textoDoPeso(l.valor, precoKgAgora(p))}</span>
          <strong className="bal-teste-valor">{reais(precoPorPeso(precoKgAgora(p), l.valor))}</strong>
        </>
      ) : (
        <>
          {p.precoCentavos > 0 && <span>{textoDoPeso(pesoPorValor(l.valor, p.precoCentavos), p.precoCentavos)}</span>}
          <strong className="bal-teste-valor">{`Valor ${reais(l.valor)}`}</strong>
        </>
      )}
    </div>
  );
}

/** Testar uma etiqueta: o mesmo leitor do caixa (`lerEtiqueta`) com as balanças e os produtos de agora. */
export function TestarEtiqueta({ balancas, produtos }: { balancas: Balanca[]; produtos: readonly Produto[] }) {
  const id = useId();
  const [codigo, setCodigo] = useState('');
  return (
    <section className="bal-cartao" aria-labelledby={`${id}-t`}>
      <h3 id={`${id}-t`} className="bal-secao-titulo">Testar uma etiqueta</h3>
      <p className="bal-ajuda">Bipe ou digite o código de uma etiqueta impressa. O teste usa o mesmo leitor do caixa, então o que ele mostrar aqui é o que vai acontecer lá.</p>
      <input className="bal-codigo" aria-label="Código da etiqueta" inputMode="numeric" autoComplete="off" placeholder="2000101003502"
        value={codigo} onChange={(e) => setCodigo(e.target.value)} />
      {codigo.trim() !== '' && resultado(codigo, balancas, produtos)}
    </section>
  );
}
