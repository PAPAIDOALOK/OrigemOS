import { useEffect, useRef, useState } from 'react';
import type { Produto } from '@origem/core';
import { reais } from '@origem/ui';
import type { IdModulo } from '../../casca/modulos';
import type { ResultadoFechamento } from '../Caixa';
import { useTelaCheia } from '../../casca/Topo';
import { Icone } from '../../casca/Menu';
import { useProdutosDaVenda, useVendaBalcao, type VendaBalcao } from '../Balcao';
import { Comandas } from '../Comandas';
import { AvisoImpressao, Cozinha } from '../Cozinha';
import { Fechamento } from '../Fechamento';
import { ErroTela, PedirDados, useExecutor, useNomesInsumos, useRegrasLeveN } from '../comum';
import { RodapeAtalhos, useAtalhos, type Atalho } from './Atalhos';
import { AreaVenda, type ModoVenda } from './AreaVenda';
import { Carrinho, CarrinhoCaixaFechado, linhasDoCarrinho, MudarQuantidade } from './Carrinho';
import { JanelaCaixa } from './JanelaCaixa';
import { Faixa, FaixaEmConstrucao } from './Faixa';
import { JanelaAjuda, JanelaConsultarPreco, JanelaContasAReceber, JanelaCupom, JanelaDevolucao, JanelaPdv } from './Janelas';
import { TopoPdv } from './TopoPdv';
import './pdv.css';

/**
 * O que ocupa a coluna da esquerda: a venda, ou uma faixa (Mesas, a fila de impressão e as que ainda vão ser construídas).
 * `pedidos` é a fila de impressão da cozinha: só o aviso do topo abre (o botão Pedidos abre o quadro Pedidos & Delivery).
 */
type Vista = 'venda' | 'pedidos' | 'orcamentos' | 'consignado' | 'mesas';
type Janela = 'caixa' | 'fechamento' | 'cancelar' | 'quantidade' | 'ajuda' | 'preco' | 'receber' | 'devolucao' | 'cupom' | 'troca';

/** Título, subtítulo e conteúdo de cada faixa. */
const FAIXAS: Record<Exclude<Vista, 'venda'>, { titulo: string; subtitulo: string }> = {
  mesas: { titulo: 'Mesas', subtitulo: 'Comandas abertas · atualiza sozinho' },
  pedidos: { titulo: 'Fila de impressão', subtitulo: 'Fila da cozinha · atualiza sozinho' },
  orcamentos: { titulo: 'Orçamentos', subtitulo: 'Em construção' },
  consignado: { titulo: 'Consignado', subtitulo: 'Em construção' },
};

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
      <Fechamento estado={estado} conta={conta} produtos={produtos} recarregar={venda.recarregar} descontos />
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
 * `Mesas` troca a barra pela faixa amarela e a área por Comandas (o aviso de impressão faz o mesmo com a fila da Cozinha);
 * `Pedidos` sai do PDV e abre o quadro Pedidos & Delivery; `Orçamentos`/`Consignado` estão em construção.
 * Com uma janela aberta, só o `Esc` vale (fecha a janela); com uma faixa aberta, F4, F7 e `*` não valem (a venda está escondida).
 * Ao fechar uma janela, o foco volta à busca.
 * `caixaFechado`: só Mesas e Pedidos (e F1, F10, F11); o carrinho pede para abrir o caixa e a venda fica desligada.
 */
