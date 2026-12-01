import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Produto } from '@origem/core';
import { reais } from '@origem/ui';
import type { IdModulo } from '../../casca/modulos';
import type { ResultadoFechamento } from '../Caixa';
import { useTelaCheia } from '../../casca/Topo';
import { Icone } from '../../casca/Menu';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { useProdutosDaVenda, useVendaBalcao, type VendaBalcao } from '../Balcao';
import { Comandas } from '../Comandas';
import { AvisoImpressao, Cozinha } from '../Cozinha';
import { Fechamento } from '../Fechamento';
import { ErroTela, PedirDados, useExecutor } from '../comum';
import { RodapeAtalhos, useAtalhos, type Atalho } from './Atalhos';
import { AreaVenda, type ModoVenda } from './AreaVenda';
import { Carrinho, linhasDoCarrinho, MudarQuantidade } from './Carrinho';
import { JanelaCaixa } from './JanelaCaixa';
import { TopoPdv } from './TopoPdv';
import './pdv.css';

/** O que ocupa a coluna da esquerda: a venda, ou (por enquanto) as telas de hoje e as que ainda vão ser construídas. */
type Vista = 'venda' | 'pedidos' | 'orcamentos' | 'consignado' | 'mesas';
type Janela = 'caixa' | 'fechamento' | 'cancelar' | 'quantidade';

/** Janela por cima do PDV (fecha no ×, no clique fora e no Esc, pelo PDV). */
function JanelaPdv({ rotulo, aoFechar, children }: { rotulo: string; aoFechar: () => void; children: ReactNode }) {
  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="pdv-janela tela" role="dialog" aria-modal="true" aria-label={rotulo}>
        <button type="button" className="pdv-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        {children}
      </div>
    </div>
  );
}

/** F4: o fechamento de hoje (formas, fiado, "Para quem fica a conta?") da venda aberta. */
function JanelaFechamento({ venda, produtos, aoFechar }: { venda: VendaBalcao; produtos: Map<string, Produto>; aoFechar: () => void }) {
  const { estado, conta } = venda;
  if (!estado || !conta) return null;
  return (
    <JanelaPdv rotulo="Finalizar venda" aoFechar={aoFechar}>
      <dl className="pdv-fechamento-numeros">
        <div><dt>Total</dt><dd>{reais(conta.totalCentavos)}</dd></div>
        <div><dt>Pago</dt><dd>{reais(conta.pagoCentavos)}</dd></div>
        <div><dt>Restante</dt><dd>{reais(conta.restanteCentavos)}</dd></div>
      </dl>
      <Fechamento estado={estado} conta={conta} produtos={produtos} recarregar={venda.recarregar} />
    </JanelaPdv>
  );
}

/** F7: cancela a venda inteira, com motivo e PIN de gerente (como cancelar a comanda hoje). */
function JanelaCancelarVenda({ venda, aoFechar }: { venda: VendaBalcao; aoFechar: () => void }) {
  const ex = useExecutor(venda.recarregar);
  return (
    <JanelaPdv rotulo="Cancelar venda" aoFechar={aoFechar}>
      <PedirDados titulo="Cancelar venda" motivo pin pinObrigatorio ocupado={ex.ocupado} aoVoltar={aoFechar}
        aoConfirmar={(d) => void ex.executar(`cancelar_comanda:${venda.comandaId}`,
          () => ({ tipo: 'cancelar_comanda', comandaId: venda.comandaId, motivo: d.motivo }), d.pin).then((id) => { if (id) aoFechar(); })} />
      <ErroTela erro={ex.erro} />
    </JanelaPdv>
  );
}

/**
 * PDV em tela cheia (prints `painel caixa` e `caixa_vender=1`): topo próprio, venda à esquerda, carrinho à direita e os atalhos no rodapé.
 * Por enquanto `Pedidos`/`Mesas` mostram Cozinha/Comandas de hoje, e `Orçamentos`/`Consignado` estão em construção.
 */
