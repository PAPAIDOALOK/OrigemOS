import { useEffect, useState } from 'react';
import type { Produto } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { usePagina } from '../../casca/navegacao';
import { ErroTela } from '../comum';
import { centavosParaCampo, lerPromocao, paraCampoData, Seletor, Traco, TRACOS } from './pecas';

/**
 * Novo / Editar preço promocional (print `loja.360giro.com.br_promocoes_preco.png`): o produto, o "de" (preço de hoje)
 * e o "por", início e fim; à direita, como fica na vitrine. Salvar muda só a promoção do produto (`salvarProduto`).
 */
export function EditorPrecoPromocional({ produto, aoCancelar, aoSalvar }: {
  produto: Produto | null; aoCancelar: () => void; aoSalvar: () => void;
}) {
  usePagina(produto ? 'Editar preço promocional' : 'Novo preço promocional', aoCancelar);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [escolhido, setEscolhido] = useState<Produto | null>(produto);
  const [por, setPor] = useState(produto?.promocao ? centavosParaCampo(produto.promocao.precoCentavos) : '');
  const [inicio, setInicio] = useState(paraCampoData(produto?.promocao?.inicio ?? null));
  const [fim, setFim] = useState(paraCampoData(produto?.promocao?.fim ?? null));
  const [seletor, setSeletor] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (produto) return; // editando: o produto já veio
    let vivo = true;
    window.api.listarProdutos()
      .then((ps) => { if (vivo) setProdutos(ps); })
      .catch((e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [produto]);

  const promocao = escolhido ? lerPromocao(escolhido.precoCentavos, por, inicio, fim) : 'Escolha o produto';
  const falta = typeof promocao === 'string' ? promocao : null;

  /** relê o produto na hora de salvar e muda só a promoção (outra tela pode ter mudado nome, preço, ficha...) */
  async function gravar(base: Produto, novaPromocao: Produto['promocao']) {
    setSalvando(true);
    setErro(null);
    try {
      const atual = (await window.api.buscarProduto(base.id)) ?? base;
      await window.api.salvarProduto({ ...atual, promocao: novaPromocao, atualizadoEm: new Date().toISOString() });
      aoSalvar();
    } catch (e) {
      setErro(msgErro(e));
      setSalvando(false);
    }
  }
  const salvar = () => {
    if (salvando || !escolhido || typeof promocao !== 'object') return;
    void gravar(escolhido, promocao);
  };
  const remover = () => {
    if (salvando || !produto) return;
    void gravar(produto, null);
  };

  const porCentavos = typeof promocao === 'object' ? promocao.precoCentavos : null;
  return (
    <div className="promo-editor">
      <div className="promo-editor-corpo promo-editor-corpo-largo">
        <div className="promo-editor-principal">
          <section className="promo-cartao">
            <h3 className="promo-cartao-titulo promo-titulo-icone"><Traco d={TRACOS.combo} /><span className="promo-passo-numero">1</span>Produto</h3>
            <p className="promo-texto">Qualquer item do catálogo. As abas separam a origem.</p>
            {escolhido ? (
              <div className="promo-linha">
                <span className="promo-linha-nome">{escolhido.nome}<span className="promo-apagado">{escolhido.categoria}</span></span>
                {!produto && <button type="button" onClick={() => setSeletor(true)}>Trocar</button>}
              </div>
            ) : (
              <button type="button" className="promo-adicionar" onClick={() => setSeletor(true)}>+ Escolher produto · clique para escolher</button>
            )}
          </section>

          <section className="promo-cartao">
            <h3 className="promo-cartao-titulo promo-titulo-icone"><Traco d={TRACOS.etiqueta} /><span className="promo-passo-numero">2</span>Preço promocional</h3>
            <p className="promo-texto">O preço que vale na vitrine, no caixa e na loja enquanto a promoção estiver ativa.</p>
            <div className="promo-promocao">
              <label className="promo-rotulo-campo">De (R$)
                <input className="promo-campo" readOnly value={escolhido ? centavosParaCampo(escolhido.precoCentavos) : ''} />
              </label>
              <label className="promo-rotulo-campo">Por (R$)
                <input className="promo-campo" inputMode="decimal" placeholder="0,00" value={por} onChange={(e) => setPor(e.target.value)} />
              </label>
            </div>
            <div className="promo-vigencia">
              <label className="promo-rotulo-campo">Início
                <input className="promo-campo" type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </label>
              <label className="promo-rotulo-campo">Fim
                <input className="promo-campo" type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
              </label>
            </div>
          </section>

          <ErroTela erro={erro} />
          <div className="promo-editor-rodape">
            <span className="promo-apagado" role="status">{falta}</span>
            <div className="promo-botoes">
              <button type="button" onClick={aoCancelar}>Cancelar</button>
              {produto && <button type="button" className="promo-perigo" disabled={salvando} onClick={remover}>Remover promoção</button>}
              <button type="button" className="primario" disabled={falta !== null || salvando} onClick={salvar}>Salvar promoção</button>
            </div>
          </div>
        </div>

        <aside className="promo-previa" aria-label="Como fica na vitrine">
          <span className="promo-rotulo">COMO FICA NA VITRINE</span>
          {!escolhido ? <p className="promo-vazio">Escolha o produto pra ver.</p> : (
            <div className="promo-card">
              <div className="promo-card-corpo">
                <strong>{escolhido.nome}</strong>
                <span className="promo-apagado">{escolhido.categoria}</span>
                {porCentavos !== null ? (
                  <span><s className="promo-apagado">{reais(escolhido.precoCentavos)}</s> <span className="promo-card-preco">{reais(porCentavos)}</span></span>
                ) : <span className="promo-card-preco">{reais(escolhido.precoCentavos)}</span>}
              </div>
            </div>
          )}
          <p className="promo-apagado promo-nota">Mesma leitura no caixa, no celular e na loja pública.</p>
        </aside>
      </div>

      {seletor && (
        <Seletor titulo="Escolher produto" itens={produtos.filter((p) => p.ativo && !p.ficha.combinacao)} categoria={(p) => p.categoria}
          detalhe={(p) => (p.promocao ? `${reais(p.precoCentavos)} · já em oferta` : reais(p.precoCentavos))}
          aoFechar={() => setSeletor(false)}
          aoEscolher={(p) => {
            setEscolhido(p);
            // já em oferta: começa da promoção que ele tem
            if (p.promocao) {
              setPor(centavosParaCampo(p.promocao.precoCentavos));
              setInicio(paraCampoData(p.promocao.inicio));
              setFim(paraCampoData(p.promocao.fim));
            }
            setSeletor(false);
          }} />
      )}
    </div>
  );
}