export function Pdv({ restaurando, aoSair, aoAbrirModulo, aoCaixaFechado, caixaFechado = false, vistaInicial = 'venda' }: {
  restaurando: boolean; aoSair: () => void;
  /** sai do PDV e abre o módulo; `clienteId` abre o perfil desse cliente (Contas a receber) */
  aoAbrirModulo: (id: IdModulo, opcoes?: { clienteId?: string }) => void;
  /** o caixa foi fechado na janela (com o que se conferiu) ou já estava fechado; sem ele, sai do PDV */
  aoCaixaFechado?: (r?: ResultadoFechamento) => void;
  /** o caixa está fechado: o PDV abre só para ver mesas e pedidos */
  caixaFechado?: boolean;
  vistaInicial?: 'venda' | 'mesas' | 'pedidos';
}) {
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const [modo, setModo] = useState<ModoVenda>('bipe');
  const [janela, setJanela] = useState<Janela | null>(null);
  /** muda para pôr o cursor na busca depois que a venda aparece de novo (F3, ou ao voltar de uma faixa) */
  const [focarBusca, setFocarBusca] = useState(0);
  const [cheia, trocarTelaCheia] = useTelaCheia();
  const venda = useVendaBalcao();
  const { produtos, balancas, erro: erroProdutos } = useProdutosDaVenda();
  const regras = useRegrasLeveN();
  const nomesInsumos = useNomesInsumos();
  const buscaRef = useRef<HTMLInputElement | null>(null);

  const { estado, conta } = venda;
  const carrinho = estado && conta ? linhasDoCarrinho(estado, conta, produtos, regras, nomesInsumos) : null;
  const ultimaLinha = carrinho?.linhas.find((l) => l.chave === carrinho.ultima) ?? null;
  /** a linha do `*`, guardada ao abrir: lançar ou cancelar com a janela aberta não troca a linha (nem some com o erro) */
  const [linhaQtd, setLinhaQtd] = useState<typeof ultimaLinha>(null);

  // a venda acabou (ou sumiu): as janelas dela fecham
  const temVenda = estado !== null;
  useEffect(() => {
    if (!temVenda) setJanela((j) => (j === 'fechamento' || j === 'cancelar' || j === 'quantidade' ? null : j));
  }, [temVenda]);

  useEffect(() => { if (focarBusca > 0) buscaRef.current?.focus(); }, [focarBusca]);
  // a janela fechou (×, clique fora, Esc, venda paga…): o foco volta à busca, para o próximo bipe
  useEffect(() => { if (janela === null && vista === 'venda') buscaRef.current?.focus(); }, [janela]); // só quando a janela muda

  const fechar = () => setJanela(null);
  const verVenda = () => { setVista('venda'); setFocarBusca((n) => n + 1); };
  const trocarModo = () => setModo((m) => (m === 'bipe' ? 'catalogo' : 'bipe'));
  /** o que age na venda do balcão só vale com ela à vista e o caixa aberto */
  const vender = vista === 'venda' && !caixaFechado;
  const mapa: Partial<Record<Atalho, () => void>> = janela ? { Esc: fechar } : {
    F1: () => setJanela('ajuda'),
    ...(caixaFechado ? {} : {
      F2: () => { verVenda(); trocarModo(); },
      F3: verVenda,
      'Shift+F4': () => setVista('orcamentos'),
      F6: () => setJanela('preco'),
      F8: () => setJanela('receber'),
      F9: () => setJanela('devolucao'),
    }),
    ...(vender ? {
      F4: () => { if (temVenda) setJanela('fechamento'); },
      F7: () => { if (temVenda) setJanela('cancelar'); },
      '*': () => { if (ultimaLinha) { setLinhaQtd(ultimaLinha); setJanela('quantidade'); } },
    } : {}),
    F10: () => setJanela('caixa'),
    F11: trocarTelaCheia,
    // sem faixa, o Esc é tomado sem fazer nada (não tira o Electron da tela cheia)
    Esc: vista !== 'venda' ? verVenda : () => {},
  };
  useAtalhos(mapa);

  const botaoVista = (v: Exclude<Vista, 'venda'>, nome: string, icone: Parameters<typeof Icone>[0]['nome']) => (
    <button type="button" className="pdv-barra-botao" disabled={caixaFechado && v !== 'mesas'} onClick={() => setVista(v)}>
      <Icone nome={icone} />{nome}
    </button>
  );
  const outra = vista === 'venda' ? undefined : {
    faixa: <Faixa titulo={FAIXAS[vista].titulo} subtitulo={FAIXAS[vista].subtitulo} aoVoltar={verVenda} />,
    conteudo: vista === 'mesas' ? <Comandas />
      : vista === 'pedidos' ? <Cozinha />
        : <FaixaEmConstrucao icone={vista === 'orcamentos' ? 'orcamento' : 'consignado'} />,
  };

  return (
    <div className="pdv">
      <TopoPdv restaurando={restaurando} cheia={cheia} aoTelaCheia={trocarTelaCheia} aoAjustes={() => aoAbrirModulo('administracao')}
        aoCaixa={() => setJanela('caixa')} aoSair={aoSair} />
      <div className="pdv-corpo">
        <section className="pdv-esquerda" aria-label="Venda">
          <div className="pdv-aviso"><AvisoImpressao aoAbrir={() => setVista('pedidos')} /></div>
          {erroProdutos && <p className="erro" role="alert">{erroProdutos}</p>}
          <AreaVenda produtos={produtos} balancas={balancas} modo={modo} aoTrocarModo={trocarModo}
            lancar={venda.lancar} buscaRef={buscaRef} outra={outra} aoDevolucao={() => setJanela('devolucao')}
            bloqueado={janela !== null} caixaFechado={caixaFechado} nomesInsumos={nomesInsumos}
            botoes={(
              <>
                <button type="button" className="pdv-barra-botao" onClick={() => aoAbrirModulo('pedidos')}><Icone nome="pedidos" />Pedidos</button>
                {botaoVista('orcamentos', 'Orçamentos', 'orcamento')}
                {botaoVista('consignado', 'Consignado', 'consignado')}
                {botaoVista('mesas', 'Mesas', 'mesas')}
              </>
            )} />
        </section>
        {caixaFechado ? <CarrinhoCaixaFechado /> : <Carrinho venda={venda} produtos={produtos} regras={regras} nomesInsumos={nomesInsumos} />}
      </div>
      <RodapeAtalhos mapa={mapa} />
      {janela === 'caixa' && <JanelaCaixa aoFechar={fechar} aoCaixaFechado={aoCaixaFechado ?? aoSair} />}
      {janela === 'fechamento' && <JanelaFechamento venda={venda} produtos={produtos} aoFechar={fechar} />}
      {janela === 'cancelar' && temVenda && <JanelaCancelarVenda venda={venda} aoFechar={fechar} />}
      {janela === 'quantidade' && linhaQtd && <MudarQuantidade venda={venda} linha={linhaQtd} produtos={produtos} aoFechar={fechar} />}
      {janela === 'ajuda' && <JanelaAjuda aoFechar={fechar} />}
      {janela === 'preco' && <JanelaConsultarPreco produtos={produtos} aoFechar={fechar} />}
      {janela === 'receber' && <JanelaContasAReceber aoFechar={fechar} aoAbrirCliente={(id) => aoAbrirModulo('clientes', { clienteId: id })} />}
      {janela === 'devolucao' && <JanelaDevolucao aoFechar={fechar} aoEscolher={(t) => setJanela(t === 'devolucao' ? 'cupom' : 'troca')} />}
      {(janela === 'cupom' || janela === 'troca') && <JanelaCupom key={janela} tipo={janela === 'cupom' ? 'devolucao' : 'troca'} aoFechar={fechar} />}
    </div>
  );
}
