import { useEffect, useId, useRef, useState } from 'react';
import {
  kgDigitadoParaGramas, MSG_CODIGO_BALANCA, parseReais, proximoCodigoLivre, type Balanca, type Fornecedor, type Insumo, type Produto,
} from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { EVENTO_OPERADOR } from '../../comum';
import { msgErro } from '../../formato';
import { RodapeFabricar } from '../fabricacao/Produzir';
import { Icone } from '../fabricacao/Receita';
import {
  CabecaSecao, gramasDe, LinhaPreco, PreviasPorPeso, Quantos, reaisParaCampo, textoFalta, textoKg, type UnidadeQtd,
} from './PorPesoPartes';
import '../fabricacao/fabricacao.css';
import './porPeso.css';

/**
 * Cadastrar por peso (print `balanca_novo`): um produto vendido por quilo.
 *
 * Gravar cria, nesta ordem:
 * - o insumo em `g` (o estoque mínimo em kg × 1000);
 * - o produto com o preço do quilo, `ficha.fixos = [{ insumo, 1000 }]` (a ficha vale para 1 kg) e `ficha.porQuilo`;
 * - a entrada no estoque, em gramas, com custo = kg × custo/kg (a não ser em "Cadastrar sem estoque").
 * Os ids nascem uma vez por abertura: se a entrada falhar, tentar de novo regrava os mesmos ids. Pede o gerente como os
 * outros cadastros, e `restaurando` bloqueia.
 *
 * Com `produto` (um produto por quilo aberto da lista) a tela edita: sem os campos de estoque e sem entrada nova; mantém
 * os ids e atualiza o nome e o mínimo do insumo da ficha.
 *
 * A Marca e o Fornecedor ainda não são gravados: a Marca é para a busca de foto, e o Fornecedor vem com o Financeiro.
 */
