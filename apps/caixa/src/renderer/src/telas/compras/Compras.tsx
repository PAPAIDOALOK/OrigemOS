import { useCallback, useEffect, useState } from 'react';
import type { Aviso, CompraResumo, Insumo } from '@origem/core';
import { fmtNum, msgErro, reais } from '@origem/ui';
import { ErroTela, PedirDados } from '../comum';
import { LancarNota } from './LancarNota';
import { NovaCompra } from './NovaCompra';
import '../clientes/clientes.css';
import './compras.css';

/** AAAA-MM-DD → dd/mm/aaaa, sem passar por Date. */
const data = (dia: string): string => dia.slice(0, 10).split('-').reverse().join('/');
const SITUACAO: Record<CompraResumo['situacao'], string> = { paga: 'Paga', a_prazo: 'A prazo', estornada: 'Estornada' };
const textoItens = (n: number): string => (n === 1 ? '1 item' : `${n} itens`);

function textoAviso(a: Aviso, insumos: Map<string, Insumo>): string {
  const nome = insumos.get(a.insumoId)?.nome ?? a.insumoId;
  return a.tipo === 'insumo_inexistente' ? `Insumo não encontrado: ${nome}` : `Estoque de ${nome} ficou negativo`;
}

/**
 * Estoque › Compras: os botões Lançar nota e Compra sem nota e o histórico (uma linha por compra; tocar abre os
 * itens e o Estornar compra, que pede motivo e PIN de gerente).
 */
export function Compras({ restaurando = false }: { restaurando?: boolean }) {
  const [modo, setModo] = useState<'historico' | 'sem-nota' | 'nota'>('historico');
  const [compras, setCompras] = useState<CompraResumo[] | null>(null);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());
  const [insumos, setInsumos] = useState<Map<string, Insumo>>(new Map());
  const [aberta, setAberta] = useState<string | null>(null);
  const [estornando, setEstornando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [erroEstorno, setErroEstorno] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [c, ativos, arquivados, ins] = await Promise.all([
        window.api.listarCompras(), window.api.listarFornecedores(), window.api.listarFornecedores({ arquivados: true }), window.api.listarInsumos(),
      ]);
      setCompras(c);
      setNomes(new Map([...ativos, ...arquivados].map((f) => [f.id, f.nome])));
      setInsumos(new Map(ins.map((i) => [i.id, i])));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => { if (modo === 'historico') void carregar(); }, [carregar, modo]);

  function lancada(a: Aviso[]) {
    setAvisos(a.map((x) => textoAviso(x, insumos)));
    setModo('historico');
  }

  async function estornar(compraId: string, motivo: string, pin: string | undefined) {
    if (ocupado) return;
    setOcupado(true);
    setErroEstorno(null);
    try {
      const r = await window.api.estornarCompra(compraId, motivo, pin ?? '');
      setAvisos(r.avisos.map((x) => textoAviso(x, insumos)));
      setEstornando(null);
      await carregar();
    } catch (e) {
      setErroEstorno(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  if (modo === 'sem-nota') {
    return <div className="tela compras"><NovaCompra restaurando={restaurando} aoLancar={lancada} aoVoltar={() => setModo('historico')} /></div>;
  }
  if (modo === 'nota') {
    return <div className="tela compras"><LancarNota restaurando={restaurando} aoLancar={lancada} aoVoltar={() => setModo('historico')} /></div>;
  }

  return (
    <div className="tela compras">
      <div className="cmp-topo">
        <button type="button" className="primario" onClick={() => { setAvisos([]); setModo('nota'); }}>Lançar nota</button>
        <button type="button" onClick={() => { setAvisos([]); setModo('sem-nota'); }}>Compra sem nota</button>
      </div>
      {avisos.map((a) => <p key={a} className="cmp-pendencia">{a}</p>)}
      <ErroTela erro={erro} />
      <h3 className="cmp-historico-titulo">Histórico</h3>
      {compras === null ? (erro ? null : <p>Carregando…</p>) : compras.length === 0 ? (
        <p className="cli-vazio">As compras e notas que você lançar aparecem aqui, com o fornecedor, os produtos e o que entrou no estoque.</p>
      ) : (
        <ul className="cmp-historico">
          {compras.map((c) => (
            <li key={c.compraId}>
              <button type="button" className="cmp-compra" aria-expanded={aberta === c.compraId}
                onClick={() => { setAberta((a) => (a === c.compraId ? null : c.compraId)); setEstornando(null); setErroEstorno(null); }}>
                <span className="cmp-compra-data">{data(c.dataEntrada)}</span>
                <span className="cmp-compra-forn">{c.fornecedorId ? (nomes.get(c.fornecedorId) ?? 'Fornecedor') : 'Sem fornecedor'}</span>
                <span className="cmp-apagado">{c.nota ? `NF ${c.nota.numero}` : c.numeroPedido ? `Pedido ${c.numeroPedido}` : '—'}</span>
                <span className="cmp-apagado">{textoItens(c.itens.length)}</span>
                <span className={`cli-selo cmp-situacao-${c.situacao}`}>{SITUACAO[c.situacao]}</span>
                <strong>{reais(c.totalCentavos)}</strong>
              </button>
              {aberta === c.compraId && (
                <div className="cmp-detalhes">
                  <ul className="cli-itens">
                    {c.itens.map((i, k) => (
                      <li key={k} className="cmp-item">
                        <span>
                          {`${fmtNum(i.quantidade)}× `}{i.descricao}
                          {i.embalagem && <span className="cmp-apagado">{` (${i.embalagem})`}</span>}
                          {i.insumoId === null && <span className="cmp-apagado"> · Não entra no estoque</span>}
                        </span>
                        <span>{reais(i.custoTotalCentavos)}</span>
                      </li>
                    ))}
                  </ul>
                  {c.situacao !== 'estornada' && (estornando === c.compraId ? (
                    <>
                      <PedirDados titulo={`Estornar a compra de ${reais(c.totalCentavos)}`} motivo pin pinObrigatorio ocupado={ocupado}
                        aoConfirmar={({ motivo, pin }) => void estornar(c.compraId, motivo, pin)}
                        aoVoltar={() => { setEstornando(null); setErroEstorno(null); }} />
                      <ErroTela erro={erroEstorno} />
                    </>
                  ) : (
                    <button type="button" className="perigo" onClick={() => setEstornando(c.compraId)}>Estornar compra</button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
