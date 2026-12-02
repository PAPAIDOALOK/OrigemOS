import { useEffect, useId, useRef, useState } from 'react';
import { custoDaReceita, parseReais, type FaixaPreco, type Insumo, type Produto, type ReceitaInsumo, type Tarja } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { EVENTO_OPERADOR } from '../../comum';
import { msgErro, num, reais } from '../../formato';
import {
  CabecaFabricar, CartaoProducao, CustoDaReceita, faltaNaProducao, IconeChef, positivo, producaoInicial, recadoDaProducao, RodapeFabricar,
  textoCustoUnidade, type ValoresProducao,
} from './Produzir';
import { FabricoNaHora } from './FabricoNaHora';
import { CartaoTarjas, componentesDe, Icone, Ingredientes, Passos, quantidadesDe, tarjasEmOrdem, type Linha } from './Receita';
import './fabricacao.css';

const PASSOS = ['O produto', 'Tamanho e embalagem', 'A receita', 'Produção'] as const;
/** quem fabrica: a loja (só leitura, como no print) */
const FABRICANTE = 'Origem';
type UnidadeTamanho = 'ml' | 'g' | 'un';
/** 0 = a escolha (Produto pronto / Fabrico na hora); 1 a 4 = os passos do produto pronto */
type Etapa = 0 | 1 | 2 | 3 | 4;

/** A tela de escolha (print fabricacao_novo-produto): como o produto é vendido. */
function Escolha({ aoPronto, aoNaHora }: { aoPronto: () => void; aoNaHora: () => void }) {
  return (
    <div className="fab-modos">
      <button type="button" className="fab-modo" onClick={aoPronto}>
        <span className="fab-modo-titulo"><span className="fab-modo-icone"><IconeChef className="fab-chef-p" /></span>Produto pronto</span>
        <span className="fab-modo-texto">Produzi em lote. O que fabriquei entra no estoque pronto para vender.</span>
        <span className="fab-modo-texto"><strong>Estoque:</strong> Os insumos da receita saem AGORA, na fabricação. As unidades prontas entram no estoque, com validade, e cada venda tira 1.</span>
        <span className="fab-modo-ex"><strong>Ex.:</strong> Fiz 20 unidades: os insumos saem hoje, entram 20 no estoque, e cada venda tira 1.</span>
      </button>
      <button type="button" className="fab-modo" onClick={aoNaHora}>
        <span className="fab-modo-titulo"><span className="fab-modo-icone"><Icone nome="loja" /></span>Fabrico na hora da venda</span>
        <span className="fab-modo-texto">Monto quando o cliente pede. Ele escolhe o que vem antes de entrar no carrinho: o tamanho, o que tira, o que acrescenta.</span>
        <span className="fab-modo-texto"><strong>Estoque:</strong> Nada sai agora. A cada venda desconta a receita do tamanho escolhido, mais o que ele acrescentou, menos o que tirou. Em ml, a unidade abre na primeira venda.</span>
        <span className="fab-modo-ex"><strong>Ex.:</strong> Produto em 3 tamanhos com um adicional opcional: o cliente escolheu o maior com o adicional; saiu a receita desse tamanho e o adicional. A vitrine mostra quantos dá para montar.</span>
      </button>
    </div>
  );
}

/**
 * Fabricar produto (prints fabricacao_novo-produto e (1) a (4)): primeiro a escolha; "Produto pronto" segue em 4 passos
 * (o produto, o tamanho, a receita de uma unidade, a produção com os preços); "Fabrico na hora" abre o assistente dele
 * (FabricoNaHora), e o "‹" do primeiro passo de lá volta para a escolha.
 *
 * Fabricar grava duas coisas ligadas e então produz:
 * - o insumo pronto (`un`, receita de 1 unidade, tarjas, aviso de reposição);
 * - o produto, com a ficha fixa `[{ insumoId: pronto, quantidade: 1 }]` — cada venda tira 1 do pronto.
 * Cadastrar pede o gerente: sem o operador gerente (e com gerente ativo na loja), o PIN de um gerente vem antes de gravar.
 * Os ids (insumo, produto, produção) nascem uma vez por abertura: se algo falhar no meio, tentar de novo regrava os
 * mesmos ids e repete a mesma produção. O "‹" do topo volta um passo.
 */