export function Pdv({ restaurando, aoSair, aoAbrirModulo, aoCaixaFechado }: {
  restaurando: boolean; aoSair: () => void; aoAbrirModulo: (id: IdModulo) => void;
  /** o caixa foi fechado na janela (com o que se conferiu) ou já estava fechado; sem ele, sai do PDV */
  aoCaixaFechado?: (r?: ResultadoFechamento) => void;
}) {
  const [vista, setVista] = useState<Vista>('venda');
  const [modo, setModo] = useState<ModoVenda>('bipe');
  const [janela, setJanela] = useState<Janela | null>(null);
  const [cheia, trocarTelaCheia] = useTelaCheia();
  const venda = useVendaBalcao();
  const { produtos, erro: erroProdutos } = useProdutosDaVenda();
  const buscaRef = useRef<HTMLInputElement | null>(null);

  const { estado, conta } = venda;
  const carrinho = estado && conta ? linhasDoCarrinho(estado, conta, produtos) : null;
  const ultimaLinha = carrinho?.linhas.find((l) => l.chave === carrinho.ultima) ?? null;

  // a venda acabou (ou sumiu): as janelas dela fecham
  const temVenda = estado !== null;
  useEffect(() => {
    if (!temVenda) setJanela((j) => (j === 'fechamento' || j === 'cancelar' || j === 'quantidade' ? null : j));
  }, [temVenda]);

  const verVenda = () => setVista('venda');
  const mapa: Partial<Record<Atalho, () => void>> = {
    F2: () => { verVenda(); setModo((m) => (m === 'bipe' ? 'catalogo' : 'bipe')); },
    F3: () => { verVenda(); buscaRef.current?.focus(); },
    F4: () => { if (temVenda) setJanela('fechamento'); },
    F7: () => { if (temVenda) setJanela('cancelar'); },
    '*': () => { if (ultimaLinha) setJanela('quantidade'); },
    F10: () => setJanela('caixa'),
    F11: trocarTelaCheia,
  };
  if (janela) mapa.Esc = () => setJanela(null);
  else if (vista !== 'venda') mapa.Esc = verVenda;
  useAtalhos(mapa);

  const botaoVista = (v: Exclude<Vista, 'venda'>, nome: string, icone: Parameters<typeof Icone>[0]['nome']) => (
    <button type="button" className={`pdv-barra-botao${vista === v ? ' ativo' : ''}`} aria-pressed={vista === v}
      onClick={() => setVista(vista === v ? 'venda' : v)}><Icone nome={icone} />{nome}</button>
  );
  const outra = vista === 'mesas' ? <Comandas />
    : vista === 'pedidos' ? <Cozinha />
      : vista === 'orcamentos' ? <EmConstrucao nome="Orçamentos" icone="orcamento" />
        : vista === 'consignado' ? <EmConstrucao nome="Consignado" icone="consignado" />
          : undefined;

  return (
    <div className="pdv">
      <TopoPdv restaurando={restaurando} cheia={cheia} aoTelaCheia={trocarTelaCheia} aoAjustes={() => aoAbrirModulo('administracao')}
        aoCaixa={() => setJanela('caixa')} aoSair={aoSair} />
      <div className="pdv-corpo">
        <section className="pdv-esquerda" aria-label="Venda">
          <div className="pdv-aviso"><AvisoImpressao aoAbrir={() => setVista('pedidos')} /></div>
          {erroProdutos && <p className="erro" role="alert">{erroProdutos}</p>}
          <AreaVenda produtos={produtos} modo={modo} aoTrocarModo={() => setModo((m) => (m === 'bipe' ? 'catalogo' : 'bipe'))}
            lancar={venda.lancar} buscaRef={buscaRef} outra={outra}
            botoes={(
              <>
                {vista !== 'venda' && <button type="button" className="pdv-barra-botao" onClick={verVenda}>‹ Voltar ao caixa</button>}
                {botaoVista('pedidos', 'Pedidos', 'pedidos')}
                {botaoVista('orcamentos', 'Orçamentos', 'orcamento')}
                {botaoVista('consignado', 'Consignado', 'consignado')}
                {botaoVista('mesas', 'Mesas', 'mesas')}
              </>
            )} />
        </section>
        <Carrinho venda={venda} produtos={produtos} />
      </div>
      <RodapeAtalhos mapa={mapa} />
      {janela === 'caixa' && <JanelaCaixa aoFechar={() => setJanela(null)} aoCaixaFechado={aoCaixaFechado ?? aoSair} />}
      {janela === 'fechamento' && <JanelaFechamento venda={venda} produtos={produtos} aoFechar={() => setJanela(null)} />}
      {janela === 'cancelar' && temVenda && <JanelaCancelarVenda venda={venda} aoFechar={() => setJanela(null)} />}
      {janela === 'quantidade' && ultimaLinha && <MudarQuantidade venda={venda} linha={ultimaLinha} aoFechar={() => setJanela(null)} />}
    </div>
  );
}
