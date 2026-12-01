import { useEffect, useState } from 'react';
import type { Insumo, Saldo } from '@origem/core';
import { fmtNum, msgErro, textoSaldo } from '../formato';
import { SubAbas } from './BarraEstoque';

const SUBABAS = ['Tudo', 'Produtos', 'Insumos', 'Fabricação própria', 'Balança'] as const;
type SubAba = (typeof SUBABAS)[number];

const EPSILON = 1e-9;

export type Situacao = 'zerado' | 'abaixo' | 'no-minimo';
const ORDEM: Record<Situacao, number> = { zerado: 0, abaixo: 1, 'no-minimo': 2 };
const ROTULO: Record<Situacao, string> = { zerado: 'Zerado', abaixo: 'Abaixo do mínimo', 'no-minimo': 'No mínimo' };

/**
 * Situação do insumo frente ao mínimo do cadastro. Só entra quem está ativo e tem mínimo (> 0):
 * zerado = saldo ≤ 0; abaixo = 0 < saldo < mínimo; no mínimo = saldo = mínimo (com folga de 1e-9). Garrafa conta as fechadas, como o mínimo do cadastro.
 */
export function situacaoDoInsumo(i: Insumo, s: Saldo | undefined): Situacao | null {
  if (!i.ativo || !(i.estoqueMinimo > 0)) return null;
  const saldo = s?.principal ?? 0;
  if (saldo <= 0) return 'zerado';
  // fração de ponto flutuante (1,9999999999 contra 2) conta como igual
  if (Math.abs(saldo - i.estoqueMinimo) <= EPSILON) return 'no-minimo';
  return saldo < i.estoqueMinimo ? 'abaixo' : null;
}

interface Item { insumo: Insumo; saldo: Saldo | undefined; situacao: Situacao }

/** Aba Precisa de atenção: o que atingiu o mínimo do cadastro, na ordem em que pede ação (zerados, abaixo, no mínimo). */
export function AbaAtencao() {
  const [subaba, setSubaba] = useState<SubAba>('Tudo');
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([window.api.listarInsumos(), window.api.saldos()]).then(
      ([is, ss]) => {
        if (!vivo) return;
        const saldos = new Map(ss.map((s) => [s.insumoId, s]));
        const lista: Item[] = [];
        for (const insumo of is) {
          const saldo = saldos.get(insumo.id);
          const situacao = situacaoDoInsumo(insumo, saldo);
          if (situacao) lista.push({ insumo, saldo, situacao });
        }
        lista.sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || a.insumo.nome.localeCompare(b.insumo.nome, 'pt-BR'));
        setItens(lista);
      },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, []);

  // o mínimo só existe nos insumos do Origem: as outras sub-abas ficam sem itens
  const lista = subaba === 'Tudo' || subaba === 'Insumos' ? (itens ?? []) : [];
  const conta = (s: Situacao) => lista.filter((it) => it.situacao === s).length;

  return (
    <div className="est-atencao">
      <SubAbas rotulo="Itens" opcoes={SUBABAS} valor={subaba} aoMudar={setSubaba} />
      <div className="est-atencao-linha">
        <p className="est-atencao-texto">O que atingiu o mínimo definido no cadastro, na ordem em que pede ação.</p>
        <select className="est-corte" aria-label="Corte" defaultValue="minimo">
          <option value="minimo">Mínimo do cadastro</option>
        </select>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="est-resumo">
        {(['zerado', 'abaixo', 'no-minimo'] as const).map((s) => (
          <div key={s} className={`est-resumo-cartao ${s}`} role="group" aria-label={ROTULO[s]}>
            <span className="est-resumo-rotulo">{ROTULO[s]}</span>
            <strong>{conta(s)}</strong>
            <span className="est-resumo-un">itens</span>
          </div>
        ))}
      </div>
      {itens !== null && lista.length === 0 ? (
        <div className="est-vazio est-ok">Nada precisa de atenção agora: nenhum item no piso.</div>
      ) : (
        <ul className="est-atencao-lista">
          {lista.map(({ insumo, saldo, situacao }) => (
            <li key={insumo.id} className={`est-atencao-item ${situacao}`}>
              <span className="est-atencao-nome">{insumo.nome}</span>
              <span className="est-atencao-saldo">{textoSaldo(insumo, saldo)}</span>
              <span className="est-apagado">{`Mínimo ${fmtNum(insumo.estoqueMinimo)}`}</span>
              <span className={`est-selo${situacao === 'no-minimo' ? ' neutro' : ''}`}>{ROTULO[situacao]}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="est-nota">Item sem mínimo definido não entra pelo mínimo. Use o corte por quantidade acima para vê-lo, ou defina o mínimo na edição do item.</p>
    </div>
  );
}