export function FabricarProduto({ restaurando, aoVoltar, aoConcluir }: {
  restaurando: boolean; aoVoltar: () => void; aoConcluir: (recado: string) => void;
}) {
  const [etapa, setEtapa] = useState<Etapa>(0);
  const [naHora, setNaHora] = useState(false);
  usePagina('Fabricar produto', () => (etapa === 0 ? aoVoltar() : setEtapa((etapa - 1) as Etapa)));
  const id = useId();
  const [insumos, setInsumos] = useState<Map<string, Insumo>>(new Map());
  const [custos, setCustos] = useState<Map<string, number>>(new Map());
  const [categorias, setCategorias] = useState<string[]>([]);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [categoriaNova, setCategoriaNova] = useState(false);
  const [tamUnidade, setTamUnidade] = useState<UnidadeTamanho>('ml');
  const [tamanho, setTamanho] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [tarjas, setTarjas] = useState<ReadonlySet<Tarja>>(new Set());
  const [producao, setProducao] = useState<ValoresProducao>(() => ({ ...producaoInicial(0), quantidade: '' }));
  const [balcao, setBalcao] = useState('');
  const [atacado, setAtacado] = useState(false);
  const [atacadoDe, setAtacadoDe] = useState('');
  const [atacadoPreco, setAtacadoPreco] = useState('');
  const [minimo, setMinimo] = useState('');
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [pedirGerente, setPedirGerente] = useState(false);
  const [pinGerente, setPinGerente] = useState('');
  const insumoId = useRef(crypto.randomUUID());
  const produtoId = useRef(crypto.randomUUID());
  const producaoId = useRef(crypto.randomUUID());
  const ocupado = useRef(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([window.api.listarInsumos(), window.api.custosBase(), window.api.listarProdutos()]).then(([is, cs, ps]) => {
      if (!vivo) return;
      setInsumos(new Map(is.map((i) => [i.id, i])));
      setCustos(new Map(Object.entries(cs)));
      setCategorias([...new Set(ps.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')));
    }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);
  // trocar de passo leva ao topo da página
  const pagina = useRef<HTMLDivElement>(null);
  useEffect(() => { pagina.current?.scrollIntoView?.({ block: 'start' }); }, [etapa]);

  const tam = positivo(tamanho);
  const textoTamanho = Number.isNaN(tam) ? 'Unidade' : `${tamanho.trim()} ${tamUnidade}`;
  const qtds = quantidadesDe(linhas);
  const receita: ReceitaInsumo = { componentes: componentesDe(linhas), rendimento: 1 };
  const custoUnidade = receita.componentes.length > 0 ? textoCustoUnidade('un', custoDaReceita(receita, custos, insumos).porUnidadeCentavos) : '—';
  const balcaoCentavos = parseReais(balcao);
  const deN = Number(atacadoDe.trim().replace(',', '.'));
  const atacadoCentavos = parseReais(atacadoPreco);
  const minimoNum = minimo.trim() === '' ? 0 : num(minimo);

  const falta1 = nome.trim() ? null : 'Dê um nome ao produto';
  const falta3 = Number.isNaN(tam) ? 'Informe o tamanho de uma unidade para começar a receita'
    : linhas.length === 0 ? 'Adicione um ingrediente'
    : qtds.some(Number.isNaN) ? 'Informe a quantidade de cada ingrediente' : null;
  const faltaPreco = balcao.trim() === '' || balcaoCentavos === null || balcaoCentavos <= 0 ? 'Informe o preço de balcão'
    : !atacado ? null
    : atacadoDe.trim() === '' || !Number.isInteger(deN) || deN < 2 ? 'A quantidade do atacado deve ser um número inteiro a partir de 2'
    : atacadoCentavos === null || atacadoCentavos <= 0 ? 'Informe o preço do atacado'
    : atacadoCentavos >= balcaoCentavos ? 'O preço do atacado deve ser menor que o de balcão' : null;
  const falta4 = faltaPreco ?? faltaNaProducao(producao) ?? (Number.isFinite(minimoNum) && minimoNum >= 0 ? null : 'Aviso de reposição inválido');

  function ir(e: Etapa) { setNota(null); setEtapa(e); }
  function emConstrucao(o: string) { setNota(`${o}: em construção.`); }

  /** Uma operação por vez; o erro aparece embaixo e libera para tentar de novo. */
  async function executar(fazer: () => Promise<void>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    try {
      await fazer();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  }

  /**
   * Fabricar cadastra um produto, e cadastro pede o gerente (como o `salvarProduto` do caixa): com o operador gerente,
   * ou sem gerente ativo na loja, grava direto; senão pede o PIN de um gerente antes de gravar qualquer coisa (o insumo
   * pronto não fica órfão).
   */
  async function fabricar() {
    if (restaurando || falta1 || falta3 || falta4) return;
    await executar(async () => {
      const [operador, pessoas] = await Promise.all([window.api.operadorAtual(), window.api.listarPessoas()]);
      // como o caixa (operadorAtivo): vale o cadastro de agora da pessoa, que precisa estar ativa e ser gerente
      const gerenteAtivo = !!operador && pessoas.some((p) => p.id === operador.id && p.ativo && p.gerente);
      if (gerenteAtivo || !pessoas.some((p) => p.ativo && p.gerente)) await gravar();
      else setPedirGerente(true);
    });
  }

  async function comGerente() {
    if (restaurando || falta1 || falta3 || falta4 || pinGerente.trim() === '') return;
    await executar(async () => {
      try {
        const gerente = await window.api.entrarOperador(pinGerente.trim(), { exigirGerente: true });
        window.dispatchEvent(new CustomEvent(EVENTO_OPERADOR, { detail: gerente }));
      } finally {
        setPinGerente('');
      }
      setPedirGerente(false);
      await gravar();
    });
  }

  async function gravar() {
    if (balcaoCentavos === null) return;
    const agora = new Date().toISOString();
    const insumo: Insumo = {
      id: insumoId.current, lojaId: '', nome: nome.trim(), unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: minimoNum, ativo: true, atualizadoEm: agora, receita, tarjas: tarjasEmOrdem(tarjas),
    };
    const faixas: FaixaPreco[] = atacado && atacadoCentavos !== null ? [{ aPartirDe: deN, precoUnitarioCentavos: atacadoCentavos }] : [];
    const produto: Produto = {
      id: produtoId.current, lojaId: '', nome: insumo.nome, categoria: categoria.trim(), precoCentavos: balcaoCentavos, codigo: null,
      faixasPreco: faixas, ficha: { fixos: [{ insumoId: insumo.id, quantidade: 1 }], grupos: [] },
      combo: null, promocao: null, ativo: true, atualizadoEm: agora,
    };
    await window.api.salvarInsumo(insumo);
    await window.api.salvarProduto(produto);
    const r = await window.api.produzir({
      producaoId: producaoId.current, insumoId: insumo.id, quantidade: positivo(producao.quantidade), modo: producao.modo, fabricadoEm: producao.fabricadoEm,
    });
    aoConcluir(recadoDaProducao(produto.nome, r, insumos));
  }

  const recados = (
    <>
      {nota && <p className="fab-nota">{nota}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </>
  );
  const avancar = (falta: string | null, proxima: Etapa) => (
    <button type="button" className="primario" disabled={falta !== null} onClick={() => { if (!falta) ir(proxima); }}>Avançar<Icone nome="seta" /></button>
  );
  const voltar = (anterior: Etapa) => <button type="button" className="fab-secundario" onClick={() => ir(anterior)}>Voltar</button>;

  if (naHora) return <FabricoNaHora restaurando={restaurando} aoVoltar={() => setNaHora(false)} aoConcluir={aoConcluir} />;
  if (etapa === 0) {
    return (
      <div className="fab-pagina" ref={pagina}>
        <CabecaFabricar titulo="Fabricar produto" subtitulo="Como este produto é vendido?" />
        <Escolha aoPronto={() => ir(1)} aoNaHora={() => { setNota(null); setNaHora(true); }} />
        {recados}
      </div>
    );
  }

  return (
    <div className="fab-pagina" ref={pagina}>
      <CabecaFabricar titulo="Fabricar produto" subtitulo="Vai para a vitrine assim que for criado." />
      <Passos passos={PASSOS} atual={etapa} />

      {etapa === 1 ? (
        <>
          <section className="fab-cartao fab-metade" aria-labelledby={`${id}-info`}>
            <h4 id={`${id}-info`}>Informações do produto</h4>
            <p className="fab-sub">O que você está fabricando.</p>
            <div className="fab-duas">
              <div className="fab-campo">
                <label className="fab-rotulo" htmlFor={`${id}-nome`}>Nome</label>
                <input id={`${id}-nome`} placeholder="Ex.: Produto pronto" value={nome} onChange={(e) => setNome(e.target.value)} />
              </div>
              <div className="fab-campo">
                <span className="fab-rotulo-linha">
                  <label className="fab-rotulo" htmlFor={`${id}-cat`}>Categoria</label>
                  {!categoriaNova && (
                    <button type="button" className="fab-link" onClick={() => { setCategoriaNova(true); setCategoria(''); }}>+ novo</button>
                  )}
                </span>
                {categoriaNova ? (
                  <input id={`${id}-cat`} placeholder="Nome da categoria" value={categoria} autoFocus onChange={(e) => setCategoria(e.target.value)} />
                ) : (
                  <select id={`${id}-cat`} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                    <option value="">Selecionar</option>
                    {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}
              </div>
              <div className="fab-campo">
                <label className="fab-rotulo" htmlFor={`${id}-fab`}>Fabricante</label>
                <input id={`${id}-fab`} className="fab-so-leitura" readOnly value={FABRICANTE} />
              </div>
            </div>
          </section>
        </>
      ) : etapa === 2 ? (
        <>
          <section className="fab-cartao fab-metade" aria-labelledby={`${id}-tam`}>
            <h4 id={`${id}-tam`}>Tamanhos</h4>
            <p className="fab-sub">Quanto tem uma unidade: é a referência da receita e o primeiro tamanho à venda. Os outros saem dela. A embalagem mora aqui; os preços, na última etapa.</p>
            <div className="fab-tamanho">
              <select aria-label="Unidade do tamanho" value={tamUnidade} onChange={(e) => setTamUnidade(e.target.value as UnidadeTamanho)}>
                <option value="ml">ml</option>
                <option value="g">g</option>
                <option value="un">un</option>
              </select>
              <div className="fab-campo">
                <label className="fab-rotulo fab-rotulo-p" htmlFor={`${id}-unidade`}>Quanto tem uma unidade</label>
                <input id={`${id}-unidade`} inputMode="decimal" className="fab-numero" value={tamanho} onChange={(e) => setTamanho(e.target.value)} />
              </div>
            </div>
            <p className="fab-ajuda">O número abre a embalagem e os outros tamanhos.</p>
          </section>
        </>
      ) : etapa === 3 ? (
        <>
          <section className="fab-cartao fab-metade" aria-label="Receita">
            <Ingredientes linhas={linhas} aoMudar={setLinhas} insumos={insumos} custos={custos}
              bloqueio={Number.isNaN(tam) ? 'Informe o tamanho de uma unidade para começar a receita' : null}>
              {receita.componentes.length > 0 && <CustoDaReceita receita={receita} unidade="un" insumos={insumos} custos={custos} />}
            </Ingredientes>
          </section>
          <div className="fab-metade">
            <CartaoTarjas titulo="Tarjas do produto" sub="O que a receita garante. Marcada fica verde e aparece no card." marcadas={tarjas} aoMudar={setTarjas} />
          </div>
        </>
      ) : (
        <>
          <div className="fab-colunas">
            <div className="fab-coluna">
              <CartaoProducao titulo="Produção" unidade="un" valores={producao} aoMudar={setProducao} />
              <section className="fab-cartao" aria-labelledby={`${id}-aviso`}>
                <h4 id={`${id}-aviso`}>O aviso de reposição</h4>
                <p className="fab-sub">Quando o sino deve avisar.</p>
                <label className="fab-rotulo fab-sino" htmlFor={`${id}-minimo`}><Icone nome="sino" />Me avise quando restarem</label>
                <span className="fab-com-unidade">
                  <input id={`${id}-minimo`} inputMode="decimal" className="fab-numero" placeholder="0" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
                  <span>un ou menos</span>
                </span>
                <p className="fab-ajuda">Deixe vazio para não ser avisado deste produto.</p>
              </section>
            </div>
            <div className="fab-coluna">
              <section className="fab-cartao" aria-labelledby={`${id}-preco`}>
                <h4 id={`${id}-preco`}>Preço de venda</h4>
                <p className="fab-sub">Uma linha por tamanho: o custo, o balcão, a loja online e o atacado.</p>
                <table className="fab-precos">
                  <thead><tr><th>TAMANHO</th><th>CUSTO</th><th>BALCÃO</th><th>LOJA ONLINE</th><th>ATACADO</th></tr></thead>
                  <tbody>
                    <tr>
                      <td>{textoTamanho}</td>
                      <td>{custoUnidade}</td>
                      <td>
                        <input aria-label="Preço de balcão" inputMode="decimal" placeholder="R$ 0,00" value={balcao} onChange={(e) => setBalcao(e.target.value)} />
                      </td>
                      <td><input aria-label="Loja online" disabled placeholder="em construção" title="Loja online: em construção." /></td>
                      <td>
                        <label className="fab-liga">
                          <input type="checkbox" checked={atacado} onChange={(e) => setAtacado(e.target.checked)} />
                          <span>Atacado</span>
                        </label>
                      </td>
                    </tr>
                  </tbody>
                </table>
                {atacado && (
                  <div className="fab-atacado">
                    <label htmlFor={`${id}-de`}>Atacado a partir de</label>
                    <input id={`${id}-de`} inputMode="numeric" className="fab-numero" placeholder="0" value={atacadoDe} onChange={(e) => setAtacadoDe(e.target.value)} />
                    <span>un, a</span>
                    <input aria-label="Preço do atacado" inputMode="decimal" className="fab-numero" placeholder="R$ 0,00" value={atacadoPreco}
                      onChange={(e) => setAtacadoPreco(e.target.value)} />
                    <span>cada</span>
                  </div>
                )}
                <p className="fab-ajuda">Balcão é o caixa. A loja online em branco vale o balcão; um valor diferente é o preço de lá. O atacado liga na própria linha: a partir de tantas unidades, outro preço.</p>
              </section>

              <p className="fab-rotulo">Assim o seu cliente vê</p>
              <div className="fab-imagem">
                <div className="fab-previa">
                  <span className="fab-previa-foto">
                    <span className="fab-previa-selo">{textoTamanho}</span>
                    <button type="button" className="fab-link" onClick={() => emConstrucao('Foto do produto')}><Icone nome="imagem" />Escolher foto</button>
                  </span>
                  <span className="fab-previa-nome">{nome.trim() || 'Sem nome ainda'}</span>
                  {balcaoCentavos !== null && balcaoCentavos > 0 && <span className="fab-previa-preco">{reais(balcaoCentavos)}</span>}
                  <span className="fab-previa-status">Fora do ar</span>
                </div>
                <div>
                  <div className="fab-imagem-botoes">
                    <button type="button" className="fab-secundario" onClick={() => emConstrucao('Foto do produto')}><Icone nome="busca" />Buscar na internet</button>
                    <button type="button" className="fab-secundario" onClick={() => emConstrucao('Foto do produto')}><Icone nome="varinha" />Criar com IA</button>
                  </div>
                  <p className="fab-ajuda">Dê um nome ao produto e os dois caminhos abrem.</p>
                </div>
              </div>
            </div>
          </div>
          {pedirGerente && (
            <form className="fab-cartao fab-gerente" onSubmit={(e) => { e.preventDefault(); void comGerente(); }}>
              <h4>Gerente</h4>
              <p className="fab-sub">Cadastrar o produto precisa do PIN de um gerente.</p>
              <span className="fab-com-unidade">
                <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN do gerente" value={pinGerente} autoFocus
                  onChange={(e) => setPinGerente(e.target.value)} />
                <button type="submit" className="primario" disabled={salvando || pinGerente.trim() === ''}>Confirmar e fabricar</button>
              </span>
            </form>
          )}
        </>
      )}
      {recados}
      {etapa === 1 ? (
        <RodapeFabricar dica={falta1}>
          <button type="button" className="fab-secundario" onClick={aoVoltar}>Cancelar</button>
          {avancar(falta1, 2)}
        </RodapeFabricar>
      ) : etapa === 2 ? (
        <RodapeFabricar dica={falta1}>{voltar(1)}{avancar(falta1, 3)}</RodapeFabricar>
      ) : etapa === 3 ? (
        <RodapeFabricar dica={Number.isNaN(tam) ? null : falta3}>{voltar(2)}{avancar(falta3, 4)}</RodapeFabricar>
      ) : (
        <RodapeFabricar dica={falta4}>
          {voltar(3)}
          <button type="button" className="primario" disabled={restaurando || salvando || falta4 !== null} onClick={() => void fabricar()}>
            {restaurando ? MSG_RESTAURANDO : 'Fabricar'}
          </button>
        </RodapeFabricar>
      )}
    </div>
  );
}
