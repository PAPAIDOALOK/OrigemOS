import { useState } from 'react';
import { MSG_NOME_COMANDA, type ItemLancadoEntrada } from '@origem/core';
import { reais } from '@origem/ui';
import type { Alvo } from './api';

export const MAX_UNIDADES = 30;
export const MAX_OBSERVACAO = 140;

/** Uma linha da sacola: o item como o `LancarItem` produz, o texto das escolhas e o preço de uma unidade (promoção e acréscimos). */
export interface LinhaSacola { item: ItemLancadoEntrada; nome: string; detalhe: string; unitCentavos: number }

export const totalDaSacola = (linhas: readonly LinhaSacola[]): number => linhas.reduce((t, l) => t + l.unitCentavos * l.item.quantidade, 0);
export const unidadesDaSacola = (linhas: readonly LinhaSacola[]): number => linhas.reduce((t, l) => t + l.item.quantidade, 0);

/** Só o item simples (sem sabores nem partes de combo) muda de quantidade aqui; os outros se refazem no produto. */
const quantidadeLivre = (i: ItemLancadoEntrada): boolean => i.sabores === undefined && (i.escolhasCombo ?? null) === null;

const aparar = (t: string): string => t.trim().replace(/\s+/g, ' ');

/**
 * A sacola. `alvo` é do QR (o balcão pede o nome aqui); sem ele (a loja online) o nome fica para o Finalizar. `rotulo` é o
 * texto do botão e `bloqueio`, quando vem, desabilita o botão e diz por quê ("Loja fechada agora").
 */
export function Sacola({ linhas, alvo, enviando, erro, aoMudar, aoEnviar, rotulo = 'Enviar pedido', bloqueio = null }: {
  linhas: LinhaSacola[]; alvo?: Alvo; enviando: boolean; erro: string | null;
  aoMudar: (l: LinhaSacola[]) => void;
  aoEnviar: (contato: { nome: string; telefone: string }) => void;
  rotulo?: string; bloqueio?: string | null;
}) {
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [erroNome, setErroNome] = useState<string | null>(null);
  if (linhas.length === 0) return null;

  const unidades = unidadesDaSacola(linhas);
  const trocar = (id: string, f: (i: ItemLancadoEntrada) => ItemLancadoEntrada) =>
    aoMudar(linhas.map((l) => (l.item.id === id ? { ...l, item: f(l.item) } : l)));

  function enviar() {
    if (alvo?.tipo === 'balcao') {
      const n = [...aparar(nome)].length;
      if (n < 1 || n > 40) { setErroNome(MSG_NOME_COMANDA); return; }
    }
    setErroNome(null);
    aoEnviar({ nome: aparar(nome), telefone: telefone.trim() });
  }

  return (
    <section className="sacola" aria-label="Sacola">
      <h2>Sua sacola</h2>
      <ul className="sacola-itens">
        {linhas.map((l) => (
          <li key={l.item.id} className="sacola-linha">
            <div className="sacola-topo">
              <span className="sacola-nome">{l.item.quantidade}x {l.nome}</span>
              <span className="sacola-preco">{reais(l.unitCentavos * l.item.quantidade)}</span>
            </div>
            {l.detalhe && <p className="sacola-detalhe">{l.detalhe}</p>}
            <input type="text" className="campo" aria-label={`Observação de ${l.nome}`} placeholder="Observação (opcional)"
              maxLength={MAX_OBSERVACAO} value={l.item.observacao ?? ''}
              onChange={(e) => trocar(l.item.id, (i) => ({ ...i, observacao: e.target.value }))} />
            <div className="sacola-acoes">
              {quantidadeLivre(l.item) && (
                <div className="quantidade">
                  <button type="button" aria-label={`Menos ${l.nome}`} disabled={l.item.quantidade <= 1}
                    onClick={() => trocar(l.item.id, (i) => ({ ...i, quantidade: i.quantidade - 1 }))}>−</button>
                  <output aria-label={`Quantidade de ${l.nome}`}>{l.item.quantidade}</output>
                  <button type="button" aria-label={`Mais ${l.nome}`} disabled={unidades >= MAX_UNIDADES}
                    onClick={() => trocar(l.item.id, (i) => ({ ...i, quantidade: i.quantidade + 1 }))}>+</button>
                </div>
              )}
              <button type="button" className="link" aria-label={`Tirar ${l.nome}`}
                onClick={() => aoMudar(linhas.filter((x) => x.item.id !== l.item.id))}>Tirar</button>
            </div>
          </li>
        ))}
      </ul>
      <p className="sacola-total"><span>Total</span> <strong>{reais(totalDaSacola(linhas))}</strong></p>
      {alvo?.tipo === 'balcao' && (
        <div className="contato">
          <label>Seu nome
            <input type="text" className="campo" autoComplete="given-name" value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label>Celular (opcional)
            <input type="tel" className="campo" inputMode="tel" autoComplete="tel" maxLength={20} value={telefone} onChange={(e) => setTelefone(e.target.value)} />
          </label>
        </div>
      )}
      {erroNome && <p className="erro" role="alert">{erroNome}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {bloqueio && <p className="erro" role="status">{bloqueio}</p>}
      <button type="button" className="primario grande" disabled={enviando || bloqueio !== null} onClick={enviar}>
        {enviando ? 'Enviando…' : rotulo}
      </button>
    </section>
  );
}
