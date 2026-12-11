import { useCallback, useEffect, useRef, useState } from 'react';
import { caminhoDoTipo, FLUXO_PADRAO, rotuloDoStatus, type FluxoPedidos, type StatusGravado } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { Icone } from '../../casca/Menu';
import { msgErro } from '../formato';
import { Colunas } from './Colunas';
import { Configurar, JanelaPedidos } from './Configurar';
import { Detalhe } from './Detalhe';
import { EVENTO_PEDIDO_LIDO } from './leitorKanban';
import { Lista } from './Lista';
import { ModoLeitor } from './ModoLeitor';
import { doFiltro, FILTROS, textoAoVivo, textoResumo, type Filtro } from './pecas';
import './pedidos.css';

/** A tela lê os pedidos de novo a cada 3 s enquanto está à vista ("ao vivo"). */
export const AO_VIVO_MS = 3000;
const CHAVE_VISTA = 'origem.caixa.pedidos.vista';
const CHAVE_RESUMO = 'origem.caixa.pedidos.resumo';

type Vista = 'lista' | 'colunas';
const lerGuardado = (chave: string): string | null => { try { return localStorage.getItem(chave); } catch { return null; } };
const guardar = (chave: string, valor: string): void => { try { localStorage.setItem(chave, valor); } catch { /* sem Storage */ } };

/**
 * Módulo Pedidos & Delivery (prints `pedidos e delivery 1` e `2` do 360giro, com a paleta da Origem): o resumo, o filtro
 * por tipo de venda e as vistas Lista e Colunas. A vista e o "Recolher resumo" ficam guardados neste computador.
 */
