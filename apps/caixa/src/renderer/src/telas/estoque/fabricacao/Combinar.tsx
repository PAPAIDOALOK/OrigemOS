import { useEffect, useId, useState } from 'react';
import { precoMinimoDaCombinacao, type Produto } from '@origem/core';
import { msgErro, reais } from '../../formato';
import './fabricacao.css';

/**
 * A vista Combinar da aba Fabricação própria (print inventory_aba=fabricacao&ver=combinar): o banner "O que é Combinar"
 * com o `+ Nova combinação`, e a lista das combinações (nome, partes, categorias, o "a partir de" e Editar), ou o estado
 * vazio. O topo (Voltar para fabricados / Fabricar produto) fica no Estoque.
 */
export function Combinar({ aoNova, aoEditar }: { aoNova: () => void; aoEditar: (id: string) => void }) {
  const id = useId();
  const [produtos, setProdutos] = useState<Produto[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.listarProdutos()).then(
      (ps) => { if (vivo) setProdutos(ps); },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, []);

  const combinacoes = (produtos ?? []).filter((p) => p.ficha.combinacao)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const aPartirDe = (p: Produto): string => {
    const m = precoMinimoDaCombinacao(p.ficha.combinacao!, produtos ?? []);
    return m === null ? '' : `a partir de ${reais(m)}`;
  };

  return (
    <div className="cmb-vista">
      <section className="cmb-oque" aria-labelledby={`${id}-oque`}>
        <span className="cmb-meia" aria-hidden="true" />
        <div className="cmb-oque-texto">
          <h4 id={`${id}-oque`}>O que é Combinar</h4>
          <p>Cadastrar um produto novo feito de produtos que você já tem: as duas metades da pizza, as bolas do sorvete, os acompanhamentos da marmita. Você monta a embalagem e os opcionais como em qualquer cadastro; a receita é a única coisa que vem dos sabores escolhidos na hora da venda.</p>
        </div>
        <button type="button" className="primario" onClick={aoNova}>+ Nova combinação</button>
      </section>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {produtos === null ? null : combinacoes.length === 0 ? (
        <div className="est-vazio cmb-vazio">
          <strong>Nenhuma combinação ainda</strong>
          <p>Crie a primeira e ela aparece no caixa e na loja online como um card, na categoria que você escolher.</p>
          <button type="button" className="primario" onClick={aoNova}>Criar a primeira combinação</button>
        </div>
      ) : (
        <ul className="cmb-lista" aria-label="Combinações">
          {combinacoes.map((p) => {
            const c = p.ficha.combinacao!;
            return (
              <li key={p.id} className={p.ativo ? '' : 'inativo'}>
                <span className="cmb-lista-nome">{p.nome}{!p.ativo && <span className="est-selo neutro">Inativo</span>}</span>
                <span className="cmb-lista-info">{`${c.partes} partes · ${c.categorias.join(', ')}`}</span>
                <span className="cmb-lista-preco">{aPartirDe(p)}</span>
                <button type="button" className="fab-secundario" onClick={() => aoEditar(p.id)}>Editar</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
