import { useState } from 'react';
import { normalize, type Insumo } from '@origem/core';
import type { LinhaInsumo } from './combinacaoTela';

/**
 * A lista de embalagens ou de utensílios da Nova combinação: cada linha é um insumo × quantidade (1 por unidade), com o
 * "×" para tirar; o botão tracejado abre a escolha entre os insumos ativos que ainda não estão em nenhuma das duas listas.
 * `nome`: "embalagem" / "utensílio" (vai nos rótulos: "Quantidade da embalagem Pote", "Tirar utensílio Garfo").
 */
export function InsumosDaCombinacao({ nome, artigo, rotuloLista, vazio, linhas, ocupados, insumos, aoAdicionar, aoMudar, aoTirar }: {
  nome: string; artigo: 'da' | 'do'; rotuloLista: string; vazio: string; linhas: readonly LinhaInsumo[];
  /** insumos já na tela (embalagens e utensílios): não aparecem na escolha */
  ocupados: ReadonlySet<string>; insumos: Map<string, Insumo>;
  aoAdicionar: (insumoId: string) => void; aoMudar: (chave: number, quantidade: string) => void; aoTirar: (l: LinhaInsumo) => void;
}) {
  const [escolhendo, setEscolhendo] = useState(false);
  const [busca, setBusca] = useState('');
  const termo = normalize(busca.trim());
  const candidatos = [...insumos.values()]
    .filter((i) => i.ativo && !ocupados.has(i.id) && (termo === '' || normalize(i.nome).includes(termo)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  return (
    <>
      {linhas.length === 0 ? <p className="fab-ajuda">{vazio}</p> : (
        <ul className="fab-ingredientes cmb-insumos" aria-label={rotuloLista}>
          {linhas.map((l) => {
            const i = insumos.get(l.insumoId);
            const n = i?.nome ?? l.insumoId;
            return (
              <li key={l.chave}>
                <span className="fab-ing-nome">{n}</span>
                <span className="fab-com-unidade">
                  <input aria-label={`Quantidade ${artigo} ${nome} ${n}`} inputMode="decimal" className="fab-numero fab-numero-p" placeholder="1"
                    value={l.quantidade} onChange={(e) => aoMudar(l.chave, e.target.value)} />
                  <span>{i?.tipo === 'garrafa' ? 'ml' : i?.unidade ?? ''}</span>
                </span>
                <button type="button" className="fab-tirar" aria-label={`Tirar ${nome} ${n}`} onClick={() => aoTirar(l)}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      {escolhendo ? (
        <div className="fab-escolha">
          <input aria-label={`Buscar ${nome}`} placeholder="Nome do insumo" value={busca} autoFocus onChange={(e) => setBusca(e.target.value)} />
          {candidatos.length === 0 ? <p className="fab-ajuda">Nenhum insumo para escolher.</p> : (
            <ul aria-label={`Escolher ${nome}`}>
              {candidatos.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => { aoAdicionar(i.id); setEscolhendo(false); setBusca(''); }}>{i.nome}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <button type="button" className="fab-adicionar cmb-adicionar" onClick={() => setEscolhendo(true)}>{`+ Adicionar ${nome}`}</button>
      )}
    </>
  );
}
