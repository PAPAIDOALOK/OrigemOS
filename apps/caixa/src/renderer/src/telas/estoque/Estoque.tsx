import { useEffect, useState, type ReactNode } from 'react';
import type { Aviso, Insumo, Produto } from '@origem/core';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { Pagina, usePagina, useTituloDoTopo } from '../../casca/navegacao';
import { Contagem } from '../Contagem';
import { Importar } from '../Importar';
import { FormInsumo } from '../Insumos';
import { Perdas } from '../Perdas';
import type { PreenchimentoDoCatalogo } from '../preenchimentoDoCatalogo';
import { EditarProduto, NovoProduto } from '../Produtos';
import { LancarNota } from '../compras/LancarNota';
import { NovaCompra } from '../compras/NovaCompra';
import { msgErro } from '../formato';
import { AbaAtencao } from './AbaAtencao';
import { AbaFabricacao } from './AbaFabricacao';
import { AbaHistorico } from './AbaHistorico';
import { AbaInsumos } from './AbaInsumos';
import { AbaMetricas } from './AbaMetricas';
import { AbaProdutos } from './AbaProdutos';
import { AbaTrocas } from './AbaTrocas';
import { DoCatalogo, SEM_FILTROS, type FiltrosDoCatalogo } from './catalogo/DoCatalogo';
import { AbaBalanca } from './balanca/AbaBalanca';
import { CadastrarPorPeso } from './balanca/CadastrarPorPeso';
import { IconeEst, type Vista } from './BarraEstoque';
import { CadastrarLancar } from './CadastrarLancar';
import { ConfigEstoque } from './ConfigEstoque';
import { Combinar } from './fabricacao/Combinar';
import { FabricarInsumo } from './fabricacao/FabricarInsumo';
import { FabricarProduto } from './fabricacao/FabricarProduto';
import { FabricoNaHora } from './fabricacao/FabricoNaHora';
import { NovaCombinacao } from './fabricacao/NovaCombinacao';
import { Produzir } from './fabricacao/Produzir';
import '../telas.css';
import './estoque.css';

export type AbaEstoque = 'Produtos' | 'Insumos' | 'Fabricação própria' | 'Balança' | 'Precisa de atenção' | 'Trocas e devoluções'
  | 'Métricas' | 'Histórico';
export const ABAS_ESTOQUE: readonly AbaEstoque[] = [
  'Produtos', 'Insumos', 'Fabricação própria', 'Balança', 'Precisa de atenção', 'Trocas e devoluções', 'Métricas', 'Histórico',
];

/** Subpáginas abertas a partir do Estoque; cada uma registra título com usePagina (as abas somem enquanto ela está aberta). */
export type SubEstoque = { tipo: 'cadastrar' } | { tipo: 'produto'; id: string | null; preenchido?: PreenchimentoDoCatalogo; deCatalogo?: boolean } | { tipo: 'insumo'; id: string | null }
  | { tipo: 'contagem' } | { tipo: 'config' } | { tipo: 'nota'; avisos?: readonly Aviso[] } | { tipo: 'compra-sem-nota' } | { tipo: 'importar' }
  | { tipo: 'catalogo'; recado?: string } | { tipo: 'perda' } | { tipo: 'fabricar-insumo' } | { tipo: 'fabricar-produto' } | { tipo: 'produzir'; id: string }
  /** um "Montado na hora" da aba Fabricação própria, aberto no assistente */
  | { tipo: 'montado'; id: string }
  /** Nova combinação (id nulo) ou editar uma, da vista Combinar */
  | { tipo: 'combinacao'; id: string | null }
  /** Cadastrar por peso, do topo da aba Balança */
  | { tipo: 'por-peso' };

/** As que saem de "Cadastrar / Lançar produto" (o Cadastro manual é o produto sem id) voltam para ela; as outras voltam para a aba. */
const DE_CADASTRAR: readonly SubEstoque['tipo'][] = ['nota', 'compra-sem-nota', 'importar', 'catalogo'];
const voltaParaCadastrar = (s: SubEstoque): boolean => DE_CADASTRAR.includes(s.tipo) || (s.tipo === 'produto' && s.id === null);

/** O topo mostra o nome da aba quando o print do 360giro mostra (Insumos), sem "‹". */
function TituloDaAba({ titulo }: { titulo: string }) {
  useTituloDoTopo(titulo);
  return null;
}

