import { useEffect, useState, type ReactNode } from 'react';
import type { Insumo, Produto } from '@origem/core';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { Pagina, usePagina } from '../../casca/navegacao';
import { Contagem } from '../Contagem';
import { Importar } from '../Importar';
import { FormInsumo } from '../Insumos';
import { Perdas } from '../Perdas';
import { Posicao } from '../Posicao';
import { EditarProduto } from '../Produtos';
import { SimularVenda } from '../SimularVenda';
import { Compras } from '../compras/Compras';
import { NovaCompra } from '../compras/NovaCompra';
import { msgErro } from '../formato';
import { AbaInsumos } from './AbaInsumos';
import { AbaProdutos } from './AbaProdutos';
import { IconeEst, type Vista } from './BarraEstoque';
import '../telas.css';
import './estoque.css';

export type AbaEstoque = 'Produtos' | 'Insumos' | 'Fabricação própria' | 'Balança' | 'Precisa de atenção' | 'Trocas e devoluções'
  | 'Métricas' | 'Histórico';
export const ABAS_ESTOQUE: readonly AbaEstoque[] = [
  'Produtos', 'Insumos', 'Fabricação própria', 'Balança', 'Precisa de atenção', 'Trocas e devoluções', 'Métricas', 'Histórico',
];

/** Subpáginas abertas a partir do Estoque; cada uma registra título com usePagina (as abas somem enquanto ela está aberta). */
export type SubEstoque = { tipo: 'cadastrar' } | { tipo: 'produto'; id: string | null } | { tipo: 'insumo'; id: string | null }
  | { tipo: 'contagem' } | { tipo: 'config' } | { tipo: 'nota' } | { tipo: 'compra-sem-nota' } | { tipo: 'importar' };

/** As que saem de "Cadastrar / Lançar produto" voltam para ela; as outras voltam para a aba. */
const DE_CADASTRAR: readonly SubEstoque['tipo'][] = ['nota', 'compra-sem-nota', 'importar'];

function SubProduto({ id, voltar }: { id: string | null; voltar: () => void }) {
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
  // o cadastro de produto em branco chega com a página Cadastrar / Lançar produto
  if (id === null) return <EmConstrucao nome="Novo produto" icone="estoque" />;
  if (erro) return <p className="erro" role="alert">{erro}</p>;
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
export function Estoque({ restaurando, exigirOperador = () => null }: { restaurando: boolean; exigirOperador?: () => ReactNode }) {
  const [aba, setAba] = useState<AbaEstoque>('Produtos');
  const [sub, setSub] = useState<SubEstoque | null>(null);
  const [vista, setVista] = useState<Vista>('cartoes');
  const [aviso, setAviso] = useState<string | null>(null);

  const abrir = (s: SubEstoque) => { setAviso(null); setSub(s); };
  const voltar = () => setSub((s) => (s && DE_CADASTRAR.includes(s.tipo) ? { tipo: 'cadastrar' } : null));
  const emConstrucao = (nome: string) => setAviso(`${nome}: em construção.`);

  if (sub) {
    const pin = sub.tipo === 'nota' || sub.tipo === 'compra-sem-nota' ? exigirOperador() : null;
    return (
      <div className="tela estoque-sub">
        {sub.tipo === 'produto' ? <SubProduto key={sub.id} id={sub.id} voltar={voltar} />
          : sub.tipo === 'insumo' ? <SubInsumo key={sub.id} id={sub.id} voltar={voltar} />
          : sub.tipo === 'contagem' ? <Pagina titulo="Contagem" voltar={voltar}><Contagem restaurando={restaurando} /></Pagina>
          : sub.tipo === 'config' ? (
            <Pagina titulo="Configurações do Estoque" voltar={voltar}>
              {/* por ora só o Simular venda; os blocos do print chegam na próxima etapa */}
              <h3>Simular venda (teste)</h3>
              <SimularVenda restaurando={restaurando} />
            </Pagina>
          ) : sub.tipo === 'cadastrar' ? (
            <Pagina titulo="Cadastrar / Lançar produto" voltar={voltar}>
              {/* provisório: os cartões do print chegam na próxima etapa; daqui já se chega a compras, notas e importar */}
              <div className="acoes">
                <button type="button" onClick={() => abrir({ tipo: 'nota' })}>Lançar nota fiscal</button>
                <button type="button" onClick={() => abrir({ tipo: 'compra-sem-nota' })}>Lançar compra sem nota</button>
                <button type="button" onClick={() => abrir({ tipo: 'importar' })}>Importar lista de outro sistema</button>
              </div>
            </Pagina>
          ) : sub.tipo === 'nota' ? (
            // provisório: a tela Compras de hoje (Lançar nota, Compra sem nota e o histórico com Estornar)
            <Pagina titulo="Compras" voltar={voltar}>{pin ?? <Compras restaurando={restaurando} />}</Pagina>
          ) : sub.tipo === 'compra-sem-nota' ? (
            pin ? <Pagina titulo="Nova compra sem nota" voltar={voltar}>{pin}</Pagina>
              : <NovaCompra restaurando={restaurando} aoLancar={voltar} aoVoltar={voltar} />
          ) : <Pagina titulo="Importar lista de outro sistema" voltar={voltar}><Importar /></Pagina>}
      </div>
    );
  }

  const comuns = { vista, aoVista: setVista, aoContagem: () => abrir({ tipo: 'contagem' }), aoConfig: () => abrir({ tipo: 'config' }) };
  return (
    <div className="tela estoque">
      <div className="est-topo">
        <div className="abas" role="tablist" aria-label="Estoque">
          {ABAS_ESTOQUE.map((a) => (
            <button key={a} type="button" role="tab" aria-selected={a === aba} className={`aba${a === aba ? ' ativa' : ''}`}
              onClick={() => { setAba(a); setAviso(null); }}>{a}</button>
          ))}
        </div>
        <div className="est-botoes">
          {aba === 'Insumos' ? (
            <>
              <button type="button" className="est-secundario" onClick={() => emConstrucao('Fabricar insumo')}><IconeEst nome="fabricar" />Fabricar insumo</button>
              <button type="button" className="primario" onClick={() => abrir({ tipo: 'insumo', id: null })}><IconeEst nome="mais" />Cadastrar insumo</button>
            </>
          ) : (
            <button type="button" className="primario" onClick={() => abrir({ tipo: 'cadastrar' })}><IconeEst nome="mais" />Cadastrar / Lançar produto</button>
          )}
        </div>
      </div>
      {aviso && <p className="est-aviso" role="status">{aviso}</p>}

      {aba === 'Produtos' || aba === 'Fabricação própria' ? (
        <AbaProdutos key={aba} fabricacao={aba === 'Fabricação própria'} {...comuns}
          aoAbrir={(id) => abrir({ tipo: 'produto', id })} aoEtiquetas={() => emConstrucao('Etiquetas de preço')} />
      ) : aba === 'Insumos' ? <AbaInsumos {...comuns} aoAbrir={(id) => abrir({ tipo: 'insumo', id })} />
        // provisórios até as próximas etapas: Perdas fica em Trocas e devoluções e a Posição (com o histórico) em Histórico
        : aba === 'Trocas e devoluções' ? <Perdas restaurando={restaurando} />
        : aba === 'Histórico' ? <Posicao />
        : <EmConstrucao nome={aba} icone="estoque" />}
    </div>
  );
}