export function CadastrarPorPeso({ produto = null, restaurando, aoVoltar, aoConcluir, aoMinhasBalancas }: {
  produto?: Produto | null; restaurando: boolean; aoVoltar: () => void; aoConcluir: (recado: string) => void; aoMinhasBalancas: () => void;
}) {
  const editando = produto !== null;
  usePagina(editando ? 'Editar produto por peso' : 'Cadastrar por peso', aoVoltar);
  const id = useId();
  const produtoId = useRef(produto?.id ?? crypto.randomUUID());
  const insumoNovoId = useRef(crypto.randomUUID());
  const ocupado = useRef(false);

  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [insumo, setInsumo] = useState<Insumo | null>(null);
  const [balancas, setBalancas] = useState<Balanca[]>([]);
  const [fornecedores, setFornecedores] = useState<Fornecedor[]>([]);
  const [categorias, setCategorias] = useState<string[]>([]);
  /** produtos, balanças e insumos chegaram: antes disso não se grava (editar sem o insumo zeraria o mínimo) */
  const [carregado, setCarregado] = useState(false);

  const [nome, setNome] = useState(produto?.nome ?? '');
  const [marca, setMarca] = useState('');
  const [jaTenho, setJaTenho] = useState(false);
  const [codigo, setCodigo] = useState(produto?.ficha.porQuilo ? String(produto.ficha.porQuilo.codigoBalanca) : '');
  const [custo, setCusto] = useState('');
  const [qtd, setQtd] = useState('');
  const [unidade, setUnidade] = useState<UnidadeQtd>('kg');
  const [semEstoque, setSemEstoque] = useState(false);
  const [balcao, setBalcao] = useState(produto ? reaisParaCampo(produto.precoCentavos) : '');
  const [categoria, setCategoria] = useState(produto?.categoria ?? '');
  const [categoriaNova, setCategoriaNova] = useState(false);
  const [fornecedor, setFornecedor] = useState('');
  const [minimo, setMinimo] = useState('');
  const [balancaId, setBalancaId] = useState(produto?.ficha.porQuilo?.balancaId ?? '');

  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [pedirGerente, setPedirGerente] = useState(false);
  const [pinGerente, setPinGerente] = useState('');

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => Promise.all([window.api.listarProdutos(), window.api.listarBalancas(), window.api.listarInsumos()])).then(
      ([ps, bs, is]) => {
        if (!vivo) return;
        setProdutos(ps);
        setBalancas(bs);
        setCategorias([...new Set(ps.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')));
        if (produto) {
          const i = is.find((x) => x.id === produto.ficha.fixos[0]?.insumoId) ?? null;
          setInsumo(i);
          if (i && i.estoqueMinimo > 0) setMinimo(textoKg(i.estoqueMinimo));
        } else {
          setCodigo(String(proximoCodigoLivre(ps)));
          setBalancaId(bs[0]?.id ?? '');
        }
        setCarregado(true);
      },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    // o fornecedor é só uma escolha da tela: sem a lista, segue sem ela
    Promise.resolve().then(() => window.api.listarFornecedores()).then((fs) => { if (vivo) setFornecedores(fs); }, () => undefined);
    return () => { vivo = false; };
  }, [produto]);

  const outros = produtos.filter((p) => p.id !== produtoId.current);
  const codigoNum = Number(codigo.trim());
  const codigoValido = /^\d+$/.test(codigo.trim()) && Number.isInteger(codigoNum) && codigoNum > 0;
  const codigoUsado = codigoValido && outros.some((p) => p.ativo && p.ficha.porQuilo?.codigoBalanca === codigoNum);
  const custoKg = parseReais(custo);
  const gramas = gramasDe(qtd, unidade);
  const precoKg = parseReais(balcao);
  const minimoG = minimo.trim() === '' ? 0 : kgDigitadoParaGramas(minimo);
  const balanca = balancas.find((b) => b.id === balancaId);
  /** a balança que imprime etiqueta só cabe códigos de até `digitos` dígitos */
  const codigoGrande = codigoValido && balanca !== undefined && balanca.tipo !== 'visor' && codigoNum >= 10 ** balanca.digitos;
  const daEntrada = !editando && !semEstoque;

  const faltas: string[] = [];
  if (!nome.trim()) faltas.push('o nome');
  if (daEntrada && (custoKg === null || custoKg <= 0)) faltas.push('o valor pago');
  if (daEntrada && (Number.isNaN(gramas) || gramas <= 0)) faltas.push('a quantidade');
  if (balcao.trim() === '' || precoKg === null || precoKg <= 0) faltas.push('o preço do quilo');
  if (!codigoValido) faltas.push('o código na balança');
  else if (codigoUsado) faltas.push('um código livre na balança');
  else if (codigoGrande) faltas.push(`um código de até ${balanca!.digitos} dígitos`);
  if (!Number.isFinite(minimoG) || minimoG < 0) faltas.push('um estoque mínimo válido');
  const falta = textoFalta(faltas);
  const custoTotal = daEntrada && custoKg !== null && gramas > 0 ? Math.round((gramas * custoKg) / 1000) : 0;

  const dica = falta ?? (editando ? null
    : semEstoque ? 'Cadastra sem estoque: a entrada fica para quando chegar.'
    : jaTenho ? `Entram ${textoKg(gramas)} kg no estoque. Já estava aqui: nada vai para o Financeiro.`
    : `Entram ${textoKg(gramas)} kg no estoque.`);

  function emConstrucao(o: string) { setNota(`${o}: em construção.`); }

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

  /** Cadastro pede o gerente: com o operador gerente, ou sem gerente ativo na loja, grava direto; senão pede o PIN antes de gravar. */
  async function salvar() {
    if (restaurando || falta || !carregado) return;
    await executar(async () => {
      const [operador, pessoas] = await Promise.all([window.api.operadorAtual(), window.api.listarPessoas()]);
      const gerenteAtivo = !!operador && pessoas.some((p) => p.id === operador.id && p.ativo && p.gerente);
      if (gerenteAtivo || !pessoas.some((p) => p.ativo && p.gerente)) await gravar();
      else setPedirGerente(true);
    });
  }

  async function comGerente() {
    if (restaurando || falta || pinGerente.trim() === '') return;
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
    if (precoKg === null) return;
    const agora = new Date().toISOString();
    const porQuilo = { codigoBalanca: codigoNum, balancaId: balancaId || null };
    if (produto) {
      if (insumo) await window.api.salvarInsumo({ ...insumo, nome: nome.trim(), estoqueMinimo: minimoG, atualizadoEm: agora });
      await window.api.salvarProduto({
        ...produto, nome: nome.trim(), categoria: categoria.trim(), precoCentavos: precoKg, ficha: { ...produto.ficha, porQuilo }, atualizadoEm: agora,
      });
      aoConcluir(`${nome.trim()} salvo.`);
      return;
    }
    const novoInsumo: Insumo = {
      id: insumoNovoId.current, lojaId: '', nome: nome.trim(), unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: minimoG, ativo: true, atualizadoEm: agora,
    };
    const novo: Produto = {
      id: produtoId.current, lojaId: '', nome: novoInsumo.nome, categoria: categoria.trim(), precoCentavos: precoKg, codigo: null, faixasPreco: [],
      ficha: { fixos: [{ insumoId: novoInsumo.id, quantidade: 1000 }], grupos: [], porQuilo },
      combo: null, promocao: null, ativo: true, atualizadoEm: agora,
    };
    await window.api.salvarInsumo(novoInsumo);
    await window.api.salvarProduto(novo);
    if (daEntrada) {
      await window.api.registrarEntrada({ insumoId: novoInsumo.id, embalagem: null, quantidade: gramas, custoTotalCentavos: custoTotal });
    }
    aoConcluir(`${novo.nome} cadastrado por quilo, código ${codigoNum}.${daEntrada ? ` Entrada de ${textoKg(gramas)} kg.` : ''}`);
  }

  const botaoSalvar = editando ? 'Salvar' : semEstoque ? 'Cadastrar' : 'Cadastrar e dar entrada';

  return (
    <div className="fab-pagina pp-pagina">
      <div className="pp-topo">
        <CabecaSecao id={`${id}-info`} titulo="Informações do item" sub="o nome e o tamanho: é esta dupla que a busca de foto procura" />
        {!editando && (
          <div className="pp-ja-tenho">
            <input type="checkbox" role="switch" className="pp-chave" aria-label="Já tenho aqui" checked={jaTenho} onChange={(e) => setJaTenho(e.target.checked)} />
            <span>
              <strong>Já tenho aqui</strong>
              <span className="pp-ja-tenho-texto">Item que já estava na prateleira e você já pagou. Ligando, nada vai para o Financeiro.</span>
            </span>
          </div>
        )}
      </div>
      <section className="fab-cartao" aria-labelledby={`${id}-info`}>
        <div className="pp-nome-marca">
          <div className="fab-campo">
            <label className="fab-rotulo" htmlFor={`${id}-nome`}>Nome do produto</label>
            <input id={`${id}-nome`} placeholder="Ex.: Picanha bovina" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="fab-campo">
            <label className="fab-rotulo" htmlFor={`${id}-marca`}>Marca</label>
            <input id={`${id}-marca`} placeholder="Opcional" value={marca} onChange={(e) => setMarca(e.target.value)} />
          </div>
        </div>
      </section>

      <section className="fab-cartao pp-por-quilo" aria-label="Por quilo">
        <div className="pp-codigo-linha">
          <button type="button" className="pp-foto" onClick={() => emConstrucao('Foto do produto')}><Icone nome="busca" />Buscar a foto</button>
          <div className="pp-codigo">
            <p className="pp-por-quilo-titulo">POR QUILO</p>
            <label className="fab-rotulo" htmlFor={`${id}-codigo`}>Código do produto na balança</label>
            <span className="fab-com-unidade">
              <input id={`${id}-codigo`} inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} />
              <button type="button" className="fab-link pp-sugerir" onClick={() => setCodigo(String(proximoCodigoLivre(outros)))}>Sugerir o próximo livre</button>
            </span>
            {codigoUsado && <p className="pp-erro">{MSG_CODIGO_BALANCA}</p>}
            <p className="fab-ajuda">Gerado pelo sistema. Se um dia você comprar uma balança que imprime etiqueta, é este número que entra nela.</p>
            {!editando && (
              <div className="pp-comprei">
                <span>Comprei</span>
                <span className="pp-comprei-botoes">
                  <button type="button" aria-pressed="true" className="ativa">A granel</button>
                  <button type="button" disabled title="Em unidades: em construção.">Em unidades</button>
                </span>
              </div>
            )}
          </div>
        </div>
        {daEntrada && (
          <>
            <label className="fab-rotulo" htmlFor={`${id}-custo`}>Custo por quilo</label>
            <input id={`${id}-custo`} inputMode="decimal" placeholder="R$ 0,00" value={custo} onChange={(e) => setCusto(e.target.value)} />
            <Quantos texto={qtd} unidade={unidade} aoMudar={(t, u) => { setQtd(t); setUnidade(u); }} />
          </>
        )}
        {!editando && (
          <button type="button" className="fab-link pp-sem-estoque" onClick={() => setSemEstoque(!semEstoque)}>
            {semEstoque ? 'Chegou? Dar entrada agora' : 'Ainda não chegou? Cadastrar sem estoque'}
          </button>
        )}
        <div className="pp-precos">
          <LinhaPreco rotulo="Balcão (kg)" chave="Balcão (kg) ligado" ligada>
            <input aria-label="Balcão (kg)" inputMode="decimal" placeholder="R$ 0,00" value={balcao} onChange={(e) => setBalcao(e.target.value)} />
            <button type="button" className="pp-novo-preco" onClick={() => emConstrucao('Novo preço')}>+ Novo preço</button>
          </LinhaPreco>
          <LinhaPreco rotulo="Loja online" chave="Loja online" ligada={false} desligadaTitulo="Loja online: em construção.">
            <input aria-label="Preço na loja online" disabled placeholder="em construção" title="Loja online: em construção." />
          </LinhaPreco>
          <LinhaPreco rotulo="Atacado" chave="Atacado" ligada={false} desligadaTitulo="Atacado: em construção.">
            <span className="pp-apagado">preço menor a partir de uma quantidade</span>
          </LinhaPreco>
        </div>
      </section>

      <CabecaSecao id={`${id}-estoque`} titulo="Estoque" sub="onde ele fica, de quem veio e quando avisar" />
      <section className="fab-cartao" aria-labelledby={`${id}-estoque`}>
        <div className="pp-nome-marca">
          <div className="fab-campo">
            <span className="fab-rotulo-linha">
              <label className="fab-rotulo" htmlFor={`${id}-cat`}>Categoria</label>
              {!categoriaNova && (
                <button type="button" className="fab-link" onClick={() => { setCategoriaNova(true); setCategoria(''); }}>+ Nova</button>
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
            <label className="fab-rotulo" htmlFor={`${id}-forn`}>Fornecedor</label>
            <select id={`${id}-forn`} value={fornecedor} onChange={(e) => setFornecedor(e.target.value)}>
              <option value="">Selecionar</option>
              {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </div>
        </div>
        {/* editar um produto sem insumo na ficha: não há onde guardar o mínimo */}
        {(!editando || insumo !== null) && (
          <>
            <label className="fab-rotulo" htmlFor={`${id}-min`}>Estoque mínimo</label>
            <span className="fab-com-unidade pp-minimo">
              <input id={`${id}-min`} inputMode="decimal" placeholder="Opcional" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
              <span className="fab-sino">kg ou menos, me avise<Icone nome="sino" /></span>
            </span>
            <p className="fab-ajuda">Deixe em branco para não ser avisado deste produto.</p>
          </>
        )}
      </section>

      <CabecaSecao id={`${id}-bal`} titulo="A balança" sub="onde este item está programado" />
      <section className="fab-cartao" aria-labelledby={`${id}-bal`}>
        {balancas.length === 0 ? (
          <>
            <p className="fab-rotulo">A balança deste item</p>
            <p className="pp-sem-balanca">
              <span>Nenhuma balança cadastrada.</span>
              <button type="button" className="fab-link" onClick={aoMinhasBalancas}>Cadastrar em Minhas balanças</button>
            </p>
          </>
        ) : (
          <>
            <label className="fab-rotulo" htmlFor={`${id}-balanca`}>A balança deste item</label>
            <select id={`${id}-balanca`} value={balancaId} onChange={(e) => setBalancaId(e.target.value)}>
              <option value="">Nenhuma</option>
              {balancas.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
            </select>
          </>
        )}
      </section>

      {!editando && (
        <>
          <CabecaSecao id={`${id}-compra`} titulo="A compra" sub="quanto pagou e como: é o que vai para o Financeiro" />
          <section className="fab-cartao pp-compra" aria-labelledby={`${id}-compra`}>
            <p className="pp-apagado">A compra: em construção. A entrada no estoque é gravada com o custo do quilo.</p>
          </section>
        </>
      )}

      <PreviasPorPeso nome={nome} precoKg={precoKg} gramas={daEntrada && gramas > 0 ? gramas : null} novo={!editando} />

      {pedirGerente && (
        <form className="fab-cartao fab-gerente" onSubmit={(e) => { e.preventDefault(); void comGerente(); }}>
          <h4>Gerente</h4>
          <p className="fab-sub">{editando ? 'Salvar' : 'Cadastrar'} o produto precisa do PIN de um gerente.</p>
          <span className="fab-com-unidade">
            <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN do gerente" value={pinGerente} autoFocus
              onChange={(e) => setPinGerente(e.target.value)} />
            <button type="submit" className="primario" disabled={salvando || pinGerente.trim() === ''}>
              {editando ? 'Confirmar e salvar' : 'Confirmar e cadastrar'}
            </button>
          </span>
        </form>
      )}
      {nota && <p className="fab-nota">{nota}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="pp-rodape">
        <RodapeFabricar dica={dica}>
          <button type="button" className="fab-secundario" onClick={aoVoltar}>Cancelar</button>
          <button type="button" className="primario" disabled={restaurando || salvando || falta !== null || !carregado} onClick={() => void salvar()}>
            {restaurando ? MSG_RESTAURANDO : botaoSalvar}
          </button>
        </RodapeFabricar>
      </div>
    </div>
  );
}