export function Pedidos({ comandaEmFoco }: { comandaEmFoco?: string } = {}) {
  const [pedidos, setPedidos] = useState<PedidoDoQuadro[] | null>(null);
  const [fluxo, setFluxo] = useState<FluxoPedidos>(FLUXO_PADRAO);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const [vista, setVista] = useState<Vista>(() => (lerGuardado(CHAVE_VISTA) === 'colunas' ? 'colunas' : 'lista'));
  const [recolhido, setRecolhido] = useState(() => lerGuardado(CHAVE_RESUMO) === 'recolhido');
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [janela, setJanela] = useState<'configurar' | 'leitor' | null>(null);
  const vivo = useRef(true);
  // o `ocupado` do estado só chega no próximo render: o duplo clique passaria; a ref barra na hora
  const emAndamento = useRef(false);
  const [aberto, setAberto] = useState<string | null>(null);
  // vindo dos Pedidos online (Minha loja): abre o detalhe do pedido, uma vez (a janela de detalhe é a da vista Colunas)
  const focoFeito = useRef(false);

  const carregar = useCallback(async () => {
    try {
      // os finalizados e cancelados só de hoje: o main decide o "hoje" (dia da loja em São Paulo)
      const ps = await window.api.listarPedidos();
      if (!vivo.current) return;
      setPedidos(ps);
      setAgora(Date.now());
      setErro(null);
    } catch (e) {
      if (vivo.current) setErro(msgErro(e));
    }
  }, []);
  const carregarFluxo = useCallback(async () => {
    try {
      const c = await window.api.lerConfigLoja();
      if (vivo.current && c.fluxoPedidos) setFluxo(c.fluxoPedidos);
    } catch { /* fica o padrão */ }
  }, []);

  useEffect(() => {
    vivo.current = true;
    void carregar();
    void carregarFluxo();
    // ao vivo: lê de novo a cada 3 s (só com a janela à vista) e quando o main avisa que comandas mudaram
    const t = setInterval(() => { if (!document.hidden) void carregar(); }, AO_VIVO_MS);
    const parar = window.eventos?.aoMudarComandas(() => { void carregar(); });
    // o leitor Kanban (na casca) avançou um pedido: lê já, sem esperar os 3 s
    const aoLer = () => { void carregar(); };
    window.addEventListener(EVENTO_PEDIDO_LIDO, aoLer);
    return () => { vivo.current = false; clearInterval(t); parar?.(); window.removeEventListener(EVENTO_PEDIDO_LIDO, aoLer); };
  }, [carregar, carregarFluxo]);

  useEffect(() => {
    if (!comandaEmFoco || focoFeito.current || pedidos === null) return;
    focoFeito.current = true;
    const p = pedidos.find((x) => x.comandaId === comandaEmFoco);
    if (!p) { setAviso('Este pedido já saiu do quadro de hoje'); return; }
    setFiltro('todas');
    setVista('colunas');
    setAberto(p.loteId);
  }, [comandaEmFoco, pedidos]);

  async function agir(acao: () => Promise<string | null>) {
    if (emAndamento.current) return;
    emAndamento.current = true;
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      const ok = await acao();
      if (ok) setAviso(ok);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      emAndamento.current = false;
      if (vivo.current) setOcupado(false);
    }
  }
  const avancar = (p: PedidoDoQuadro) => void agir(async () => {
    const a = await window.api.avancarPedido({ loteId: p.loteId, comandoId: crypto.randomUUID() });
    return `Pedido ${p.numero} → ${rotuloDoStatus(p.tipo, a.para)}`;
  });
  const mover = (p: PedidoDoQuadro, status: StatusGravado) => {
    if (status === p.status) return;
    if (!caminhoDoTipo(fluxo, p.tipo).includes(status)) {
      setAviso(null);
      setErro(`Este pedido não passa por ${rotuloDoStatus(p.tipo, status)}`);
      return;
    }
    void agir(async () => {
      await window.api.mudarStatusPedido({ comandaId: p.comandaId, loteId: p.loteId, status, comandoId: crypto.randomUUID() });
      return `Pedido ${p.numero} → ${rotuloDoStatus(p.tipo, status)}`;
    });
  };
  const reimprimir = (p: PedidoDoQuadro) => void agir(async () => {
    await window.api.reimprimirPedido(p.loteId);
    return `Pedido ${p.numero} foi para a impressão de novo`;
  });

  const reimprimirVia = (p: PedidoDoQuadro) => void agir(async () => {
    await window.api.reimprimirVia(p.comandaId);
    return `A via do pedido ${p.numero} foi para a impressão de novo`;
  });

  const trocarVista = (v: Vista) => { setVista(v); guardar(CHAVE_VISTA, v); };
  const trocarResumo = () => setRecolhido((r) => { guardar(CHAVE_RESUMO, r ? 'aberto' : 'recolhido'); return !r; });

  const todos = pedidos ?? [];
  const mostrados = doFiltro(todos, filtro);
  const pedidoAberto = aberto === null ? null : todos.find((p) => p.loteId === aberto) ?? null;
  return (
    <div className="pedidos">
      <header className="ped-cabeca">
        {/* o h2 da tela já vem da casca (só leitor de tela): aqui é só o título visível */}
        <div className="ped-titulo" aria-hidden="true">Pedidos &amp; Delivery</div>
        <div className="ped-cabeca-botoes">
          <button type="button" className="ped-botao" onClick={() => setJanela('configurar')}><Icone nome="ajustes" />Configurar</button>
          <button type="button" className="ped-botao ped-botao-icone" aria-label="Modo leitor status" title="Modo leitor status"
            onClick={() => setJanela('leitor')}><Icone nome="bipe" /></button>
        </div>
      </header>
      <div className="ped-faixa">
        <div className="ped-resumo">
          {!recolhido && (
            <>
              <p>{textoResumo(todos)}</p>
              <p className="ped-ao-vivo">{textoAoVivo(todos.length)}</p>
            </>
          )}
        </div>
        <div className="ped-faixa-botoes">
          <button type="button" className="ped-botao ped-pequeno" aria-expanded={!recolhido} onClick={trocarResumo}>
            {recolhido ? 'Mostrar resumo' : 'Recolher resumo'}
          </button>
          <div className="ped-segmento" role="group" aria-label="Vista">
            <button type="button" aria-pressed={vista === 'lista'} className={vista === 'lista' ? 'ativo' : ''} onClick={() => trocarVista('lista')}>
              <Icone nome="catalogo" />Lista
            </button>
            <button type="button" aria-pressed={vista === 'colunas'} className={vista === 'colunas' ? 'ativo' : ''} onClick={() => trocarVista('colunas')}>
              <Icone nome="colunas" />Colunas
            </button>
          </div>
        </div>
      </div>
      <div className="ped-filtros" role="group" aria-label="Mostrando">
        <span className="ped-apagado">Mostrando:</span>
        {FILTROS.map(({ id, nome }) => (
          <span key={id} className="ped-filtro-par">
            <button type="button" aria-pressed={filtro === id} className={`ped-chip${filtro === id ? ' ativo' : ''}`} onClick={() => setFiltro(id)}>
              {nome}{' '}<span className="ped-contagem">{doFiltro(todos, id).length}</span>
            </button>
            {/* o chip `360giro` do print vira Loja online, desligado até a loja online existir */}
            {id === 'todas' && (
              <button type="button" className="ped-chip" disabled title="Em construção">Loja online{' '}<span className="ped-contagem">0</span></button>
            )}
          </span>
        ))}
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {aviso && <p className="ped-ok" role="status">{aviso}</p>}
      {pedidos === null && !erro ? <p className="ped-apagado">Carregando…</p>
        : vista === 'lista'
          ? <Lista pedidos={mostrados} fluxo={fluxo} agora={agora} ocupado={ocupado} aoAvancar={avancar} aoReimprimir={reimprimir} aoReimprimirVia={reimprimirVia} />
          : <Colunas pedidos={mostrados.filter((p) => p.status !== 'cancelado')} fluxo={fluxo} agora={agora} ocupado={ocupado}
              aoAvancar={avancar} aoMover={mover} aoAbrir={(p) => setAberto(p.loteId)} />}
      {vista === 'colunas' && pedidoAberto && (
        <JanelaPedidos titulo={`Pedido ${pedidoAberto.numero}`} aoFechar={() => setAberto(null)}>
          <Detalhe pedido={pedidoAberto} fluxo={fluxo} agora={agora} ocupado={ocupado} aoAvancar={avancar} aoReimprimir={reimprimir}
            aoReimprimirVia={reimprimirVia} />
          {pedidoAberto.status !== 'cancelado' && (
            <div className="ped-mover" role="group" aria-label="Mover para">
              <span className="ped-apagado">Mover para:</span>
              {caminhoDoTipo(fluxo, pedidoAberto.tipo).filter((s) => s !== pedidoAberto.status).map((s) => (
                <button key={s} type="button" className="ped-botao ped-pequeno" disabled={ocupado}
                  onClick={() => mover(pedidoAberto, s)}>{rotuloDoStatus(pedidoAberto.tipo, s)}</button>
              ))}
            </div>
          )}
        </JanelaPedidos>
      )}
      {janela === 'configurar' && (
        <Configurar fluxo={fluxo} aoFechar={() => setJanela(null)}
          aoSalvar={() => { setJanela(null); setAviso('Caminho dos pedidos salvo'); void carregarFluxo(); }} />
      )}
      {janela === 'leitor' && <ModoLeitor aoFechar={() => setJanela(null)} />}
    </div>
  );
}
