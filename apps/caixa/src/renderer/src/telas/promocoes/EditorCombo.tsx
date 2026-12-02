import { useEffect, useState } from 'react';
import {
  daParaMontar, economiaCombo, nomeAutomaticoCombo, parseReais, precoAvulsoCombo, validarCombo,
  type Combo, type Insumo, type Produto, type Saldo,
} from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { usePagina } from '../../casca/navegacao';
import { ErroTela } from '../comum';
import { textoDisponivel } from './AbaCombos';
import { centavosParaCampo, lerPromocao, LinhaQuantidade, paraCampoData, Seletor } from './pecas';

export const CATEGORIA_COMBO = 'Combos e kits';
type Passo = 1 | 2 | 3;
type Linha = { id: string; quantidade: number };

function Passos({ passo }: { passo: Passo }) {
  const nomes = ['Os produtos', 'Nome e preço', 'Imagem'] as const;
  return (
    <ol className="promo-passos" aria-label="Passos">
      {nomes.map((n, k) => {
        const numero = (k + 1) as Passo;
        const estado = numero < passo ? 'feito' : numero === passo ? 'atual' : 'depois';
        return (
          <li key={n} className={`promo-passo promo-passo-${estado}`} aria-current={estado === 'atual' ? 'step' : undefined}>
            <span className="promo-passo-rotulo">
              <span className="promo-passo-numero" aria-hidden="true">{estado === 'feito' ? '✓' : numero}</span>{n}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Soma 1 na linha do id (ou cria com 1). */
const somar = (linhas: Linha[], id: string): Linha[] => (linhas.some((l) => l.id === id)
  ? linhas.map((l) => (l.id === id ? { ...l, quantidade: l.quantidade + 1 } : l))
  : [...linhas, { id, quantidade: 1 }]);

/**
 * Novo combo / Editar combo (prints `loja.360giro.com.br_promocoes_combo_novo*.png`): 3 passos (os produtos, nome e
 * preço, imagem) com a pré-visualização do card à direita. Salvar grava o combo como produto (`salvarProduto`).
 */
export function EditorCombo({ combo, aoCancelar, aoSalvar }: { combo: Produto | null; aoCancelar: () => void; aoSalvar: () => void }) {
  usePagina(combo ? 'Editar combo' : 'Novo combo', aoCancelar);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [saldos, setSaldos] = useState<Map<string, Saldo>>(new Map());
  const [passo, setPasso] = useState<Passo>(1);
  const [componentes, setComponentes] = useState<Linha[]>(() => combo?.combo?.componentes.map((c) => ({ id: c.produtoId, quantidade: c.quantidade })) ?? []);
  const [utensilios, setUtensilios] = useState<Linha[]>(() => combo?.combo?.utensilios.map((u) => ({ id: u.insumoId, quantidade: u.quantidade })) ?? []);
  const [nome, setNome] = useState(combo?.nome ?? '');
  /** o nome foi digitado (ou é o do combo salvo): o automático não passa por cima */
  const [nomeProprio, setNomeProprio] = useState(combo !== null);
  const [categoria, setCategoria] = useState(combo?.categoria ?? CATEGORIA_COMBO);
  const [preco, setPreco] = useState(combo ? centavosParaCampo(combo.precoCentavos) : '');
  const [comPromo, setComPromo] = useState(combo?.promocao != null);
  const [promoPreco, setPromoPreco] = useState(combo?.promocao ? centavosParaCampo(combo.promocao.precoCentavos) : '');
  const [promoInicio, setPromoInicio] = useState(combo?.promocao ? paraCampoData(combo.promocao.inicio) : '');
  const [promoFim, setPromoFim] = useState(combo?.promocao ? paraCampoData(combo.promocao.fim) : '');
  const [seletor, setSeletor] = useState<'produto' | 'utensilio' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [ps, is, ss] = await Promise.all([window.api.listarProdutos(), window.api.listarInsumos(), window.api.saldos()]);
        if (!vivo) return;
        setProdutos(ps);
        setInsumos(is);
        setSaldos(new Map(ss.map((s) => [s.insumoId, s])));
      } catch (e) {
        if (vivo) setErro(msgErro(e));
      }
    })();
    return () => { vivo = false; };
  }, []);

  const porId = new Map(produtos.map((p) => [p.id, p]));
  const insumoPorId = new Map(insumos.map((i) => [i.id, i]));
  const composicao: Combo = {
    componentes: componentes.map((c) => ({ produtoId: c.id, quantidade: c.quantidade })),
    utensilios: utensilios.map((u) => ({ insumoId: u.id, quantidade: u.quantidade })),
  };
  const id = combo?.id ?? 'novo';
  const precoCentavos = preco.trim() === '' ? null : parseReais(preco);
  const rascunho: Produto = {
    // lojaId vazio no combo novo: o main grava com a loja dele
    id, lojaId: combo?.lojaId ?? '', nome: nome.trim(), categoria: categoria.trim() || CATEGORIA_COMBO, precoCentavos: precoCentavos ?? 0,
    codigo: combo?.codigo ?? null, faixasPreco: combo?.faixasPreco ?? [], ficha: combo?.ficha ?? { fixos: [], grupos: [] },
    combo: composicao, promocao: null, ativo: combo?.ativo ?? true, atualizadoEm: combo?.atualizadoEm ?? '',
  };

  // passo 1: o que impede avançar (a regra do core; poucos produtos ganha o texto do print)
  const unidades = componentes.reduce((t, c) => t + c.quantidade, 0);
  let faltaPasso1: string | null = null;
  if (unidades < 2) faltaPasso1 = 'Escolha pelo menos 2 produtos';
  else {
    try { validarCombo(rascunho, porId); } catch (e) { faltaPasso1 = msgErro(e); }
  }

  // passo 2
  const promocao = comPromo
    ? lerPromocao(precoCentavos, promoPreco, promoInicio, promoFim, 'O preço promocional precisa ser menor que o do combo') : null;
  const faltaPasso2 = !nome.trim() ? 'Falta o nome do combo'
    : precoCentavos === null || !(precoCentavos > 0) ? 'Falta o preço do combo'
    : typeof promocao === 'string' ? promocao : null;

  const avulso = precoAvulsoCombo(rascunho, porId);
  const economia = economiaCombo(rascunho, porId);
  const disp = componentes.length === 0 ? 0 : daParaMontar(composicao, porId, insumoPorId, saldos);

  function irParaNomeEPreco() {
    // nome automático só com componentes, e só enquanto a pessoa não escreveu o dela
    if (!nomeProprio && componentes.length > 0) {
      const outros = produtos.filter((p) => p.id !== combo?.id).map((p) => p.nome);
      setNome(nomeAutomaticoCombo(composicao.componentes, porId, outros));
    }
    setPasso(2);
  }

  async function salvar() {
    if (salvando || faltaPasso1 || faltaPasso2) return;
    setSalvando(true);
    setErro(null);
    try {
      // editando: relê o combo e muda só o que este editor edita (outra tela pode ter mudado código, ficha, ativo...)
      const atual = combo ? await window.api.buscarProduto(combo.id) : undefined;
      const p: Produto = {
        ...(atual ?? rascunho),
        id: combo?.id ?? crypto.randomUUID(),
        nome: rascunho.nome, categoria: rascunho.categoria, precoCentavos: rascunho.precoCentavos, combo: rascunho.combo,
        promocao: typeof promocao === 'object' ? promocao : null,
        atualizadoEm: new Date().toISOString(),
      };
      await window.api.salvarProduto(p);
      aoSalvar();
    } catch (e) {
      setErro(msgErro(e));
      setSalvando(false);
    }
  }

  // inativos também entram (um combo pode levar um item que não se vende avulso), marcados `inativo`; combo não entra, nem
  // combinação (meio a meio): o item do combo não leva os sabores, e a baixa sairia errada
  const escolhiveis = produtos.filter((p) => !p.combo && !p.ficha.combinacao && p.id !== combo?.id);
  return (
    <div className="promo-editor">
      <Passos passo={passo} />
      <div className="promo-editor-corpo">
        <div className="promo-editor-principal">
          {passo === 1 && (
            <section className="promo-cartao">
              <h3 className="promo-cartao-titulo">O que vai no combo</h3>
              <p className="promo-texto">Escolha o item nas abas e adicione. Na venda, cada item sai do estoque dele.</p>
              {componentes.length === 0 ? (
                <p className="promo-vazio">Nenhum item ainda. Um combo precisa de pelo menos 2.</p>
              ) : (
                <ul className="promo-linhas" aria-label="Itens do combo">
                  {componentes.map((c) => {
                    const p = porId.get(c.id);
                    return (
                      <LinhaQuantidade key={c.id} nome={p?.nome ?? 'Produto removido'} detalhe={p ? reais(p.precoCentavos) : undefined}
                        quantidade={c.quantidade}
                        aoMudar={(q) => setComponentes((cs) => cs.map((x) => (x.id === c.id ? { ...x, quantidade: q } : x)))}
                        aoRemover={() => setComponentes((cs) => cs.filter((x) => x.id !== c.id))} />
                    );
                  })}
                </ul>
              )}
              <button type="button" className="promo-adicionar" onClick={() => setSeletor('produto')}>+ Adicionar item · clique para escolher</button>
              <div className="promo-utensilios">
                <span className="promo-rotulo">UTENSÍLIOS · VÃO JUNTO, SEM PREÇO</span>
                <p className="promo-apagado">A sacola, o guardanapo, a colher: o que acompanha o combo e sai do estoque quando vai.</p>
                {utensilios.length > 0 && (
                  <ul className="promo-linhas" aria-label="Utensílios">
                    {utensilios.map((u) => (
                      <LinhaQuantidade key={u.id} nome={insumoPorId.get(u.id)?.nome ?? 'Insumo removido'} quantidade={u.quantidade}
                        detalhe={insumoPorId.get(u.id)?.unidade}
                        aoMudar={(q) => setUtensilios((us) => us.map((x) => (x.id === u.id ? { ...x, quantidade: q } : x)))}
                        aoRemover={() => setUtensilios((us) => us.filter((x) => x.id !== u.id))} />
                    ))}
                  </ul>
                )}
                <button type="button" className="promo-adicionar promo-adicionar-pequeno" onClick={() => setSeletor('utensilio')}>+ Adicionar utensílio</button>
              </div>
            </section>
          )}

          {passo === 2 && (
            <>
              <section className="promo-cartao">
                <h3 className="promo-cartao-titulo">Nome do combo</h3>
                <input className="promo-campo" aria-label="Nome do combo" placeholder="Como você chama este combo (ex.: Pacotinho Misto)"
                  value={nome} onChange={(e) => { setNome(e.target.value); setNomeProprio(true); }} />
                <label className="promo-rotulo-campo">Categoria
                  <input className="promo-campo" value={categoria} onChange={(e) => setCategoria(e.target.value)} />
                </label>
              </section>
              <section className="promo-cartao">
                <h3 className="promo-cartao-titulo">Preço de venda</h3>
                <label className="promo-rotulo-campo">Preço do combo (R$)
                  <input className="promo-campo promo-campo-curto" inputMode="decimal" placeholder="0,00" value={preco} onChange={(e) => setPreco(e.target.value)} />
                </label>
                {avulso !== null && (
                  <p className="promo-comparacao">
                    {precoCentavos === null || !(precoCentavos > 0) ? `avulso ${reais(avulso)}`
                      : `avulso ${reais(avulso)} · no combo ${reais(precoCentavos)} · `
                        + (economia !== null && economia > 0 ? `economiza ${reais(economia)}` : 'sem economia')}
                  </p>
                )}
                <label className="promo-marcar">
                  <input type="checkbox" checked={comPromo} onChange={(e) => setComPromo(e.target.checked)} />Preço promocional com data
                </label>
                {comPromo && (
                  <div className="promo-promocao">
                    <label className="promo-rotulo-campo">Preço promocional (R$)
                      <input className="promo-campo" inputMode="decimal" placeholder="0,00" value={promoPreco} onChange={(e) => setPromoPreco(e.target.value)} />
                    </label>
                    <label className="promo-rotulo-campo">Início
                      <input className="promo-campo" type="datetime-local" value={promoInicio} onChange={(e) => setPromoInicio(e.target.value)} />
                    </label>
                    <label className="promo-rotulo-campo">Fim
                      <input className="promo-campo" type="datetime-local" value={promoFim} onChange={(e) => setPromoFim(e.target.value)} />
                    </label>
                  </div>
                )}
              </section>
            </>
          )}

          {passo === 3 && (
            <section className="promo-cartao">
              <h3 className="promo-cartao-titulo">Imagem do combo</h3>
              <p className="promo-texto">Dois caminhos: a IA monta a arte com os itens do combo, ou você envia uma foto pronta.</p>
              <p className="promo-em-construcao">Em construção: criar com IA e enviar foto chegam numa próxima versão. Dá para salvar o combo sem imagem.</p>
            </section>
          )}

          <ErroTela erro={erro} />
          <div className="promo-editor-rodape">
            <span className="promo-apagado" role="status">{passo === 1 ? faltaPasso1 : passo === 2 ? faltaPasso2 : null}</span>
            <div className="promo-botoes">
              {passo === 1 ? <button type="button" onClick={aoCancelar}>Cancelar</button>
                : <button type="button" onClick={() => { setErro(null); setPasso((p) => (p - 1) as Passo); }}>Voltar</button>}
              {passo === 1 && <button type="button" className="primario" disabled={faltaPasso1 !== null} onClick={irParaNomeEPreco}>Avançar →</button>}
              {passo === 2 && <button type="button" className="primario" disabled={faltaPasso2 !== null} onClick={() => setPasso(3)}>Avançar →</button>}
              {passo === 3 && <button type="button" className="primario" disabled={salvando} onClick={() => void salvar()}>Salvar combo</button>}
            </div>
          </div>
        </div>

        <aside className="promo-previa" aria-label="Pré-visualização do card">
          <span className="promo-rotulo">PRÉ-VISUALIZAÇÃO DO CARD</span>
          <div className="promo-card">
            <div className="promo-card-foto" aria-hidden="true">
              <svg className="icone" viewBox="0 0 24 24"><path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01" /></svg>
            </div>
            <div className="promo-card-corpo">
              <strong>{nome.trim() || 'Combo (pré-visualização)'}</strong>
              <span className="promo-apagado">{categoria.trim() || CATEGORIA_COMBO}</span>
              <span className={disp === 0 ? 'promo-esgotado-texto' : 'promo-apagado'}>{textoDisponivel(Number.isFinite(disp) ? disp : null)}</span>
              <span className="promo-card-preco">{reais(precoCentavos ?? 0)}</span>
            </div>
          </div>
          <p className="promo-apagado promo-nota">O "disp." é quanto dá pra montar: o item que menos tem manda.</p>
        </aside>
      </div>

      {seletor === 'produto' && (
        <Seletor titulo="Escolher produto" itens={escolhiveis} categoria={(p) => p.categoria}
          detalhe={(p) => (p.ativo ? reais(p.precoCentavos) : `${reais(p.precoCentavos)} · inativo`)}
          aoFechar={() => setSeletor(null)}
          aoEscolher={(p) => { setComponentes((cs) => somar(cs, p.id)); setSeletor(null); }} />
      )}
      {seletor === 'utensilio' && (
        <Seletor titulo="Escolher utensílio" itens={insumos.filter((i) => i.ativo)} detalhe={(i) => i.unidade}
          aoFechar={() => setSeletor(null)}
          aoEscolher={(i) => { setUtensilios((us) => somar(us, i.id)); setSeletor(null); }} />
      )}
    </div>
  );
}