/** O produto aberto da lista: o por quilo abre Cadastrar por peso (editar); os outros, o editor de sempre. */
function SubProduto({ id, preenchido, voltar, restaurando, aoConcluir, aoMinhasBalancas, aoCadastradoDoCatalogo }: {
  id: string | null; preenchido?: PreenchimentoDoCatalogo; voltar: () => void; aoCadastradoDoCatalogo: (p: Produto) => void; restaurando: boolean; aoConcluir: (recado: string) => void; aoMinhasBalancas: () => void;
}) {
  const [produto, setProduto] = useState<Produto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  usePagina(produto?.nome ?? (id === null ? 'Novo produto' : 'Produto'), voltar);
  useEffect(() => {
    if (id === null) return;
    let vivo = true;
    Promise.resolve().then(() => window.api.listarProdutos()).then(
      (ps) => { if (vivo) { const p = ps.find((x) => x.id === id); if (p) setProduto(p); else setErro('Produto não encontrado'); } },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, [id]);
  // Cadastro manual: o produto em branco; depois de cadastrado, segue no editor de hoje (ficha e atacado).
  // Aberto pelo catálogo: depois de cadastrado, volta para a página do catálogo.
  if (id === null && !produto) return <NovoProduto aoCriar={preenchido ? aoCadastradoDoCatalogo : setProduto} aoCancelar={voltar} preenchido={preenchido} />;
  if (erro) return <p className="erro" role="alert">{erro}</p>;
  if (produto && id !== null && produto.ficha.porQuilo) {
    return <CadastrarPorPeso produto={produto} restaurando={restaurando} aoVoltar={voltar} aoConcluir={aoConcluir} aoMinhasBalancas={aoMinhasBalancas} />;
  }
  return produto && <EditarProduto produto={produto} aoFechar={voltar} />;
}

function SubInsumo({ id, voltar }: { id: string | null; voltar: () => void }) {
  const [insumo, setInsumo] = useState<Insumo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  usePagina(insumo?.nome ?? (id === null ? 'Novo insumo' : 'Insumo'), voltar);
  useEffect(() => {
    if (id === null) return;
    let vivo = true;
    Promise.resolve().then(() => window.api.listarInsumos()).then(
      (is) => { if (vivo) { const i = is.find((x) => x.id === id); if (i) setInsumo(i); else setErro('Insumo não encontrado'); } },
      (e: unknown) => { if (vivo) setErro(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, [id]);
  if (erro) return <p className="erro" role="alert">{erro}</p>;
  if (id !== null && !insumo) return null;
  return (
    <FormInsumo inicial={insumo} aoCancelar={voltar}
      aoSalvar={async (i) => { await window.api.salvarInsumo(i); voltar(); }} />
  );
}

/**
 * Estoque igual ao 360giro: abas-pílula com o botão de cadastrar à direita e, em cada aba, a barra de busca e ações.
 * Contagem, cadastros, configurações e compras abrem como subpáginas (as abas somem; o topo mostra "‹" e o título).
 * `exigirOperador`: devolve o pedido de PIN quando falta operador (compras precisam de quem lança), ou nada.
 */
export function Estoque({ restaurando, exigirOperador = () => null, abaInicial = 'Produtos' }: {
  restaurando: boolean; exigirOperador?: () => ReactNode;
  /** a aba ao abrir (o Custo (CMV) do Financeiro abre Métricas) */
  abaInicial?: AbaEstoque;
}) {
  const [aba, setAba] = useState<AbaEstoque>(abaInicial);
  const [sub, setSub] = useState<SubEstoque | null>(null);
  const [vista, setVista] = useState<Vista>('cartoes');
  const [aviso, setAviso] = useState<string | null>(null);
  /** a busca e as pílulas do catálogo, guardadas aqui porque a página some ao abrir o cadastro ou um produto */
  const [filtrosDoCatalogo, setFiltrosDoCatalogo] = useState<FiltrosDoCatalogo>(SEM_FILTROS);
  /** a aba Fabricação própria mostra a vista Combinar (e as subpáginas dela voltam para cá) */
  const [combinar, setCombinar] = useState(false);

  const abrir = (s: SubEstoque) => { setAviso(null); setSub(s); };
  // o cadastro (ou o produto) aberto pelo catálogo volta para a página do catálogo; os outros, como sempre
  const voltar = () => setSub((s) => (s && s.tipo === 'produto' && (s.preenchido || s.deCatalogo) ? { tipo: 'catalogo' } : s && voltaParaCadastrar(s) ? { tipo: 'cadastrar' } : null));
  const emConstrucao = (nome: string) => setAviso(`${nome}: em construção.`);
  // depois de fabricar ou produzir: de volta à aba, com o recado (e os avisos de estoque)
  const concluir = (recado: string) => { setSub(null); setAviso(recado); };
  // "Cadastrar em Minhas balanças": de volta à aba Balança
  const irParaBalancas = () => { setSub(null); setAviso(null); setAba('Balança'); };

  if (sub) {
    // compras e produção precisam de quem lança: sem operador, a subpágina mostra o pedido de PIN
    const pin = ['nota', 'compra-sem-nota', 'fabricar-insumo', 'fabricar-produto', 'produzir'].includes(sub.tipo) ? exigirOperador() : null;
    return (
      <div className="tela estoque-sub">
        {sub.tipo === 'produto' ? (
          <SubProduto key={sub.id} id={sub.id} preenchido={sub.preenchido} voltar={voltar} restaurando={restaurando} aoConcluir={concluir} aoMinhasBalancas={irParaBalancas}
            aoCadastradoDoCatalogo={(p) => setSub({ tipo: 'catalogo', recado: `${p.nome} cadastrado na loja` })} />
        )
          : sub.tipo === 'insumo' ? <SubInsumo key={sub.id} id={sub.id} voltar={voltar} />
          : sub.tipo === 'fabricar-insumo' ? (
            pin ? <Pagina titulo="Fabricar insumo" voltar={voltar}>{pin}</Pagina>
              : <FabricarInsumo restaurando={restaurando} aoVoltar={voltar} aoConcluir={concluir} />
          ) : sub.tipo === 'fabricar-produto' ? (
            pin ? <Pagina titulo="Fabricar produto" voltar={voltar}>{pin}</Pagina>
              : <FabricarProduto restaurando={restaurando} aoVoltar={voltar} aoConcluir={concluir} />
          ) : sub.tipo === 'montado' ? (
            <FabricoNaHora key={sub.id} produtoId={sub.id} restaurando={restaurando} aoVoltar={voltar} aoConcluir={concluir} />
          ) : sub.tipo === 'combinacao' ? (
            <NovaCombinacao key={sub.id ?? 'nova'} produtoId={sub.id} restaurando={restaurando} aoVoltar={voltar} aoConcluir={concluir} />
          ) : sub.tipo === 'produzir' ? (
            pin ? <Pagina titulo="Produzir" voltar={voltar}>{pin}</Pagina>
              : <Produzir key={sub.id} insumoId={sub.id} restaurando={restaurando} aoVoltar={voltar} aoConcluir={concluir} />
          ) : sub.tipo === 'contagem' ? <Pagina titulo="Contagem" voltar={voltar}><Contagem restaurando={restaurando} /></Pagina>
          : sub.tipo === 'config' ? (
            <Pagina titulo="Configurações do Estoque" voltar={voltar}><ConfigEstoque restaurando={restaurando} aoVoltar={voltar} /></Pagina>
          ) : sub.tipo === 'cadastrar' ? (
            <Pagina titulo="Cadastrar / Lançar produto" voltar={voltar}>
              <CadastrarLancar aoEscolher={(o) => abrir(o === 'produto-novo' ? { tipo: 'produto', id: null } : { tipo: o })} />
            </Pagina>
          ) : sub.tipo === 'perda' ? (
            <Pagina titulo="Registrar perda" voltar={voltar}><Perdas restaurando={restaurando} /></Pagina>
          ) : sub.tipo === 'por-peso' ? (
            <CadastrarPorPeso restaurando={restaurando} aoVoltar={voltar} aoConcluir={concluir} aoMinhasBalancas={irParaBalancas} />
          ) : sub.tipo === 'catalogo' ? (
            <Pagina titulo="Do catálogo Origem" voltar={voltar}>
              <DoCatalogo recado={sub.recado ?? null} filtros={filtrosDoCatalogo} aoMudarFiltros={setFiltrosDoCatalogo} aoCadastrar={(preenchido) => abrir({ tipo: 'produto', id: null, preenchido })}
                aoVer={(id) => abrir({ tipo: 'produto', id, deCatalogo: true })} />
            </Pagina>
          ) : sub.tipo === 'nota' ? (
            // Lançar nota registra o próprio título (e a conferência entra por cima dela)
            pin ? <Pagina titulo="Lançar nota" voltar={voltar}>{pin}</Pagina>
              : <div className="tela compras"><LancarNota restaurando={restaurando} avisos={sub.avisos} aoVoltar={voltar} /></div>
          ) : sub.tipo === 'compra-sem-nota' ? (
            pin ? <Pagina titulo="Nova compra sem nota" voltar={voltar}>{pin}</Pagina>
              // depois de lançar, vai para o histórico (que fica em Lançar nota), com os avisos da compra
              : <div className="tela compras"><NovaCompra restaurando={restaurando} aoLancar={(avisos) => abrir({ tipo: 'nota', avisos })} aoVoltar={voltar} /></div>
          ) : <Pagina titulo="Importar lista de outro sistema" voltar={voltar}><Importar /></Pagina>}
      </div>
    );
  }

  const comuns = { vista, aoVista: setVista, aoContagem: () => abrir({ tipo: 'contagem' }), aoConfig: () => abrir({ tipo: 'config' }) };
  return (
    <div className="tela estoque">
      {aba === 'Insumos' && <TituloDaAba titulo="Insumos" />}
      {/* a vista Combinar mostra "Fabricação própria" no topo, como o print */}
      {aba === 'Fabricação própria' && combinar && <TituloDaAba titulo="Fabricação própria" />}
      {aba === 'Balança' && <TituloDaAba titulo="Balança" />}
      <div className="est-topo">
        <div className="abas" role="tablist" aria-label="Estoque">
          {ABAS_ESTOQUE.map((a) => (
            <button key={a} type="button" role="tab" aria-selected={a === aba} className={`aba${a === aba ? ' ativa' : ''}`}
              onClick={() => { setAba(a); setAviso(null); setCombinar(false); }}>{a}</button>
          ))}
        </div>
        {/* os botões do canto, como nos prints: Produtos, Insumos, Fabricação própria e Balança */}
        {(aba === 'Produtos' || aba === 'Insumos' || aba === 'Fabricação própria' || aba === 'Balança') && (
          <div className="est-botoes">
            {aba === 'Balança' ? (
              <>
                <button type="button" className="primario" onClick={() => { setAviso(null); setAba('Produtos'); }}><IconeEst nome="devolver" />Voltar para itens</button>
                <button type="button" className="primario" onClick={() => abrir({ tipo: 'por-peso' })}><IconeEst nome="mais" />Cadastrar por peso</button>
              </>
            ) : aba === 'Fabricação própria' ? (
              <>
                {combinar ? (
                  <button type="button" className="primario" onClick={() => { setAviso(null); setCombinar(false); }}><IconeEst nome="devolver" />Voltar para fabricados</button>
                ) : (
                  <button type="button" className="est-secundario" onClick={() => { setAviso(null); setCombinar(true); }}><IconeEst nome="cartoes" />Combinar</button>
                )}
                <button type="button" className="primario" onClick={() => abrir({ tipo: 'fabricar-produto' })}><IconeEst nome="fabricar" />Fabricar produto</button>
              </>
            ) : aba === 'Insumos' ? (
              <>
                <button type="button" className="est-secundario" onClick={() => abrir({ tipo: 'fabricar-insumo' })}><IconeEst nome="fabricar" />Fabricar insumo</button>
                <button type="button" className="primario" onClick={() => abrir({ tipo: 'insumo', id: null })}><IconeEst nome="mais" />Cadastrar insumo</button>
              </>
            ) : (
              <button type="button" className="primario" onClick={() => abrir({ tipo: 'cadastrar' })}><IconeEst nome="mais" />Cadastrar / Lançar produto</button>
            )}
          </div>
        )}
      </div>
      {aviso && <p className="est-aviso" role="status">{aviso}</p>}

      {aba === 'Produtos' ? (
        <AbaProdutos {...comuns} aoAbrir={(id) => abrir({ tipo: 'produto', id })} aoEtiquetas={() => emConstrucao('Etiquetas de preço')} />
      ) : aba === 'Fabricação própria' && combinar ? (
        <Combinar aoNova={() => abrir({ tipo: 'combinacao', id: null })} aoEditar={(id) => abrir({ tipo: 'combinacao', id })} />
      ) : aba === 'Fabricação própria' ? (
        <AbaFabricacao vista={vista} aoVista={setVista} aoConfig={comuns.aoConfig} aoEtiquetas={() => emConstrucao('Etiquetas de preço')}
          aoAbrirProduto={(id) => abrir({ tipo: 'produto', id })} aoAbrirMontado={(id) => abrir({ tipo: 'montado', id })}
          aoAbrirInsumo={(id) => abrir({ tipo: 'insumo', id })}
          aoProduzir={(id) => abrir({ tipo: 'produzir', id })} />
      ) : aba === 'Insumos' ? (
        <AbaInsumos {...comuns} aoAbrir={(id) => abrir({ tipo: 'insumo', id })} aoProduzir={(id) => abrir({ tipo: 'produzir', id })} />
      )
        : aba === 'Precisa de atenção' ? <AbaAtencao />
        : aba === 'Trocas e devoluções' ? <AbaTrocas aoRegistrarPerda={() => abrir({ tipo: 'perda' })} aoEmConstrucao={emConstrucao} />
        : aba === 'Métricas' ? (exigirOperador() ?? <AbaMetricas />)
        : aba === 'Histórico' ? <AbaHistorico />
        : aba === 'Balança' ? <AbaBalanca restaurando={restaurando} />
        : <EmConstrucao nome={aba} icone="estoque" />}
    </div>
  );
}
